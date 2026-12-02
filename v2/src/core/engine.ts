import type { ControlCommand, Controls, Mission, ShipSpec, SimulationRecord, SimulationState, Waypoint } from './types';
import { angleDifference, DEG_TO_RAD, geodesicDirect, geodesicInverse, KNOT_MPS, normalizeHeading } from './geodesy';
import { ENGINE_VERSION, finiteNumber, FIXED_STEP_S, MAX_COMMANDS, MAX_TICKS, validateControls, validateMission, validateRecord, validateShip, validateWaypoints } from './validation';

const DEFAULT_CONTROLS: Controls = { throttle: 0, rudderDeg: 0, autopilot: false };
const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

function tickAt(elapsedS: number, accumulatedTicks = elapsedS / FIXED_STEP_S): number {
  const quotient = elapsedS / FIXED_STEP_S;
  const nearest = Math.round(quotient);
  // Correct representational noise only, rather than consuming a real fraction
  // before its boundary with a fixed absolute epsilon.
  const tolerance = Number.EPSILON * 4 * Math.max(1, Math.abs(quotient), Math.abs(accumulatedTicks));
  return Math.abs(quotient - nearest) <= tolerance ? nearest : Math.floor(quotient);
}

/**
 * Deterministic demonstration of first-order Nomoto yaw dynamics: T dr/dt+r=Kδ.
 * Structure reference: Fossen & Strand (1998), tutorial on nonlinear ship control:
 * https://www.fossen.biz/publications/1998%20Fossen%20and%20Strand%20TUTORIAL%20CAMS.pdf
 *
 * Coefficients below are explicitly author-selected DEMONSTRATION estimates.
 * They have NOT been identified from any named vessel's sea trials. Surge,
 * reverse response, rudder slew, turning drag and point-following are likewise
 * illustrative. There are no currents, wind forces, waves, sway, squat, UKC,
 * land collisions, propulsion power curves or validated stopping/turning claims.
 * The visual sea scenario must never be described as a validated seakeeping model.
 */
export class Engine {
  readonly ship: ShipSpec;
  readonly mission: Mission;
  readonly waypoints: readonly Waypoint[];
  private s: SimulationState;
  private tick = 0;
  private remainderS = 0;
  private recordedEndS = 0;
  private commands: ControlCommand[] = [{ tick: 0, controls: { ...DEFAULT_CONTROLS } }];
  private commandIndex = 0;

  constructor(ship: ShipSpec, mission: Mission, waypoints: readonly Waypoint[]) {
    this.ship = Object.freeze(validateShip(ship));
    const checkedMission = validateMission(mission);
    if (checkedMission.shipId !== this.ship.id) throw new Error('임무와 선박 ID가 일치하지 않습니다.');
    if (checkedMission.draftM > this.ship.beamM) throw new Error('흘수가 선폭을 초과할 수 없습니다.');
    this.mission = Object.freeze({ ...checkedMission, sea: Object.freeze(checkedMission.sea) });
    this.waypoints = Object.freeze(validateWaypoints(waypoints).map(point => Object.freeze(point)));
    this.s = this.initialState();
  }

  /** Copies prevent renderers and consumers from mutating the authoritative state. */
  get state(): SimulationState {
    return Object.freeze({ ...this.s, controls: Object.freeze({ ...this.s.controls }) });
  }

  get elapsedUtc(): string {
    return new Date(Date.parse(this.mission.departureUtc) + this.s.elapsedS * 1_000).toISOString();
  }

  /** Includes the fraction waiting for the next fixed simulation step. */
  get clockElapsedS(): number { return this.tick * FIXED_STEP_S + this.remainderS; }
  get durationS(): number { return this.recordedEndS; }

  private initialState(): SimulationState {
    const start = this.waypoints[0];
    return {
      elapsedS: 0, lat: start.lat, lon: start.lon,
      headingDeg: geodesicInverse(start, this.waypoints[1]).initialBearingDeg,
      speedMps: 0, yawRateRad: 0, rudderDeg: 0, distanceM: 0,
      routeIndex: 1, complete: false, controls: { ...DEFAULT_CONTROLS },
    };
  }

