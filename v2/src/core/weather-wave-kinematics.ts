import {geodesicInverse, KNOT_MPS, angleDifference} from './geodesy';
import type {WeatherRoute, WeatherRow, WeatherStatus, WeatherStudy} from './weather-exposure';
import {deriveWeatherPassage} from './weather-passage';

export const STANDARD_GRAVITY_MPS2 = 9.80665;
export const SEAWATER_REFERENCE_DENSITY_KGM3 = 1025;
export const HULL_TUNING_RATIO_BAND = [0.5, 2.0] as const;
export const DEEP_WATER_BREAKING_STEEPNESS_LIMIT = 1 / 7;
export const IMO_GROUP_RESONANCE_RATIO_BAND = [0.85, 1.15] as const;
export const IMO_SURF_RIDING_RATIO_BAND = [0.8, 2.0] as const;
export const IMO_SURF_RIDING_FROUDE_THRESHOLD = 0.3;
export const IMO_SURF_RIDING_MIN_REL_FROM_DEG = 135;

export type WaveDispersionStatus = WeatherStatus | 'period_missing';
export type WaveEncounterSector = 'head' | 'bow_quarter' | 'stern_quarter' | 'following';

export type WaveEncounterBranch = {
  relativeAngleDeg: number;
  encounterOmegaRadS: number;
  encounterPeriodS: number | null;
  sector: WaveEncounterSector;
  projectedSpeedAlongWaveMps: number;
  groupSpeedRatio: number;
  nearGroupVelocityResonance: boolean;
  projectedFroudeNumber: number | null;
  imoSurfRidingWatch: boolean | null;
};

export type WavePointKinematics = {
  index: number;
  distanceNm: number;
  elapsedHours: number;
  whenUtc: string;
  courseDeg: number;
  shipFroudeNumber: number | null;
  dispersionStatus: WaveDispersionStatus;
  hsM: number | null;
  periodS: number | null;
  directionDeg: number | null;
  wavelengthM: number | null;
  phaseSpeedMps: number | null;
  groupSpeedMps: number | null;
  steepness: number | null;
  steepnessToBreakingLimitRatio: number | null;
  wavePowerKwPerM: number | null;
  wavelengthToShipLengthRatio: number | null;
  inHullTuningBand: boolean | null;
  encounterFromConvention: WaveEncounterBranch | null;
  encounterTowardsConvention: WaveEncounterBranch | null;
};

export type WaveRouteKinematicsSummary = {
  totalHours: number;
  validHours: number;
  coverage: number;
  meanWavePowerKwPerM: number | null;
  cumulativeWaveEnergyKwhPerM: number | null;
  maxWavePowerKwPerM: number | null;
  meanSteepness: number | null;
  maxSteepness: number | null;
  maxBreakingLimitRatio: number | null;
  hullTuningHours: number | null;
  groupResonanceHoursFrom: number | null;
  groupResonanceHoursTowards: number | null;
  imoSurfRidingWatchHoursFrom: number | null;
  imoSurfRidingWatchHoursTowards: number | null;
};

export type WaveCommonComparison = {
  commonWindowHours: number;
  validHours: number;
  coverage: number;
  baselineMeanPowerKwPerM: number | null;
  alternativeMeanPowerKwPerM: number | null;
  deltaMeanPowerKwPerM: number | null;
  baselineCumulativeEnergyKwhPerM: number | null;
  alternativeCumulativeEnergyKwhPerM: number | null;
  deltaCumulativeEnergyKwhPerM: number | null;
};

export type WeatherWaveKinematics = {
  schemaVersion: 'poseidon-weather-wave-kinematics/1';
  cycle: string;
  shipId: string;
  shipLengthM: number | null;
  speedKn: number;
  shipFroudeNumber: number | null;
  constants: {
    gravityMps2: number;
    seawaterDensityKgM3: number;
    hullTuningBand: readonly [number, number];
    breakingSteepnessLimit: number;
    imoGroupResonanceBand: readonly [number, number];
    imoSurfRidingRatioBand: readonly [number, number];
    imoSurfRidingFroudeThreshold: number;
  };
  routes: Array<{
    routeId: string;
    label: string;
    distanceNm: number;
    durationHours: number;
    points: WavePointKinematics[];
    summary: WaveRouteKinematicsSummary;
  }>;
  commonComparison: WaveCommonComparison;
  assumptions: {
    deepWaterLinearDispersion: true;
    periodUsesSourcePerpw: true;
    dualDirectionConventionExplicit: true;
    imoCirc1228PureKinematicScreenOnly: true;
    noGapBridgingOrExtrapolation: true;
    appliedToEngineDynamics: false;
  };
  limitations: string[];
};

