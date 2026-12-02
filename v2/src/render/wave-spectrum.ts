/**
 * Authored directional spectrum for display only. This is NOT JONSWAP, a
 * hindcast, a wave-force model, or a vessel RAO. No renderer output enters core.
 * Structure: GPU Gems 1, ch.1 (analytic wave derivatives and mesh filtering).
 * https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models
 */
export const WAVE_MODEL_VERSION = 'poseidon-visual-spectrum/2';
export const WAVE_SEED = 0x504f5345;
export const WAVE_COUNT = 16;
const TAU = Math.PI * 2;
const G = 9.80665;
const GRID_POWER = 2.3;
const GRID_EXTENT_M = 15000;
const GRID_SEGMENTS = 256;
// Smooth estimate of a cell footprint on the nonuniform ocean grid. The same
// analytic filter and its spatial derivative are evaluated in CPU and GLSL.
export const MESH_FILTER_POWER = (GRID_POWER - 1) / (2 * GRID_POWER);
export const MESH_FILTER_SCALE = 2 * GRID_POWER / GRID_SEGMENTS * Math.pow(GRID_EXTENT_M, 1 / GRID_POWER);
export const MESH_FILTER_VARIANCE = 0.12;

export interface WaveComponent { kx: number; kz: number; amplitudeM: number; omegaRadS: number; phaseRad: number; frequencyRatio: number }
export interface VisualSpectrum { hsM: number; periodS: number; fromDeg: number; seed: number; components: readonly WaveComponent[]; varianceM2: number }
export interface SurfaceSample { h: number; sx: number; sz: number }

function clamp(value: number, low: number, high: number): number { return Math.max(low, Math.min(high, value)); }
function randomGenerator(seed: number): () => number {
  let state = seed >>> 0;
  return () => { state = (Math.imul(1664525, state) + 1013904223) >>> 0; return state / 4294967296; };
}

export function createVisualSpectrum(hsM: number, periodS: number, fromDeg: number, seed = WAVE_SEED): VisualSpectrum {
  const hs = Number.isFinite(hsM) ? clamp(hsM, 0, 18) : 0;
  const period = Number.isFinite(periodS) ? clamp(periodS, 2, 28) : 8;
  const from = Number.isFinite(fromDeg) ? ((fromDeg % 360) + 360) % 360 : 0;
  const random = randomGenerator(seed);
  const headingRad = (from + 180) * Math.PI / 180;
  const raw = Array.from({ length: WAVE_COUNT }, (_, i) => {
    // Log-stratified frequencies, jittered phase and broad directional spread
    // break up the former four regular, parallel wave trains. Shape is authored.
    const ratio = Math.exp(Math.log(.62) + (i + .15 + random() * .7) / WAVE_COUNT * Math.log(3.6 / .62));
    const spread = .35 + .42 * Math.min(2, ratio);
    const direction = headingRad + (random() * 2 - 1) * spread + (i % 5 === 0 ? .6 : 0);
    const weight = Math.exp(-.5 * (Math.log(ratio) / .54) ** 2) / Math.sqrt(ratio);
    const omegaRadS = TAU * ratio / period;
    const k = omegaRadS * omegaRadS / G;
    return { kx: k * Math.sin(direction), kz: k * Math.cos(direction), weight, omegaRadS, phaseRad: random() * TAU, frequencyRatio: ratio };
  });
  // Independent-phase theoretical variance Σ(a²/2); Hs ≈ 4 sqrt(variance).
  // A finite view or short time sample is not guaranteed to attain that statistic.
  const scale = hs / (4 * Math.sqrt(raw.reduce((sum, wave) => sum + wave.weight * wave.weight / 2, 0)));
  const components = raw.map(wave => Object.freeze({
    kx: wave.kx, kz: wave.kz, amplitudeM: wave.weight * scale,
    omegaRadS: wave.omegaRadS, phaseRad: wave.phaseRad, frequencyRatio: wave.frequencyRatio,
  }));
  return Object.freeze({ hsM: hs, periodS: period, fromDeg: from, seed: seed >>> 0, components: Object.freeze(components), varianceM2: components.reduce((sum, wave) => sum + wave.amplitudeM ** 2 / 2, 0) });
}

