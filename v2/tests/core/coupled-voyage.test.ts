import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  COUPLED_ENGINE_VERSION,
  COUPLED_RECORD_SCHEMA,
  CoupledVoyageEngine,
  DEFAULT_COUPLED_FORCING,
  deriveCoupledShipParameters,
  evaluateCoupledLoads,
  evaluateCoupledVoyageComparison,
  parseCoupledRecordJSON,
  sampleCoupledGeostrophicCurrent,
  type CoupledForcingConfig,
} from '../../src/core/coupled-voyage';
import {
  coupledVoyageCsv,
  coupledVoyagePanel,
  validateCoupledArchiveRecord,
} from '../../src/coupled-voyage-panel';
import { KNOT_MPS, geodesicDirect, geodesicInverse } from '../../src/core/geodesy';
import { sha256Text, validateCurrentPack } from '../../src/core/geostrophic';
import { toShipSpec } from '../../src/contracts';
import type { Mission, ShipSpec, Waypoint } from '../../src/core/types';

const syntheticShip: ShipSpec = {
  id: 'test-coupled-vessel',
  name: 'Test Coupled Vessel',
  type: '컨테이너선',
  style: 'container',
  lengthM: 120,
  beamM: 20,
  designDraftM: 6,
  maxSpeedKn: 16,
  accelSeconds: 45,
  turnSeconds: 12,
  sourceUrl: 'https://example.org/coupled-fixture',
  color: '#2b7a9b',
};

const baseMission: Mission = {
  schemaVersion: 'poseidon-mission/1',
  id: 'coupled-mission-1',
  shipId: syntheticShip.id,
  routeId: 'equator-leg',
  departureUtc: '2026-10-05T00:00:00.000Z',
  draftM: 6,
  sea: { hsM: 2.5, periodS: 9, fromDeg: 90 },
};

const eastRoute: Waypoint[] = [
  { lat: 0, lon: 0 },
  { lat: 0, lon: 1 },
];

const calmForcing: CoupledForcingConfig = {
  waveMode: 'off',
  currentMode: 'off',
  currentSpeedMps: 0,
  currentTowardsDeg: 0,
  windMode: 'off',
  windSpeedMps: 0,
  windFromDeg: 0,
  guidanceMode: 'los_crab',
};

