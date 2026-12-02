import type {HarborPack,HarborPosition} from './harbor';
import type {OfficialSource} from './harbor-reference';
import {geodesicInverse} from './core/geodesy';

export interface RegistrationControl {
  id:string;label:string;role:'tidal-benchmark'|'tidal-station'|'terminal-reference';
  lat:number;lon:number;horizontalDatum:'WGS84';resolutionArcSeconds:number|null;
  surveyedAt:string|null;sourceId:string;locator:string;notes:string[];
  elevations:{datum:string;valueM:number|null;unitEvidence:'explicit'|'source-form-inference';missingReason:string|null;sourceId:string;locator:string}[];
}
export interface DatumRelation {
  id:string;fromDatum:string;toDatum:string;offsetM:number|null;scope:string;
  controlIds:string[];sourceId:string;locator:string;missingReason:string|null;notes:string[];
}
export interface HarborRegistration {
  schemaVersion:'poseidon-harbor-registration/1';geometryPackId:string;port:'busan'|'singapore';reviewedAt:string;
  sources:OfficialSource[];controls:RegistrationControl[];datumRelations:DatumRelation[];
  berthAlignment:{status:'not-established';scope:string;missing:string[]};
  unresolvedPlans?:{id:string;label:string;sourceId:string;locator:string;crs:null;unit:null;currentApproval:null;readings:string[];notes:string[]}[];
  limitations:string[];
}
const object=(v:unknown):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,key:string)=>{if(typeof v!=='string'||!v.trim()||v.length>5000)throw new Error('정합 자료 '+key+' 형식 오류');return v;};
const number=(v:unknown,min:number,max:number,key:string)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw new Error('정합 자료 '+key+' 범위 오류');return v;};
const nullableText=(v:unknown,key:string)=>v===null?null:text(v,key);
const strings=(v:unknown,key:string)=>{if(!Array.isArray(v)||v.length>100)throw new Error('정합 자료 '+key+' 목록 오류');v.forEach(x=>text(x,key));};

/** Public control points establish context, never an implicit berth survey tie.
 * This reference-only schema deliberately cannot authorize a vertical mesh/UKC. */
export function validateHarborRegistration(raw:unknown,pack:HarborPack):HarborRegistration {
  if(!object(raw)||raw.schemaVersion!=='poseidon-harbor-registration/1'||raw.geometryPackId!==pack.packId||!['busan','singapore'].includes(raw.port)||pack.portId!==(raw.port==='busan'?'unlocode:KRPUS':'unlocode:SGSIN'))throw new Error('정합 자료와 현재 항만 판본이 다릅니다.');
  if(!Number.isFinite(Date.parse(text(raw.reviewedAt,'reviewedAt'))))throw new Error('정합 자료 검토일 오류');
  if(!Array.isArray(raw.sources)||!raw.sources.length||raw.sources.length>40||!Array.isArray(raw.controls)||raw.controls.length>100||!Array.isArray(raw.datumRelations)||raw.datumRelations.length>100)throw new Error('정합 자료 목록 오류');
  const sourceIds=new Set<string>(),controlIds=new Set<string>(),relationIds=new Set<string>();
  for(const s of raw.sources){if(!object(s))throw new Error('정합 출처 오류');for(const k of ['id','title','edition','checkedAt','rights'])text(s[k],k);if(new URL(text(s.url,'url')).protocol!=='https:'||sourceIds.has(s.id)||s.sha256!==null&&!/^[a-f0-9]{64}$/.test(s.sha256))throw new Error('정합 출처 URL/ID/SHA 오류');sourceIds.add(s.id);}
  for(const p of raw.controls){if(!object(p)||!['tidal-benchmark','tidal-station','terminal-reference'].includes(p.role)||p.horizontalDatum!=='WGS84'||!sourceIds.has(p.sourceId)||controlIds.has(p.id))throw new Error('정합 점 역할/기준/출처 오류');
    for(const k of ['id','label','locator'])text(p[k],k);controlIds.add(p.id);number(p.lat,-90,90,'lat');number(p.lon,-180,180,'lon');if(p.resolutionArcSeconds!==null)number(p.resolutionArcSeconds,0.000001,3600,'좌표 표기 해상도');nullableText(p.surveyedAt,'surveyedAt');strings(p.notes,'notes');
    if(!Array.isArray(p.elevations)||p.elevations.length>20)throw new Error('기준점 표고 목록 오류');
    for(const h of p.elevations){if(!object(h)||!sourceIds.has(h.sourceId)||!['explicit','source-form-inference'].includes(h.unitEvidence))throw new Error('기준점 표고 근거 오류');text(h.datum,'datum');text(h.locator,'locator');nullableText(h.missingReason,'missingReason');if(h.valueM===null){if(!h.missingReason)throw new Error('표고 결측 이유 필요');}else number(h.valueM,-12000,10000,'valueM');}
    if(p.role==='terminal-reference'&&p.elevations.length)throw new Error('터미널 대표 위치를 높이 기준점으로 사용할 수 없습니다.');
  }
  for(const r of raw.datumRelations){if(!object(r)||relationIds.has(r.id)||!sourceIds.has(r.sourceId)||!Array.isArray(r.controlIds)||r.controlIds.some((id:unknown)=>!controlIds.has(String(id))))throw new Error('기준면 관계 근거 오류');for(const k of ['id','fromDatum','toDatum','scope','locator'])text(r[k],k);relationIds.add(r.id);if(r.fromDatum===r.toDatum)throw new Error('서로 다른 기준면 필요');nullableText(r.missingReason,'missingReason');strings(r.notes,'notes');if(r.offsetM===null){if(!r.missingReason)throw new Error('기준면 관계 결측 이유 필요');}else number(r.offsetM,-10000,10000,'offsetM');}
  if(!object(raw.berthAlignment)||raw.berthAlignment.status!=='not-established')throw new Error('참고 기준점으로 선석 측량 정합을 확정할 수 없습니다.');text(raw.berthAlignment.scope,'scope');strings(raw.berthAlignment.missing,'missing');if(!raw.berthAlignment.missing.length)throw new Error('선석 정합 미확보 이유 필요');strings(raw.limitations,'limitations');
  if(raw.unresolvedPlans!==undefined){if(!Array.isArray(raw.unresolvedPlans)||raw.unresolvedPlans.length>20)throw new Error('미확정 도면 목록 오류');for(const p of raw.unresolvedPlans){if(!object(p)||!sourceIds.has(p.sourceId)||p.crs!==null||p.unit!==null||p.currentApproval!==null)throw new Error('미확정 도면 기준/승인 상태 오류');for(const k of ['id','label','locator'])text(p[k],k);strings(p.readings,'readings');strings(p.notes,'notes');}}
  return structuredClone(raw) as HarborRegistration;
}