  /**
   * Commands are quantized to the current integer tick. A command issued between
   * ticks affects the next complete 0.05 s step. Editing after seek forks history.
   */
  control(patch: Partial<Controls>): SimulationState {
    const checked = validateControls(patch, true);
    const controls = { ...this.s.controls, ...checked };
    if (Object.keys(checked).length === 0 ||
        (controls.throttle === this.s.controls.throttle && controls.rudderDeg === this.s.controls.rudderDeg && controls.autopilot === this.s.controls.autopilot)) return this.state;
    const retained = this.commands.filter(command => command.tick < this.tick);
    if (retained.length >= MAX_COMMANDS) throw new Error('조작 기록의 최대 개수를 초과했습니다. 새 임무를 시작하세요.');
    this.commands = [...retained, { tick: this.tick, controls: { ...controls } }];
    this.commandIndex = this.commands.length - 1;
    this.s.controls = controls;
    this.recordedEndS = this.clockElapsedS;
    return this.state;
  }

  /**
   * No frame delta is discarded or capped silently. Oversized input is rejected.
   * Scale 0 is pause and preserves the fractional accumulator. Separating the
   * small remainder from integer ticks avoids subtracting two large timestamps.
   */
  advance(realDeltaS: number, timeScale = 1): SimulationState {
    finiteNumber(realDeltaS, '프레임 시간(s)', 0, 60);
    finiteNumber(timeScale, '시간 배속', 0, 240);
    const simulatedDeltaS = realDeltaS * timeScale;
    if (simulatedDeltaS === 0) return this.state;
    const requested = this.clockElapsedS + simulatedDeltaS;
    if (requested > MAX_TICKS * FIXED_STEP_S) throw new Error('시연 기록은 최대 14일의 시뮬레이션 시간을 지원합니다.');
    const accumulatedS = this.remainderS + simulatedDeltaS;
    const addedTicks = tickAt(accumulatedS, this.tick + accumulatedS / FIXED_STEP_S);
    const targetTick = this.tick + addedTicks;
    // A tiny negative result can occur only when tickAt corrects an ULP-sized error.
    this.remainderS = Math.max(0, accumulatedS - addedTicks * FIXED_STEP_S);
    while (this.tick < targetTick) this.step();
    this.recordedEndS = Math.max(this.recordedEndS, this.clockElapsedS);
    return this.state;
  }

