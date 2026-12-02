import assert from 'node:assert/strict';
import test from 'node:test';
import { angleDifference, geodesicDirect, geodesicInverse, localOffsetM, normalizeHeading, routeDistanceM } from '../../src/core';

const near = (actual: number, expected: number, tolerance: number) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}`);

test('WGS84 equatorial one-degree distance matches ellipsoid semi-major-axis arc', () => {
  const inverse = geodesicInverse({ lat: 0, lon: 0 }, { lat: 0, lon: 1 });
  near(inverse.distanceM, 6_378_137 * Math.PI / 180, 1e-8);
  near(inverse.initialBearingDeg, 90, 1e-12);
});

test('near-antipodal official GeographicLib Wellington-Salamanca example converges', () => {
  // https://geographiclib.sourceforge.io/html/js/tutorial-3-examples.html
  const inverse = geodesicInverse({ lat: -41.32, lon: 174.81 }, { lat: 40.96, lon: -5.50 });
  near(inverse.distanceM, 19_959_679.267, 0.001);
});

test('date-line crossing takes the short 0.2-degree path; direct and local offsets agree', () => {
  const from = { lat: 0, lon: 179.9 }; const to = { lat: 0, lon: -179.9 };
  const inverse = geodesicInverse(from, to);
  near(inverse.distanceM, 6_378_137 * Math.PI / 180 * 0.2, 1e-7);
  const end = geodesicDirect(from, inverse.initialBearingDeg, inverse.distanceM);
  near(end.lat, to.lat, 1e-12); near(end.lon, to.lon, 1e-12);
  near(localOffsetM(from, to).eastM, inverse.distanceM, 1e-7);
  near(localOffsetM(from, to).northM, 0, 1e-7);
});

test('high latitude, pole crossing and long-distance inverse/direct round trips remain precise', () => {
  for (const [from, to] of [
    [{ lat: 89.9, lon: 170 }, { lat: 89.9, lon: -170 }],
    [{ lat: 89, lon: 0 }, { lat: 89, lon: 180 }],
    [{ lat: -70, lon: 179 }, { lat: 78, lon: -42 }],
  ]) {
    const inverse = geodesicInverse(from, to);
    const actual = geodesicDirect(from, inverse.initialBearingDeg, inverse.distanceM);
    near(geodesicInverse(actual, to).distanceM, 0, 1e-6);
  }
});

test('bearings and route lengths use a consistent clockwise-from-north convention', () => {
  assert.equal(normalizeHeading(-1), 359);
  assert.equal(angleDifference(1, 359), 2);
  assert.equal(angleDifference(359, 1), -2);
  const points = [{ lat: 0, lon: 0 }, { lat: 0, lon: 1 }, { lat: 0, lon: 2 }];
  near(routeDistanceM(points), 6_378_137 * Math.PI / 90, 1e-7);
  const backwards = geodesicDirect(points[0], 90, -100);
  assert.ok(backwards.lon < 0);
});

test('invalid geodesic input does not leak NaNs into a scene', () => {
  assert.throws(() => geodesicInverse({ lat: NaN, lon: 0 }, { lat: 0, lon: 0 }));
  assert.throws(() => geodesicDirect({ lat: 0, lon: 181 }, 0, 100));
  assert.throws(() => geodesicDirect({ lat: 0, lon: 0 }, Infinity, 100));
  assert.throws(() => geodesicDirect({ lat: 0, lon: 0 }, 0, Infinity));
});
