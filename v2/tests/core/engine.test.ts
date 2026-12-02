import assert from 'node:assert/strict';
import test from 'node:test';
import { Engine, geodesicDirect, geodesicInverse, KNOT_MPS, MAX_TICKS, parseRecordJSON, type Mission, type ShipSpec } from '../../src/core';

const ship: ShipSpec = {
  id: 'test-vessel', name: 'Test vessel (synthetic)', type: 'test', style: 'container',
  lengthM: 40, beamM: 10, designDraftM: 3, maxSpeedKn: 12,
  accelSeconds: 20, turnSeconds: 10, sourceUrl: 'https://example.org/synthetic-test-fixture', color: '#143f5b',
};
const mission: Mission = {
  schemaVersion: 'poseidon-mission/1', id: 'test-mission', shipId: ship.id, routeId: 'equator',
  departureUtc: '2026-10-14T00:00:00.000Z', draftM: 2.5, sea: { hsM: 1.5, periodS: 8, fromDeg: 270 },
};
const route = [{ lat: 0, lon: 0 }, { lat: 0, lon: 1 }];
const make = () => new Engine(ship, mission, route);
const advanceSeconds = (engine: Engine, seconds: number) => {
  for (let elapsed = 0; elapsed < seconds; elapsed += 60) engine.advance(Math.min(60, seconds - elapsed));
};
const near = (actual: number, expected: number, tolerance: number) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}; tolerance ${tolerance}`);

test('30 / 60 / 144 Hz produce bit-identical state with commands at identical simulation ticks', () => {
  const runs = [30, 60, 144].map(fps => {
    const engine = make();
    for (let segment = 0; segment < 4; segment++) {
      engine.control({ throttle: [1, 0.7, 0, -0.6][segment], rudderDeg: [0, 20, -20, 0][segment] });
      for (let frame = 0; frame < fps * 5; frame++) engine.advance(1 / fps);
    }
    assert.equal(engine.state.elapsedS, 20);
    return engine.state;
  });
  assert.deepEqual(runs[0], runs[1]);
  assert.deepEqual(runs[1], runs[2]);
});

test('fractional 13 ms frames accumulate; no time disappears between rendered frames', () => {
  const many = make(); const one = make();
  many.control({ throttle: 1 }); one.control({ throttle: 1 });
  for (let frame = 0; frame < 769; frame++) many.advance(0.013);
  one.advance(769 * 0.013);
  assert.equal(many.state.elapsedS, 9.950000000000001);
  assert.deepEqual(many.state, one.state);
  near(many.exportRecord().cursor.remainderS, 0.047, 1e-12);
  many.advance(0.003);
  assert.equal(many.state.elapsedS, 10);
});

test('a real sub-nanosecond remainder is not consumed before its fixed-step boundary', () => {
  const engine = make();
  engine.advance(0.05 - 1e-10);
  assert.equal(engine.state.elapsedS, 0);
  engine.advance(1e-10);
  assert.equal(engine.state.elapsedS, 0.05);
});

test('pause preserves unconsumed fractional time and scale does not change physics', () => {
  const paused = make();
  paused.control({ throttle: 0.8 });
  paused.advance(0.03);
  const before = paused.exportRecord();
  paused.advance(60, 0);
  assert.deepEqual(paused.exportRecord(), before);
  paused.advance(0.02);
  assert.equal(paused.state.elapsedS, 0.05);

  const normal = make(); const accelerated = make();
  normal.control({ throttle: 1, rudderDeg: 10 }); accelerated.control({ throttle: 1, rudderDeg: 10 });
  for (let i = 0; i < 600; i++) normal.advance(1 / 60);
  for (let i = 0; i < 30; i++) accelerated.advance(1 / 60, 20);
  assert.deepEqual(normal.state, accelerated.state);
});

test('straight surge agrees with the first-order analytical speed and integral of distance', () => {
  const engine = make();
  engine.control({ throttle: 1 });
  engine.advance(20);
  const terminalSpeed = ship.maxSpeedKn * KNOT_MPS;
  near(engine.state.speedMps, terminalSpeed * (1 - Math.exp(-1)), 1e-11);
  near(engine.state.distanceM, terminalSpeed * (20 - 20 * (1 - Math.exp(-1))), 1e-9);
  near(geodesicInverse(route[0], engine.state).distanceM, engine.state.distanceM, 1e-7);
  assert.equal(engine.elapsedUtc, '2026-10-14T00:00:20.000Z');
});

test('rudder actuator slews gradually; port/starboard are symmetric and turning loses speed', () => {
  const northRoute = [{ lat: 0, lon: 0 }, { lat: 2, lon: 0 }];
  const left = new Engine(ship, mission, northRoute); const right = new Engine(ship, mission, northRoute);
  const straight = new Engine(ship, mission, northRoute);
  left.control({ throttle: 1, rudderDeg: -20 }); right.control({ throttle: 1, rudderDeg: 20 }); straight.control({ throttle: 1 });
  right.advance(0.05);
  near(right.state.rudderDeg, 0.2, 1e-12);
  left.advance(0.05); straight.advance(0.05);
  advanceSeconds(left, 120); advanceSeconds(right, 120); advanceSeconds(straight, 120);
  assert.ok(left.state.yawRateRad < 0 && right.state.yawRateRad > 0);
  near(left.state.lat, right.state.lat, 1e-12);
  near(left.state.lon, -right.state.lon, 1e-12);
  assert.ok(right.state.speedMps < straight.state.speedMps);
});

test('neutral propulsion decelerates, reversal crosses zero, reverse rudder yaw has opposite sign', () => {
  const engine = make();
  engine.control({ throttle: 1 }); advanceSeconds(engine, 120);
  const aheadSpeed = engine.state.speedMps;
  engine.control({ throttle: 0 }); advanceSeconds(engine, 60);
  assert.ok(engine.state.speedMps > 0 && engine.state.speedMps < aheadSpeed / 100);
  const distanceBefore = engine.state.distanceM;
  engine.control({ throttle: -1, rudderDeg: 20 }); advanceSeconds(engine, 120);
  assert.ok(engine.state.speedMps < 0);
  assert.ok(engine.state.speedMps >= -ship.maxSpeedKn * KNOT_MPS * 0.25);
  assert.ok(engine.state.yawRateRad < 0);
  assert.ok(engine.state.distanceM > distanceBefore);
});

test('straight route following arrives without teleportation and commands neutral propulsion at completion', () => {
  const end = geodesicDirect(route[0], 90, 150);
  const engine = new Engine(ship, mission, [route[0], end]);
  engine.control({ throttle: 0.75, autopilot: true });
  advanceSeconds(engine, 240);
  assert.equal(engine.state.complete, true);
  assert.ok(geodesicInverse(engine.state, end).distanceM < 15);
  assert.ok(engine.state.distanceM > 140 && engine.state.distanceM < 165);
  assert.ok(engine.state.speedMps < 0.01);
});

test('route follower advances its waypoint and completes a right-angle route', () => {
  const first = geodesicDirect(route[0], 90, 400);
  const final = geodesicDirect(first, 0, 400);
  const engine = new Engine(ship, mission, [route[0], first, final]);
  engine.control({ throttle: 0.7, autopilot: true });
  advanceSeconds(engine, 1200);
  assert.equal(engine.state.routeIndex, 2);
  assert.equal(engine.state.complete, true);
  assert.ok(geodesicInverse(engine.state, final).distanceM < 15);
  // A manoeuvring path should not collapse to the two straight route segments.
  assert.ok(engine.state.distanceM > 800 && engine.state.distanceM < 1200);
});

test('engine crosses the antimeridian and high latitude positions remain finite', () => {
  const crossing = new Engine(ship, mission, [{ lat: 0, lon: 179.9999 }, { lat: 0, lon: -179 }]);
  crossing.control({ throttle: 1 }); crossing.advance(60);
  assert.ok(crossing.state.lon < -179 && crossing.state.lon >= -180);
  const high = new Engine(ship, mission, [{ lat: 89, lon: 170 }, { lat: 89, lon: -170 }]);
  high.control({ throttle: 1, autopilot: true }); advanceSeconds(high, 600);
  for (const field of ['lat', 'lon', 'headingDeg', 'speedMps'] as const) assert.ok(Number.isFinite(high.state[field]));
  assert.ok(high.state.lat > 88 && high.state.lat <= 90);
});

test('record replay restores all physics, boundary commands, snapshots and fractional time', () => {
  const engine = make();
  engine.control({ throttle: 0.9 }); engine.advance(12.013);
  engine.control({ rudderDeg: 25 }); engine.advance(6.007);
  engine.control({ throttle: -0.4 }); engine.advance(15.013);
  engine.control({ rudderDeg: -5 }); // A boundary command must survive even without another step.
  const record = parseRecordJSON(JSON.stringify(engine.exportRecord()));
  const restored = Engine.replay(record);
  assert.deepEqual(restored.state, engine.state);
  assert.deepEqual(restored.exportRecord(), engine.exportRecord());
  engine.advance(0.017); restored.advance(0.017);
  assert.deepEqual(restored.state, engine.state);
});

test('saved integer cursor is authoritative even for a remainder within one ULP of a full step', () => {
  const record = make().exportRecord();
  record.cursor.remainderS = 0.05 - Number.EPSILON / 32;
  const restored = Engine.replay(record);
  assert.equal(restored.state.elapsedS, 0);
  assert.deepEqual(restored.exportRecord(), record);
  restored.advance(Number.EPSILON / 32);
  assert.equal(restored.state.elapsedS, 0.05);
});

test('seek uses existing commands, seek-resume preserves them, editing forks at the selected tick', () => {
  const engine = make(); engine.control({ throttle: 1 }); engine.advance(10);
  engine.control({ rudderDeg: 25 }); engine.advance(10);
  const finalState = engine.state;
  engine.seek(5); assert.equal(engine.state.controls.rudderDeg, 0);
  engine.advance(15); assert.deepEqual(engine.state, finalState);
  engine.seek(20); assert.deepEqual(engine.state, finalState);
  engine.seek(5); engine.control({ throttle: -0.5, rudderDeg: -10 });
  assert.equal(engine.durationS, 5);
  engine.advance(15);
  assert.notDeepEqual(engine.state, finalState);
  assert.deepEqual(Engine.replay(engine.exportRecord()).state, engine.state);
  assert.equal(engine.exportRecord().commands.length, 2);
});

test('replay atStart preserves history without integrating it; sequential forward seeks integrate each tick once', () => {
  const original = make(); original.control({ throttle: 1 }); original.advance(5);
  original.control({ rudderDeg: 15 }); original.advance(10.017);
  const restored = Engine.replay(original.exportRecord(), { atStart: true });
  assert.equal(restored.state.elapsedS, 0);
  near(restored.durationS, 15.017, 1e-12);
  assert.equal(restored.state.controls.throttle, 1);
  // Count actual integration work to catch a quadratic seek regression without
  // a hardware-dependent timing threshold. This does not inspect physics math.
  const integrator = restored as unknown as { step: () => void };
  const originalStep = integrator.step.bind(restored);
  let integrations = 0;
  integrator.step = () => { integrations++; originalStep(); };
  for (let tick = 1; tick <= 300; tick++) restored.seek(tick * 0.05);
  restored.seek(restored.durationS);
  assert.equal(integrations, 300);
  assert.deepEqual(restored.state, original.state);
  assert.deepEqual(restored.exportRecord(), original.exportRecord());
  restored.seek(2);
  assert.equal(restored.state.elapsedS, 2);
  assert.equal(restored.state.controls.rudderDeg, 0);
});

test('reset clears dynamics and command history; consumers cannot mutate engine inputs or state', () => {
  const mutableShip = { ...ship }; const mutableMission = { ...mission, sea: { ...mission.sea } };
  const mutableRoute = route.map(point => ({ ...point }));
  const engine = new Engine(mutableShip, mutableMission, mutableRoute);
  mutableShip.lengthM = 999; mutableMission.sea.hsM = 22; mutableRoute[0].lat = 42;
  assert.equal(engine.ship.lengthM, 40); assert.equal(engine.mission.sea.hsM, 1.5); assert.equal(engine.waypoints[0].lat, 0);
  assert.throws(() => { engine.state.lat = 12; });
  assert.throws(() => { engine.state.controls.throttle = 1; });
  engine.control({ throttle: 1 }); engine.advance(10); engine.reset();
  assert.deepEqual(engine.state, make().state);
  assert.equal(engine.exportRecord().commands.length, 1);
});

test('invalid control and timing inputs are rejected atomically', () => {
  const engine = make(); const before = engine.exportRecord();
  for (const value of [NaN, Infinity, -Infinity, 1.01, -1.01]) assert.throws(() => engine.control({ throttle: value }));
  assert.throws(() => engine.control({ rudderDeg: 36 }));
  assert.throws(() => engine.control({ autopilot: 'yes' as unknown as boolean }));
  assert.throws(() => engine.control({ unexpected: true } as never));
  for (const value of [NaN, Infinity, -1, 61]) assert.throws(() => engine.advance(value));
  for (const value of [NaN, Infinity, -1, 241]) assert.throws(() => engine.advance(1, value));
  assert.deepEqual(engine.exportRecord(), before);
});

test('malformed, future-version, oversized and inconsistent records are rejected before replay', () => {
  const valid = make().exportRecord();
  const corruptions: Array<(record: any) => void> = [
    r => { r.schemaVersion = 'poseidon-record/2'; }, r => { r.engineVersion = 'new-physics'; },
    r => { r.fixedStepS = 0.1; }, r => { r.seed = 1; }, r => { r.ship.maxSpeedKn = NaN; },
    r => { r.mission.shipId = 'some-other-vessel'; }, r => { r.mission.departureUtc = '2026-02-30T00:00:00Z'; },
    r => { r.mission.departureUtc = '2026-10-14T09:00:00+09:00'; }, r => { r.mission.sea.hsM = null; },
    r => { r.waypoints[0].lat = 91; }, r => { r.waypoints[1] = r.waypoints[0]; },
    r => { r.waypoints = Array(20_001).fill({ lat: 0, lon: 0 }); },
    r => { r.commands = []; }, r => { r.commands.push(r.commands[0]); },
    r => { r.commands[0].controls.throttle = 2; }, r => { r.commands[0].tick = 1; },
    r => { r.commands = Array(20_001).fill(r.commands[0]); },
    r => { r.cursor.tick = 0.5; }, r => { r.cursor.tick = MAX_TICKS + 1; },
    r => { r.cursor.remainderS = 0.05; }, r => { r.cursor.remainderS = -0.01; },
    r => { r.unexpected = 'not supported'; },
  ];
  for (const corrupt of corruptions) {
    const record = structuredClone(valid); corrupt(record);
    assert.throws(() => Engine.replay(record));
  }
  assert.throws(() => parseRecordJSON('{'));
  assert.throws(() => parseRecordJSON(' '.repeat(5 * 1024 * 1024 + 1)));
  assert.throws(() => new Engine(ship, { ...mission, shipId: 'wrong' }, route));
});

test('changing visual sea state does not falsely alter unvalidated vessel dynamics', () => {
  const calm = make(); const rough = new Engine(ship, { ...mission, sea: { hsM: 4, periodS: 10, fromDeg: 90 } }, route);
  calm.control({ throttle: 1, rudderDeg: 10 }); rough.control({ throttle: 1, rudderDeg: 10 });
  calm.advance(60); rough.advance(60);
  assert.deepEqual(calm.state, rough.state);
});
