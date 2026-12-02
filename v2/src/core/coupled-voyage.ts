import GeographicLib from 'geographiclib-geodesic';
import { Engine } from './engine';
import {
  DEG_TO_RAD,
  KNOT_MPS,
  angleDifference,
  geodesicDirect,
  geodesicInverse,
  normalizeHeading,
} from './geodesy';
import { sampleCurrent, type CurrentPack } from './geostrophic';
import type {
  ControlCommand,
  Controls,
  Mission,
  ShipSpec,
  SimulationState,
  Waypoint,
} from './types';
import {
  FIXED_STEP_S,
  MAX_COMMANDS,
  MAX_RECORD_BYTES,
  MAX_TICKS,
  finiteNumber,
  validateControls,
  validateMission,
  validateShip,
  validateWaypoints,
} from './validation';

const WGS84 = GeographicLib.Geodesic.WGS84;

export const COUPLED_ENGINE_VERSION = 'coupled-3dof-env/1' as const;
export const COUPLED_RECORD_SCHEMA = 'poseidon-coupled-record/1' as const;
export const SEAWATER_DENSITY_KGM3 = 1025;
export const STANDARD_AIR_DENSITY_KGM3 = 1.225;
export const STANDARD_GRAVITY_MPS2 = 9.80665;

const DEFAULT_CONTROLS: Controls = { throttle: 0, rudderDeg: 0, autopilot: false };
const z0 = (v: number): number => (Object.is(v, -0) || Math.abs(v) === 0 ? 0 : v);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function tickAt(elapsedS: number, accumulatedTicks = elapsedS / FIXED_STEP_S): number {
  const quotient = elapsedS / FIXED_STEP_S;
  const nearest = Math.round(quotient);
  const tolerance = Number.EPSILON * 4 * Math.max(1, Math.abs(quotient), Math.abs(accumulatedTicks));
  return Math.abs(quotient - nearest) <= tolerance ? nearest : Math.floor(quotient);
}

export interface CoupledStyleProfile {
  readonly styleId: string;
  readonly blockCoefficientRef: number;
  readonly airHeightToBeamRatio: number;
  readonly frontalWindFill: number;
  readonly lateralWindFill: number;
  readonly windCdX: number;
  readonly windCdY: number;
  readonly windCenterRatioX: number;
}

/**
 * Parametric class ratios keyed by ShipSpec.style.
 * Explicitly marked non-sea-trial: principal dimensions (L, B, draft, maxSpeedKn)
 * come from ShipSpec/Mission, while hydrodynamic & windage shape ratios are class-level
 * engineering references (Clarke 1983, Blendermann 1994, ISO 15016:2015 STAWAVE-1).
 */
export const COUPLED_STYLE_PROFILES: Readonly<Record<string, CoupledStyleProfile>> = Object.freeze({
  container: { styleId: 'container', blockCoefficientRef: 0.66, airHeightToBeamRatio: 0.68, frontalWindFill: 0.82, lateralWindFill: 0.78, windCdX: 0.75, windCdY: 0.95, windCenterRatioX: 0.02 },
  tanker: { styleId: 'tanker', blockCoefficientRef: 0.82, airHeightToBeamRatio: 0.34, frontalWindFill: 0.72, lateralWindFill: 0.58, windCdX: 0.72, windCdY: 0.88, windCenterRatioX: -0.06 },
  lng: { styleId: 'lng', blockCoefficientRef: 0.76, airHeightToBeamRatio: 0.58, frontalWindFill: 0.80, lateralWindFill: 0.76, windCdX: 0.70, windCdY: 0.92, windCenterRatioX: -0.02 },
  roro: { styleId: 'roro', blockCoefficientRef: 0.62, airHeightToBeamRatio: 0.88, frontalWindFill: 0.88, lateralWindFill: 0.90, windCdX: 0.74, windCdY: 1.02, windCenterRatioX: 0.05 },
  ferry: { styleId: 'ferry', blockCoefficientRef: 0.60, airHeightToBeamRatio: 0.76, frontalWindFill: 0.84, lateralWindFill: 0.82, windCdX: 0.72, windCdY: 0.96, windCenterRatioX: 0.04 },
  liner: { styleId: 'liner', blockCoefficientRef: 0.62, airHeightToBeamRatio: 0.92, frontalWindFill: 0.86, lateralWindFill: 0.86, windCdX: 0.70, windCdY: 0.98, windCenterRatioX: 0.02 },
  research: { styleId: 'research', blockCoefficientRef: 0.56, airHeightToBeamRatio: 0.62, frontalWindFill: 0.76, lateralWindFill: 0.68, windCdX: 0.74, windCdY: 0.92, windCenterRatioX: 0.03 },
  icebreaker: { styleId: 'icebreaker', blockCoefficientRef: 0.52, airHeightToBeamRatio: 0.60, frontalWindFill: 0.78, lateralWindFill: 0.70, windCdX: 0.76, windCdY: 0.94, windCenterRatioX: 0.02 },
  dredger: { styleId: 'dredger', blockCoefficientRef: 0.78, airHeightToBeamRatio: 0.48, frontalWindFill: 0.76, lateralWindFill: 0.64, windCdX: 0.80, windCdY: 0.96, windCenterRatioX: 0.01 },
  tug: { styleId: 'tug', blockCoefficientRef: 0.58, airHeightToBeamRatio: 0.62, frontalWindFill: 0.78, lateralWindFill: 0.68, windCdX: 0.76, windCdY: 0.94, windCenterRatioX: 0.04 },
  catamaran: { styleId: 'catamaran', blockCoefficientRef: 0.42, airHeightToBeamRatio: 0.52, frontalWindFill: 0.74, lateralWindFill: 0.68, windCdX: 0.68, windCdY: 0.90, windCenterRatioX: 0.04 },
  patrol: { styleId: 'patrol', blockCoefficientRef: 0.48, airHeightToBeamRatio: 0.64, frontalWindFill: 0.74, lateralWindFill: 0.66, windCdX: 0.68, windCdY: 0.90, windCenterRatioX: 0.05 },
  generic: { styleId: 'generic', blockCoefficientRef: 0.65, airHeightToBeamRatio: 0.56, frontalWindFill: 0.76, lateralWindFill: 0.70, windCdX: 0.74, windCdY: 0.94, windCenterRatioX: 0.02 },
});

export interface CoupledShipParameters {
  readonly shipId: string;
  readonly styleProfileId: string;
  readonly lengthM: number;
  readonly beamM: number;
  readonly draftM: number;
  readonly maxSpeedMps: number;
  readonly blockCoefficientRef: number;
  readonly displacementMassKg: number;
  readonly surgeTotalMassKg: number;
  readonly swayTotalMassKg: number;
  readonly yawTotalInertiaKgM2: number;
  readonly maxAheadThrustN: number;
  readonly maxAsternThrustN: number;
  readonly linearYvCoeff: number;
  readonly linearYrCoeff: number;
  readonly linearNvCoeff: number;
  readonly linearNrCoeff: number;
  readonly yawRateFloorDampingNmS: number;
  readonly rudderMomentGainNPerMps2: number;
  readonly frontalWindAreaM2: number;
  readonly lateralWindAreaM2: number;
  readonly windCdX: number;
  readonly windCdY: number;
  readonly windCenterXM: number;
  readonly bowWaterlineLengthM: number;
  readonly rudderRateDegS: number;
  readonly calibrationStatus: 'parametric_class_reference_not_sea_trial';
  readonly seaTrialCalibrated: false;
}

