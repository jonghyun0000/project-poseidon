import type {HarborPack,HarborPosition} from './harbor';
import {geodesicInverse} from './core/geodesy';

export type OfficialQuantity='front-depth'|'berth-depth'|'approach-depth'|'wharf-deck-height'|'quay-length';
export interface OfficialSource {id:string;title:string;url:string;edition:string;checkedAt:string;sha256:string|null;rights:string}
export interface OfficialFact {
  id:string;scopeLabel:string;quantity:OfficialQuantity;rangeM:{min:number;max:number}|null;
  verticalDatum:string|null;datumRelation:'above'|'below'|'not-applicable'|null;surveyDate:string|null;
  sourceId:string;locator:string;missingReason:string|null;surveyYears?:number[];notes?:string[];
  geometryFeatureIds:string[];association:'terminal-only'|'unmatched';associationReason:string;
}
export interface OfficialPoint {id:string;label:string;lat:number;lon:number;role:'terminal-reference';resolutionArcMinutes:number|null;sourceId:string;locator:string}
export interface GeometryComparison {
  id:string;label:string;featureId:string;method:'source-edge-length';edgeIndexes:[number,number];
  officialFactId:string;scopeComparable:boolean;explanation:string;
}
export interface HarborReferences {
  schemaVersion:'poseidon-harbor-references/1';geometryPackId:string;port:'busan'|'singapore';reviewedAt:string;
  sources:OfficialSource[];facts:OfficialFact[];points:OfficialPoint[];comparisons:GeometryComparison[];limitations:string[];conflicts?:{id:string;label:string;claims:string[];sourceIds:string[]}[];
}
const isObject=(v:unknown):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,key:string)=>{if(typeof v!=='string'||!v.trim()||v.length>5000)throw new Error('공식 자료 '+key+' 누락/형식 오류');return v;};
const nullableText=(v:unknown,key:string)=>v===null?null:text(v,key);
const finite=(v:unknown,min:number,max:number,key:string)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw new Error('공식 자료 '+key+' 범위 오류');return v;};
const quantities=new Set<OfficialQuantity>(['front-depth','berth-depth','approach-depth','wharf-deck-height','quay-length']);
/** Reference-only metadata: official wharf elevation/depth must never become a
 * building extrusion, seabed or UKC calculation through implicit defaults. */
