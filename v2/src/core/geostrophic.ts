import {geodesicInverse,KNOT_MPS,assertCoordinate} from './geodesy';
import type {Waypoint,Mission} from './types';
const fail=()=>{throw new Error('해류 자료의 판본·좌표·단위·시간 계약이 올바르지 않습니다.');};
const iso=(s:unknown):string=>{if(typeof s!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(s)||!Number.isFinite(Date.parse(s)))return fail();const normalized=new Date(s).toISOString();if(normalized.replace('.000','')!==s.replace('.000',''))return fail();return normalized;};
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export async function sha256Text(text:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))).map(v=>v.toString(16).padStart(2,'0')).join('');}
export type CurrentItem={validUtc:string;eastMps:number|null;northMps:number|null};
export type CurrentPoint={index:number;requested:Waypoint;grid:Waypoint;gridDistanceM:number;receivedAt:string;sourceSha256:string;items:CurrentItem[]};
export type CurrentPack={text:string;sha256:string;routeId:string;capturedAt:string;validStart:string;validEnd:string;metadataReceivedAt:string|null;points:CurrentPoint[]};
export async function validateCurrentPack(text:string,expectedSha256:string,routeId:string,waypoints:Waypoint[]):Promise<CurrentPack>{
 if(typeof text!=='string'||text.length>500000||! /^[a-f0-9]{64}$/.test(expectedSha256)||await sha256Text(text)!==expectedSha256)return fail();
 const p=JSON.parse(text),r=p.receipt;
 if(p.schemaVersion!=='poseidon-geostrophic-pack/1'||r?.schemaVersion!=='poseidon-geostrophic-receipt/1'||r.routeId!==routeId||r.routeSha256!==routeId||r.source!=='NOAA/AOML miamicurrents'||r.kind!=='geostrophic-analysis'||r.forecast!==false||r.issuedAt!==null||!Array.isArray(r.points)||r.points.length!==8||!Array.isArray(p.points)||p.points.length!==8||waypoints.length!==40)return fail();
 if(typeof p.metadataText!=='string'||await sha256Text(p.metadataText)!==r.metadata?.sha256)return fail();
 const metadata=JSON.parse(p.metadataText);if(!Array.isArray(metadata.table?.rows))return fail();
 const attr=(v:string,n:string)=>metadata.table.rows.find((x:unknown[])=>Array.isArray(x)&&x[1]===v&&x[2]===n)?.[4];
 for(const [v,n,value] of [['u_current','units','m/s'],['v_current','units','m/s'],['u_current','standard_name','eastward_sea_water_velocity'],['v_current','standard_name','northward_sea_water_velocity']])if(attr(v,n)!==value)return fail();
 const start=iso(r.validStart),end=iso(r.validEnd);if(Date.parse(end)-Date.parse(start)!==13*86400000||iso(attr('NC_GLOBAL','time_coverage_end'))!==end)return fail();
 const points:CurrentPoint[]=[];
 for(let i=0;i<8;i++){
  const receipt=r.points[i],index=Math.round(i*39/7),requested=waypoints[index],rawText=p.points[i]?.rawText;
  if(receipt.index!==index||!equal(receipt.requested,requested)||typeof rawText!=='string'||await sha256Text(rawText)!==receipt.sha256)return fail();
  const table=JSON.parse(rawText).table;
  if(!equal(table?.columnNames,['time','latitude','longitude','u_current','v_current'])||!equal(table?.columnUnits,['UTC','degrees_north','degrees_east','m/s','m/s'])||!Array.isArray(table?.rows)||table.rows.length!==14)return fail();
  const grid={lat:table.rows[0]?.[1],lon:table.rows[0]?.[2]};assertCoordinate(grid);
  if(Math.abs(grid.lat-requested.lat)>.10001||Math.abs(grid.lon-requested.lon)>.10001)return fail();
  const items=table.rows.map((row:unknown[],j:number)=>{
   if(!Array.isArray(row)||row.length!==5||row[1]!==grid.lat||row[2]!==grid.lon||Date.parse(iso(row[0]))!==Date.parse(start)+j*86400000)return fail();
   for(const v of [row[3],row[4]])if(v!==null&&(typeof v!=='number'||!Number.isFinite(v)))return fail();
   return {validUtc:iso(row[0]),eastMps:row[3] as number|null,northMps:row[4] as number|null};
  });
  points.push({index,requested:{...requested},grid,gridDistanceM:geodesicInverse(requested,grid).distanceM,receivedAt:iso(receipt.receivedAt),sourceSha256:receipt.sha256,items});
 }
 return {text,sha256:expectedSha256,routeId,capturedAt:iso(r.capturedAt),validStart:start,validEnd:end,metadataReceivedAt:r.metadata.receivedAt===null?null:iso(r.metadata.receivedAt),points};
}
export function sampleCurrent(point:CurrentPoint,whenUtc:string){
 const time=Date.parse(iso(whenUtc)),items=point.items;
 const empty={whenUtc:iso(whenUtc),eastMps:null as number|null,northMps:null as number|null,speedMps:null as number|null,towardsDeg:null as number|null,status:'outside_period' as 'outside_period'|'source_missing'|'ok',bracketUtc:[] as string[]};
 if(!items.length||time<Date.parse(items[0].validUtc)||time>Date.parse(items.at(-1)!.validUtc))return empty;
 const j=items.findIndex(x=>Date.parse(x.validUtc)>=time),b=items[j],a=Date.parse(b.validUtc)===time?b:items[j-1];
 const bracketUtc=[a.validUtc,b.validUtc];
 if([a.eastMps,a.northMps,b.eastMps,b.northMps].some(v=>v===null||!Number.isFinite(v)))return {...empty,status:'source_missing' as const,bracketUtc};
 const f=a===b?0:(time-Date.parse(a.validUtc))/(Date.parse(b.validUtc)-Date.parse(a.validUtc)),eastMps=a.eastMps!+(b.eastMps!-a.eastMps!)*f,northMps=a.northMps!+(b.northMps!-a.northMps!)*f,speedMps=Math.hypot(eastMps,northMps);
 return {...empty,eastMps,northMps,speedMps,towardsDeg:speedMps<=1e-12?null:(Math.atan2(eastMps,northMps)*180/Math.PI+360)%360,status:'ok' as const,bracketUtc};
}
export function currentReport(pack:CurrentPack,selectedUtc:string,mission:Mission,speedKn:number,waypoints:Waypoint[]){
 if(mission.routeId!==pack.routeId||!Number.isFinite(speedKn)||speedKn<1||speedKn>100||!pack.points[0].items.some(i=>i.validUtc===selectedUtc))return fail();
 iso(mission.departureUtc);const distance=[0];
 for(let i=1;i<waypoints.length;i++)distance.push(distance[i-1]+geodesicInverse(waypoints[i-1],waypoints[i]).distanceM);
 const rows=pack.points.map(p=>{if(!equal(p.requested,waypoints[p.index]))return fail();const when=new Date(Date.parse(mission.departureUtc)+distance[p.index]/(speedKn*KNOT_MPS)*1000).toISOString();return {index:p.index,requested:p.requested,grid:p.grid,gridDistanceM:p.gridDistanceM,distanceNm:distance[p.index]/1852,snapshot:sampleCurrent(p,selectedUtc),passage:sampleCurrent(p,when)};});
 return {schemaVersion:'poseidon-current-report/1' as const,kind:'geostrophic-analysis' as const,forecast:false,issuedAt:null,packSha256:pack.sha256,capturedAt:pack.capturedAt,validStart:pack.validStart,validEnd:pack.validEnd,selectedUtc,shipId:mission.shipId,routeId:mission.routeId,departureUtc:mission.departureUtc,speedKn,rows,appliedToDynamics:false,appliedToEta:false,ukcAvailable:false};
}
export type CurrentReport=ReturnType<typeof currentReport>;
export type EnvironmentArchive={schemaVersion:'poseidon-environment-state/1';packText:string;packSha256:string;selectedUtc:string;shipId:string;routeId:string;departureUtc:string;speedKn:number};
export function environmentArchive(pack:CurrentPack,report:CurrentReport):EnvironmentArchive{return {schemaVersion:'poseidon-environment-state/1',packText:pack.text,packSha256:pack.sha256,selectedUtc:report.selectedUtc,shipId:report.shipId,routeId:report.routeId,departureUtc:report.departureUtc,speedKn:report.speedKn};}
export async function restoreEnvironment(value:unknown,expectedSha:string,mission:Mission,maxSpeedKn:number,waypoints:Waypoint[]){
 if(!value||typeof value!=='object')return fail();const v=value as EnvironmentArchive;
 if(v.schemaVersion!=='poseidon-environment-state/1'||v.packSha256!==expectedSha||v.shipId!==mission.shipId||v.routeId!==mission.routeId||v.departureUtc!==mission.departureUtc||!Number.isFinite(v.speedKn)||v.speedKn<1||v.speedKn>maxSpeedKn)return fail();
 const pack=await validateCurrentPack(v.packText,expectedSha,mission.routeId,waypoints),report=currentReport(pack,v.selectedUtc,mission,v.speedKn,waypoints);
 return {pack,report};
}

