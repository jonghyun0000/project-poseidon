import {WEATHER_SAMPLE_COUNT} from './weather-exposure';
import type {WeatherCommon,WeatherContext,WeatherMetric,WeatherRoute,WeatherRow,WeatherSource,WeatherStatus,WeatherStudy,WeatherThresholds,WeatherTotals} from './weather-exposure';

export type WeatherPassageReason='missing'|'outside_horizon'|'arrived';
export type WeatherPassageDelta=WeatherTotals & {start:number|null;end:number|null};
export type WeatherPassageValue=WeatherPassageDelta & {
  status:'ok'|'unavailable'|'arrived';reasons:WeatherPassageReason[];sourceRows:[number,number]|null;
};
export type WeatherPassageMetric={baseline:WeatherPassageValue;alternative:WeatherPassageValue;comparable:boolean;delta:WeatherPassageDelta};
export type WeatherPassageInterval={index:number;startHours:number;endHours:number;hours:number;startUtc:string;endUtc:string;metrics:Record<WeatherMetric,WeatherPassageMetric>};
export type WeatherPassageSummary=WeatherTotals & {totalHours:number;validHours:number;coverage:number};
export type WeatherPassage={
  schemaVersion:'poseidon-weather-passage/1';candidateSetSha256:string;context:WeatherContext;cycle:string;source:WeatherSource;thresholds:WeatherThresholds;
  routes:{routeId:string;label:string;durationHours:number}[];commonWindowHours:number;
  common:{intervals:WeatherPassageInterval[];summary:Record<WeatherMetric,WeatherCommon>};
  tail:null|{routeIndex:0|1;startHours:number;endHours:number;totalHours:number;intervals:WeatherPassageInterval[];summary:Record<WeatherMetric,WeatherPassageSummary>};
  assumptions:{linearBetweenAdjacentValidRows:true;elapsedHoursAreIntegrationAxis:true;commonUsesPairedValidIntervals:true;tailCompared:false;rankingProvided:false};
  limitations:string[];
};

