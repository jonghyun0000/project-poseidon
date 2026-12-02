import {ROUTE_ID} from './contracts';
import {sha256Text} from './core/geostrophic';
import {geodesicInverse} from './core/geodesy';
import {validateWaypoints} from './core/validation';
import type {Route} from './data';
export type Candidate={id:string;label:string;file:string;exclusionBbox:number[]|null;route:Route};
export type CandidateSet={sha256:string;computedAt:string;networkSha256:string;calculatorSha256:string;candidates:Candidate[]};
export type AssetManifest={assets:Array<{file:string;sha256:string}>};
const fail=()=>{throw new Error('후보 항로의 판본·좌표·거리·제외조건을 확인하지 못했습니다.');};
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const networkSha='e50a60b2bfa866fdcbcf732977daa74b7c0461bed7f69e838af5458d1df6003a';
export async function validateCandidates(metaText:string,routeTexts:string[],manifest:AssetManifest):Promise<CandidateSet>{
 const pinned=(file:string)=>manifest.assets.find(a=>a.file===file)?.sha256;
 const digest=await sha256Text(metaText);if(digest!==pinned('route-candidates.json'))return fail();
 const m=JSON.parse(metaText);
 if(m.schemaVersion!=='poseidon-route-candidates/1'||m.baselineRouteId!==ROUTE_ID||m.networkSha256!==networkSha||!Number.isFinite(Date.parse(m.computedAt))||!Array.isArray(m.candidates)||m.candidates.length!==2||routeTexts.length!==2||!equal(m.policy?.exclusionBbox,[118,22,122,26])||m.policy.closedBoundary!==true||m.policy.maxGeodesicSpacingNm!==2)return fail();
 const candidates:Candidate[]=[];
 for(let i=0;i<2;i++){
  const c=m.candidates[i],file=i===0?'route.json':'route-taiwan-exclusion.json';
  if(c.file!==file||typeof c.label!=='string'||c.label.length>80||c.id!==pinned(file)||await sha256Text(routeTexts[i])!==c.id||!equal(c.exclusionBbox,i===0?null:[118,22,122,26]))return fail();
  const r=JSON.parse(routeTexts[i]);r.waypoints=validateWaypoints(r.waypoints);
  if(r.status!=='candidate'||r.scope!=='network_segment_only'||r.network?.graph_sha256!==networkSha||r.screening?.status!=='no_land_intersection'||r.screening?.geodesic_spacing_nm_max!==2||!equal(r.constraints?.blocked_passages,['corinth','kiel','northeast','northwest','panama','suez'])||!Number.isFinite(r.distance_nm)||!Array.isArray(r.limitations))return fail();
  let distance=0;for(let j=1;j<r.waypoints.length;j++)distance+=geodesicInverse(r.waypoints[j-1],r.waypoints[j]).distanceM/1852;
  if(Math.abs(distance-r.distance_nm)>1e-6)return fail();
  for(const key of ['departure','arrival'])if(r[key]?.scope!=='reference_gap_not_navigated'||!Number.isFinite(r[key]?.gap_nm)||r[key].gap_nm<0)return fail();
  if(i===0&&c.id!==ROUTE_ID||i===1&&!equal(r.constraints.user_exclusion_bbox,[118,22,122,26]))return fail();
  candidates.push({...c,route:r});
 }
 const [a,b]=candidates.map(c=>c.route);
 if(equal(a.waypoints,b.waypoints)||!equal(a.waypoints[0],b.waypoints[0])||!equal(a.waypoints.at(-1),b.waypoints.at(-1))||a.departure.gap_nm!==b.departure.gap_nm||a.arrival.gap_nm!==b.arrival.gap_nm||b.distance_nm<a.distance_nm)return fail();
 return {sha256:digest,computedAt:m.computedAt,networkSha256:networkSha,calculatorSha256:m.calculatorSha256,candidates};
}
export function compareCandidates(set:CandidateSet,speedKn:number,departureUtc:string,maxSpeedKn:number){
 if(!Number.isFinite(speedKn)||speedKn<1||speedKn>maxSpeedKn||!Number.isFinite(Date.parse(departureUtc)))throw new Error('유효한 출항 UTC와 선박 범위 내 계획 속력을 입력하세요.');
 const base=set.candidates[0].route.distance_nm;
 return {schemaVersion:'poseidon-route-comparison/1',candidateSetSha256:set.sha256,networkSha256:set.networkSha256,departureUtc,speedKn,assumptions:{constantSpeed:true,harborGapsIncluded:false,weatherOptimized:false,fuelEstimated:false,navigationSafetyAssessed:false},candidates:set.candidates.map(c=>({id:c.id,label:c.label,exclusionBbox:c.exclusionBbox,waypoints:c.route.waypoints,distanceNm:c.route.distance_nm,deltaNm:c.route.distance_nm-base,durationHours:c.route.distance_nm/speedKn,arrivalUtc:new Date(Date.parse(departureUtc)+c.route.distance_nm/speedKn*3600000).toISOString(),departureGapNm:c.route.departure.gap_nm,arrivalGapNm:c.route.arrival.gap_nm,weatherComparison:null,limitations:c.route.limitations}))};
}
export async function validateBaselineRoute(text:string,manifest:AssetManifest):Promise<Route>{
 if(manifest.assets.find(a=>a.file==='route.json')?.sha256!==ROUTE_ID||await sha256Text(text)!==ROUTE_ID)return fail();
 const route=JSON.parse(text);validateWaypoints(route.waypoints);return route;
}
export function candidateCsv(report:ReturnType<typeof compareCandidates>){
 const quote=(value:unknown)=>'"'+String(value??'').replaceAll('"','""')+'"';
 const header=['route_id','label','geometry_file','waypoint_count','exclusion_bbox','distance_nm','delta_nm','duration_hours','arrival_utc','speed_kn','departure_utc','departure_gap_nm','arrival_gap_nm','candidate_set_sha256','network_sha256','weather_comparison_status','safety_status','harbor_gaps_included','limitations'];
 const rows=report.candidates.map(c=>[c.id,c.label,c.id===ROUTE_ID?'route.json':'route-taiwan-exclusion.json',c.waypoints.length,JSON.stringify(c.exclusionBbox),c.distanceNm,c.deltaNm,c.durationHours,c.arrivalUtc,report.speedKn,report.departureUtc,c.departureGapNm,c.arrivalGapNm,report.candidateSetSha256,report.networkSha256,'not_evaluated','not_assessed',false,JSON.stringify(c.limitations)]);
 return '\uFEFF'+[header,...rows].map(row=>row.map(quote).join(',')).join('\n');
}