export type CurrentVectorSample=ReturnType<typeof sampleCurrent>;
export type CurrentPointKinematics={
 status:CurrentVectorSample['status'];
 alongTrackMps:number|null;
 crossTrackMps:number|null;
 headingHoldGroundSpeedKn:number|null;
 trackHoldGroundSpeedKn:number|null;
 crabAngleDeg:number|null;
 speedDeltaKn:number|null;
};
export function sampleCurrentKinematics(sample:CurrentVectorSample,courseDeg:number,speedKn:number):CurrentPointKinematics{
 if(!Number.isFinite(courseDeg)||!Number.isFinite(speedKn)||speedKn<1||speedKn>100)return fail();
 const z0=(v:number)=>(Object.is(v,-0)?0:v);
 const empty:CurrentPointKinematics={status:sample.status,alongTrackMps:null,crossTrackMps:null,headingHoldGroundSpeedKn:null,trackHoldGroundSpeedKn:null,crabAngleDeg:null,speedDeltaKn:null};
 if(sample.status!=='ok'||sample.eastMps===null||sample.northMps===null)return empty;
 const rad=courseDeg*Math.PI/180,sin=Math.sin(rad),cos=Math.cos(rad);
 const alongTrackMps=z0(sample.eastMps*sin+sample.northMps*cos);
 const crossTrackMps=z0(sample.eastMps*cos-sample.northMps*sin);
 const stwMps=speedKn*KNOT_MPS;
 const headingHoldGroundSpeedKn=z0(Math.hypot(stwMps+alongTrackMps,crossTrackMps)/KNOT_MPS);
 if(Math.abs(crossTrackMps)>=stwMps)return {...empty,alongTrackMps,crossTrackMps,headingHoldGroundSpeedKn};
 const crabAngleDeg=z0(Math.asin(-crossTrackMps/stwMps)*180/Math.PI);
 const trackHoldMps=Math.sqrt(Math.max(0,stwMps*stwMps-crossTrackMps*crossTrackMps))+alongTrackMps;
 if(trackHoldMps<=0)return {...empty,alongTrackMps,crossTrackMps,headingHoldGroundSpeedKn,crabAngleDeg};
 const trackHoldGroundSpeedKn=z0(trackHoldMps/KNOT_MPS);
 return {status:'ok',alongTrackMps,crossTrackMps,headingHoldGroundSpeedKn,trackHoldGroundSpeedKn,crabAngleDeg,speedDeltaKn:z0(trackHoldGroundSpeedKn-speedKn)};
}