const HOUR_MS=3_600_000,METRICS=['hsM','windMps'] as const;
const SUMMARY_TOLERANCE=1e-6,HOURS_TOLERANCE=2e-8,UTC_TOLERANCE_MS=1.001;
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const nonnegative=(v:unknown):v is number=>finite(v)&&v>=0;
const object=(v:unknown):v is Record<string,unknown>=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v);
const digest=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const fail=(detail:string):never=>{throw new Error('통과 시각 기상 구간 계약 오류: '+detail);};
const close=(a:number,b:number,tolerance:number)=>Math.abs(a-b)<=tolerance;
function utcMillis(value:unknown,label:string):number{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|\+00:00)$/.test(value))return fail(label+' UTC 형식');
  const time=Date.parse(value);
  if(!finite(time)||new Date(time).toISOString().slice(0,19)!==value.slice(0,19))return fail(label+' 실제 달력');
  return time;
}
const statusKey=(metric:WeatherMetric)=>metric==='hsM'?'hsStatus':'windStatus';
function validateStudy(study:WeatherStudy):number{
  if(!object(study)||study.schemaVersion!=='poseidon-weather-study/1'||!digest(study.candidateSetSha256)||
    typeof study.cycle!=='string'||!/^\d{8}T(?:00|06|12|18)$/.test(study.cycle))return fail('검증된 study 판본');
  const context=study.context;
  if(!object(context)||typeof context.shipId!=='string'||!context.shipId.trim()||!nonnegative(context.draftM)||context.draftM<.1||context.draftM>100||
    !finite(context.speedKn)||context.speedKn<1||context.speedKn>100||!object(context.sea)||!nonnegative(context.sea.hsM)||context.sea.hsM>30||
    !finite(context.sea.periodS)||context.sea.periodS<1||context.sea.periodS>40||!nonnegative(context.sea.fromDeg)||context.sea.fromDeg>=360)return fail('공통 출항 조건');
  const departure=utcMillis(context.departureUtc,'출항');
  const cycle=utcMillis(study.cycle.slice(0,4)+'-'+study.cycle.slice(4,6)+'-'+study.cycle.slice(6,8)+'T'+study.cycle.slice(9,11)+':00:00Z','예보 판본');
  if(!object(study.source)||!Array.isArray(study.source.timeAxisUtc)||study.source.timeAxisUtc.length<1)return fail('공통 예보 축');
  const axis=study.source.timeAxisUtc.map(t=>utcMillis(t,'예보 유효'));
  if(axis.some((t,i)=>t!==cycle+i*6*HOUR_MS)||utcMillis(study.source.validStartUtc,'예보 시작')!==axis[0]||utcMillis(study.source.validEndUtc,'예보 끝')!==axis.at(-1))return fail('공통 예보 판본과 축');
  if(!object(study.thresholds)||!nonnegative(study.thresholds.hsM)||study.thresholds.hsM>20||!nonnegative(study.thresholds.windMps)||study.thresholds.windMps>100)return fail('비교 기준');
  if(!Array.isArray(study.routes)||study.routes.length!==2||study.routes.some(r=>!object(r))||study.routes[0].routeId===study.routes[1].routeId)return fail('서로 다른 두 후보');
  for(const [routeIndex,route] of study.routes.entries()){
    if(!digest(route.routeId)||typeof route.label!=='string'||!route.label||!finite(route.durationHours)||route.durationHours<=0||!finite(route.distanceNm)||route.distanceNm<=0||
      !close(route.distanceNm/context.speedKn,route.durationHours,HOURS_TOLERANCE)||!Array.isArray(route.rows)||route.rows.length!==WEATHER_SAMPLE_COUNT)return fail('후보 시간·33개 검사점');
    for(const [index,row] of route.rows.entries()){
      if(!object(row)||row.index!==index||!nonnegative(row.elapsedHours)||row.elapsedHours>route.durationHours||
        index>0&&row.elapsedHours<=route.rows[index-1].elapsedHours||
        !finite(row.progress)||!close(row.progress,index/(WEATHER_SAMPLE_COUNT-1),1e-10)||!nonnegative(row.distanceNm)||!close(row.distanceNm/context.speedKn,row.elapsedHours,HOURS_TOLERANCE)||
        !finite(row.lat)||Math.abs(row.lat)>90||!finite(row.lon)||Math.abs(row.lon)>180)return fail('검사점 순서·경과시간·위치');
      const expected=departure+row.elapsedHours*HOUR_MS;
      if(!finite(expected)||!close(utcMillis(row.whenUtc,'검사점 통과'),expected,UTC_TOLERANCE_MS))return fail('검사점 통과 시각과 경과시간');
      for(const metric of METRICS){
        const status=row[statusKey(metric)];
        if(!(['ok','missing','outside_horizon'] as unknown[]).includes(status)||
          (status==='ok'?!nonnegative(row[metric]):row[metric]!==null))return fail('변수별 상태와 값');
      }
      if(!object(row.source)||row.source.routeIndex!==routeIndex||row.source.pointIndex!==index)return fail('검사점 원자료 인덱스');
    }
    if(route.rows[0].elapsedHours!==0||route.rows.at(-1)!.elapsedHours!==route.durationHours)return fail('출항·도착 끝점');
  }
  if(!object(study.comparison)||!finite(study.comparison.commonWindowHours)||!close(study.comparison.commonWindowHours,Math.min(...study.routes.map(r=>r.durationHours)),HOURS_TOLERANCE))return fail('공통 시간 창');
  return departure;
}
const emptyDelta=():WeatherPassageDelta=>({start:null,end:null,mean:null,integral:null,thresholdHours:null});
function thresholdHours(from:number,to:number,hours:number,threshold:number):number{
  if(from>=threshold&&to>=threshold)return hours;
  if(from<threshold&&to<threshold)return 0;
  const fraction=Math.max(0,Math.min(1,(threshold-from)/(to-from)));
  return hours*(to>from?1-fraction:fraction);
}
function endpoint(rowA:WeatherRow,rowB:WeatherRow,metric:WeatherMetric,time:number):number|null{
  if(time===rowA.elapsedHours)return rowA[metric];
  if(time===rowB.elapsedHours)return rowB[metric];
  const from=rowA[metric],to=rowB[metric];
  if(from===null||to===null)return null;
  return from+(to-from)*(time-rowA.elapsedHours)/(rowB.elapsedHours-rowA.elapsedHours);
}
function routeValue(route:WeatherRoute,metric:WeatherMetric,start:number,end:number,threshold:number):WeatherPassageValue{
  if(start>=route.durationHours)return {...emptyDelta(),status:'arrived',reasons:['arrived'],sourceRows:null};
  // The complete atomic interval must fit one adjacent pair. A rounded midpoint
  // can equal a boundary when two grids differ by only one floating-point ULP.
  const index=route.rows.findIndex((row,i)=>i<route.rows.length-1&&row.elapsedHours<=start&&route.rows[i+1].elapsedHours>=end);
  if(index<0)return fail('인접 검사점이 전체 구간을 포함하지 않음');
  const a=route.rows[index],b=route.rows[index+1],states=[a[statusKey(metric)],b[statusKey(metric)]];
  const reasons:WeatherPassageReason[]=(['missing','outside_horizon'] as const).filter(reason=>states.includes(reason));
  const from=endpoint(a,b,metric,start),to=endpoint(a,b,metric,end),sourceRows:[number,number]=[a.index,b.index];
  if(reasons.length||from===null||to===null)return {...emptyDelta(),start:from,end:to,status:'unavailable',reasons,sourceRows};
  const hours=end-start,mean=from/2+to/2,integral=mean*hours,above=thresholdHours(from,to,hours,threshold);
  if(![from,to,mean,integral,above].every(finite))return fail('파생 구간의 유한 수치');
  return {start:from,end:to,mean,integral,thresholdHours:above,status:'ok',reasons:[],sourceRows};
}
function difference(alternative:WeatherPassageDelta,baseline:WeatherPassageDelta):WeatherPassageDelta{
  return Object.fromEntries((['start','end','mean','integral','thresholdHours'] as const).map(key=>[key,alternative[key]===null||baseline[key]===null?null:alternative[key]!-baseline[key]!])) as WeatherPassageDelta;
}
function intervals(routes:WeatherRoute[],start:number,end:number,departure:number,thresholds:WeatherThresholds):WeatherPassageInterval[]{
  const cuts=[...new Set([start,end,...routes.flatMap(route=>route.rows.map(row=>row.elapsedHours))].filter(t=>t>=start&&t<=end))].sort((a,b)=>a-b);
  return cuts.slice(1).map((to,index)=>{
    const from=cuts[index],hours=to-from;
    if(!(hours>0))return fail('양수 구간 길이');
    const metrics=Object.fromEntries(METRICS.map(metric=>{
      const baseline=routeValue(routes[0],metric,from,to,thresholds[metric]),alternative=routeValue(routes[1],metric,from,to,thresholds[metric]);
      const comparable=baseline.status==='ok'&&alternative.status==='ok';
      return [metric,{baseline,alternative,comparable,delta:comparable?difference(alternative,baseline):emptyDelta()}];
    })) as Record<WeatherMetric,WeatherPassageMetric>;
    return {index,startHours:from,endHours:to,hours,startUtc:new Date(departure+from*HOUR_MS).toISOString(),endUtc:new Date(departure+to*HOUR_MS).toISOString(),metrics};
  });
}
function coverage(valid:number,total:number):number{return Math.abs(valid-total)<=1e-10*Math.max(total,1)?1:Math.max(0,Math.min(1,valid/total));}
function totals(integral:number,hours:number,above:number):WeatherTotals{return {mean:hours>0?integral/hours:null,integral:hours>0?integral:null,thresholdHours:hours>0?above:null};}
function summarizeCommon(pieces:WeatherPassageInterval[],metric:WeatherMetric,totalHours:number):WeatherCommon{
  let valid=0,baseIntegral=0,altIntegral=0,baseAbove=0,altAbove=0;
  for(const piece of pieces){const values=piece.metrics[metric];if(!values.comparable)continue;valid+=piece.hours;baseIntegral+=values.baseline.integral!;altIntegral+=values.alternative.integral!;baseAbove+=values.baseline.thresholdHours!;altAbove+=values.alternative.thresholdHours!;}
  const baseline=totals(baseIntegral,valid,baseAbove),alternative=totals(altIntegral,valid,altAbove);
  return {totalHours,validHours:valid,coverage:coverage(valid,totalHours),baseline,alternative,delta:{mean:baseline.mean===null?null:alternative.mean!-baseline.mean,integral:baseline.integral===null?null:alternative.integral!-baseline.integral,thresholdHours:baseline.thresholdHours===null?null:alternative.thresholdHours!-baseline.thresholdHours}};
}
function summarizeTail(pieces:WeatherPassageInterval[],metric:WeatherMetric,totalHours:number,routeIndex:0|1):WeatherPassageSummary{
  let valid=0,integral=0,above=0;
  for(const piece of pieces){const values=piece.metrics[metric][routeIndex===0?'baseline':'alternative'];if(values.status!=='ok')continue;valid+=piece.hours;integral+=values.integral!;above+=values.thresholdHours!;}
  return {totalHours,validHours:valid,coverage:coverage(valid,totalHours),...totals(integral,valid,above)};
}
function reconcile(actual:WeatherCommon,existing:WeatherCommon,metric:WeatherMetric):void{
  if(!object(existing))return fail(metric+' 기존 공통 요약');
  const scalar=(a:unknown,b:unknown,tolerance:number)=>a===null||b===null?a===b:finite(a)&&finite(b)&&close(a,b,tolerance);
  for(const key of ['totalHours','validHours','coverage'] as const)if(!scalar(actual[key],existing[key],key==='coverage'?SUMMARY_TOLERANCE:HOURS_TOLERANCE))return fail(metric+' 공통 요약 불일치 '+key);
  for(const side of ['baseline','alternative','delta'] as const){
    if(!object(existing[side]))return fail(metric+' 기존 공통 요약 '+side);
    for(const key of ['mean','integral','thresholdHours'] as const)if(!scalar(actual[side][key],existing[side][key],key==='thresholdHours'?HOURS_TOLERANCE:SUMMARY_TOLERANCE))return fail(metric+' 공통 요약 불일치 '+side+'.'+key);
  }
}