export function deriveCoupledShipParameters(rawShip: ShipSpec, draftM: number): CoupledShipParameters {
  const ship = validateShip(rawShip);
  const T = finiteNumber(draftM, '흘수(m)', 0.1, ship.beamM);
  const L = ship.lengthM;
  const B = ship.beamM;
  const profile = COUPLED_STYLE_PROFILES[ship.style] ?? COUPLED_STYLE_PROFILES.generic;
  const cb = profile.blockCoefficientRef;
  const uMax = ship.maxSpeedKn * KNOT_MPS;

  const massKg = SEAWATER_DENSITY_KGM3 * cb * L * B * T;
  const aspectFactor = clamp((2 * T) / B, 0.25, 1.4);
  const mx = 0.05 * massKg * aspectFactor;
  const my = 0.85 * massKg * aspectFactor;
  const izz = massKg * (0.25 * L) ** 2;
  const jzz = 0.05 * massKg * L * L * aspectFactor;
  const Mx = massKg + mx;
  const My = massKg + my;
  const Mpsi = izz + jzz;

  const gammaU = 1 / ship.accelSeconds;
  const maxAheadThrustN = Mx * gammaU * uMax;
  // At throttle = -1 in calm water, terminal reverse speed is -0.25 * uMax:
  // R_calm(0.25 * uMax) = Mx * gammaU * uMax * (0.20 * 0.25 + 0.80 * 0.0625) = 0.10 * maxAheadThrustN.
  const maxAsternThrustN = 0.1 * maxAheadThrustN;

  // Clarke (1983) linear sway-yaw damping non-dimensionalized with strict passivity bounds:
  // 4 * Yv * Nr > (Yr + Nv)^2 holds strictly because Yr = 0.25 * Yv and Nv = 0.35 * Nr =>
  // (0.25 Yv + 0.35 Nr)^2 <= 2*(0.0625 Yv^2 + 0.1225 Nr^2), and we also cap off-diagonals
  // by sqrt(Yv * Nr) so the symmetric damping matrix is unconditionally positive-definite!
  const tauL = T / L;
  const yvRaw = Math.PI * tauL * tauL * (1 + 0.4 * cb * (B / T));
  const nrCore = Math.max(0.12, 0.25 + 0.039 * (B / T) - 0.56 * (B / L));
  const nrRaw = Math.PI * tauL * tauL * nrCore;
  const linearYvCoeff = clamp(yvRaw, 0.008, 0.35);
  const linearNrCoeff = clamp(nrRaw, 0.002, 0.12);
  const offDiagCap = 0.65 * Math.sqrt(linearYvCoeff * linearNrCoeff);
  const linearYrCoeff = Math.min(0.25 * linearYvCoeff, offDiagCap);
  const linearNvCoeff = Math.min(0.35 * linearNrCoeff, offDiagCap);

  const yawRateFloorDampingNmS = (0.45 * Mpsi) / ship.turnSeconds;

  // Calibrate rudder yaw gain so full 35 deg rudder at uMax produces the declared Nomoto yaw rate scale.
  const refYawDampingAtMax =
    0.5 * SEAWATER_DENSITY_KGM3 * L ** 4 * uMax * linearNrCoeff + yawRateFloorDampingNmS;
  const refNomotoYawRateAt35 = ((0.6 * uMax) / L) * 35 * DEG_TO_RAD;
  const qRefAtMax = 1.2 * uMax * uMax;
  const sin2At35 = Math.sin(70 * DEG_TO_RAD);
  const rudderMomentGainNPerMps2 = (refYawDampingAtMax * refNomotoYawRateAt35) / (qRefAtMax * sin2At35 * 0.5);

  const airHeightM = Math.max(2.0, B * profile.airHeightToBeamRatio);
  const frontalWindAreaM2 = B * airHeightM * profile.frontalWindFill;
  const lateralWindAreaM2 = L * airHeightM * profile.lateralWindFill;
  const bowWaterlineLengthM = L * clamp(1.15 - 0.85 * cb, 0.18, 0.52);

  return Object.freeze({
    shipId: ship.id,
    styleProfileId: profile.styleId,
    lengthM: L,
    beamM: B,
    draftM: T,
    maxSpeedMps: uMax,
    blockCoefficientRef: cb,
    displacementMassKg: massKg,
    surgeTotalMassKg: Mx,
    swayTotalMassKg: My,
    yawTotalInertiaKgM2: Mpsi,
    maxAheadThrustN,
    maxAsternThrustN,
    linearYvCoeff,
    linearYrCoeff,
    linearNvCoeff,
    linearNrCoeff,
    yawRateFloorDampingNmS,
    rudderMomentGainNPerMps2,
    frontalWindAreaM2,
    lateralWindAreaM2,
    windCdX: profile.windCdX,
    windCdY: profile.windCdY,
    windCenterXM: L * profile.windCenterRatioX,
    bowWaterlineLengthM,
    rudderRateDegS: clamp(120 / ship.turnSeconds, 0.7, 4),
    calibrationStatus: 'parametric_class_reference_not_sea_trial',
    seaTrialCalibrated: false,
  });
}

export type CoupledWaveMode = 'off' | 'mission_sea';
export type CoupledCurrentMode = 'off' | 'uniform' | 'geostrophic_pack';
export type CoupledWindMode = 'off' | 'uniform';
export type CoupledGuidanceMode = 'los_crab' | 'heading_pd';

export interface CoupledForcingConfig {
  waveMode: CoupledWaveMode;
  currentMode: CoupledCurrentMode;
  currentSpeedMps: number;
  currentTowardsDeg: number;
  windMode: CoupledWindMode;
  windSpeedMps: number;
  windFromDeg: number;
  guidanceMode: CoupledGuidanceMode;
}

export const DEFAULT_COUPLED_FORCING: Readonly<CoupledForcingConfig> = Object.freeze({
  waveMode: 'mission_sea',
  currentMode: 'uniform',
  currentSpeedMps: 0.6,
  currentTowardsDeg: 215,
  windMode: 'uniform',
  windSpeedMps: 10,
  windFromDeg: 45,
  guidanceMode: 'los_crab',
});

const FORCING_KEYS: readonly (keyof CoupledForcingConfig)[] = [
  'waveMode',
  'currentMode',
  'currentSpeedMps',
  'currentTowardsDeg',
  'windMode',
  'windSpeedMps',
  'windFromDeg',
  'guidanceMode',
];

export function validateCoupledForcing(value: unknown): CoupledForcingConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('외력 결합 설정: 객체 형식이 아닙니다.');
  }
  const obj = value as Record<string, unknown>;
  if (Object.keys(obj).some(k => !FORCING_KEYS.includes(k as keyof CoupledForcingConfig))) {
    throw new Error('외력 결합 설정: 지원하지 않는 필드가 있습니다.');
  }
  if (obj.waveMode !== 'off' && obj.waveMode !== 'mission_sea') {
    throw new Error('파랑 결합 모드는 off 또는 mission_sea여야 합니다.');
  }
  if (obj.currentMode !== 'off' && obj.currentMode !== 'uniform' && obj.currentMode !== 'geostrophic_pack') {
    throw new Error('해류 결합 모드는 off, uniform 또는 geostrophic_pack이어야 합니다.');
  }
  if (obj.windMode !== 'off' && obj.windMode !== 'uniform') {
    throw new Error('바람 결합 모드는 off 또는 uniform이어야 합니다.');
  }
  if (obj.guidanceMode !== 'los_crab' && obj.guidanceMode !== 'heading_pd') {
    throw new Error('자동 조타 모드는 los_crab 또는 heading_pd여야 합니다.');
  }
  const currentSpeedMps = finiteNumber(obj.currentSpeedMps, '균일 해류 속력(m/s)', 0, 5);
  const currentTowardsDeg = z0(normalizeHeading(finiteNumber(obj.currentTowardsDeg, '해류 흐르는 방향(°)', 0, 360)));
  const windSpeedMps = finiteNumber(obj.windSpeedMps, '균일 풍속(m/s)', 0, 50);
  const windFromDeg = z0(normalizeHeading(finiteNumber(obj.windFromDeg, '풍향(°; from)', 0, 360)));
  return {
    waveMode: obj.waveMode,
    currentMode: obj.currentMode,
    currentSpeedMps,
    currentTowardsDeg,
    windMode: obj.windMode,
    windSpeedMps,
    windFromDeg,
    guidanceMode: obj.guidanceMode,
  };
}

export type CurrentSourceStatus =
  | 'off'
  | 'uniform_applied'
  | 'geostrophic_applied'
  | 'geostrophic_missing'
  | 'geostrophic_outside_period'
  | 'geostrophic_unavailable';

export interface GeostrophicAlongRouteSample {
  eastMps: number;
  northMps: number;
  status: CurrentSourceStatus;
}

/**
 * Pure spatiotemporal geostrophic current sampler along the 40-waypoint baseline route.
 * Strictly honors AGENTS.md: never bridges across source_missing brackets (e.g. coastal P1)
 * and never extrapolates outside the dated validStart..validEnd UTC range.
 */