export function evaluateCurrentKinematics(report:CurrentReport,waypoints?:Waypoint[]){
 if(!Array.isArray(report?.rows)||report.rows.length!==8)return fail();
 if(waypoints!==undefined&&(!Array.isArray(waypoints)||waypoints.length!==40))return fail();
 const points=report.rows.map((row,i)=>{
  if(waypoints&&(!waypoints[row.index]||!equal(row.requested,waypoints[row.index])))return fail();
  const leg=waypoints
   ?(row.index<waypoints.length-1?geodesicInverse(waypoints[row.index],waypoints[row.index+1]).initialBearingDeg:geodesicInverse(waypoints[waypoints.length-2],waypoints[waypoints.length-1]).finalBearingDeg)
   :(i<report.rows.length-1?geodesicInverse(row.requested,report.rows[i+1]!.requested).initialBearingDeg:geodesicInverse(report.rows[i-1]!.requested,row.requested).finalBearingDeg);
  const courseDeg=((leg%360)+360)%360;
  return {
   pointNumber:i+1,
   waypointIndex:row.index,
   distanceNm:row.distanceNm,
   courseDeg,
   snapshot:sampleCurrentKinematics(row.snapshot,courseDeg,report.speedKn),
   passage:sampleCurrentKinematics(row.passage,courseDeg,report.speedKn)
  };
 });
 const segments=[];
 let evaluatedDistanceNm=0,plannedHours=0,currentAdjustedHours=0;
 for(let i=0;i<points.length-1;i++){
  const a=points[i]!,b=points[i+1]!,spanNm=b.distanceNm-a.distanceNm;
  const plannedH=spanNm/report.speedKn;
  if(a.passage.status==='ok'&&b.passage.status==='ok'&&a.passage.trackHoldGroundSpeedKn!==null&&b.passage.trackHoldGroundSpeedKn!==null){
   const meanGroundSpeedKn=.5*(a.passage.trackHoldGroundSpeedKn+b.passage.trackHoldGroundSpeedKn);
   const adjustedH=meanGroundSpeedKn>0?spanNm/meanGroundSpeedKn:null;
   if(adjustedH!==null){
    evaluatedDistanceNm+=spanNm;plannedHours+=plannedH;currentAdjustedHours+=adjustedH;
    segments.push({fromPoint:a.pointNumber,toPoint:b.pointNumber,spanNm,plannedHours:plannedH,meanTrackGroundSpeedKn:meanGroundSpeedKn,currentAdjustedHours:adjustedH,deltaHours:adjustedH-plannedH,status:'ok' as const});
    continue;
   }
  }
  segments.push({fromPoint:a.pointNumber,toPoint:b.pointNumber,spanNm,plannedHours:plannedH,meanTrackGroundSpeedKn:null,currentAdjustedHours:null,deltaHours:null,status:'incomplete_endpoint' as const});
 }
 return {
  schemaVersion:'poseidon-current-kinematics/1' as const,
  azimuthBasis:waypoints?('waypoint-tangent' as const):('checkpoint-chord' as const),
  shipId:report.shipId,
  routeId:report.routeId,
  departureUtc:report.departureUtc,
  speedKn:report.speedKn,
  points,
  segments,
  evaluatedSegmentsCount:segments.filter(s=>s.status==='ok').length,
  totalSegmentsCount:segments.length,
  evaluatedDistanceNm,
  plannedHours:evaluatedDistanceNm>0?plannedHours:null,
  currentAdjustedHours:evaluatedDistanceNm>0?currentAdjustedHours:null,
  deltaHours:evaluatedDistanceNm>0?currentAdjustedHours-plannedHours:null,
  fullRouteCovered:segments.every(s=>s.status==='ok')
 };
}
export type CurrentKinematicsSummary=ReturnType<typeof evaluateCurrentKinematics>;