/** Derive display/export intervals from LoadedWeather.report after its existing
 * evidence validation. This adds no forecasts, source corrections or route rank.
 * Elapsed hours remain the integration axis; UTC strings have millisecond display
 * precision and must never replace the unrounded elapsed boundaries. */
export function deriveWeatherPassage(study:WeatherStudy):WeatherPassage{
  const departure=validateStudy(study),routes=study.routes,commonWindowHours=Math.min(routes[0].durationHours,routes[1].durationHours);
  const commonIntervals=intervals(routes,0,commonWindowHours,departure,study.thresholds);
  const summary=Object.fromEntries(METRICS.map(metric=>[metric,summarizeCommon(commonIntervals,metric,commonWindowHours)])) as Record<WeatherMetric,WeatherCommon>;
  for(const metric of METRICS)reconcile(summary[metric],study.comparison[metric],metric);
  const totalWindowHours=Math.max(routes[0].durationHours,routes[1].durationHours);
  let tail:WeatherPassage['tail']=null;
  if(totalWindowHours>commonWindowHours){
    const routeIndex:0|1=routes[0].durationHours>routes[1].durationHours?0:1,pieces=intervals(routes,commonWindowHours,totalWindowHours,departure,study.thresholds),totalHours=totalWindowHours-commonWindowHours;
    tail={routeIndex,startHours:commonWindowHours,endHours:totalWindowHours,totalHours,intervals:pieces,summary:Object.fromEntries(METRICS.map(metric=>[metric,summarizeTail(pieces,metric,totalHours,routeIndex)])) as Record<WeatherMetric,WeatherPassageSummary>};
  }
  return {schemaVersion:'poseidon-weather-passage/1',candidateSetSha256:study.candidateSetSha256,context:structuredClone(study.context),cycle:study.cycle,source:structuredClone(study.source),thresholds:{...study.thresholds},routes:routes.map(({routeId,label,durationHours})=>({routeId,label,durationHours})),commonWindowHours,
    common:{intervals:commonIntervals,summary},tail,
    assumptions:{linearBetweenAdjacentValidRows:true,elapsedHoursAreIntegrationAxis:true,commonUsesPairedValidIntervals:true,tailCompared:false,rankingProvided:false},
    limitations:[
      '기존 검증된 동일 조건·예보 판본 study의 33개 통과 검사점 사이만 선형 분할했습니다. 새로운 예보나 원자료 인증을 추가하지 않습니다.',
      '각 변수에서 양끝 유효 인접 검사점만 적분합니다. 유효 원본 끝점 하나가 표시돼도 결측·기간 밖을 가로지르는 평균·누적·차이는 null입니다.',
      '공통 요약은 양쪽 모두 유효한 같은 시간만 합합니다. 긴 항로의 추가 구간은 별도이며 도착한 항로를 0 노출로 놓아 비교하지 않습니다.',
      'UTC는 ms 표시 정밀도이고 적분에는 반올림하지 않은 elapsedHours를 사용합니다. 극값·상세 공간 변화·관측 정확도·안전·최적항로·연료·운항 적용은 미평가입니다.',
    ]};
}