export function sampleCoupledGeostrophicCurrent(
  pack: CurrentPack | null,
  waypoints: readonly Waypoint[],
  routeId: string,
  alongRouteM: number,
  whenUtc: string,
): GeostrophicAlongRouteSample {
  if (!pack || pack.routeId !== routeId || waypoints.length !== 40 || pack.points.length !== 8) {
    return { eastMps: 0, northMps: 0, status: 'geostrophic_unavailable' };
  }
  const cumWaypoints = [0];
  for (let i = 1; i < waypoints.length; i++) {
    cumWaypoints.push(cumWaypoints[i - 1]! + geodesicInverse(waypoints[i - 1]!, waypoints[i]!).distanceM);
  }
  for (const p of pack.points) {
    if (
      p.index < 0 ||
      p.index >= waypoints.length ||
      p.requested.lat !== waypoints[p.index]!.lat ||
      p.requested.lon !== waypoints[p.index]!.lon
    ) {
      return { eastMps: 0, northMps: 0, status: 'geostrophic_unavailable' };
    }
  }
  const totalDistM = cumWaypoints[cumWaypoints.length - 1]!;
  const sClamped = clamp(alongRouteM, 0, totalDistM);
  let hiIdx = pack.points.findIndex(p => cumWaypoints[p.index]! >= sClamped);
  if (hiIdx < 0) hiIdx = pack.points.length - 1;
  const loIdx = hiIdx > 0 && cumWaypoints[pack.points[hiIdx]!.index]! > sClamped ? hiIdx - 1 : hiIdx;
  const ptA = pack.points[loIdx]!;
  const ptB = pack.points[hiIdx]!;
  const distA = cumWaypoints[ptA.index]!;
  const distB = cumWaypoints[ptB.index]!;
  const cA = sampleCurrent(ptA, whenUtc);
  const cB = sampleCurrent(ptB, whenUtc);
  if (
    cA.status === 'ok' &&
    cB.status === 'ok' &&
    cA.eastMps !== null &&
    cA.northMps !== null &&
    cB.eastMps !== null &&
    cB.northMps !== null
  ) {
    const span = distB - distA;
    const frac = span <= 0 ? 0 : (sClamped - distA) / span;
    return {
      eastMps: z0(cA.eastMps + (cB.eastMps - cA.eastMps) * frac),
      northMps: z0(cA.northMps + (cB.northMps - cA.northMps) * frac),
      status: 'geostrophic_applied',
    };
  }
  if (cA.status === 'outside_period' || cB.status === 'outside_period') {
    return { eastMps: 0, northMps: 0, status: 'geostrophic_outside_period' };
  }
  return { eastMps: 0, northMps: 0, status: 'geostrophic_missing' };
}

export interface ActiveEnvironmentSample {
  currentNorthMps: number;
  currentEastMps: number;
  currentStatus: CurrentSourceStatus;
  windSpeedMps: number;
  windFromDeg: number;
  windApplied: boolean;
  waveHsM: number;
  wavePeriodS: number;
  waveFromDeg: number;
  waveApplied: boolean;
}

export interface CoupledDynamicBodyState {
  uMps: number;
  vMps: number;
  yawRateRadS: number;
  headingRad: number;
}

export interface CoupledLoadsBreakdown {
  propellerThrustN: number;
  calmResistanceXN: number;
  hullDampingYN: number;
  hullDampingMomentNm: number;
  rudderForceXN: number;
  rudderForceYN: number;
  rudderMomentNm: number;
  windForceXN: number;
  windForceYN: number;
  windMomentNm: number;
  waveAddedResistanceN: number;
  waveForceXN: number;
  waveDriftForceYN: number;
  waveDriftMomentNm: number;
  totalExternalXN: number;
  totalExternalYN: number;
  totalExternalMomentNm: number;
  passiveHullDissipationPowerW: number;
  propulsivePowerW: number;
}

function towardsNed(speedMps: number, towardsDeg: number): { northMps: number; eastMps: number } {
  if (speedMps === 0) return { northMps: 0, eastMps: 0 };
  const a = ((towardsDeg % 360) + 360) % 360;
  if (a === 0) return { northMps: z0(speedMps), eastMps: 0 };
  if (a === 90) return { northMps: 0, eastMps: z0(speedMps) };
  if (a === 180) return { northMps: z0(-speedMps), eastMps: 0 };
  if (a === 270) return { northMps: 0, eastMps: z0(-speedMps) };
  const rad = a * DEG_TO_RAD;
  return { northMps: z0(speedMps * Math.cos(rad)), eastMps: z0(speedMps * Math.sin(rad)) };
}

/**
 * Pure force/moment evaluator for 3-DOF body state (u, v, r, psi) and environment sample.
 * Guaranteed passive hull dissipation (X_hull*u + Y_hull*v + N_hull*r <= 0) for all states.
 */
export function evaluateCoupledLoads(
  body: CoupledDynamicBodyState,
  throttle: number,
  rudderDeg: number,
  params: CoupledShipParameters,
  env: ActiveEnvironmentSample,
): CoupledLoadsBreakdown {
  const { uMps: u, vMps: v, yawRateRadS: r, headingRad: psi } = body;
  const L = params.lengthM;
  const B = params.beamM;
  const T = params.draftM;
  const uMax = params.maxSpeedMps;
  const gammaU = params.maxAheadThrustN / (params.surgeTotalMassKg * uMax);

  // 1. Propulsion (telegraph handle matched to linear+quadratic calm resistance so u_calm(tau) === tau * uMax)
  const propellerThrustN = z0(
    throttle >= 0
      ? params.maxAheadThrustN * (0.2 * throttle + 0.8 * throttle * throttle)
      : params.maxAsternThrustN * (0.5 * throttle + 0.5 * throttle * Math.abs(throttle)),
  );
  const calmResistanceXN = z0(
    -params.surgeTotalMassKg * gammaU * (0.2 * u + (0.8 * u * Math.abs(u)) / uMax),
  );

  // 2. Passive linear Clarke damping + quadratic cross-flow drag
  const stw = Math.hypot(u, v);
  const halfRhoU = 0.5 * SEAWATER_DENSITY_KGM3 * stw;
  const yLin = -halfRhoU * L * L * params.linearYvCoeff * v - halfRhoU * L ** 3 * params.linearYrCoeff * r;
  const nLin =
    -halfRhoU * L ** 3 * params.linearNvCoeff * v -
    halfRhoU * L ** 4 * params.linearNrCoeff * r -
    params.yawRateFloorDampingNmS * r;

  const uCf = Math.hypot(v, 0.25 * L * r);
  const cdCf = 1.1;
  const yCf = -0.5 * SEAWATER_DENSITY_KGM3 * L * T * cdCf * v * uCf;
  const nCf = -(1 / 32) * SEAWATER_DENSITY_KGM3 * L ** 4 * T * cdCf * r * Math.abs(r);

  const hullDampingYN = z0(yLin + yCf);
  const hullDampingMomentNm = z0(nLin + nCf);

  // 3. Rudder + ahead propeller slipstream
  const deltaRad = rudderDeg * DEG_TO_RAD;
  const sinD = Math.sin(deltaRad);
  const cosD = Math.cos(deltaRad);
  const qRudder = u * Math.abs(u) + 0.2 * Math.max(0, throttle) * uMax * uMax;
  const rudderMomentNm = z0(params.rudderMomentGainNPerMps2 * qRudder * sinD * cosD);
  const rudderForceYN = z0(-rudderMomentNm / (0.5 * L));
  const rudderForceXN = z0(-0.35 * Math.abs(rudderForceYN) * Math.abs(sinD));

  // 4. Aerodynamic wind loads (apparent wind over ground-moving hull at aerodynamic center x_CP)
  const cosPsi = Math.cos(psi);
  const sinPsi = Math.sin(psi);
  const uCur = cosPsi * env.currentNorthMps + sinPsi * env.currentEastMps;
  const vCur = -sinPsi * env.currentNorthMps + cosPsi * env.currentEastMps;
  const uGnd = u + uCur;
  const vGnd = v + vCur;

  let windForceXN = 0;
  let windForceYN = 0;
  let windMomentNm = 0;
  if (env.windApplied && env.windSpeedMps > 0) {
    const windNe = towardsNed(env.windSpeedMps, (env.windFromDeg + 180) % 360);
    const wBodyX = cosPsi * windNe.northMps + sinPsi * windNe.eastMps;
    const wBodyY = -sinPsi * windNe.northMps + cosPsi * windNe.eastMps;
    const uAir = wBodyX - uGnd;
    const vAir = wBodyY - vGnd - params.windCenterXM * r;
    windForceXN = z0(0.5 * STANDARD_AIR_DENSITY_KGM3 * params.frontalWindAreaM2 * params.windCdX * uAir * Math.abs(uAir));
    windForceYN = z0(0.5 * STANDARD_AIR_DENSITY_KGM3 * params.lateralWindAreaM2 * params.windCdY * vAir * Math.abs(vAir));
    windMomentNm = z0(params.windCenterXM * windForceYN);
  }

  // 5. Wave added resistance (ISO 15016:2015 STAWAVE-1 bow reflection + hull-tuning radiation) & lateral drift
  let waveAddedResistanceN = 0;
  let waveForceXN = 0;
  let waveDriftForceYN = 0;
  let waveDriftMomentNm = 0;
  if (env.waveApplied && env.waveHsM > 0 && env.wavePeriodS > 0) {
    const hs = env.waveHsM;
    const g = STANDARD_GRAVITY_MPS2;
    const wavelengthM = (g * env.wavePeriodS * env.wavePeriodS) / (2 * Math.PI);
    const xi = wavelengthM / L;
    const waveNe = towardsNed(1, (env.waveFromDeg + 180) % 360);
    const eWx = cosPsi * waveNe.northMps + sinPsi * waveNe.eastMps;
    const eWy = -sinPsi * waveNe.northMps + cosPsi * waveNe.eastMps;

    const rReflBase = (1 / 16) * SEAWATER_DENSITY_KGM3 * g * hs * hs * B * Math.sqrt(B / params.bowWaterlineLengthM);
    const tRefl = 1 / (1 + (xi / 2.2) ** 2);
    const fnAhead = Math.max(0, u) / Math.sqrt(g * L);
    const logXi = Math.log(Math.max(xi, 0.05));
    const tMot = 1.35 * Math.exp(-(logXi * logXi) / (2 * 0.55 * 0.55)) * fnAhead;

    // Head/bow encounter incidence: -eWx in (0, 1] when waves come from ahead of beam.
    const bowIncidence = Math.max(0, -eWx);
    const speedGate = u > 0 ? u / Math.hypot(u, 0.25) : 0;
    if (bowIncidence > 0) {
      waveAddedResistanceN = z0(
        rReflBase *
          Math.pow(bowIncidence, 1.5) *
          (0.45 * tRefl + (0.55 + 1.5 * fnAhead) * tRefl * speedGate + tMot),
      );
      waveForceXN = z0(-waveAddedResistanceN);
    }
    waveDriftForceYN = z0((1 / 16) * SEAWATER_DENSITY_KGM3 * g * hs * hs * L * 0.18 * tRefl * eWy);
    waveDriftMomentNm = z0(0.03 * L * eWx * waveDriftForceYN);
  }

  const totalExternalXN = z0(propellerThrustN + calmResistanceXN + rudderForceXN + windForceXN + waveForceXN);
  const totalExternalYN = z0(hullDampingYN + rudderForceYN + windForceYN + waveDriftForceYN);
  const totalExternalMomentNm = z0(hullDampingMomentNm + rudderMomentNm + windMomentNm + waveDriftMomentNm);
  const passiveHullDissipationPowerW = z0(calmResistanceXN * u + hullDampingYN * v + hullDampingMomentNm * r);
  const propulsivePowerW = z0(propellerThrustN * u);

  return {
    propellerThrustN,
    calmResistanceXN,
    hullDampingYN,
    hullDampingMomentNm,
    rudderForceXN,
    rudderForceYN,
    rudderMomentNm,
    windForceXN,
    windForceYN,
    windMomentNm,
    waveAddedResistanceN,
    waveForceXN,
    waveDriftForceYN,
    waveDriftMomentNm,
    totalExternalXN,
    totalExternalYN,
    totalExternalMomentNm,
    passiveHullDissipationPowerW,
    propulsivePowerW,
  };
}