/** Float32 table is the exact upload contract: [kx,kz,amplitude,local phase]. */
export function writeWaveCoefficients(spectrum: VisualSpectrum, elapsedS: number, eastM: number, northM: number, target: Float32Array = new Float32Array(WAVE_COUNT * 4)): Float32Array {
  if (!Number.isFinite(elapsedS) || !Number.isFinite(eastM) || !Number.isFinite(northM)) throw new Error('Visual wave coordinates and time must be finite.');
  for (let i = 0; i < WAVE_COUNT; i++) {
    const wave = spectrum.components[i];
    target[i * 4] = wave.kx;
    target[i * 4 + 1] = wave.kz;
    target[i * 4 + 2] = wave.amplitudeM;
    const phase = wave.kx * eastM + wave.kz * northM - wave.omegaRadS * elapsedS + wave.phaseRad;
    target[i * 4 + 3] = ((phase % TAU) + TAU) % TAU;
  }
  return target;
}

/** Matches seaGeometryField in GLSL, including the spatial filter's derivative. */
export function sampleWaveCoefficients(coefficients: ArrayLike<number>, x: number, z: number, meshFilter = true): SurfaceSample {
  let h = 0, sx = 0, sz = 0;
  const radius2 = x * x + z * z + 9;
  const footprint2 = MESH_FILTER_SCALE ** 2 * Math.pow(radius2, MESH_FILTER_POWER * 2);
  for (let i = 0; i < WAVE_COUNT; i++) {
    const kx = coefficients[i * 4], kz = coefficients[i * 4 + 1], amplitude = coefficients[i * 4 + 2];
    const phase = x * kx + z * kz + coefficients[i * 4 + 3];
    const exponent = meshFilter ? MESH_FILTER_VARIANCE * (kx * kx + kz * kz) * footprint2 : 0;
    const filteredAmplitude = amplitude * Math.exp(-exponent);
    const sine = Math.sin(phase), cosine = Math.cos(phase);
    const gradientFactor = -4 * MESH_FILTER_POWER * exponent / radius2;
    h += filteredAmplitude * sine;
    sx += filteredAmplitude * (kx * cosine + gradientFactor * x * sine);
    sz += filteredAmplitude * (kz * cosine + gradientFactor * z * sine);
  }
  return { h, sx, sz };
}

export const WAVE_GLSL = `
uniform vec4 uWaves[${WAVE_COUNT}];
const float seaFilterPower = ${MESH_FILTER_POWER.toFixed(12)};
const float seaFilterScale = ${MESH_FILTER_SCALE.toFixed(12)};
const float seaFilterVariance = ${MESH_FILTER_VARIANCE.toFixed(12)};
vec3 seaGeometryField(vec2 p) {
  vec3 result = vec3(0.0);
  float radius2 = dot(p,p) + 9.0;
  float footprint2 = seaFilterScale * seaFilterScale * pow(radius2, seaFilterPower * 2.0);
  for (int i = 0; i < ${WAVE_COUNT}; i++) {
    vec4 wave = uWaves[i];
    float phase = dot(p,wave.xy) + wave.w;
    float exponent = seaFilterVariance * dot(wave.xy,wave.xy) * footprint2;
    float amplitude = wave.z * exp(-exponent);
    float sine = sin(phase), cosine = cos(phase);
    float gradientFactor = -4.0 * seaFilterPower * exponent / radius2;
    result.x += amplitude * sine;
    result.yz += amplitude * (wave.xy * cosine + gradientFactor * p * sine);
  }
  return result;
}
`;