const near = (actual: number, expected: number, tol: number, msg = '') =>
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${msg ? msg + ': ' : ''}${actual} vs ${expected} (tol ${tol})`,
  );

function assertNoNegativeZero(obj: unknown, path = 'root'): void {
  if (typeof obj === 'number') {
    assert.equal(Object.is(obj, -0), false, `Signed -0 found at ${path}`);
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => assertNoNegativeZero(v, `${path}[${i}]`));
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      assertNoNegativeZero(v, `${path}.${k}`);
    }
  }
}

test('30 / 60 / 144 Hz produce bit-identical coupled 3-DOF state and telemetry', () => {
  const runs = [30, 60, 144].map(fps => {
    const engine = new CoupledVoyageEngine(syntheticShip, baseMission, eastRoute, DEFAULT_COUPLED_FORCING);
    for (let seg = 0; seg < 4; seg++) {
      engine.control({
        throttle: [0.9, 0.6, 0, -0.5][seg],
        rudderDeg: [0, 18, -15, 10][seg],
        autopilot: seg === 0,
      });
      for (let f = 0; f < fps * 5; f++) engine.advance(1 / fps);
    }
    assert.equal(engine.state.elapsedS, 20);
    return { state: engine.state, telemetry: engine.telemetry };
  });
  assert.deepEqual(runs[0], runs[1]);
  assert.deepEqual(runs[1], runs[2]);
  assertNoNegativeZero(runs[0]);
});

test('calm-water surge converges to declared maxSpeedKn ahead and -25% astern; port/starboard turns are symmetric', () => {
  const ahead = new CoupledVoyageEngine(syntheticShip, baseMission, eastRoute, calmForcing);
  ahead.control({ throttle: 1, rudderDeg: 0 });
  for (let t = 0; t < 600; t += 60) ahead.advance(60);
  const expectedAheadMps = syntheticShip.maxSpeedKn * KNOT_MPS;
  near(ahead.state.speedMps, expectedAheadMps, 1e-3, 'calm ahead terminal speed');
  assert.equal(ahead.telemetry.vMps, 0);
  assert.equal(ahead.telemetry.leewayDeg, 0);
  assert.equal(ahead.telemetry.crabAngleDeg, 0);
  near(ahead.telemetry.stwKn, ahead.telemetry.sogKn, 1e-12);

  const astern = new CoupledVoyageEngine(syntheticShip, baseMission, eastRoute, calmForcing);
  astern.control({ throttle: -1, rudderDeg: 0 });
  for (let t = 0; t < 900; t += 60) astern.advance(60);
  near(astern.state.speedMps, -0.25 * expectedAheadMps, 5e-3, 'calm astern terminal speed');

  const northRoute = [{ lat: 0, lon: 0 }, { lat: 2, lon: 0 }];
  const portTurn = new CoupledVoyageEngine(syntheticShip, baseMission, northRoute, calmForcing);
  const stbdTurn = new CoupledVoyageEngine(syntheticShip, baseMission, northRoute, calmForcing);
  const straight = new CoupledVoyageEngine(syntheticShip, baseMission, northRoute, calmForcing);
  portTurn.control({ throttle: 1, rudderDeg: -20 });
  stbdTurn.control({ throttle: 1, rudderDeg: 20 });
  straight.control({ throttle: 1, rudderDeg: 0 });
  for (let t = 0; t < 180; t += 60) {
    portTurn.advance(60);
    stbdTurn.advance(60);
    straight.advance(60);
  }
  assert.ok(portTurn.state.yawRateRad < 0 && stbdTurn.state.yawRateRad > 0);
  near(portTurn.state.lat, stbdTurn.state.lat, 1e-11, 'symmetric turn latitude');
  near(portTurn.state.lon, -stbdTurn.state.lon, 1e-11, 'symmetric turn longitude');
  near(portTurn.telemetry.vMps, -stbdTurn.telemetry.vMps, 1e-11, 'symmetric sway velocity');
  assert.ok(stbdTurn.state.speedMps < straight.state.speedMps, 'turning loses surge speed via rudder + Coriolis');
});

test('Galilean ocean-current advection preserves exact through-water dynamics without double drag', () => {
  const noCur = new CoupledVoyageEngine(syntheticShip, baseMission, [{ lat: 0, lon: 0 }, { lat: 2, lon: 0 }], calmForcing);
  const eastCur = new CoupledVoyageEngine(
    syntheticShip,
    baseMission,
    [{ lat: 0, lon: 0 }, { lat: 2, lon: 0 }],
    { ...calmForcing, currentMode: 'uniform', currentSpeedMps: 1.25, currentTowardsDeg: 90 },
  );
  noCur.control({ throttle: 0.8, rudderDeg: 12, autopilot: false });
  eastCur.control({ throttle: 0.8, rudderDeg: 12, autopilot: false });
  for (let t = 0; t < 120; t += 60) {
    noCur.advance(60);
    eastCur.advance(60);
  }
  assert.equal(eastCur.telemetry.uMps, noCur.telemetry.uMps);
  assert.equal(eastCur.telemetry.vMps, noCur.telemetry.vMps);
  assert.equal(eastCur.state.yawRateRad, noCur.state.yawRateRad);
  assert.equal(eastCur.state.headingDeg, noCur.state.headingDeg);
  assert.equal(eastCur.state.distanceM, noCur.state.distanceM);

  // Over 120 s near the equator, 1.25 m/s Eastward current advects ground position 150 m East
  const drift = geodesicInverse(noCur.state, eastCur.state);
  near(drift.distanceM, 150, 0.05, 'Galilean drift distance');
  near(drift.initialBearingDeg, 90, 0.05, 'Galilean drift azimuth');
});

test('all 12 fleet ships satisfy passive hull dissipation (P_diss <= 0) and stable storm integration', () => {
  const ships: ShipSpec[] = JSON.parse(fs.readFileSync('public/data/ships.json', 'utf8'));
  assert.equal(ships.length, 12);

  const zeroEnv = {
    currentNorthMps: 0,
    currentEastMps: 0,
    currentStatus: 'off' as const,
    windSpeedMps: 0,
    windFromDeg: 0,
    windApplied: false,
    waveHsM: 0,
    wavePeriodS: 10,
    waveFromDeg: 0,
    waveApplied: false,
  };

  const testStates = [
    { uMps: 0, vMps: 0, yawRateRadS: 0, headingRad: 0 },
    { uMps: 8, vMps: 2.5, yawRateRadS: 0.04, headingRad: 0.5 },
    { uMps: 8, vMps: -2.5, yawRateRadS: 0.04, headingRad: 1.2 },
    { uMps: 0, vMps: 3.0, yawRateRadS: -0.08, headingRad: 2.1 },
    { uMps: -2.0, vMps: 1.5, yawRateRadS: 0.03, headingRad: 3.0 },
  ];

  for (const rawEntry of ships) {
    assert.throws(() => deriveCoupledShipParameters(rawEntry, 6), /지원하지 않는 필드/);
    const raw = toShipSpec(rawEntry);
    const draftM = raw.designDraftM ?? Math.min(12, Math.max(2, Number((raw.lengthM * 0.035).toFixed(2))));
    const params = deriveCoupledShipParameters(raw, draftM);
    assert.equal(params.seaTrialCalibrated, false);
    assert.ok(params.displacementMassKg > 0 && params.surgeTotalMassKg > params.displacementMassKg);
    assert.ok(params.swayTotalMassKg > params.displacementMassKg && params.yawTotalInertiaKgM2 > 0);

    for (const st of testStates) {
      const loads = evaluateCoupledLoads(st, 0, 0, params, zeroEnv);
      assert.ok(
        loads.passiveHullDissipationPowerW <= 0,
        `Passive hull dissipation violated for ${raw.id}: ${loads.passiveHullDissipationPowerW}`,
      );
    }

    const stormMission: Mission = {
      ...baseMission,
      shipId: raw.id,
      draftM,
      sea: { hsM: 5.5, periodS: 11, fromDeg: 65 },
    };
    const stormForcing: CoupledForcingConfig = {
      waveMode: 'mission_sea',
      currentMode: 'uniform',
      currentSpeedMps: 1.1,
      currentTowardsDeg: 350,
      windMode: 'uniform',
      windSpeedMps: 22,
      windFromDeg: 55,
      guidanceMode: 'los_crab',
    };
    const eng = new CoupledVoyageEngine(raw, stormMission, eastRoute, stormForcing);
    eng.control({ throttle: 0.85, autopilot: true });
    for (let t = 0; t < 300; t += 60) eng.advance(60);
    assert.ok(Number.isFinite(eng.state.lat) && Number.isFinite(eng.state.lon));
    assert.ok(eng.telemetry.stwKn > 0 && eng.telemetry.stwKn < raw.maxSpeedKn);
    assert.ok(eng.telemetry.waveAddedResistanceN > 0);
    assertNoNegativeZero(eng.telemetry, raw.id);
  }
});

test('STAWAVE-1 wave added resistance scales quadratically with Hs^2 and causes involuntary speed loss', () => {
  const params = deriveCoupledShipParameters(syntheticShip, 6);
  const body = { uMps: 7.5, vMps: 0, yawRateRadS: 0, headingRad: Math.PI / 2 }; // heading 90 deg East
  const env1 = {
    currentNorthMps: 0,
    currentEastMps: 0,
    currentStatus: 'off' as const,
    windSpeedMps: 0,
    windFromDeg: 0,
    windApplied: false,
    waveHsM: 1.5,
    wavePeriodS: 9,
    waveFromDeg: 90, // Pure head sea for heading 90 deg
    waveApplied: true,
  };
  const env2 = { ...env1, waveHsM: 3.0 };
  const envFollowing = { ...env1, waveFromDeg: 270 }; // Following sea from West

  const l1 = evaluateCoupledLoads(body, 0.8, 0, params, env1);
  const l2 = evaluateCoupledLoads(body, 0.8, 0, params, env2);
  const lFollow = evaluateCoupledLoads(body, 0.8, 0, params, envFollowing);

  assert.ok(l1.waveAddedResistanceN > 0);
  near(l2.waveAddedResistanceN / l1.waveAddedResistanceN, 4.0, 1e-12, 'exact Hs^2 quadratic scaling');
  assert.equal(lFollow.waveAddedResistanceN, 0);

  // Dead-in-water beam-wind leeway remains bounded
  const deadBeam = new CoupledVoyageEngine(
    syntheticShip,
    { ...baseMission, sea: { hsM: 0, periodS: 8, fromDeg: 0 } },
    [{ lat: 0, lon: 0 }, { lat: 1, lon: 0 }],
    { ...calmForcing, windMode: 'uniform', windSpeedMps: 20, windFromDeg: 270 },
  );
  for (let t = 0; t < 300; t += 60) deadBeam.advance(60);
  assert.ok(deadBeam.telemetry.vMps > 0.05 && deadBeam.telemetry.vMps < 5, 'bounded starboard leeway drift');
});

test('LOS + COG crab-compensating autopilot eliminates steady cross-track drift under strong cross-current & wind', () => {
  const comp = evaluateCoupledVoyageComparison({
    ship: syntheticShip,
    mission: { ...baseMission, sea: { hsM: 2.5, periodS: 9, fromDeg: 35 } },
    waypoints: eastRoute,
    forcing: {
      waveMode: 'mission_sea',
      currentMode: 'uniform',
      currentSpeedMps: 1.2,
      currentTowardsDeg: 0, // Strong 1.2 m/s Northward cross-current across Eastward route!
      windMode: 'uniform',
      windSpeedMps: 14,
      windFromDeg: 30,
      guidanceMode: 'los_crab',
    },
    throttle: 0.85,
    durationS: 900,
    sampleIntervalS: 30,
  });

  // Heading-only PD drifts > 500 m North off the Eastward leg, while LOS+Crab converges near 0 m!
  assert.ok(Math.abs(comp.summary.coupledHeadingPdFinalXteM) > 500, `Expected large PD drift, got ${comp.summary.coupledHeadingPdFinalXteM}`);
  assert.ok(Math.abs(comp.summary.coupledLosFinalXteM) < 8, `Expected LOS+Crab XTE < 8 m, got ${comp.summary.coupledLosFinalXteM}`);
  assert.ok(comp.summary.xteReductionPercent !== null && comp.summary.xteReductionPercent > 98);
  assert.ok(Math.abs(comp.samples.at(-1)!.coupledLosHeadingDeg - 90) > 3);
  assert.ok(comp.summary.coupledLosFinalCrabDeg < -3, 'Ship headings > 90 deg South-of-East so COG-HDG crab angle is negative');
  assert.ok(comp.summary.involuntarySpeedLossKn > 0.1, 'Head-quarter wind & waves reduce STW vs calm Nomoto');
});

test('spatiotemporal geostrophic-stage11.json coupling refuses coastal P1 land-mask gap, applies offshore P2->P3 brackets, and refuses out-of-range UTC', async () => {
  const routeJson = JSON.parse(fs.readFileSync('public/data/route.json', 'utf8'));
  const waypoints: Waypoint[] = routeJson.waypoints;
  const packText = fs.readFileSync('public/data/geostrophic-stage11.json', 'utf8');
  const packSha = await sha256Text(packText);
  const routeId = '83bba3dc194d570a7239004f2e2a2c6871702faab4c18f6fc87c9931231a2a50';
  const pack = await validateCurrentPack(packText, packSha, routeId, waypoints);

  const geoForcing: CoupledForcingConfig = {
    ...calmForcing,
    currentMode: 'geostrophic_pack',
  };

  // 1. Verify pure spatial-temporal sampler across coastal P1 (missing), offshore P3..P8 (applied), and out-of-period
  const coastal = sampleCoupledGeostrophicCurrent(pack, waypoints, routeId, 0, '2026-10-05T00:00:00.000Z');
  assert.equal(coastal.status, 'geostrophic_missing');
  assert.equal(coastal.eastMps, 0);
  const offshoreP3 = sampleCoupledGeostrophicCurrent(pack, waypoints, routeId, 1_000_000, '2026-10-05T12:00:00.000Z');
  assert.equal(offshoreP3.status, 'geostrophic_applied');
  assert.ok(Math.hypot(offshoreP3.eastMps, offshoreP3.northMps) > 0.2, `Expected strong P3 current, got ${offshoreP3.eastMps}, ${offshoreP3.northMps}`);
  const offshoreP8 = sampleCoupledGeostrophicCurrent(pack, waypoints, routeId, 4_550_000, '2026-10-08T00:00:00.000Z');
  assert.equal(offshoreP8.status, 'geostrophic_applied');
  assert.ok(Math.hypot(offshoreP8.eastMps, offshoreP8.northMps) > 0.8);
  const outSample = sampleCoupledGeostrophicCurrent(pack, waypoints, routeId, 1_000_000, '2026-10-20T00:00:00.000Z');
  assert.equal(outSample.status, 'geostrophic_outside_period');

  // 2. Authentic pack at departure from Busan (P1 -> P2 coastal bracket) refuses to bridge P1 land-mask gap
  const coastalEng = new CoupledVoyageEngine(
    syntheticShip,
    { ...baseMission, routeId, departureUtc: '2026-10-05T00:00:00.000Z' },
    waypoints,
    geoForcing,
    pack,
  );
  assert.equal(coastalEng.telemetry.currentStatus, 'geostrophic_missing');
  assert.equal(coastalEng.telemetry.currentEastMps, 0);
  assert.equal(coastalEng.telemetry.currentNorthMps, 0);

  // 3. When both bracketing stations have valid vectors (using authentic P3 & P4 time series), CoupledVoyageEngine advects ground track
  const offshoreBracketPack = {
    ...pack,
    points: [
      { ...pack.points[0]!, items: pack.points[2]!.items },
      { ...pack.points[1]!, items: pack.points[3]!.items },
      ...pack.points.slice(2),
    ],
  };
  const appliedEng = new CoupledVoyageEngine(
    syntheticShip,
    { ...baseMission, routeId, departureUtc: '2026-10-05T12:00:00.000Z' },
    waypoints,
    geoForcing,
    offshoreBracketPack,
  );
  appliedEng.control({ throttle: 0.8, autopilot: true });
  appliedEng.advance(60);
  assert.equal(appliedEng.telemetry.currentStatus, 'geostrophic_applied');
  assert.ok(Math.hypot(appliedEng.telemetry.currentEastMps, appliedEng.telemetry.currentNorthMps) > 0.2);
  assert.notEqual(appliedEng.telemetry.sogMps, appliedEng.telemetry.stwMps);

  // 4. Outside valid 2026-09-30..10-13 period -> never extrapolates!
  const outEng = new CoupledVoyageEngine(
    syntheticShip,
    { ...baseMission, routeId, departureUtc: '2026-10-20T00:00:00.000Z' },
    waypoints,
    geoForcing,
    pack,
  );
  assert.equal(outEng.telemetry.currentStatus, 'geostrophic_outside_period');
  assert.equal(outEng.telemetry.currentEastMps, 0);
  assert.equal(outEng.telemetry.currentNorthMps, 0);

  // 4. Geostrophic record replay enforces SHA-256 verification
  const shortEng = new CoupledVoyageEngine(
    syntheticShip,
    { ...baseMission, routeId, departureUtc: '2026-10-05T12:00:00.000Z' },
    waypoints,
    geoForcing,
    pack,
  );
  shortEng.control({ throttle: 0.8, autopilot: true });
  shortEng.advance(25.03);
  const rec = parseCoupledRecordJSON(JSON.stringify(shortEng.exportRecord()));
  assert.equal(rec.schemaVersion, COUPLED_RECORD_SCHEMA);
  assert.equal(rec.engineVersion, COUPLED_ENGINE_VERSION);
  assert.equal(rec.currentPackSha256, packSha);
  assert.throws(() => CoupledVoyageEngine.replay(rec));
  const replayed = CoupledVoyageEngine.replay(rec, { currentPack: pack });
  assert.deepEqual(replayed.state, shortEng.state);
  assert.deepEqual(replayed.telemetry, shortEng.telemetry);
});

test('coupled record seek, fork, atStart replay and malformed record rejection work atomically', () => {
  const end = geodesicDirect(eastRoute[0]!, 90, 600);
  const eng = new CoupledVoyageEngine(syntheticShip, baseMission, [eastRoute[0]!, end], DEFAULT_COUPLED_FORCING);
  eng.control({ throttle: 0.9, autopilot: true });
  eng.advance(10.013);
  eng.control({ rudderDeg: 15, autopilot: false });
  eng.advance(8.024);
  const finalState = eng.state;
  const finalTel = eng.telemetry;

  const rec = parseCoupledRecordJSON(JSON.stringify(eng.exportRecord()));
  const restored = CoupledVoyageEngine.replay(rec, { atStart: true });
  assert.equal(restored.state.elapsedS, 0);
  restored.seek(restored.durationS);
  assert.deepEqual(restored.state, finalState);
  assert.deepEqual(restored.telemetry, finalTel);

  // Seek backwards and fork command history
  eng.seek(6);
  eng.control({ throttle: -0.5, rudderDeg: -20 });
  assert.equal(eng.durationS, 6);
  eng.advance(12.037);
  assert.notDeepEqual(eng.state, finalState);

  // Malformed coupled records must throw
  for (const mutate of [
    (r: any) => { r.schemaVersion = 'poseidon-record/1'; },
    (r: any) => { r.engineVersion = 'nomoto-demo/1'; },
    (r: any) => { r.forcing.windSpeedMps = 999; },
    (r: any) => { r.forcing.guidanceMode = 'magic'; },
    (r: any) => { r.currentPackSha256 = 'bad-sha'; },
    (r: any) => { r.extraField = 123; },
  ]) {
    const bad = structuredClone(rec);
    mutate(bad);
    assert.throws(() => CoupledVoyageEngine.replay(bad));
  }
});

test('coupledVoyagePanel renders WCAG-accessible dual SVGs and coupledVoyageCsv exports UTF-8 BOM time series', () => {
  const comp = evaluateCoupledVoyageComparison({
    ship: syntheticShip,
    mission: baseMission,
    waypoints: eastRoute,
    forcing: DEFAULT_COUPLED_FORCING,
    throttle: 0.8,
    durationS: 120,
    sampleIntervalS: 20,
  });
  const eng = new CoupledVoyageEngine(syntheticShip, baseMission, eastRoute, DEFAULT_COUPLED_FORCING);
  eng.control({ throttle: 0.8, autopilot: true });
  eng.advance(20);

  const html = coupledVoyagePanel(comp, 'coupled-v2', eng.telemetry);
  assert.ok(html.includes('id="coupled-voyage-panel"'));
  assert.ok(html.includes('id="coupled-speed-chart"'));
  assert.ok(html.includes('id="coupled-xte-chart"'));
  assert.ok(html.includes('id="coupled-comparison-table"'));
  assert.ok(html.includes('role="region"'));
  assert.ok(html.includes('scope="col"'));
  assert.ok(html.includes('선종 경험식 참조 · 실선 시운전 미보정'));

  const csv = coupledVoyageCsv(comp);
  assert.ok(csv.startsWith('\uFEFFelapsed_s,nomoto_speed_kn,coupled_los_stw_kn,coupled_los_sog_kn,'));
  const lines = csv.slice(1).split('\n');
  assert.equal(lines.length, comp.samples.length + 1);
  assert.equal(lines[0]!.split(',').length, 20);

  const rec = eng.exportRecord();
  const checked = validateCoupledArchiveRecord(rec, [syntheticShip], eastRoute, baseMission.routeId);
  assert.equal(checked.engineVersion, COUPLED_ENGINE_VERSION);
  assert.throws(() => validateCoupledArchiveRecord(rec, [syntheticShip], eastRoute, 'wrong-route'));
});