export interface CoupledTelemetry {
  engineVersion: typeof COUPLED_ENGINE_VERSION;
  elapsedS: number;
  uMps: number;
  vMps: number;
  stwMps: number;
  stwKn: number;
  sogMps: number;
  sogKn: number;
  headingDeg: number;
  cogDeg: number | null;
  leewayDeg: number;
  crabAngleDeg: number;
  crossTrackErrorM: number;
  alongRouteDistanceM: number;
  groundDistanceM: number;
  currentNorthMps: number;
  currentEastMps: number;
  currentStatus: CurrentSourceStatus;
  windSpeedMps: number;
  windFromDeg: number;
  windApplied: boolean;
  waveHsM: number;
  wavePeriodS: number;
  waveFromDeg: number;
  waveApplied: boolean;
  propellerThrustN: number;
  waveAddedResistanceN: number;
  windForceXN: number;
  windForceYN: number;
  windMomentNm: number;
  cumulativePropulsiveEnergyMj: number;
}

export interface CoupledSimulationRecord {
  schemaVersion: typeof COUPLED_RECORD_SCHEMA;
  engineVersion: typeof COUPLED_ENGINE_VERSION;
  fixedStepS: 0.05;
  seed: 0;
  ship: ShipSpec;
  mission: Mission;
  waypoints: Waypoint[];
  forcing: CoupledForcingConfig;
  currentPackSha256: string | null;
  commands: ControlCommand[];
  cursor: { tick: number; remainderS: number };
}

interface LegGeometry {
  from: Waypoint;
  to: Waypoint;
  startDistM: number;
  lengthM: number;
  initialBearingDeg: number;
}

interface PreparedStation {
  distM: number;
  point: CurrentPack['points'][number];
}

export class CoupledVoyageEngine {
  readonly ship: ShipSpec;
  readonly mission: Mission;
  readonly waypoints: readonly Waypoint[];
  readonly params: CoupledShipParameters;
  readonly forcing: CoupledForcingConfig;
  readonly currentPackSha256: string | null;

  private readonly departureMillis: number;
  private readonly legs: readonly LegGeometry[];
  private readonly totalRouteDistanceM: number;
  private readonly stations: readonly PreparedStation[] | null;
  private commands: ControlCommand[] = [{ tick: 0, controls: { ...DEFAULT_CONTROLS } }];
  private commandIndex = 0;
  private tick = 0;
  private remainderS = 0;
  private recordedEndS = 0;

  private s!: SimulationState;
  private uMps = 0;
  private vMps = 0;
  private groundDistanceM = 0;
  private cumulativePropulsiveEnergyJ = 0;
  private lastTelemetry!: CoupledTelemetry;

  constructor(
    ship: ShipSpec,
    mission: Mission,
    waypoints: Waypoint[],
    forcing: CoupledForcingConfig = DEFAULT_COUPLED_FORCING,
    currentPack: CurrentPack | null = null,
  ) {
    this.ship = Object.freeze(validateShip(ship));
    this.mission = Object.freeze(validateMission(mission));
    if (this.ship.id !== this.mission.shipId) {
      throw new Error('임무의 선박 ID가 선택한 선박과 다릅니다.');
    }
    if (this.mission.draftM > this.ship.beamM) {
      throw new Error('흘수 시나리오가 선폭보다 클 수 없습니다.');
    }
    const checkedWaypoints = validateWaypoints(waypoints).map(point => Object.freeze({ ...point }));
    this.waypoints = Object.freeze(checkedWaypoints);
    this.params = deriveCoupledShipParameters(this.ship, this.mission.draftM);
    this.forcing = Object.freeze(validateCoupledForcing(forcing));
    this.departureMillis = Date.parse(this.mission.departureUtc);

    const legs: LegGeometry[] = [];
    let cumM = 0;
    for (let i = 1; i < this.waypoints.length; i++) {
      const from = this.waypoints[i - 1]!;
      const to = this.waypoints[i]!;
      const inv = geodesicInverse(from, to);
      legs.push({
        from,
        to,
        startDistM: cumM,
        lengthM: inv.distanceM,
        initialBearingDeg: inv.initialBearingDeg,
      });
      cumM += inv.distanceM;
    }
    this.legs = legs;
    this.totalRouteDistanceM = cumM;

    if (currentPack && currentPack.routeId === this.mission.routeId && this.waypoints.length === 40 && currentPack.points.length === 8) {
      const cumWaypoints = [0];
      for (const leg of legs) cumWaypoints.push(leg.startDistM + leg.lengthM);
      const valid = currentPack.points.every(
        p =>
          p.index >= 0 &&
          p.index < this.waypoints.length &&
          p.requested.lat === this.waypoints[p.index]!.lat &&
          p.requested.lon === this.waypoints[p.index]!.lon,
      );
      if (valid) {
        this.stations = currentPack.points.map(p => ({
          distM: cumWaypoints[p.index]!,
          point: p,
        }));
        this.currentPackSha256 = currentPack.sha256;
      } else {
        this.stations = null;
        this.currentPackSha256 = null;
      }
    } else {
      this.stations = null;
      this.currentPackSha256 = null;
    }

    this.reset();
  }

  get state(): SimulationState {
    return Object.freeze({ ...this.s, controls: Object.freeze({ ...this.s.controls }) });
  }

  get telemetry(): CoupledTelemetry {
    return Object.freeze({ ...this.lastTelemetry });
  }

  get elapsedUtc(): string {
    return new Date(this.departureMillis + this.s.elapsedS * 1000).toISOString();
  }

  get clockElapsedS(): number {
    return this.tick * FIXED_STEP_S + this.remainderS;
  }

  get durationS(): number {
    return this.recordedEndS;
  }

