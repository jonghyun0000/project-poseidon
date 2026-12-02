import {deriveWeatherPassage} from './weather-passage';
import type {WeatherStudy,WeatherMetric,WeatherRow} from './weather-exposure';

export type InstantValue={value:number|null;status:'ok'|'unavailable'|'arrived';reasons:('missing'|'outside_horizon'|'arrived')[];sourceRows:number[]};
export type WeatherInstant={
 schemaVersion:'poseidon-weather-instant/1';cycle:string;candidateSetSha256:string;context:WeatherStudy['context'];
 elapsedHours:number;whenUtc:string;commonWindowHours:number;phase:'common'|'additional_navigation';
 routes:{routeId:string;label:string;durationHours:number;distanceNm:number|null;metrics:Record<WeatherMetric,InstantValue>}[];
 delta:Record<WeatherMetric,number|null>;
 assumptions:{linearBetweenAdjacentValidSamples:true;exactSampleUsesOnlyItself:true;arrivedNotZero:true;rankingProvided:false};
};
const KEYS=['hsM','windMps'] as const;
function scalar(rows:WeatherRow[],h:number,key:WeatherMetric):InstantValue{
 const statusKey=key==='hsM'?'hsStatus':'windStatus';
 const exact=rows.find(row=>row.elapsedHours===h);
 const i=rows.findIndex((row,index)=>index+1<rows.length&&row.elapsedHours<h&&h<rows[index+1].elapsedHours);
 const sources=exact?[exact]:i>=0?[rows[i],rows[i+1]]:[];
 if(!sources.length)throw new Error('시각 비교 오류: 인접 검사점 범위를 찾지 못했습니다.');
 const reasons=(['missing','outside_horizon'] as const).filter(reason=>sources.some(row=>row[statusKey]===reason));
 if(reasons.length)return {value:null,status:'unavailable',reasons,sourceRows:sources.map(row=>row.index)};
 const value=exact?exact[key]!:sources[0][key]!+(sources[1][key]!-sources[0][key]!)*(h-sources[0].elapsedHours)/(sources[1].elapsedHours-sources[0].elapsedHours);
 if(!Number.isFinite(value))throw new Error('시각 비교 오류: 유한 값이 필요합니다.');
 return {value,status:'ok',reasons:[],sourceRows:sources.map(row=>row.index)};
}
export function weatherAtElapsed(study:WeatherStudy,elapsedHours:number):WeatherInstant{
 // Reuse the existing full study/context/axis/summary validator before deriving.
 const passage=deriveWeatherPassage(study),end=Math.max(...study.routes.map(route=>route.durationHours));
 if(!Number.isFinite(elapsedHours)||elapsedHours<0||elapsedHours>end)throw new Error('출항 후 시간은 0~'+end+' h 범위로 입력하세요.');
 const routes=study.routes.map(route=>{
  const arrived=elapsedHours>route.durationHours;
  const empty=():InstantValue=>({value:null,status:'arrived',reasons:['arrived'],sourceRows:[]});
  return {routeId:route.routeId,label:route.label,durationHours:route.durationHours,distanceNm:arrived?null:elapsedHours*study.context.speedKn,
   metrics:{hsM:arrived?empty():scalar(route.rows,elapsedHours,'hsM'),windMps:arrived?empty():scalar(route.rows,elapsedHours,'windMps')}};
 });
 const delta=Object.fromEntries(KEYS.map(key=>{
  const a=routes[0].metrics[key].value,b=routes[1].metrics[key].value;
  return [key,a===null||b===null?null:b-a];
 })) as Record<WeatherMetric,number|null>;
 return {schemaVersion:'poseidon-weather-instant/1',cycle:study.cycle,candidateSetSha256:study.candidateSetSha256,context:structuredClone(study.context),elapsedHours,
  whenUtc:new Date(Date.parse(study.context.departureUtc)+elapsedHours*3_600_000).toISOString(),commonWindowHours:passage.commonWindowHours,
  phase:elapsedHours<=passage.commonWindowHours?'common':'additional_navigation',routes,delta,
  assumptions:{linearBetweenAdjacentValidSamples:true,exactSampleUsesOnlyItself:true,arrivedNotZero:true,rankingProvided:false}};
}