const fail = (detail: string): never => {
  throw new Error('파랑 분산·조우 운동학 계약 오류: ' + detail);
};

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const z0 = (v: number): number => (Object.is(v, -0) ? 0 : v);

function classifySector(absRelFromDeg: number): WaveEncounterSector {
  if (absRelFromDeg <= 45) return 'head';
  if (absRelFromDeg <= 90) return 'bow_quarter';
  if (absRelFromDeg <= 135) return 'stern_quarter';
  return 'following';
}

function buildEncounterBranch(
  relativeFromDeg: number,
  omega: number,
  wavenumber: number,
  groupSpeedMps: number,
  shipSpeedMps: number,
  shipLengthM: number | null,
  wavelengthRatio: number | null,
): WaveEncounterBranch {
  const relDeg = z0(relativeFromDeg);
  const cosFrom = Math.cos((relDeg * Math.PI) / 180);
  const omegaEnc = z0(Math.abs(omega + wavenumber * shipSpeedMps * cosFrom));
  const projectedSpeedAlongWaveMps = z0(-shipSpeedMps * cosFrom);
  const groupSpeedRatio = z0(projectedSpeedAlongWaveMps / groupSpeedMps);
  const nearGroupVelocityResonance =
    groupSpeedRatio >= IMO_GROUP_RESONANCE_RATIO_BAND[0] &&
    groupSpeedRatio <= IMO_GROUP_RESONANCE_RATIO_BAND[1];
  const projectedFroudeNumber =
    shipLengthM !== null
      ? z0(projectedSpeedAlongWaveMps / Math.sqrt(STANDARD_GRAVITY_MPS2 * shipLengthM))
      : null;
  const imoSurfRidingWatch =
    shipLengthM !== null && wavelengthRatio !== null && projectedFroudeNumber !== null
      ? Math.abs(relDeg) >= IMO_SURF_RIDING_MIN_REL_FROM_DEG &&
        wavelengthRatio >= IMO_SURF_RIDING_RATIO_BAND[0] &&
        wavelengthRatio <= IMO_SURF_RIDING_RATIO_BAND[1] &&
        projectedFroudeNumber >= IMO_SURF_RIDING_FROUDE_THRESHOLD
      : null;
  return {
    relativeAngleDeg: relDeg,
    encounterOmegaRadS: omegaEnc,
    encounterPeriodS: omegaEnc > 1e-9 ? z0((2 * Math.PI) / omegaEnc) : null,
    sector: classifySector(Math.abs(relDeg)),
    projectedSpeedAlongWaveMps,
    groupSpeedRatio,
    nearGroupVelocityResonance,
    projectedFroudeNumber,
    imoSurfRidingWatch,
  };
}