  private sampleEnvironment(alongRouteM: number, elapsedS: number): ActiveEnvironmentSample {
    let currentNorthMps = 0;
    let currentEastMps = 0;
    let currentStatus: CurrentSourceStatus = 'off';

    if (this.forcing.currentMode === 'uniform') {
      const ne = towardsNed(this.forcing.currentSpeedMps, this.forcing.currentTowardsDeg);
      currentNorthMps = ne.northMps;
      currentEastMps = ne.eastMps;
      currentStatus = 'uniform_applied';
    } else if (this.forcing.currentMode === 'geostrophic_pack') {
      if (!this.stations) {
        currentStatus = 'geostrophic_unavailable';
      } else {
        const whenUtc = new Date(this.departureMillis + elapsedS * 1000).toISOString();
        const sClamped = clamp(alongRouteM, 0, this.totalRouteDistanceM);
        let hiIdx = this.stations.findIndex(st => st.distM >= sClamped);
        if (hiIdx < 0) hiIdx = this.stations.length - 1;
        const loIdx = hiIdx > 0 && this.stations[hiIdx]!.distM > sClamped ? hiIdx - 1 : hiIdx;
        const stA = this.stations[loIdx]!;
        const stB = this.stations[hiIdx]!;
        const cA = sampleCurrent(stA.point, whenUtc);
        const cB = sampleCurrent(stB.point, whenUtc);
        if (cA.status === 'ok' && cB.status === 'ok' && cA.eastMps !== null && cA.northMps !== null && cB.eastMps !== null && cB.northMps !== null) {
          const span = stB.distM - stA.distM;
          const frac = span <= 0 ? 0 : (sClamped - stA.distM) / span;
          currentEastMps = z0(cA.eastMps + (cB.eastMps - cA.eastMps) * frac);
          currentNorthMps = z0(cA.northMps + (cB.northMps - cA.northMps) * frac);
          currentStatus = 'geostrophic_applied';
        } else if (cA.status === 'outside_period' || cB.status === 'outside_period') {
          currentStatus = 'geostrophic_outside_period';
        } else {
          // Strict AGENTS.md governance: never bridge or extrapolate across source_missing ocean cells.
          currentStatus = 'geostrophic_missing';
        }
      }
    }

    const windApplied = this.forcing.windMode === 'uniform';
    const waveApplied = this.forcing.waveMode === 'mission_sea';
    return {
      currentNorthMps,
      currentEastMps,
      currentStatus,
      windSpeedMps: windApplied ? this.forcing.windSpeedMps : 0,
      windFromDeg: windApplied ? this.forcing.windFromDeg : 0,
      windApplied,
      waveHsM: waveApplied ? this.mission.sea.hsM : 0,
      wavePeriodS: this.mission.sea.periodS,
      waveFromDeg: this.mission.sea.fromDeg,
      waveApplied,
    };
  }

  private measureCrossTrack(): { crossTrackErrorM: number; alongRouteM: number; pathAzimuthDeg: number; targetBearingDeg: number; targetDistanceM: number } {
    const legIdx = clamp(this.s.routeIndex - 1, 0, this.legs.length - 1);
    const leg = this.legs[legIdx]!;
    const target = geodesicInverse(this.s, leg.to);
    const fromPrev = geodesicInverse(leg.from, this.s);
    const relFromPrevRad = angleDifference(fromPrev.initialBearingDeg, leg.initialBearingDeg) * DEG_TO_RAD;
    const sAlongLeg = clamp(fromPrev.distanceM * Math.cos(relFromPrevRad), 0, leg.lengthM);
    const ref = WGS84.Direct(leg.from.lat, leg.from.lon, leg.initialBearingDeg, sAlongLeg);
    const pathAzimuthDeg = normalizeHeading(ref.azi2!);
    const off = geodesicInverse({ lat: ref.lat2!, lon: ref.lon2! }, this.s);
    const crossTrackErrorM =
      off.distanceM < 1e-6
        ? 0
        : z0(off.distanceM * Math.sin(angleDifference(off.initialBearingDeg, pathAzimuthDeg) * DEG_TO_RAD));
    return {
      crossTrackErrorM,
      alongRouteM: z0(leg.startDistM + sAlongLeg),
      pathAzimuthDeg,
      targetBearingDeg: target.initialBearingDeg,
      targetDistanceM: target.distanceM,
    };
  }

  private refreshTelemetry(): void {
    const track = this.measureCrossTrack();
    const env = this.sampleEnvironment(track.alongRouteM, this.s.elapsedS);
    const psiRad = this.s.headingDeg * DEG_TO_RAD;
    const loads = evaluateCoupledLoads(
      { uMps: this.uMps, vMps: this.vMps, yawRateRadS: this.s.yawRateRad, headingRad: psiRad },
      this.s.controls.throttle,
      this.s.rudderDeg,
      this.params,
      env,
    );
    const cosPsi = Math.cos(psiRad);
    const sinPsi = Math.sin(psiRad);
    const vnWater = this.uMps * cosPsi - this.vMps * sinPsi;
    const veWater = this.uMps * sinPsi + this.vMps * cosPsi;
    const vnGnd = vnWater + env.currentNorthMps;
    const veGnd = veWater + env.currentEastMps;
    const stwMps = z0(Math.hypot(this.uMps, this.vMps));
    const sogMps = z0(Math.hypot(vnGnd, veGnd));
    const cogDeg = sogMps <= 1e-9 ? null : z0(normalizeHeading((Math.atan2(veGnd, vnGnd) * 180) / Math.PI));
    const leewayDeg = stwMps <= 1e-6 ? 0 : z0((Math.atan2(this.vMps, Math.abs(this.uMps)) * 180) / Math.PI);
    const crabAngleDeg = cogDeg === null ? 0 : z0(angleDifference(cogDeg, this.s.headingDeg));

    this.lastTelemetry = {
      engineVersion: COUPLED_ENGINE_VERSION,
      elapsedS: this.s.elapsedS,
      uMps: z0(this.uMps),
      vMps: z0(this.vMps),
      stwMps,
      stwKn: z0(stwMps / KNOT_MPS),
      sogMps,
      sogKn: z0(sogMps / KNOT_MPS),
      headingDeg: z0(this.s.headingDeg),
      cogDeg,
      leewayDeg,
      crabAngleDeg,
      crossTrackErrorM: track.crossTrackErrorM,
      alongRouteDistanceM: track.alongRouteM,
      groundDistanceM: z0(this.groundDistanceM),
      currentNorthMps: env.currentNorthMps,
      currentEastMps: env.currentEastMps,
      currentStatus: env.currentStatus,
      windSpeedMps: env.windSpeedMps,
      windFromDeg: env.windFromDeg,
      windApplied: env.windApplied,
      waveHsM: env.waveHsM,
      wavePeriodS: env.wavePeriodS,
      waveFromDeg: env.waveFromDeg,
      waveApplied: env.waveApplied,
      propellerThrustN: loads.propellerThrustN,
      waveAddedResistanceN: loads.waveAddedResistanceN,
      windForceXN: loads.windForceXN,
      windForceYN: loads.windForceYN,
      windMomentNm: loads.windMomentNm,
      cumulativePropulsiveEnergyMj: z0(this.cumulativePropulsiveEnergyJ * 1e-6),
    };
  }

  private initialState(): SimulationState {
    const start = this.waypoints[0]!;
    return {
      elapsedS: 0,
      lat: start.lat,
      lon: start.lon,
      headingDeg: geodesicInverse(start, this.waypoints[1]!).initialBearingDeg,
      speedMps: 0,
      yawRateRad: 0,
      rudderDeg: 0,
      distanceM: 0,
      routeIndex: 1,
      complete: false,
      controls: { ...DEFAULT_CONTROLS },
    };
  }

  control(patch: Partial<Controls>): SimulationState {
    const checked = validateControls(patch, true);
    const controls = { ...this.s.controls, ...checked };
    if (
      Object.keys(checked).length === 0 ||
      (controls.throttle === this.s.controls.throttle &&
        controls.rudderDeg === this.s.controls.rudderDeg &&
        controls.autopilot === this.s.controls.autopilot)
    ) {
      return this.state;
    }
    const retained = this.commands.filter(command => command.tick < this.tick);
    if (retained.length >= MAX_COMMANDS) {
      throw new Error('조작 기록의 최대 개수를 초과했습니다. 새 임무를 시작하세요.');
    }
    this.commands = [...retained, { tick: this.tick, controls: { ...controls } }];
    this.commandIndex = this.commands.length - 1;
    this.s.controls = controls;
    this.recordedEndS = this.clockElapsedS;
    this.refreshTelemetry();
    return this.state;
  }

  advance(realDeltaS: number, timeScale = 1): SimulationState {
    finiteNumber(realDeltaS, '프레임 시간(s)', 0, 60);
    finiteNumber(timeScale, '시간 배속', 0, 240);
    const simulatedDeltaS = realDeltaS * timeScale;
    if (simulatedDeltaS === 0) return this.state;
    const requested = this.clockElapsedS + simulatedDeltaS;
    if (requested > MAX_TICKS * FIXED_STEP_S) {
      throw new Error('시연 기록은 최대 14일의 시뮬레이션 시간을 지원합니다.');
    }
    const accumulatedS = this.remainderS + simulatedDeltaS;
    const addedTicks = tickAt(accumulatedS, this.tick + accumulatedS / FIXED_STEP_S);
    const targetTick = this.tick + addedTicks;
    this.remainderS = Math.max(0, accumulatedS - addedTicks * FIXED_STEP_S);
    while (this.tick < targetTick) this.step();
    this.recordedEndS = Math.max(this.recordedEndS, this.clockElapsedS);
    this.refreshTelemetry();
    return this.state;
  }

