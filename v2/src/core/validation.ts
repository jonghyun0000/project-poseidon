import type { Controls, Mission, ShipSpec, SimulationRecord, Waypoint } from './types';
import { assertCoordinate, geodesicInverse } from './geodesy';

export const FIXED_STEP_S = 0.05 as const;
export const ENGINE_VERSION = 'nomoto-demo/1' as const;
export const MAX_RECORD_BYTES = 5 * 1024 * 1024;
export const MAX_WAYPOINTS = 20_000;
export const MAX_COMMANDS = 20_000;
/** 14 simulated days. Replay is deliberately bounded; long synchronous seeks can be slow. */
export const MAX_TICKS = 14 * 24 * 60 * 60 / FIXED_STEP_S;

function object(value: unknown, label: string, keys: readonly string[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new Error(`${label}: 객체 형식이 아닙니다.`);
  }
  const result = value as Record<string, unknown>;
  if (Object.keys(result).some(key => !keys.includes(key))) throw new Error(`${label}: 지원하지 않는 필드가 있습니다.`);
  return result;
}

export function finiteNumber(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label}: ${min}~${max} 범위의 유한한 수가 필요합니다.`);
  }
  return value;
}

function text(value: unknown, label: string, maxLength = 200): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > maxLength || /[\u0000-\u001f]/.test(value)) {
    throw new Error(`${label}: 올바른 문자열이 필요합니다.`);
  }
  return value;
}

export function validateShip(value: unknown): ShipSpec {
  const ship = object(value, '선박', ['id', 'name', 'type', 'style', 'lengthM', 'beamM', 'designDraftM', 'maxSpeedKn', 'accelSeconds', 'turnSeconds', 'sourceUrl', 'color']);
  const lengthM = finiteNumber(ship.lengthM, '전장(m)', 3, 5_000);
  const beamM = finiteNumber(ship.beamM, '선폭(m)', 1, Math.min(lengthM, 1_000));
  const sourceUrl = text(ship.sourceUrl, '선박 출처', 2048);
  if (!/^https?:\/\//.test(sourceUrl)) throw new Error('선박 출처는 HTTP(S) URL이어야 합니다.');
  try { new URL(sourceUrl); } catch { throw new Error('선박 출처 URL을 확인하세요.'); }
  const color = text(ship.color, '선체 색상', 7);
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error('선체 색상은 #RRGGBB 형식이어야 합니다.');
  return {
    id: text(ship.id, '선박 ID'), name: text(ship.name, '선박명'), type: text(ship.type, '선종'), style: text(ship.style, '선박 형상'),
    lengthM, beamM,
    designDraftM: ship.designDraftM === null ? null : finiteNumber(ship.designDraftM, '설계 흘수(m)', 0.1, Math.min(beamM, 100)),
    maxSpeedKn: finiteNumber(ship.maxSpeedKn, '최대 속력(kn)', 0.1, 100),
    accelSeconds: finiteNumber(ship.accelSeconds, '가속 시상수(s)', 0.1, 7_200),
    turnSeconds: finiteNumber(ship.turnSeconds, '선회 시상수(s)', 0.1, 3_600),
    sourceUrl, color,
  };
}

export function validateMission(value: unknown): Mission {
  const mission = object(value, '임무', ['schemaVersion', 'id', 'shipId', 'routeId', 'departureUtc', 'draftM', 'sea']);
  if (mission.schemaVersion !== 'poseidon-mission/1') throw new Error('지원하지 않는 임무 판본입니다.');
  const departureUtc = text(mission.departureUtc, 'UTC 출항 시각', 24);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(departureUtc)) {
    throw new Error('출항 시각은 UTC ISO 8601 형식이어야 합니다.');
  }
  const departureMillis = Date.parse(departureUtc);
  if (!Number.isFinite(departureMillis) || departureMillis < Date.UTC(1970, 0, 1) || departureMillis >= Date.UTC(2201, 0, 1)) {
    throw new Error('출항 시각은 1970~2200년의 유효한 UTC 시각이어야 합니다.');
  }
  const normalizedUtc = new Date(departureMillis).toISOString();
  const canonicalInput = departureUtc.length === 20 ? departureUtc.slice(0, -1) + '.000Z' : departureUtc;
  if (normalizedUtc !== canonicalInput) throw new Error('실제 달력에 존재하는 출항 시각을 입력하세요.');
  const sea = object(mission.sea, '해상 시나리오', ['hsM', 'periodS', 'fromDeg']);
  return {
    schemaVersion: 'poseidon-mission/1', id: text(mission.id, '임무 ID'),
    shipId: text(mission.shipId, '선박 ID'), routeId: text(mission.routeId, '항로 ID'), departureUtc: normalizedUtc,
    draftM: finiteNumber(mission.draftM, '흘수(m)', 0.1, 100),
    sea: {
      hsM: finiteNumber(sea.hsM, '유의파고(m)', 0, 30),
      periodS: finiteNumber(sea.periodS, '파주기(s)', 1, 40),
      fromDeg: finiteNumber(sea.fromDeg, '파향(°; from)', 0, 359.999999999),
    },
  };
}

export function validateWaypoints(value: unknown): Waypoint[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > MAX_WAYPOINTS) {
    throw new Error(`항로는 2~${MAX_WAYPOINTS}개 지점을 포함해야 합니다.`);
  }
  const waypoints = value.map((point, index) => {
    const record = object(point, `항로 지점 ${index}`, ['lat', 'lon']);
    const waypoint = {
      lat: finiteNumber(record.lat, '위도', -90, 90), lon: finiteNumber(record.lon, '경도', -180, 180),
    };
    assertCoordinate(waypoint);
    return waypoint;
  });
  for (let index = 1; index < waypoints.length; index++) {
    if (geodesicInverse(waypoints[index - 1], waypoints[index]).distanceM < 0.1) {
      throw new Error(`연속 항로 지점 ${index - 1}·${index}가 겹칩니다(0.1 m 미만).`);
    }
  }
  return waypoints;
}

export function validateControls(value: unknown, partial = false): Partial<Controls> {
  const controls = object(value, '조작', ['throttle', 'rudderDeg', 'autopilot']);
  const result: Partial<Controls> = {};
  if (!partial || 'throttle' in controls) result.throttle = finiteNumber(controls.throttle, '추진 명령', -1, 1);
  if (!partial || 'rudderDeg' in controls) result.rudderDeg = finiteNumber(controls.rudderDeg, '타각(°)', -35, 35);
  if (!partial || 'autopilot' in controls) {
    if (typeof controls.autopilot !== 'boolean') throw new Error('항로 추종은 참/거짓이어야 합니다.');
    result.autopilot = controls.autopilot;
  }
  return result;
}

export function validateRecord(value: unknown): SimulationRecord {
  const record = object(value, '저장 기록', ['schemaVersion', 'engineVersion', 'fixedStepS', 'seed', 'ship', 'mission', 'waypoints', 'commands', 'cursor']);
  if (record.schemaVersion !== 'poseidon-record/1' || record.engineVersion !== ENGINE_VERSION || record.fixedStepS !== FIXED_STEP_S || record.seed !== 0) {
    throw new Error('지원하지 않는 기록·엔진 판본, 계산 간격 또는 시드입니다.');
  }
  const cursor = object(record.cursor, '재생 위치', ['tick', 'remainderS']);
  const tick = finiteNumber(cursor.tick, '저장 tick', 0, MAX_TICKS);
  if (!Number.isSafeInteger(tick)) throw new Error('저장 tick은 정수여야 합니다.');
  const remainderS = finiteNumber(cursor.remainderS, '남은 계산 시간(s)', 0, FIXED_STEP_S);
  if (remainderS >= FIXED_STEP_S || (tick === MAX_TICKS && remainderS !== 0)) throw new Error('남은 계산 시간이 올바르지 않습니다.');
  if (!Array.isArray(record.commands) || record.commands.length < 1 || record.commands.length > MAX_COMMANDS) {
    throw new Error(`조작 기록은 1~${MAX_COMMANDS}개여야 합니다.`);
  }
  let previousTick = -1;
  const commands = record.commands.map((value, index) => {
    const command = object(value, `조작 기록 ${index}`, ['tick', 'controls']);
    const commandTick = finiteNumber(command.tick, '조작 tick', 0, tick);
    if (!Number.isSafeInteger(commandTick) || commandTick <= previousTick || (index === 0 && commandTick !== 0)) {
      throw new Error('조작 기록은 tick 0에서 시작하고 중복 없이 시간순이어야 합니다.');
    }
    previousTick = commandTick;
    return { tick: commandTick, controls: validateControls(command.controls) as Controls };
  });
  const ship = validateShip(record.ship);
  const mission = validateMission(record.mission);
  if (ship.id !== mission.shipId || mission.draftM > ship.beamM) throw new Error('임무의 선박 또는 흘수 설정이 선박 스냅샷과 일치하지 않습니다.');
  return {
    schemaVersion: 'poseidon-record/1', engineVersion: ENGINE_VERSION, fixedStepS: FIXED_STEP_S, seed: 0,
    ship, mission, waypoints: validateWaypoints(record.waypoints), commands, cursor: { tick, remainderS },
  };
}

/** Apply the file-size cap before parsing. Object callers must still pass validateRecord. */
export function parseRecordJSON(json: string): SimulationRecord {
  if (typeof json !== 'string' || json.length > MAX_RECORD_BYTES || new TextEncoder().encode(json).byteLength > MAX_RECORD_BYTES) {
    throw new Error('저장 기록은 UTF-8 기준 5 MiB 이하여야 합니다.');
  }
  let value: unknown;
  try { value = JSON.parse(json); } catch { throw new Error('유효한 JSON 저장 기록이 아닙니다.'); }
  return validateRecord(value);
}