export function validateHarborReferences(v:unknown,pack:HarborPack):HarborReferences {
  if(!isObject(v)||v.schemaVersion!=='poseidon-harbor-references/1'||v.geometryPackId!==pack.packId||!['busan','singapore'].includes(v.port))throw new Error('공식 자료와 현재 항만 팩 판본이 다릅니다.');
  if(pack.portId!==(v.port==='busan'?'unlocode:KRPUS':'unlocode:SGSIN'))throw new Error('공식 항만과 형상 항만이 다릅니다.');
  text(v.reviewedAt,'reviewedAt');if(!Number.isFinite(Date.parse(v.reviewedAt)))throw new Error('공식 자료 검토 시각 오류');
  if(!Array.isArray(v.sources)||!v.sources.length||!Array.isArray(v.facts)||v.facts.length>200||!Array.isArray(v.points)||!Array.isArray(v.comparisons)||!Array.isArray(v.limitations))throw new Error('공식 자료 목록 형식 오류');
  const sourceIds=new Set<string>(),factIds=new Set<string>(),featureIds=new Set(pack.features.map(f=>f.id));
  for(const s of v.sources){if(!isObject(s))throw new Error('공식 출처 오류');for(const k of ['id','title','edition','checkedAt','rights'])text(s[k],k);const url=new URL(text(s.url,'url'));if(url.protocol!=='https:')throw new Error('공식 출처는 HTTPS URL이어야 합니다.');if(sourceIds.has(s.id))throw new Error('공식 출처 ID 중복');sourceIds.add(s.id);if(s.sha256!==null&&!/^[a-f0-9]{64}$/.test(s.sha256))throw new Error('공식 원문 SHA 형식 오류');}
  for(const f of v.facts){if(!isObject(f)||!quantities.has(f.quantity)||!['terminal-only','unmatched'].includes(f.association))throw new Error('공식 자료 수치 종류/형상 대응 오류');for(const k of ['id','scopeLabel','locator','associationReason'])text(f[k],k);if(factIds.has(f.id)||!sourceIds.has(f.sourceId))throw new Error('공식 자료 ID/출처 오류');factIds.add(f.id);
    if(f.rangeM===null){if(!f.missingReason)throw new Error('공식 결측 이유가 필요합니다.');}else{if(!isObject(f.rangeM))throw new Error('공식 수치 범위 오류');const a=finite(f.rangeM.min,0,100000,'min'),b=finite(f.rangeM.max,0,100000,'max');if(a>b)throw new Error('공식 수치 min/max 순서 오류');}
    if(f.surveyYears!==undefined&&(!Array.isArray(f.surveyYears)||f.surveyYears.some((y:unknown)=>!Number.isInteger(y)||Number(y)<1800||Number(y)>2100)))throw new Error('공식 조사연도 형식 오류');
    if(f.notes!==undefined){if(!Array.isArray(f.notes))throw new Error('공식 각주 형식 오류');f.notes.forEach((n:unknown)=>text(n,'notes'));}
    nullableText(f.missingReason,'missingReason');nullableText(f.verticalDatum,'verticalDatum');nullableText(f.surveyDate,'surveyDate');
    if(![null,'above','below','not-applicable'].includes(f.datumRelation))throw new Error('공식 기준면 방향 오류');
    if(f.quantity==='quay-length'&&(f.verticalDatum!==null||f.datumRelation!=='not-applicable'))throw new Error('부두 길이에 수직 기준면을 적용할 수 없습니다.');
    if(f.quantity!=='quay-length'&&((f.verticalDatum===null&&f.datumRelation!==null)||(f.verticalDatum!==null&&f.datumRelation!==(f.quantity==='wharf-deck-height'?'above':'below'))))throw new Error('수심/안벽 높이 기준면 계약 오류');
    if(!Array.isArray(f.geometryFeatureIds)||f.geometryFeatureIds.some((id:unknown)=>typeof id!=='string'||!featureIds.has(id)))throw new Error('현재 팩에 없는 형상 연결');
    if(f.association==='unmatched'&&f.geometryFeatureIds.length)throw new Error('미연결 수치에 형상 ID를 부여할 수 없습니다.');
    if(f.association==='terminal-only'&&!f.geometryFeatureIds.length)throw new Error('터미널 대응 형상 ID 누락');
  }
  for(const p of v.points){if(!isObject(p)||p.role!=='terminal-reference'||!sourceIds.has(p.sourceId))throw new Error('공식 대표 위치 계약 오류');for(const k of ['id','label','locator'])text(p[k],k);finite(p.lat,-90,90,'lat');finite(p.lon,-180,180,'lon');if(p.resolutionArcMinutes!==null)finite(p.resolutionArcMinutes,0.000001,60,'좌표 기재 정밀도');}
  for(const c of v.comparisons){if(!isObject(c)||c.method!=='source-edge-length'||!featureIds.has(c.featureId)||!factIds.has(c.officialFactId)||typeof c.scopeComparable!=='boolean')throw new Error('공식/형상 비교 계약 오류');for(const k of ['id','label','explanation'])text(c[k],k);if(!Array.isArray(c.edgeIndexes)||c.edgeIndexes.length!==2||!c.edgeIndexes.every((x:unknown)=>Number.isInteger(x)&&Number(x)>=0))throw new Error('원형 비교 edge 오류');const rings=pack.features.find(f=>f.id===c.featureId)!.geometry;if(rings.type!=='Polygon'||c.edgeIndexes.some((i:number)=>i>=rings.coordinates[0].length))throw new Error('비교할 원형 좌표가 없습니다.');if(v.facts.find((f:any)=>f.id===c.officialFactId)?.quantity!=='quay-length')throw new Error('형상 길이를 수심/높이와 비교할 수 없습니다.');}
  if(v.conflicts!==undefined){if(!Array.isArray(v.conflicts)||v.conflicts.length>50)throw new Error('공식 출처 차이 목록 오류');for(const c of v.conflicts){if(!isObject(c)||!Array.isArray(c.claims)||!c.claims.length||!Array.isArray(c.sourceIds)||c.sourceIds.some((id:unknown)=>typeof id!=='string'||!sourceIds.has(id)))throw new Error('공식 출처 차이 근거 오류');text(c.id,'conflict.id');text(c.label,'conflict.label');c.claims.forEach((x:unknown)=>text(x,'conflict.claim'));}}
  v.limitations.forEach((x:unknown)=>text(x,'limitations'));
  return structuredClone(v) as HarborReferences;
}

export function measureReferenceComparisons(ref:HarborReferences,pack:HarborPack){
  return ref.comparisons.map(c=>{const f=pack.features.find(f=>f.id===c.featureId)!,g=f.geometry;if(g.type!=='Polygon')throw new Error('Polygon 비교 필요');const a=g.coordinates[0][c.edgeIndexes[0]],b=g.coordinates[0][c.edgeIndexes[1]],fact=ref.facts.find(f=>f.id===c.officialFactId)!;
    const lengthM=geodesicInverse({lon:a[0],lat:a[1]},{lon:b[0],lat:b[1]}).distanceM,range=fact.rangeM;
    return {...c,sourceEdge:[a,b] as [HarborPosition,HarborPosition],lengthM,officialRangeM:range,deltaFromPublishedM:range&&range.min===range.max?lengthM-range.min:null,grade:c.scopeComparable?'dimension-reference-only':'different-scope-not-an-error-score'};
  });
}
export function referenceCapability(ref:HarborReferences){return {officialFacts:ref.facts.length,associatedTerminalFacts:ref.facts.filter(f=>f.association==='terminal-only').length,missingVerticalDatumFacts:ref.facts.filter(f=>f.quantity!=='quay-length'&&f.verticalDatum===null).length,buildingHeightAssignment:false,depthSurfaceAssignment:false,ukcCalculation:false,berthSurveyMatch:false} as const;}
export async function loadHarborReferences(url:string,pack:HarborPack,signal?:AbortSignal){const response=await fetch(url,{signal});if(!response.ok)throw new Error('공식 비교 자료 HTTP '+response.status);const body=await response.text();if(new TextEncoder().encode(body).byteLength>1024*1024)throw new Error('공식 비교 자료가 1MiB를 초과합니다.');signal?.throwIfAborted();return validateHarborReferences(JSON.parse(body),pack);}