  reset(): SimulationState {
    this.commands = [{ tick: 0, controls: { ...DEFAULT_CONTROLS } }];
    this.recordedEndS = 0;
    this.resetClock();
    return this.state;
  }

  private resetClock(): void {
    this.tick = 0;
    this.remainderS = 0;
    this.commandIndex = 0;
    this.uMps = 0;
    this.vMps = 0;
    this.groundDistanceM = 0;
    this.cumulativePropulsiveEnergyJ = 0;
    this.s = this.initialState();
    this.applyCommands();
    this.refreshTelemetry();
  }

  private applyCommands(): void {
    while (
      this.commandIndex + 1 < this.commands.length &&
      this.commands[this.commandIndex + 1]!.tick <= this.tick
    ) {
      this.commandIndex++;
    }
    this.s.controls = { ...this.commands[this.commandIndex]!.controls };
  }

  seek(elapsedS: number): SimulationState {
    finiteNumber(elapsedS, '재생 시각(s)', 0, this.recordedEndS);
    const targetTick = tickAt(elapsedS);
    if (targetTick < this.tick) this.resetClock();
    while (this.tick < targetTick) this.step();
    this.remainderS = Math.max(0, elapsedS - targetTick * FIXED_STEP_S);
    this.refreshTelemetry();
    return this.state;
  }

  exportRecord(): CoupledSimulationRecord {
    return {
      schemaVersion: COUPLED_RECORD_SCHEMA,
      engineVersion: COUPLED_ENGINE_VERSION,
      fixedStepS: FIXED_STEP_S,
      seed: 0,
      ship: { ...this.ship },
      mission: { ...this.mission, sea: { ...this.mission.sea } },
      waypoints: this.waypoints.map(p => ({ ...p })),
      forcing: { ...this.forcing },
      currentPackSha256: this.currentPackSha256,
      commands: this.commands
        .filter(c => c.tick <= this.tick)
        .map(c => ({ tick: c.tick, controls: { ...c.controls } })),
      cursor: { tick: this.tick, remainderS: this.remainderS },
    };
  }

  static replay(
    value: unknown,
    options: { atStart?: boolean; currentPack?: CurrentPack | null } = {},
  ): CoupledVoyageEngine {
    const record = validateCoupledRecord(value);
    if (record.forcing.currentMode === 'geostrophic_pack' && record.currentPackSha256 !== null) {
      if (!options.currentPack || options.currentPack.sha256 !== record.currentPackSha256) {
        throw new Error('지형류 결합 기록을 재생하려면 동일한 SHA-256의 지형류 보관 자료가 필요합니다.');
      }
    }
    const engine = new CoupledVoyageEngine(
      record.ship,
      record.mission,
      record.waypoints,
      record.forcing,
      options.currentPack ?? null,
    );
    engine.commands = record.commands;
    engine.recordedEndS = record.cursor.tick * FIXED_STEP_S + record.cursor.remainderS;
    engine.resetClock();
    if (!options.atStart) {
      while (engine.tick < record.cursor.tick) engine.step();
      engine.remainderS = record.cursor.remainderS;
      engine.refreshTelemetry();
    }
    return engine;
  }

  private updateRoute(): void {
    if (this.s.complete) return;
    const finalIndex = this.waypoints.length - 1;
    while (true) {
      const captureM =
        this.s.routeIndex === finalIndex
          ? Math.max(5, this.ship.lengthM * 0.03)
          : Math.max(12, this.ship.lengthM * 0.15);
      const remaining = geodesicInverse(this.s, this.waypoints[this.s.routeIndex]!).distanceM;
      let passedIntermediatePlane = false;
      if (remaining > captureM && this.s.routeIndex < finalIndex) {
        const leg = this.legs[this.s.routeIndex - 1]!;
        const fromPrev = geodesicInverse(leg.from, this.s);
        const relRad = angleDifference(fromPrev.initialBearingDeg, leg.initialBearingDeg) * DEG_TO_RAD;
        const sAlong = fromPrev.distanceM * Math.cos(relRad);
        const crossApproxM = Math.abs(fromPrev.distanceM * Math.sin(relRad));
        if (sAlong >= leg.lengthM - captureM && crossApproxM <= Math.max(4 * this.ship.lengthM, 500)) {
          passedIntermediatePlane = true;
        }
      }
      if (remaining > captureM && !passedIntermediatePlane) return;
      if (this.s.routeIndex === finalIndex) {
        this.s.complete = true;
        return;
      }
      this.s.routeIndex++;
    }
  }

  private step(): void {
    this.applyCommands();
    this.updateRoute();
    const s = this.s;
    let throttle = s.controls.throttle;
    let rudderDemand = s.controls.rudderDeg;

    const track = this.measureCrossTrack();
    const stepTimeS = this.tick * FIXED_STEP_S;
    const env = this.sampleEnvironment(track.alongRouteM, stepTimeS);

    if (s.controls.autopilot && throttle >= 0) {
      if (s.complete) {
        throttle = 0;
        rudderDemand = 0;
      } else {
        let desiredHeadingDeg: number;
        if (this.forcing.guidanceMode === 'los_crab') {
          const lookaheadM = Math.max(4 * this.ship.lengthM, 250);
          // Blend smoothly from LOS track guidance to direct target bearing near waypoint capture.
          const losAngleDeg = -(Math.atan2(track.crossTrackErrorM, lookaheadM) * 180) / Math.PI;
          const losCogDeg = normalizeHeading(track.pathAzimuthDeg + losAngleDeg);
          const nearWeight = clamp(1 - track.targetDistanceM / lookaheadM, 0, 1);
          const blendDiff = angleDifference(track.targetBearingDeg, losCogDeg);
          const desiredCogDeg = normalizeHeading(losCogDeg + nearWeight * blendDiff);

          const psiRad0 = s.headingDeg * DEG_TO_RAD;
          const cos0 = Math.cos(psiRad0);
          const sin0 = Math.sin(psiRad0);
          const vnGnd0 = this.uMps * cos0 - this.vMps * sin0 + env.currentNorthMps;
          const veGnd0 = this.uMps * sin0 + this.vMps * cos0 + env.currentEastMps;
          const sog0 = Math.hypot(vnGnd0, veGnd0);
          const crabBlend = clamp((this.uMps - 0.5) / 1.5, 0, 1);
          let crabDeg = 0;
          if (crabBlend > 0 && sog0 > 0.5) {
            const actualCogDeg = normalizeHeading((Math.atan2(veGnd0, vnGnd0) * 180) / Math.PI);
            crabDeg = clamp(angleDifference(actualCogDeg, s.headingDeg), -35, 35);
          }
          desiredHeadingDeg = normalizeHeading(desiredCogDeg - crabBlend * crabDeg);
        } else {
          desiredHeadingDeg = track.targetBearingDeg;
        }

        const errorDeg = angleDifference(desiredHeadingDeg, s.headingDeg);
        rudderDemand = clamp(
          errorDeg * 1.35 - (s.yawRateRad / DEG_TO_RAD) * this.ship.turnSeconds * 1.8,
          -35,
          35,
        );
        if (throttle > 0) {
          throttle *= clamp(1 - Math.abs(errorDeg) / 180, 0.2, 1);
          if (s.routeIndex === this.waypoints.length - 1) {
            const captureM = Math.max(5, this.ship.lengthM * 0.03);
            const speedBudget = Math.max(
              0.02,
              (track.targetDistanceM - captureM) / (this.ship.accelSeconds * 0.55 * 1.5),
            );
            throttle = Math.min(throttle, speedBudget / this.params.maxSpeedMps);
          }
        }
      }
    }

    // Rate-limit rudder actuator over FIXED_STEP_S
    const maxSlew = this.params.rudderRateDegS * FIXED_STEP_S;
    const prevRudder = s.rudderDeg;
    s.rudderDeg = z0(prevRudder + clamp(rudderDemand - prevRudder, -maxSlew, maxSlew));
    const midRudder = 0.5 * (prevRudder + s.rudderDeg);

    // 4th-order Runge-Kutta integration on (u, v, r, psi, nWater, eWater, propWork)
    const h = FIXED_STEP_S;
    const mRigid = this.params.displacementMassKg;
    const Mx = this.params.surgeTotalMassKg;
    const My = this.params.swayTotalMassKg;
    const Mpsi = this.params.yawTotalInertiaKgM2;

    type RkVec = [number, number, number, number, number, number, number];
    const rhs = (y: RkVec, rudderAtSubstep: number): RkVec => {
      const [u, v, r, psi] = y;
      const loads = evaluateCoupledLoads(
        { uMps: u, vMps: v, yawRateRadS: r, headingRad: psi },
        throttle,
        rudderAtSubstep,
        this.params,
        env,
      );
      // Skew-symmetric rigid Coriolis (+m*v*r in surge, -m*u*r in sway) conserves energy identically.
      const du = (loads.totalExternalXN + mRigid * v * r) / Mx;
      const dv = (loads.totalExternalYN - mRigid * u * r) / My;
      const dr = loads.totalExternalMomentNm / Mpsi;
      const dpsi = r;
      const cosPsi = Math.cos(psi);
      const sinPsi = Math.sin(psi);
      const dnWater = u * cosPsi - v * sinPsi;
      const deWater = u * sinPsi + v * cosPsi;
      const dWork = Math.max(0, loads.propulsivePowerW);
      return [du, dv, dr, dpsi, dnWater, deWater, dWork];
    };

    const y0: RkVec = [this.uMps, this.vMps, s.yawRateRad, s.headingDeg * DEG_TO_RAD, 0, 0, 0];
    const addScaled = (base: RkVec, k: RkVec, factor: number): RkVec => [
      base[0] + factor * k[0],
      base[1] + factor * k[1],
      base[2] + factor * k[2],
      base[3] + factor * k[3],
      base[4] + factor * k[4],
      base[5] + factor * k[5],
      base[6] + factor * k[6],
    ];

    const k1 = rhs(y0, prevRudder);
    const k2 = rhs(addScaled(y0, k1, 0.5 * h), midRudder);
    const k3 = rhs(addScaled(y0, k2, 0.5 * h), midRudder);
    const k4 = rhs(addScaled(y0, k3, h), s.rudderDeg);

    const nextU = z0(y0[0] + (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]));
    const nextV = z0(y0[1] + (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]));
    const nextR = z0(y0[2] + (h / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]));
    const nextPsiRad = y0[3] + (h / 6) * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]);
    const dNorthWaterM = (h / 6) * (k1[4] + 2 * k2[4] + 2 * k3[4] + k4[4]);
    const dEastWaterM = (h / 6) * (k1[5] + 2 * k2[5] + 2 * k3[5] + k4[5]);
    const dWorkJ = (h / 6) * (k1[6] + 2 * k2[6] + 2 * k3[6] + k4[6]);

    // Total displacement over ground includes Galilean ocean-current advection
    const dNorthGroundM = dNorthWaterM + env.currentNorthMps * h;
    const dEastGroundM = dEastWaterM + env.currentEastMps * h;
    const stepWaterDistM = Math.hypot(dNorthWaterM, dEastWaterM);
    const stepGroundDistM = Math.hypot(dNorthGroundM, dEastGroundM);

    if (stepGroundDistM > 0) {
      const groundAzimuthDeg = normalizeHeading((Math.atan2(dEastGroundM, dNorthGroundM) * 180) / Math.PI);
      const nextPos = geodesicDirect(s, groundAzimuthDeg, stepGroundDistM);
      s.lat = nextPos.lat;
      s.lon = nextPos.lon;
    }

    this.uMps = nextU;
    this.vMps = nextV;
    s.speedMps = nextU;
    s.yawRateRad = nextR;
    s.headingDeg = z0(normalizeHeading((nextPsiRad * 180) / Math.PI));
    s.distanceM += stepWaterDistM;
    this.groundDistanceM += stepGroundDistM;
    this.cumulativePropulsiveEnergyJ += dWorkJ;

    this.tick++;
    s.elapsedS = this.tick * FIXED_STEP_S;
    this.updateRoute();
    this.applyCommands();
  }
}