  /** Restart the same mission with neutral controls and discard its command history. */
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
    this.s = this.initialState();
    this.applyCommands();
  }

  private applyCommands(): void {
    while (this.commandIndex + 1 < this.commands.length && this.commands[this.commandIndex + 1].tick <= this.tick) {
      this.commandIndex++;
    }
    this.s.controls = { ...this.commands[this.commandIndex].controls };
  }

  /** Replay to an existing timeline position; subsequent control() creates a branch. */
  seek(elapsedS: number): SimulationState {
    finiteNumber(elapsedS, '재생 시각(s)', 0, this.recordedEndS);
    const targetTick = tickAt(elapsedS);
    if (targetTick < this.tick) this.resetClock();
    while (this.tick < targetTick) this.step();
    this.remainderS = Math.max(0, elapsedS - targetTick * FIXED_STEP_S);
    return this.state;
  }

  exportRecord(): SimulationRecord {
    return {
      schemaVersion: 'poseidon-record/1', engineVersion: ENGINE_VERSION, fixedStepS: FIXED_STEP_S, seed: 0,
      ship: { ...this.ship }, mission: { ...this.mission, sea: { ...this.mission.sea } },
      waypoints: this.waypoints.map(point => ({ ...point })),
      commands: this.commands.filter(command => command.tick <= this.tick).map(command => ({ tick: command.tick, controls: { ...command.controls } })),
      cursor: { tick: this.tick, remainderS: this.remainderS },
    };
  }

  /** Strictly validate, then reconstruct by running the saved fixed-tick commands. */
  static replay(value: unknown, options: { atStart?: boolean } = {}): Engine {
    const record = validateRecord(value);
    const engine = new Engine(record.ship, record.mission, record.waypoints);
    engine.commands = record.commands;
    engine.recordedEndS = record.cursor.tick * FIXED_STEP_S + record.cursor.remainderS;
    engine.resetClock();
    // The serialized integer tick is authoritative, even if adding the fraction
    // to a large elapsed time would round across a step boundary in IEEE 754.
    if (!options.atStart) {
      while (engine.tick < record.cursor.tick) engine.step();
      engine.remainderS = record.cursor.remainderS;
    }
    return engine;
  }

  private updateRoute(): void {
    if (this.s.complete) return;
    const finalIndex = this.waypoints.length - 1;
    while (true) {
      const captureM = this.s.routeIndex === finalIndex ? Math.max(5, this.ship.lengthM * 0.03) : Math.max(12, this.ship.lengthM * 0.15);
      const remaining = geodesicInverse(this.s, this.waypoints[this.s.routeIndex]).distanceM;
      if (remaining > captureM) return;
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
    const maxSpeedMps = this.ship.maxSpeedKn * KNOT_MPS;

    if (s.controls.autopilot && throttle >= 0) {
      if (s.complete) {
        throttle = 0;
        rudderDemand = 0;
      } else {
        const target = geodesicInverse(s, this.waypoints[s.routeIndex]);
        const errorDeg = angleDifference(target.initialBearingDeg, s.headingDeg);
        // Demonstration PD course control; does not certify channel keeping.
        rudderDemand = clamp(errorDeg * 1.35 - s.yawRateRad / DEG_TO_RAD * this.ship.turnSeconds * 1.8, -35, 35);
        // Route following is ahead-only; a deliberate reverse demand remains manual.
        if (throttle > 0) {
          throttle *= clamp(1 - Math.abs(errorDeg) / 180, 0.2, 1);
          if (s.routeIndex === this.waypoints.length - 1) {
            const captureM = Math.max(5, this.ship.lengthM * 0.03);
            const speedBudget = Math.max(0.02, (target.distanceM - captureM) / (this.ship.accelSeconds * 0.55 * 1.5));
            throttle = Math.min(throttle, speedBudget / maxSpeedMps);
          }
        }
      }
    }

    // Finite actuator rate. No instantaneous rudder teleport when input changes.
    const rudderRateDegS = clamp(120 / this.ship.turnSeconds, 0.7, 4);
    s.rudderDeg += clamp(rudderDemand - s.rudderDeg, -rudderRateDegS * FIXED_STEP_S, rudderRateDegS * FIXED_STEP_S);

    const turningFactor = 1 - 0.25 * Math.abs(s.rudderDeg) / 35;
    const targetSpeedMps = throttle * maxSpeedMps * (throttle < 0 ? 0.25 : 1) * turningFactor;
    const surgeTauS = this.ship.accelSeconds * (Math.abs(targetSpeedMps) > Math.abs(s.speedMps) && Math.sign(targetSpeedMps) === Math.sign(s.speedMps || targetSpeedMps) ? 1 : 0.55);
    const previousSpeed = s.speedMps;
    const surgeDecay = Math.exp(-FIXED_STEP_S / surgeTauS);
    s.speedMps = targetSpeedMps + (previousSpeed - targetSpeedMps) * surgeDecay;
    const signedDistanceM = targetSpeedMps * FIXED_STEP_S + (previousSpeed - targetSpeedMps) * surgeTauS * (1 - surgeDecay);
    // Preserve travelled distance through a velocity sign change inside the step.
    let travelledM = Math.abs(signedDistanceM);
    if (previousSpeed * s.speedMps < 0) {
      const zeroAtS = -surgeTauS * Math.log(-targetSpeedMps / (previousSpeed - targetSpeedMps));
      const beforeZeroM = targetSpeedMps * zeroAtS + (previousSpeed - targetSpeedMps) * surgeTauS * (1 - Math.exp(-zeroAtS / surgeTauS));
      travelledM = Math.abs(beforeZeroM) + Math.abs(signedDistanceM - beforeZeroM);
    }

    const nomotoK = 0.6 * ((previousSpeed + s.speedMps) / 2) / this.ship.lengthM;
    const targetYawRad = nomotoK * s.rudderDeg * DEG_TO_RAD;
    const yawDecay = Math.exp(-FIXED_STEP_S / this.ship.turnSeconds);
    const yawDeltaRad = targetYawRad * FIXED_STEP_S + (s.yawRateRad - targetYawRad) * this.ship.turnSeconds * (1 - yawDecay);
    s.yawRateRad = targetYawRad + (s.yawRateRad - targetYawRad) * yawDecay;
    const midpointHeading = normalizeHeading(s.headingDeg + yawDeltaRad / DEG_TO_RAD / 2);
    if (signedDistanceM !== 0) {
      const next = geodesicDirect(s, midpointHeading, signedDistanceM);
      s.lat = next.lat;
      s.lon = next.lon;
    }
    s.headingDeg = normalizeHeading(s.headingDeg + yawDeltaRad / DEG_TO_RAD);
    s.distanceM += travelledM;
    this.tick++;
    s.elapsedS = this.tick * FIXED_STEP_S;
    this.updateRoute();
    this.applyCommands();
  }
}
