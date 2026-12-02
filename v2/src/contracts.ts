import type { ShipSpec, SimulationRecord, Waypoint } from './core/types';
import { validateRecord } from './core/validation';
import type { Ship } from './data';

export const ROUTE_ID='83bba3dc194d570a7239004f2e2a2c6871702faab4c18f6fc87c9931231a2a50';
/** Explicit UI/domain boundary: provenance metadata must not leak into solver input. */
export function toShipSpec(s:ShipSpec):ShipSpec {
  return {id:s.id,name:s.name,type:s.type,style:s.style,lengthM:s.lengthM,beamM:s.beamM,
    designDraftM:s.designDraftM,maxSpeedKn:s.maxSpeedKn,accelSeconds:s.accelSeconds,
    turnSeconds:s.turnSeconds,sourceUrl:s.sourceUrl,color:s.color};
}
export function validateArchiveRecord(value:unknown,ships:Ship[],waypoints:Waypoint[],routeId=ROUTE_ID):SimulationRecord {
  const record=validateRecord(value);
  if(record.mission.routeId!==routeId||record.waypoints.length!==waypoints.length||
    record.waypoints.some((p,i)=>p.lat!==waypoints[i].lat||p.lon!==waypoints[i].lon))
    throw new Error('기록의 항로 판본 또는 좌표가 선택한 고정 후보과 다릅니다.');
  const source=ships.find(s=>s.id===record.ship.id);
  if(!source||JSON.stringify(toShipSpec(source))!==JSON.stringify(toShipSpec(record.ship)))
    throw new Error('선박 스냅샷이 현재 지원하는 제원·응답 판본과 다릅니다.');
  return record;
}