export function validateCoupledRecord(value: unknown): CoupledSimulationRecord {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  ) {
    throw new Error('결합 저장 기록: 객체 형식이 아닙니다.');
  }
  const allowedKeys = [
    'schemaVersion',
    'engineVersion',
    'fixedStepS',
    'seed',
    'ship',
    'mission',
    'waypoints',
    'forcing',
    'currentPackSha256',
    'commands',
    'cursor',
  ];
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some(k => !allowedKeys.includes(k))) {
    throw new Error('결합 저장 기록: 지원하지 않는 필드가 있습니다.');
  }
  if (
    record.schemaVersion !== COUPLED_RECORD_SCHEMA ||
    record.engineVersion !== COUPLED_ENGINE_VERSION ||
    record.fixedStepS !== FIXED_STEP_S ||
    record.seed !== 0
  ) {
    throw new Error('지원하지 않는 결합 기록·엔진 판본, 계산 간격 또는 시드입니다.');
  }
  const currentPackSha256 = record.currentPackSha256;
  if (currentPackSha256 !== null && (typeof currentPackSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(currentPackSha256))) {
    throw new Error('결합 기록의 지형류 SHA-256 형식이 올바르지 않습니다.');
  }
  const forcing = validateCoupledForcing(record.forcing);
  const cursorObj = record.cursor as Record<string, unknown> | null;
  if (!cursorObj || typeof cursorObj !== 'object' || Array.isArray(cursorObj) || Object.keys(cursorObj).some(k => k !== 'tick' && k !== 'remainderS')) {
    throw new Error('재생 위치 형식이 올바르지 않습니다.');
  }
  const tick = finiteNumber(cursorObj.tick, '저장 tick', 0, MAX_TICKS);
  if (!Number.isSafeInteger(tick)) throw new Error('저장 tick은 정수여야 합니다.');
  const remainderS = finiteNumber(cursorObj.remainderS, '남은 계산 시간(s)', 0, FIXED_STEP_S);
  if (remainderS >= FIXED_STEP_S || (tick === MAX_TICKS && remainderS !== 0)) {
    throw new Error('남은 계산 시간이 올바르지 않습니다.');
  }
  if (!Array.isArray(record.commands) || record.commands.length < 1 || record.commands.length > MAX_COMMANDS) {
    throw new Error(`조작 기록은 1~${MAX_COMMANDS}개여야 합니다.`);
  }
  let previousTick = -1;
  const commands = record.commands.map((cmd, idx) => {
    if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd) || Object.keys(cmd).some(k => k !== 'tick' && k !== 'controls')) {
      throw new Error(`조작 기록 ${idx}: 객체 형식이 아닙니다.`);
    }
    const c = cmd as Record<string, unknown>;
    const commandTick = finiteNumber(c.tick, '조작 tick', 0, tick);
    if (!Number.isSafeInteger(commandTick) || commandTick <= previousTick || (idx === 0 && commandTick !== 0)) {
      throw new Error('조작 기록은 tick 0에서 시작하고 중복 없이 시간순이어야 합니다.');
    }
    previousTick = commandTick;
    return { tick: commandTick, controls: validateControls(c.controls) as Controls };
  });
  const ship = validateShip(record.ship);
  const mission = validateMission(record.mission);
  if (ship.id !== mission.shipId || mission.draftM > ship.beamM) {
    throw new Error('임무의 선박 또는 흘수 설정이 선박 스냅샷과 일치하지 않습니다.');
  }
  return {
    schemaVersion: COUPLED_RECORD_SCHEMA,
    engineVersion: COUPLED_ENGINE_VERSION,
    fixedStepS: FIXED_STEP_S,
    seed: 0,
    ship,
    mission,
    waypoints: validateWaypoints(record.waypoints),
    forcing,
    currentPackSha256,
    commands,
    cursor: { tick, remainderS },
  };
}

export function parseCoupledRecordJSON(json: string): CoupledSimulationRecord {
  if (
    typeof json !== 'string' ||
    json.length > MAX_RECORD_BYTES ||
    new TextEncoder().encode(json).byteLength > MAX_RECORD_BYTES
  ) {
    throw new Error('저장 기록은 UTF-8 기준 5 MiB 이하여야 합니다.');
  }
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error('유효한 JSON 저장 기록이 아닙니다.');
  }
  return validateCoupledRecord(value);
}

export interface CoupledComparisonSample {
  elapsedS: number;
  nomotoSpeedKn: number;
  coupledLosStwKn: number;
  coupledLosSogKn: number;
  coupledLosHeadingDeg: number;
  coupledLosCogDeg: number | null;
  coupledLosCrabDeg: number;
  coupledLosLeewayDeg: number;
  coupledLosXteM: number;
  coupledHeadingPdXteM: number;
  waveAddedResistanceKnForce: number;
  windForceXKnForce: number;
  windForceYKnForce: number;
}