export function registrationCapability(r:HarborRegistration){return {controls:r.controls.length,tidalBenchmarks:r.controls.filter(p=>p.role==='tidal-benchmark').length,tidalStations:r.controls.filter(p=>p.role==='tidal-station').length,terminalReferences:r.controls.filter(p=>p.role==='terminal-reference').length,berthSurveyMatch:false,datumAppliedToMesh:false,buildingHeightAssignment:false,depthSurfaceAssignment:false,ukcCalculation:false} as const;}

/** Point -> exact source vertex distances are context measures, never residuals
 * from surveyed corresponding endpoints, and never closest-edge estimates. */
export function measureRegistrationContext(r:HarborRegistration,pack:HarborPack){
  const vertices:{featureId:string;position:HarborPosition}[]=[];
  const visit=(v:any,id:string)=>{if(Array.isArray(v)&&typeof v[0]==='number'&&typeof v[1]==='number')vertices.push({featureId:id,position:v as HarborPosition});else if(Array.isArray(v))v.forEach(x=>visit(x,id));};
  pack.features.forEach(f=>visit(f.geometry.coordinates,f.id));
  return r.controls.map(p=>{let nearest:{featureId:string;lon:number;lat:number;distanceM:number}|null=null;for(const v of vertices){const d=geodesicInverse(p,{lon:v.position[0],lat:v.position[1]}).distanceM;if(!nearest||d<nearest.distanceM)nearest={featureId:v.featureId,lon:v.position[0],lat:v.position[1],distanceM:d};}
    const [w,s,e,n]=pack.coverage.bbox;return {controlId:p.id,role:p.role,insideQueryBbox:p.lon>=w&&p.lon<=e&&p.lat>=s&&p.lat<=n,nearestSourceVertex:nearest,grade:'context-only' as const,registrationResidualM:null};});
}
export async function loadHarborRegistration(url:string,pack:HarborPack,signal?:AbortSignal){const response=await fetch(url,{signal});if(!response.ok)throw new Error('정합 비교 자료 HTTP '+response.status);const body=await response.text();if(new TextEncoder().encode(body).byteLength>1024*1024)throw new Error('정합 자료 1MiB 초과');signal?.throwIfAborted();return validateHarborRegistration(JSON.parse(body),pack);}