export function evaluateWavePointKinematics(input: {
  index: number;
  distanceNm: number;
  elapsedHours: number;
  whenUtc: string;
  courseDeg: number;
  speedKn: number;
  hsM: number | null;
  periodS: number | null;
  directionDeg: number | null;
  hsStatus: WeatherStatus;
  shipLengthM?: number | null;
}): WavePointKinematics {
  if (!finite(input.courseDeg) || !finite(input.speedKn) || input.speedKn < 1 || input.speedKn > 100) {
    return fail('유효한 항로 방위각과 계획 속력(1~100 kn)');
  }
  const shipLengthM = input.shipLengthM ?? null;
  if (shipLengthM !== null && (!finite(shipLengthM) || shipLengthM < 1 || shipLengthM > 1000)) {
    return fail('선박 전장(1~1000 m)');
  }
  const g = STANDARD_GRAVITY_MPS2;
  const shipSpeedMps = input.speedKn * KNOT_MPS;
  const shipFroudeNumber = shipLengthM !== null ? z0(shipSpeedMps / Math.sqrt(g * shipLengthM)) : null;
  const courseDeg = z0(((input.courseDeg % 360) + 360) % 360);
  const base: WavePointKinematics = {
    index: input.index,
    distanceNm: input.distanceNm,
    elapsedHours: input.elapsedHours,
    whenUtc: input.whenUtc,
    courseDeg,
    shipFroudeNumber,
    dispersionStatus: input.hsStatus !== 'ok' ? input.hsStatus : 'period_missing',
    hsM: input.hsM,
    periodS: input.periodS,
    directionDeg: input.directionDeg,
    wavelengthM: null,
    phaseSpeedMps: null,
    groupSpeedMps: null,
    steepness: null,
    steepnessToBreakingLimitRatio: null,
    wavePowerKwPerM: null,
    wavelengthToShipLengthRatio: null,
    inHullTuningBand: null,
    encounterFromConvention: null,
    encounterTowardsConvention: null,
  };
  if (input.hsStatus !== 'ok' || !finite(input.hsM) || input.hsM < 0 || !finite(input.periodS) || !(input.periodS > 0)) {
    return base;
  }
  const T = input.periodS;
  const hs = input.hsM;
  const omega = (2 * Math.PI) / T;
  const wavenumber = (omega * omega) / g;
  const wavelengthM = z0((g * T * T) / (2 * Math.PI));
  const phaseSpeedMps = z0((g * T) / (2 * Math.PI));
  const groupSpeedMps = z0(0.5 * phaseSpeedMps);
  const steepness = z0(hs / wavelengthM);
  const steepnessToBreakingLimitRatio = z0(steepness / DEEP_WATER_BREAKING_STEEPNESS_LIMIT);
  const wavePowerKwPerM = z0(((SEAWATER_REFERENCE_DENSITY_KGM3 * g * g) / (64 * Math.PI)) * hs * hs * T * 1e-3);
  const ratio = shipLengthM !== null ? z0(wavelengthM / shipLengthM) : null;
  const inHullTuningBand = ratio !== null ? ratio >= HULL_TUNING_RATIO_BAND[0] && ratio <= HULL_TUNING_RATIO_BAND[1] : null;

  let encounterFromConvention: WaveEncounterBranch | null = null;
  let encounterTowardsConvention: WaveEncounterBranch | null = null;
  if (finite(input.directionDeg)) {
    const relFromDeg = angleDifference(courseDeg, input.directionDeg);
    encounterFromConvention = buildEncounterBranch(
      relFromDeg,
      omega,
      wavenumber,
      groupSpeedMps,
      shipSpeedMps,
      shipLengthM,
      ratio,
    );
    const relTowardsFromEquivDeg = angleDifference(courseDeg, (input.directionDeg + 180) % 360);
    encounterTowardsConvention = buildEncounterBranch(
      relTowardsFromEquivDeg,
      omega,
      wavenumber,
      groupSpeedMps,
      shipSpeedMps,
      shipLengthM,
      ratio,
    );
  }

  return {
    ...base,
    dispersionStatus: 'ok',
    wavelengthM,
    phaseSpeedMps,
    groupSpeedMps,
    steepness,
    steepnessToBreakingLimitRatio,
    wavePowerKwPerM,
    wavelengthToShipLengthRatio: ratio,
    inHullTuningBand,
    encounterFromConvention,
    encounterTowardsConvention,
  };
}

function linearIntervalInBand(v0: number, v1: number, low: number, high: number): [number, number] | null {
  if (v0 === v1) return v0 >= low && v0 <= high ? [0, 1] : null;
  const tLow = (low - v0) / (v1 - v0);
  const tHigh = high === Infinity ? (v1 > v0 ? 1 : 0) : (high - v0) / (v1 - v0);
  const enter = Math.max(0, Math.min(tLow, tHigh));
  const leave = Math.min(1, Math.max(tLow, tHigh));
  return leave > enter ? [enter, leave] : null;
}

function bandDurationLinear(r0: number, r1: number, hours: number, low: number, high: number): number {
  const iv = linearIntervalInBand(r0, r1, low, high);
  return iv ? hours * (iv[1] - iv[0]) : 0;
}

