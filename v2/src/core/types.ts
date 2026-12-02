/** All positions are WGS84 degrees; time is UTC; positive headings turn clockwise. */
export interface Waypoint { lat: number; lon: number }

export interface ShipSpec {
  id: string;
  name: string;
  type: string;
  style: string;
  lengthM: number;
  beamM: number;
  designDraftM: number | null;
  maxSpeedKn: number;
  /** Demonstration response constants, NOT measured full-scale manoeuvring coefficients. */
  accelSeconds: number;
  turnSeconds: number;
  sourceUrl: string;
  color: string;
}

export interface Mission {
  schemaVersion: 'poseidon-mission/1';
  id: string;
  shipId: string;
  routeId: string;
  departureUtc: string;
  draftM: number;
  /** Explicit visual sea scenario; NOT a forecast or a validated seakeeping input. */
  sea: { hsM: number; periodS: number; fromDeg: number };
}

export interface Controls {
  /** Signed demand in [-1,1]; reverse is limited to 25% of declared ahead speed. */
  throttle: number;
  /** Requested rudder in degrees, positive to starboard, [-35,35]. */
  rudderDeg: number;
  autopilot: boolean;
}

export interface SimulationState {
  elapsedS: number;
  lat: number;
  lon: number;
  headingDeg: number;
  /** Signed through-water speed. No currents or leeway are simulated. */
  speedMps: number;
  yawRateRad: number;
  /** Actual rate-limited rudder, distinct from the requested control. */
  rudderDeg: number;
  distanceM: number;
  /** Index of the next waypoint; remains at the final index after completion. */
  routeIndex: number;
  /** Arrived inside the final capture radius; does not claim safe berth or stopped. */
  complete: boolean;
  controls: Controls;
}

export interface ControlCommand { tick: number; controls: Controls }

export interface SimulationRecord {
  schemaVersion: 'poseidon-record/1';
  engineVersion: 'nomoto-demo/1';
  fixedStepS: 0.05;
  /** No random dynamics in v1. Reserved and required for future reproducibility. */
  seed: 0;
  ship: ShipSpec;
  mission: Mission;
  waypoints: Waypoint[];
  commands: ControlCommand[];
  /** Exact saved position in the clock, including the unconsumed fractional step. */
  cursor: { tick: number; remainderS: number };
}