export interface CoupledVoyageComparison {
  schemaVersion: 'poseidon-coupled-comparison/1';
  shipId: string;
  shipName: string;
  draftM: number;
  throttle: number;
  durationS: number;
  sampleIntervalS: number;
  forcing: CoupledForcingConfig;
  parameters: CoupledShipParameters;
  samples: CoupledComparisonSample[];
  summary: {
    nomotoFinalSpeedKn: number;
    nomotoDistanceNm: number;
    coupledLosFinalStwKn: number;
    coupledLosFinalSogKn: number;
    involuntarySpeedLossKn: number;
    groundSpeedDeltaVsNomotoKn: number;
    coupledLosDistanceWaterNm: number;
    coupledLosDistanceGroundNm: number;
    coupledLosFinalCrabDeg: number;
    coupledLosFinalLeewayDeg: number;
    coupledLosMaxAbsXteM: number;
    coupledLosFinalXteM: number;
    coupledHeadingPdMaxAbsXteM: number;
    coupledHeadingPdFinalXteM: number;
    xteReductionPercent: number | null;
    steadyWaveAddedResistanceKnForce: number;
    steadyWindLongitudinalKnForce: number;
    steadyWindLateralKnForce: number;
    cumulativePropulsiveEnergyMj: number;
    currentStatusAtEnd: CurrentSourceStatus;
  };
  assumptions: {
    galileanCurrentAdvectionNoDoubleDrag: true;
    clarkeLinearPlusCrossFlowPassiveHull: true;
    iso15016Stawave1ParametricBowWave: true;
    losWithCogCrabCompensation: true;
    seaTrialCalibrated: false;
  };
  limitations: string[];
}

/**
 * Deterministic 3-way comparison on identical ship, mission, route, throttle, and forcing:
 * 1. Baseline Engine v1 (nomoto-demo/1, zero environmental coupling)
 * 2. Coupled 3-DOF v2 with Heading-only PD autopilot (shows cross-track drift under wind/current)
 * 3. Coupled 3-DOF v2 with LOS + COG Crab-Compensating autopilot (holds track & quantifies speed loss)
 */
export function evaluateCoupledVoyageComparison(input: {
  ship: ShipSpec;
  mission: Mission;
  waypoints: Waypoint[];
  forcing: CoupledForcingConfig;
  currentPack?: CurrentPack | null;
  throttle?: number;
  durationS?: number;
  sampleIntervalS?: number;
}): CoupledVoyageComparison {
  const throttle = finiteNumber(input.throttle ?? 0.85, '비교 추진 명령', 0.1, 1);
  const durationS = finiteNumber(input.durationS ?? 600, '비교 시뮬레이션 시간(s)', 30, 3600);
  const sampleIntervalS = finiteNumber(input.sampleIntervalS ?? 20, '표본 간격(s)', 1, 120);
  const forcingLos: CoupledForcingConfig = { ...validateCoupledForcing(input.forcing), guidanceMode: 'los_crab' };
  const forcingPd: CoupledForcingConfig = { ...forcingLos, guidanceMode: 'heading_pd' };

  const nomoto = new Engine(input.ship, input.mission, input.waypoints);
  const coupledLos = new CoupledVoyageEngine(input.ship, input.mission, input.waypoints, forcingLos, input.currentPack ?? null);
  const coupledPd = new CoupledVoyageEngine(input.ship, input.mission, input.waypoints, forcingPd, input.currentPack ?? null);

  nomoto.control({ throttle, autopilot: true });
  coupledLos.control({ throttle, autopilot: true });
  coupledPd.control({ throttle, autopilot: true });

  const samples: CoupledComparisonSample[] = [];
  const pushSample = () => {
    const tLos = coupledLos.telemetry;
    const tPd = coupledPd.telemetry;
    samples.push({
      elapsedS: z0(nomoto.state.elapsedS),
      nomotoSpeedKn: z0(nomoto.state.speedMps / KNOT_MPS),
      coupledLosStwKn: tLos.stwKn,
      coupledLosSogKn: tLos.sogKn,
      coupledLosHeadingDeg: tLos.headingDeg,
      coupledLosCogDeg: tLos.cogDeg,
      coupledLosCrabDeg: tLos.crabAngleDeg,
      coupledLosLeewayDeg: tLos.leewayDeg,
      coupledLosXteM: tLos.crossTrackErrorM,
      coupledHeadingPdXteM: tPd.crossTrackErrorM,
      waveAddedResistanceKnForce: z0(tLos.waveAddedResistanceN * 1e-3),
      windForceXKnForce: z0(tLos.windForceXN * 1e-3),
      windForceYKnForce: z0(tLos.windForceYN * 1e-3),
    });
  };

  pushSample();
  let elapsed = 0;
  let losMaxAbsXte = 0;
  let pdMaxAbsXte = 0;
  while (elapsed < durationS - 1e-9) {
    const dt = Math.min(sampleIntervalS, durationS - elapsed);
    // Advance in <= 60 s chunks to satisfy Engine.advance contract.
    let rem = dt;
    while (rem > 1e-9) {
      const chunk = Math.min(60, rem);
      nomoto.advance(chunk);
      coupledLos.advance(chunk);
      coupledPd.advance(chunk);
      rem -= chunk;
    }
    elapsed += dt;
    losMaxAbsXte = Math.max(losMaxAbsXte, Math.abs(coupledLos.telemetry.crossTrackErrorM));
    pdMaxAbsXte = Math.max(pdMaxAbsXte, Math.abs(coupledPd.telemetry.crossTrackErrorM));
    pushSample();
  }

  const endNomoto = nomoto.state;
  const endLos = coupledLos.telemetry;
  const endPd = coupledPd.telemetry;
  const nomotoFinalKn = z0(endNomoto.speedMps / KNOT_MPS);

  const xteReductionPercent =
    Math.abs(endPd.crossTrackErrorM) > 1
      ? z0(100 * (1 - Math.abs(endLos.crossTrackErrorM) / Math.abs(endPd.crossTrackErrorM)))
      : null;

  return {
    schemaVersion: 'poseidon-coupled-comparison/1',
    shipId: coupledLos.ship.id,
    shipName: coupledLos.ship.name,
    draftM: coupledLos.mission.draftM,
    throttle,
    durationS,
    sampleIntervalS,
    forcing: forcingLos,
    parameters: coupledLos.params,
    samples,
    summary: {
      nomotoFinalSpeedKn: nomotoFinalKn,
      nomotoDistanceNm: z0(endNomoto.distanceM / 1852),
      coupledLosFinalStwKn: endLos.stwKn,
      coupledLosFinalSogKn: endLos.sogKn,
      involuntarySpeedLossKn: z0(nomotoFinalKn - endLos.stwKn),
      groundSpeedDeltaVsNomotoKn: z0(endLos.sogKn - nomotoFinalKn),
      coupledLosDistanceWaterNm: z0(coupledLos.state.distanceM / 1852),
      coupledLosDistanceGroundNm: z0(endLos.groundDistanceM / 1852),
      coupledLosFinalCrabDeg: endLos.crabAngleDeg,
      coupledLosFinalLeewayDeg: endLos.leewayDeg,
      coupledLosMaxAbsXteM: z0(losMaxAbsXte),
      coupledLosFinalXteM: endLos.crossTrackErrorM,
      coupledHeadingPdMaxAbsXteM: z0(pdMaxAbsXte),
      coupledHeadingPdFinalXteM: endPd.crossTrackErrorM,
      xteReductionPercent,
      steadyWaveAddedResistanceKnForce: z0(endLos.waveAddedResistanceN * 1e-3),
      steadyWindLongitudinalKnForce: z0(endLos.windForceXN * 1e-3),
      steadyWindLateralKnForce: z0(endLos.windForceYN * 1e-3),
      cumulativePropulsiveEnergyMj: endLos.cumulativePropulsiveEnergyMj,
      currentStatusAtEnd: endLos.currentStatus,
    },
    assumptions: {
      galileanCurrentAdvectionNoDoubleDrag: true,
      clarkeLinearPlusCrossFlowPassiveHull: true,
      iso15016Stawave1ParametricBowWave: true,
      losWithCogCrabCompensation: true,
      seaTrialCalibrated: false,
    },
    limitations: [
      '선체 유체력(Clarke 1983 선형 감쇠 + 직교류 항력), 풍압(투영면적·Blendermann 계수 참조), 파랑 부가저항(ISO 15016:2015 STAWAVE-1 선수 반사 + 파장 동조 방사 참조)은 공개 주요치수(L, B, 흘수, 최대속력)로부터 파생한 선종별 경험 매개변수이며 실선 시운전·모형시험 보정 계수가 아닙니다.',
      '해류는 상대 대수속도(u, v)에 이중 항력을 가하지 않는 갈릴레이 순수 이류(NED 지오데식 합성)로 결합됩니다. 지형류 보관 팩 연동 시 결측(source_missing) 또는 유효기간 밖 구간은 보간·외삽하지 않고 미적용으로 표시합니다.',
      '보관 기상 예보(PointForecast)에는 풍향 벡터(UGRD/VGRD 부호)가 없고 파향(DIRPW)의 from/towards 원천 규약이 미확정이므로, 바람과 파랑 외력은 사용자가 명시한 시나리오 방향만 동역학에 결합합니다.',
    ],
  };
}