function surfRidingSegmentDuration(
  ratio0: number,
  ratio1: number,
  ea: WaveEncounterBranch,
  eb: WaveEncounterBranch,
  hours: number,
): number {
  if (ea.projectedFroudeNumber === null || eb.projectedFroudeNumber === null) return 0;
  const ivRatio = linearIntervalInBand(ratio0, ratio1, IMO_SURF_RIDING_RATIO_BAND[0], IMO_SURF_RIDING_RATIO_BAND[1]);
  if (!ivRatio) return 0;
  const ivFn = linearIntervalInBand(
    ea.projectedFroudeNumber,
    eb.projectedFroudeNumber,
    IMO_SURF_RIDING_FROUDE_THRESHOLD,
    1e6,
  );
  if (!ivFn) return 0;
  const stern0 = -Math.cos((ea.relativeAngleDeg * Math.PI) / 180);
  const stern1 = -Math.cos((eb.relativeAngleDeg * Math.PI) / 180);
  const ivStern = linearIntervalInBand(stern0, stern1, Math.SQRT1_2, 2);
  if (!ivStern) return 0;
  const enter = Math.max(ivRatio[0], ivFn[0], ivStern[0]);
  const leave = Math.min(ivRatio[1], ivFn[1], ivStern[1]);
  return leave > enter ? hours * (leave - enter) : 0;
}

function coverageRatio(valid: number, total: number): number {
  return Math.abs(valid - total) <= 1e-10 * Math.max(total, 1) ? 1 : Math.max(0, Math.min(1, valid / total));
}

function routeCourses(rows: WeatherRow[]): number[] {
  return rows.map((row, i) => {
    const leg = i < rows.length - 1
      ? geodesicInverse(row, rows[i + 1]!).initialBearingDeg
      : geodesicInverse(rows[i - 1]!, row).finalBearingDeg;
    return z0(((leg % 360) + 360) % 360);
  });
}

function summarizeRouteWaveKinematics(
  points: WavePointKinematics[],
  totalHours: number,
  shipLengthM: number | null,
): WaveRouteKinematicsSummary {
  let validHours = 0;
  let directionalValidHours = 0;
  let energyKwhPerM = 0;
  let steepnessHours = 0;
  let tuningHours = 0;
  let groupResFromHours = 0;
  let groupResTowardsHours = 0;
  let surfWatchFromHours = 0;
  let surfWatchTowardsHours = 0;

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (a.dispersionStatus !== 'ok' || b.dispersionStatus !== 'ok') continue;
    const hours = b.elapsedHours - a.elapsedHours;
    validHours += hours;
    energyKwhPerM += 0.5 * (a.wavePowerKwPerM! + b.wavePowerKwPerM!) * hours;
    steepnessHours += 0.5 * (a.steepness! + b.steepness!) * hours;
    if (shipLengthM !== null && a.wavelengthToShipLengthRatio !== null && b.wavelengthToShipLengthRatio !== null) {
      tuningHours += bandDurationLinear(
        a.wavelengthToShipLengthRatio,
        b.wavelengthToShipLengthRatio,
        hours,
        HULL_TUNING_RATIO_BAND[0],
        HULL_TUNING_RATIO_BAND[1],
      );
    }
    if (
      a.encounterFromConvention &&
      b.encounterFromConvention &&
      a.encounterTowardsConvention &&
      b.encounterTowardsConvention
    ) {
      directionalValidHours += hours;
      groupResFromHours += bandDurationLinear(
        a.encounterFromConvention.groupSpeedRatio,
        b.encounterFromConvention.groupSpeedRatio,
        hours,
        IMO_GROUP_RESONANCE_RATIO_BAND[0],
        IMO_GROUP_RESONANCE_RATIO_BAND[1],
      );
      groupResTowardsHours += bandDurationLinear(
        a.encounterTowardsConvention.groupSpeedRatio,
        b.encounterTowardsConvention.groupSpeedRatio,
        hours,
        IMO_GROUP_RESONANCE_RATIO_BAND[0],
        IMO_GROUP_RESONANCE_RATIO_BAND[1],
      );
      if (shipLengthM !== null && a.wavelengthToShipLengthRatio !== null && b.wavelengthToShipLengthRatio !== null) {
        surfWatchFromHours += surfRidingSegmentDuration(
          a.wavelengthToShipLengthRatio,
          b.wavelengthToShipLengthRatio,
          a.encounterFromConvention,
          b.encounterFromConvention,
          hours,
        );
        surfWatchTowardsHours += surfRidingSegmentDuration(
          a.wavelengthToShipLengthRatio,
          b.wavelengthToShipLengthRatio,
          a.encounterTowardsConvention,
          b.encounterTowardsConvention,
          hours,
        );
      }
    }
  }

  const validPoints = points.filter(p => p.dispersionStatus === 'ok');
  return {
    totalHours,
    validHours: z0(validHours),
    coverage: coverageRatio(validHours, totalHours),
    meanWavePowerKwPerM: validHours > 0 ? z0(energyKwhPerM / validHours) : null,
    cumulativeWaveEnergyKwhPerM: validHours > 0 ? z0(energyKwhPerM) : null,
    maxWavePowerKwPerM: validPoints.length > 0 ? z0(Math.max(...validPoints.map(p => p.wavePowerKwPerM!))) : null,
    meanSteepness: validHours > 0 ? z0(steepnessHours / validHours) : null,
    maxSteepness: validPoints.length > 0 ? z0(Math.max(...validPoints.map(p => p.steepness!))) : null,
    maxBreakingLimitRatio:
      validPoints.length > 0 ? z0(Math.max(...validPoints.map(p => p.steepnessToBreakingLimitRatio!))) : null,
    hullTuningHours: shipLengthM !== null && validHours > 0 ? z0(tuningHours) : null,
    groupResonanceHoursFrom: directionalValidHours > 0 ? z0(groupResFromHours) : null,
    groupResonanceHoursTowards: directionalValidHours > 0 ? z0(groupResTowardsHours) : null,
    imoSurfRidingWatchHoursFrom: shipLengthM !== null && directionalValidHours > 0 ? z0(surfWatchFromHours) : null,
    imoSurfRidingWatchHoursTowards: shipLengthM !== null && directionalValidHours > 0 ? z0(surfWatchTowardsHours) : null,
  };
}

