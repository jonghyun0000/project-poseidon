import GeographicLib from 'geographiclib-geodesic';
import type { Waypoint } from './types';

const WGS84 = GeographicLib.Geodesic.WGS84;
export const KNOT_MPS = 1852 / 3600;
export const DEG_TO_RAD = Math.PI / 180;

export function normalizeHeading(degrees: number): number {
  if (!Number.isFinite(degrees)) throw new Error('방위각은 유한한 수여야 합니다.');
  return ((degrees % 360) + 360) % 360;
}

export function angleDifference(targetDeg: number, currentDeg: number): number {
  return ((normalizeHeading(targetDeg) - normalizeHeading(currentDeg) + 540) % 360) - 180;
}

export function assertCoordinate(point: Waypoint): void {
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lon) ||
      point.lat < -90 || point.lat > 90 || point.lon < -180 || point.lon > 180) {
    throw new Error('WGS84 위도(-90~90°)·경도(-180~180°)를 확인하세요.');
  }
}

/** Karney's ellipsoidal inverse, not a planar/mean-radius approximation. */
export function geodesicInverse(from: Waypoint, to: Waypoint): {
  distanceM: number; initialBearingDeg: number; finalBearingDeg: number;
} {
  assertCoordinate(from);
  assertCoordinate(to);
  const result = WGS84.Inverse(from.lat, from.lon, to.lat, to.lon);
  return {
    distanceM: result.s12!,
    initialBearingDeg: normalizeHeading(result.azi1!),
    finalBearingDeg: normalizeHeading(result.azi2!),
  };
}

/** Positive distances move ahead; negative distances move astern along the azimuth. */
export function geodesicDirect(from: Waypoint, headingDeg: number, distanceM: number): Waypoint {
  assertCoordinate(from);
  if (!Number.isFinite(distanceM) || Math.abs(distanceM) > 100_000_000) {
    throw new Error('이동 거리는 유한한 값이며 절댓값 100,000 km 이하여야 합니다.');
  }
  const result = WGS84.Direct(from.lat, from.lon, normalizeHeading(headingDeg), distanceM);
  return { lat: result.lat2!, lon: result.lon2! };
}

export function routeDistanceM(waypoints: readonly Waypoint[]): number {
  let distance = 0;
  for (let index = 1; index < waypoints.length; index++) {
    distance += geodesicInverse(waypoints[index - 1], waypoints[index]).distanceM;
  }
  return distance;
}

/** Local east/north displacement about a floating origin, for rendering only. */
export function localOffsetM(origin: Waypoint, point: Waypoint): { eastM: number; northM: number } {
  const inverse = geodesicInverse(origin, point);
  const bearingRad = inverse.initialBearingDeg * DEG_TO_RAD;
  return { eastM: Math.sin(bearingRad) * inverse.distanceM, northM: Math.cos(bearingRad) * inverse.distanceM };
}