function compareCommonWavePower(
  basePoints: WavePointKinematics[],
  altPoints: WavePointKinematics[],
  commonWindowHours: number,
): WaveCommonComparison {
  type PowerSeg = {start: number; end: number; from: number; to: number};
  const buildSegs = (pts: WavePointKinematics[]): PowerSeg[] => {
    const out: PowerSeg[] = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      if (a.dispersionStatus === 'ok' && b.dispersionStatus === 'ok') {
        out.push({start: a.elapsedHours, end: b.elapsedHours, from: a.wavePowerKwPerM!, to: b.wavePowerKwPerM!});
      }
    }
    return out;
  };
  const aSegs = buildSegs(basePoints);
  const bSegs = buildSegs(altPoints);
  const cuts = [
    ...new Set(
      [
        0,
        commonWindowHours,
        ...basePoints.map(p => p.elapsedHours),
        ...altPoints.map(p => p.elapsedHours),
      ].filter(t => t >= 0 && t <= commonWindowHours),
    ),
  ].sort((x, y) => x - y);

  let validHours = 0;
  let baseEnergy = 0;
  let altEnergy = 0;
  for (let i = 1; i < cuts.length; i++) {
    const start = cuts[i - 1]!;
    const end = cuts[i]!;
    const hours = end - start;
    if (!(hours > 0)) continue;
    const mid = 0.5 * (start + end);
    const sa = aSegs.find(s => s.start <= mid && s.end >= mid);
    const sb = bSegs.find(s => s.start <= mid && s.end >= mid);
    if (!sa || !sb) continue;
    const interp = (s: PowerSeg, t: number) => s.from + ((s.to - s.from) * (t - s.start)) / (s.end - s.start);
    const a0 = interp(sa, start);
    const a1 = interp(sa, end);
    const b0 = interp(sb, start);
    const b1 = interp(sb, end);
    validHours += hours;
    baseEnergy += 0.5 * (a0 + a1) * hours;
    altEnergy += 0.5 * (b0 + b1) * hours;
  }

  const baseMean = validHours > 0 ? z0(baseEnergy / validHours) : null;
  const altMean = validHours > 0 ? z0(altEnergy / validHours) : null;
  return {
    commonWindowHours,
    validHours: z0(validHours),
    coverage: coverageRatio(validHours, commonWindowHours),
    baselineMeanPowerKwPerM: baseMean,
    alternativeMeanPowerKwPerM: altMean,
    deltaMeanPowerKwPerM: baseMean !== null && altMean !== null ? z0(altMean - baseMean) : null,
    baselineCumulativeEnergyKwhPerM: validHours > 0 ? z0(baseEnergy) : null,
    alternativeCumulativeEnergyKwhPerM: validHours > 0 ? z0(altEnergy) : null,
    deltaCumulativeEnergyKwhPerM: validHours > 0 ? z0(altEnergy - baseEnergy) : null,
  };
}

export function deriveWeatherWaveKinematics(
  study: WeatherStudy,
  shipLengthM: number | null = null,
): WeatherWaveKinematics {
  // Enforce full WeatherStudy structural & monotonic-axis contract first.
  deriveWeatherPassage(study);
  if (shipLengthM !== null && (!finite(shipLengthM) || shipLengthM < 1 || shipLengthM > 1000)) {
    return fail('선박 전장(1~1000 m)');
  }
  const shipFroudeNumber =
    shipLengthM !== null ? z0((study.context.speedKn * KNOT_MPS) / Math.sqrt(STANDARD_GRAVITY_MPS2 * shipLengthM)) : null;
  const routes = study.routes.map((route: WeatherRoute) => {
    const courses = routeCourses(route.rows);
    const points = route.rows.map((row, i) =>
      evaluateWavePointKinematics({
        index: row.index,
        distanceNm: row.distanceNm,
        elapsedHours: row.elapsedHours,
        whenUtc: row.whenUtc,
        courseDeg: courses[i]!,
        speedKn: study.context.speedKn,
        hsM: row.hsM,
        periodS: row.periodS,
        directionDeg: row.directionDeg,
        hsStatus: row.hsStatus,
        shipLengthM,
      }),
    );
    return {
      routeId: route.routeId,
      label: route.label,
      distanceNm: route.distanceNm,
      durationHours: route.durationHours,
      points,
      summary: summarizeRouteWaveKinematics(points, route.durationHours, shipLengthM),
    };
  });

  return {
    schemaVersion: 'poseidon-weather-wave-kinematics/1',
    cycle: study.cycle,
    shipId: study.context.shipId,
    shipLengthM,
    speedKn: study.context.speedKn,
    shipFroudeNumber,
    constants: {
      gravityMps2: STANDARD_GRAVITY_MPS2,
      seawaterDensityKgM3: SEAWATER_REFERENCE_DENSITY_KGM3,
      hullTuningBand: [...HULL_TUNING_RATIO_BAND],
      breakingSteepnessLimit: DEEP_WATER_BREAKING_STEEPNESS_LIMIT,
      imoGroupResonanceBand: [...IMO_GROUP_RESONANCE_RATIO_BAND],
      imoSurfRidingRatioBand: [...IMO_SURF_RIDING_RATIO_BAND],
      imoSurfRidingFroudeThreshold: IMO_SURF_RIDING_FROUDE_THRESHOLD,
    },
    routes,
    commonComparison: compareCommonWavePower(routes[0]!.points, routes[1]!.points, study.comparison.commonWindowHours),
    assumptions: {
      deepWaterLinearDispersion: true,
      periodUsesSourcePerpw: true,
      dualDirectionConventionExplicit: true,
      imoCirc1228PureKinematicScreenOnly: true,
      noGapBridgingOrExtrapolation: true,
      appliedToEngineDynamics: false,
    },
    limitations: [
      '심해 선형 분산식(λ₀ = g·T²/2π)과 해수 기준밀도 1,025 kg/m³에 따른 파랑 에너지속(J = ρg²/(64π)·Hs²·T) 및 Stokes 심해 쇄파 한계비((Hs/λ₀)/(1/7)) 참조 계산입니다.',
      '주기 T는 원자료의 PERPW(주파랑 평균주기)를 사용하며 에너지주기 Te·첨두주기 Tp와 다릅니다. 결측 또는 T≤0 구간은 보간·대체하지 않습니다.',
      'DIRPW 원수치의 from/towards 해석 미확정을 숨기지 않고 WMO 오는 방향(from)과 진행 방향(towards) 두 도플러 조우주기(Te)·군속도비(V_∥/c_g) 열을 함께 산출합니다.',
      '선체 동조 구간(0.5 ≤ λ₀/L_OA ≤ 2.0) 및 IMO MSC.1/Circ.1228 서프라이딩/군속도 공진 주의 지표(|Δψ_from| ≥ 135°, 0.8 ≤ λ₀/L_OA ≤ 2.0, Fn_∥ ≥ 0.30; 0.85 ≤ V_∥/c_g ≤ 1.15)는 공개 전장(L_OA)과 계획 속력만으로 계산되는 순수 운동학 선별 지표이며, GM·선형계수(C_B)·실선 RAO·복원성/구조 안전 판정이 아닙니다.',
    ],
  };
}
