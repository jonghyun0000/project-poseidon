import type {Candidate, CandidateSet} from '../route-candidates';
import type {PointForecast, ForecastItem} from '../data';
import {assertForecastContext} from '../forecast-contract';
import {assertCoordinate, geodesicDirect, geodesicInverse} from './geodesy';
import type {Mission} from './types';

export const WEATHER_SAMPLE_COUNT = 33;
export type WeatherContext = {shipId:string;draftM:number;departureUtc:string;speedKn:number;sea:Mission['sea']};
export type WeatherThresholds = {hsM:number;windMps:number};
export type WeatherStatus = 'ok'|'missing'|'outside_horizon';
export type WeatherMetric = 'hsM'|'windMps';
export type WeatherPlanPoint = {index:number;progress:number;distanceNm:number;elapsedHours:number;whenUtc:string;lat:number;lon:number};
export type WeatherPlan = {routeId:string;label:string;distanceNm:number;durationHours:number;points:WeatherPlanPoint[]};
export type WeatherRow = WeatherPlanPoint & {
  hsM:number|null;windMps:number|null;periodS:number|null;directionDeg:number|null;
  status:WeatherStatus;hsStatus:WeatherStatus;windStatus:WeatherStatus;bracketUtc:string[];
  source:{routeIndex:number;pointIndex:number;producedAt:string|null;retrievedAt:string};
};
export type WeatherSummary = {totalHours:number;validHours:number;coverage:number;mean:number|null;integral:number|null;maxSample:number|null;thresholdHours:number|null};
export type WeatherTotals = {mean:number|null;integral:number|null;thresholdHours:number|null};
export type WeatherCommon = {totalHours:number;validHours:number;coverage:number;baseline:WeatherTotals;alternative:WeatherTotals;delta:WeatherTotals};
export type WeatherDifference = {available:boolean;reason:string|null;delta:(WeatherTotals & {maxSample:number|null})|null};
export type WeatherRoute = Omit<WeatherPlan,'points'> & {rows:WeatherRow[];summary:Record<WeatherMetric,WeatherSummary>};
export type WeatherSource = {
  provider:string;source:'global';modelVersion:string;corrected:false;
  engine:PointForecast['engine'];issuedAt:string|null;issuedAtStatus:'provided'|'not_provided'|'varies_by_point';
  validStartUtc:string;validEndUtc:string;timeAxisUtc:string[];
};
export type WeatherStudy = {
  schemaVersion:'poseidon-weather-study/1';candidateSetSha256:string;context:WeatherContext;cycle:string;
  queriedAt:string;finishedAt:string;thresholds:WeatherThresholds;source:WeatherSource;
  routes:WeatherRoute[];
  comparison:{commonWindowHours:number;hsM:WeatherCommon;windMps:WeatherCommon;fullDifference:Record<WeatherMetric,WeatherDifference>};
  assumptions:{constantSpeed:true;harborGapsIncluded:false;weatherAppliedToSimulation:false;linearBetweenSamples:true;thresholdIsSafetyLimit:false;rankingProvided:false};
  limitations:string[];
};

const HOUR_MS=3_600_000;
const PROVIDER='NOAA GFS-Wave / WAVEWATCH III global 0.25°';
const MODEL='NOAA GFS-Wave raw';
const WIND_LEVEL='surface forcing wind, NOAA GRIB level=surface';
const DEFINITIONS={
  hs:'HTSGW significant combined wind-wave and swell height [m]',
  primary_period:'PERPW primary wave mean period [s]',
  primary_direction:'DIRPW primary wave direction [degree true]',
  wind:'UGRD/VGRD surface forcing wind [m/s]; GRIB level=surface',
};
const fail=(detail:string):never=>{throw new Error('기상 노출 비교 계약 오류: '+detail);};
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
const object=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const digest=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
function canonical(value:unknown):unknown {
  if(Array.isArray(value))return value.map(canonical);
  if(object(value))return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
  return value;
}
const stable=(value:unknown):string=>JSON.stringify(canonical(value));

/** UTC only. Preserve the source's raw precision elsewhere; comparisons use milliseconds. */
function utcMillis(value:unknown,label:string):number {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|\+00:00)$/.test(value))return fail(label+' UTC 형식');
  const ms=Date.parse(value);
  if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,19)!==value.slice(0,19))return fail(label+' 실제 달력 시각');
  return ms;
}
function checkedContext(context:WeatherContext):WeatherContext {
  if(!context||typeof context.shipId!=='string'||!context.shipId.trim()||context.shipId.length>200||
    !finite(context.draftM)||context.draftM<.1||context.draftM>100||
    !finite(context.speedKn)||context.speedKn<1||context.speedKn>100||!context.sea||
    !finite(context.sea.hsM)||context.sea.hsM<0||context.sea.hsM>30||
    !finite(context.sea.periodS)||context.sea.periodS<1||context.sea.periodS>40||
    !finite(context.sea.fromDeg)||context.sea.fromDeg<0||context.sea.fromDeg>=360)return fail('선박·흘수·정속·시각 해상 조건');
  const departureUtc=new Date(utcMillis(context.departureUtc,'출항')).toISOString();
  return {...context,departureUtc,sea:{...context.sea}};
}

/** Along every original geodesic segment; never interpolate latitude/longitude linearly. */
export function planWeatherRoute(candidate:Candidate,context:WeatherContext):WeatherPlan {
  const fixed=checkedContext(context);
  if(!candidate||!digest(candidate.id)||typeof candidate.label!=='string'||!candidate.label||candidate.label.length>200||
    !Array.isArray(candidate.route?.waypoints)||candidate.route.waypoints.length<2||candidate.route.waypoints.length>10_000)return fail('후보 항로 형상');
  const waypoints=candidate.route.waypoints;
  const cumulative=[0],segments:ReturnType<typeof geodesicInverse>[]=[];
  waypoints.forEach(assertCoordinate);
  for(let i=1;i<waypoints.length;i++){
    const segment=geodesicInverse(waypoints[i-1],waypoints[i]);
    cumulative.push(cumulative[i-1]+segment.distanceM);
    segments.push(segment);
  }
  const distanceM=cumulative.at(-1)!;
  const distanceNm=distanceM/1852;
  if(!(distanceM>0)||!finite(candidate.route.distance_nm)||Math.abs(candidate.route.distance_nm-distanceNm)>1e-6)return fail('후보 항로 누적거리');
  let segmentIndex=0;
  const points=Array.from({length:WEATHER_SAMPLE_COUNT},(_,index)=>{
    const progress=index/(WEATHER_SAMPLE_COUNT-1),target=distanceM*progress;
    while(segmentIndex<segments.length-1&&cumulative[segmentIndex+1]<target)segmentIndex++;
    const position=index===0?waypoints[0]:index===WEATHER_SAMPLE_COUNT-1?waypoints.at(-1)!:
      geodesicDirect(waypoints[segmentIndex],segments[segmentIndex].initialBearingDeg,target-cumulative[segmentIndex]);
    const elapsedHours=target/1852/fixed.speedKn;
    return {index,progress,distanceNm:target/1852,elapsedHours,whenUtc:new Date(Date.parse(fixed.departureUtc)+elapsedHours*HOUR_MS).toISOString(),...position};
  });
  return {routeId:candidate.id,label:candidate.label,distanceNm,durationHours:distanceNm/fixed.speedKn,points};
}

type RawPoint=PointForecast & {source?:unknown;model_version?:unknown;produced_at?:unknown;level?:unknown};
type RawItem=ForecastItem & {model_version?:unknown;lead_h?:unknown;q50?:unknown;physics_raw?:unknown};

function optionalScalar(value:unknown,label:string,maximum=Infinity,signed=false){
  if(value===undefined||value===null)return;
  if(!finite(value)||(!signed&&value<0)||value>maximum)return fail(label+' 수치');
}
function validatePoint(point:PointForecast,requested:WeatherPlanPoint,cycle:string,cycleMs:number):string[] {
  assertForecastContext(point,requested,cycle);
  const raw=point as RawPoint;
  if(point.provider!==PROVIDER||raw.source!=='global'||raw.model_version!==MODEL||point.corrected!==false||
    !object(point.engine)||point.engine.resolution_deg!==.25||point.engine.time_interval_h!==6||
    (point.engine as unknown as Record<string,unknown>).provider!==PROVIDER||
    !object(point.engine.definitions)||Object.entries(DEFINITIONS).some(([key,value])=>(point.engine.definitions as Record<string,unknown>)[key]!==value))return fail('NOAA 원형 제공자·단위·정의·모델·해상도');
  utcMillis(point.retrieved_at,'자료 수집');
  if(raw.produced_at!==null&&raw.produced_at!==undefined)utcMillis(raw.produced_at,'자료 발행');
  if(!point.items.length)return fail('비어 있는 예보 시각 축');
  const axis=point.items.map((item,index)=>{
    const rawItem=item as RawItem;
    const time=utcMillis(item.valid_time,'예보 유효');
    if(time!==cycleMs+index*6*HOUR_MS||typeof item.status!=='string'||!item.status||!object(item.values))return fail('판본과 예보 유효 축·상태');
    if(rawItem.model_version!==undefined&&rawItem.model_version!=='NOAA GFS-Wave raw; no Poseidon correction')return fail('항목 모델 판본');
    if(rawItem.lead_h!==undefined&&rawItem.lead_h!==index*6)return fail('선행시간과 UTC 불일치');
    for(const [key,value]of Object.entries(item.values))optionalScalar(value,'파랑 '+key,key==='primary_direction'||key==='dirp'||key==='dirm'?360:Infinity);
    optionalScalar(rawItem.q50,'원형 q50');optionalScalar(rawItem.physics_raw,'원형 physics_raw');
    if(item.wind!==undefined&&item.wind!==null){
      if(!object(item.wind))return fail('풍속 원형');
      const wind=item.wind as unknown as Record<string,unknown>;
      if(wind.status!==undefined&&(typeof wind.status!=='string'||!wind.status))return fail('풍속 상태');
      if(wind.reference_level!==undefined&&wind.reference_level!==WIND_LEVEL)return fail('풍속 기준 높이');
      for(const [key,value]of Object.entries(wind)){
        if(key==='status'||key==='reference_level')continue;
        optionalScalar(value,'풍속 '+key,key.includes('from_deg')?360:Infinity,['u_ms','v_ms','u10_ms','v10_ms'].includes(key));
      }
    }
    return new Date(time).toISOString();
  });
  return axis;
}

/** Each magnitude is interpolated independently; wind is the source scalar speed, not u/v. */
function sample(point:PointForecast,whenUtc:string){
  const empty={hsM:null as number|null,windMps:null as number|null,periodS:null as number|null,directionDeg:null as number|null,
    status:'outside_horizon' as WeatherStatus,hsStatus:'outside_horizon' as WeatherStatus,windStatus:'outside_horizon' as WeatherStatus,bracketUtc:[] as string[]};
  const time=Date.parse(whenUtc),items=point.items;
  const hi=items.findIndex(item=>Date.parse(item.valid_time)>=time);
  if(hi<0||time<Date.parse(items[0].valid_time))return empty;
  const b=items[hi],a=Date.parse(b.valid_time)===time?b:items[hi-1];
  const span=Date.parse(b.valid_time)-Date.parse(a.valid_time),fraction=span===0?0:(time-Date.parse(a.valid_time))/span;
  const blend=(x:unknown,y:unknown)=>finite(x)&&finite(y)?x+(y-x)*fraction:null;
  const waveValid=a.status==='ok'&&b.status==='ok';
  const windState=(item:ForecastItem)=>{
    const wind=item.wind as unknown as Record<string,unknown>|undefined;
    return wind?.status??item.status;
  };
  const windValid=windState(a)==='ok'&&windState(b)==='ok';
  const hsM=waveValid?blend(a.values.hs,b.values.hs):null;
  const windMps=windValid?blend(a.wind?.speed_ms,b.wind?.speed_ms):null;
  let directionDeg:number|null=null;
  if(waveValid&&finite(a.values.primary_direction)&&finite(b.values.primary_direction)){
    const radians=Math.PI/180,da=a.values.primary_direction*radians,db=b.values.primary_direction*radians;
    const x=(1-fraction)*Math.cos(da)+fraction*Math.cos(db),y=(1-fraction)*Math.sin(da)+fraction*Math.sin(db);
    if(Math.hypot(x,y)>1e-9)directionDeg=(Math.atan2(y,x)/radians+360)%360;
  }
  const hsStatus:WeatherStatus=hsM===null?'missing':'ok',windStatus:WeatherStatus=windMps===null?'missing':'ok';
  return {hsM,windMps,periodS:waveValid?blend(a.values.primary_period,b.values.primary_period):null,directionDeg,
    status:hsStatus,hsStatus,windStatus,bracketUtc:[a.valid_time,b.valid_time]};
}

type Interval={start:number;end:number;from:number;to:number};
function intervals(rows:WeatherRow[],metric:WeatherMetric):Interval[]{
  const output:Interval[]=[];
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i];
    if(finite(a[metric])&&finite(b[metric]))output.push({start:a.elapsedHours,end:b.elapsedHours,from:a[metric],to:b[metric]});
  }
  return output;
}
function thresholdDuration(from:number,to:number,hours:number,threshold:number):number{
  if(from>=threshold&&to>=threshold)return hours;
  if(from<threshold&&to<threshold)return 0;
  const fraction=(threshold-from)/(to-from);
  return hours*(to>from?1-fraction:fraction);
}
function coverage(valid:number,total:number):number{return Math.abs(valid-total)<=1e-10*Math.max(total,1)?1:Math.max(0,Math.min(1,valid/total));}
function summarize(rows:WeatherRow[],metric:WeatherMetric,totalHours:number,threshold:number):WeatherSummary{
  let validHours=0,integral=0,thresholdHours=0;
  for(const piece of intervals(rows,metric)){
    const hours=piece.end-piece.start;
    validHours+=hours;integral+=(piece.from+piece.to)/2*hours;
    thresholdHours+=thresholdDuration(piece.from,piece.to,hours,threshold);
  }
  const values=rows.map(row=>row[metric]).filter(finite);
  return {totalHours,validHours,coverage:coverage(validHours,totalHours),mean:validHours>0?integral/validHours:null,integral:validHours>0?integral:null,
    maxSample:values.length?Math.max(...values):null,thresholdHours:validHours>0?thresholdHours:null};
}
const totals=(integral:number,hours:number,thresholdHours:number):WeatherTotals=>({integral:hours>0?integral:null,mean:hours>0?integral/hours:null,thresholdHours:hours>0?thresholdHours:null});
const difference=(alternative:number|null,baseline:number|null)=>alternative===null||baseline===null?null:alternative-baseline;
function delta(alternative:WeatherTotals,baseline:WeatherTotals):WeatherTotals{
  return {mean:difference(alternative.mean,baseline.mean),integral:difference(alternative.integral,baseline.integral),thresholdHours:difference(alternative.thresholdHours,baseline.thresholdHours)};
}
function commonWindow(base:WeatherRoute,alternative:WeatherRoute,metric:WeatherMetric,totalHours:number,threshold:number):WeatherCommon{
  const a=intervals(base.rows,metric),b=intervals(alternative.rows,metric);
  const cuts=[...new Set([0,totalHours,...base.rows.map(row=>row.elapsedHours),...alternative.rows.map(row=>row.elapsedHours)].filter(t=>t>=0&&t<=totalHours))].sort((x,y)=>x-y);
  let validHours=0,baseIntegral=0,altIntegral=0,baseThreshold=0,altThreshold=0;
  for(let index=1;index<cuts.length;index++){
    const start=cuts[index-1],end=cuts[index],mid=(start+end)/2,hours=end-start;
    const ai=a.find(piece=>piece.start<=mid&&piece.end>=mid),bi=b.find(piece=>piece.start<=mid&&piece.end>=mid);
    if(!ai||!bi)continue;
    const value=(piece:Interval,t:number)=>piece.from+(piece.to-piece.from)*(t-piece.start)/(piece.end-piece.start);
    const a0=value(ai,start),a1=value(ai,end),b0=value(bi,start),b1=value(bi,end);
    validHours+=hours;baseIntegral+=(a0+a1)/2*hours;altIntegral+=(b0+b1)/2*hours;
    baseThreshold+=thresholdDuration(a0,a1,hours,threshold);altThreshold+=thresholdDuration(b0,b1,hours,threshold);
  }
  const baseline=totals(baseIntegral,validHours,baseThreshold),other=totals(altIntegral,validHours,altThreshold);
  return {totalHours,validHours,coverage:coverage(validHours,totalHours),baseline,alternative:other,delta:delta(other,baseline)};
}
function fullDifference(baseline:WeatherSummary,alternative:WeatherSummary):WeatherDifference{
  if(baseline.coverage!==1||alternative.coverage!==1)return {available:false,reason:'양쪽 전체 항해의 유효 구간이 모두 확보되지 않았습니다.',delta:null};
  return {available:true,reason:null,delta:{...delta(alternative,baseline),maxSample:difference(alternative.maxSample,baseline.maxSample)}};
}

export function computeWeatherStudy(set:CandidateSet,context:WeatherContext,cycle:string,pointSnapshots:PointForecast[][],thresholds:WeatherThresholds,times:{queriedAt:string;finishedAt:string}):WeatherStudy {
  const fixed=checkedContext(context);
  if(!set||!digest(set.sha256)||!Array.isArray(set.candidates)||set.candidates.length!==2||set.candidates[0].id===set.candidates[1].id)return fail('서로 다른 두 고정 후보');
  if(!thresholds||!finite(thresholds.hsM)||thresholds.hsM<0||thresholds.hsM>20||!finite(thresholds.windMps)||thresholds.windMps<0||thresholds.windMps>100)return fail('사용자 비교 기준');
  if(typeof cycle!=='string'||!/^\d{8}T(?:00|06|12|18)$/.test(cycle))return fail('NOAA 판본');
  const cycleMs=utcMillis(cycle.slice(0,4)+'-'+cycle.slice(4,6)+'-'+cycle.slice(6,8)+'T'+cycle.slice(9,11)+':00:00Z','NOAA 판본');
  const queriedMs=utcMillis(times?.queriedAt,'조회 시작'),finishedMs=utcMillis(times?.finishedAt,'조회 종료');
  if(finishedMs<queriedMs)return fail('조회 시각 순서');
  if(!Array.isArray(pointSnapshots)||pointSnapshots.length!==2||pointSnapshots.some(points=>!Array.isArray(points)||points.length!==WEATHER_SAMPLE_COUNT))return fail('후보별 33개 원응답');
  const plans=set.candidates.map(candidate=>planWeatherRoute(candidate,fixed));
  let source:WeatherSource|undefined,sourceIdentity:string|undefined;
  const issuedTimes=new Set<string|null>();
  const routes=plans.map((plan,routeIndex)=>{
    const rows=plan.points.map((planned,pointIndex)=>{
      const point=pointSnapshots[routeIndex][pointIndex] as RawPoint;
      const axis=validatePoint(point,planned,cycle,cycleMs);
      const identity=stable({provider:point.provider,source:point.source,modelVersion:point.model_version,corrected:point.corrected,engine:point.engine,axis});
      if(sourceIdentity!==undefined&&identity!==sourceIdentity)return fail('두 후보의 제공자·모델·정의·시각 축 불일치');
      sourceIdentity=identity;
      const producedAt=point.produced_at==null?null:String(point.produced_at);
      issuedTimes.add(producedAt);
      source??={provider:point.provider,source:'global',modelVersion:MODEL,corrected:false,engine:JSON.parse(JSON.stringify(point.engine)),issuedAt:producedAt,issuedAtStatus:producedAt===null?'not_provided':'provided',validStartUtc:axis[0],validEndUtc:axis.at(-1)!,timeAxisUtc:axis};
      return {...planned,...sample(point,planned.whenUtc),source:{routeIndex,pointIndex,producedAt,retrievedAt:point.retrieved_at}};
    });
    return {routeId:plan.routeId,label:plan.label,distanceNm:plan.distanceNm,durationHours:plan.durationHours,rows,
      summary:{hsM:summarize(rows,'hsM',plan.durationHours,thresholds.hsM),windMps:summarize(rows,'windMps',plan.durationHours,thresholds.windMps)}};
  });
  if(issuedTimes.size>1){source!.issuedAt=null;source!.issuedAtStatus='varies_by_point';}
  const commonWindowHours=Math.min(routes[0].durationHours,routes[1].durationHours);
  return {schemaVersion:'poseidon-weather-study/1',candidateSetSha256:set.sha256,context:fixed,cycle,
    queriedAt:times.queriedAt,finishedAt:times.finishedAt,thresholds:{...thresholds},source:source!,routes,
    comparison:{commonWindowHours,hsM:commonWindow(routes[0],routes[1],'hsM',commonWindowHours,thresholds.hsM),windMps:commonWindow(routes[0],routes[1],'windMps',commonWindowHours,thresholds.windMps),
      fullDifference:{hsM:fullDifference(routes[0].summary.hsM,routes[1].summary.hsM),windMps:fullDifference(routes[0].summary.windMps,routes[1].summary.windMps)}},
    assumptions:{constantSpeed:true,harborGapsIncluded:false,weatherAppliedToSimulation:false,linearBetweenSamples:true,thresholdIsSafetyLimit:false,rankingProvided:false},
    limitations:[
      '33개 검사점의 개별 통과 UTC에서 고정 판본을 시간 보간하고 검사점 사이는 선형으로 근사했습니다. 표본 사이 극값과 상세 공간 변화는 미평가입니다.',
      '풍속은 NOAA surface forcing wind의 스칼라 속력 보간입니다. 10m 풍속·돌풍·실선 상대풍이 아니며 u/v 보간 후 속력과 다릅니다.',
      'PERPW는 제공자 원필드·표 명칭을 보존한 보조열이며 물리적 주기 정의는 운영 빌드 대조 후 추가 확인이 필요합니다. DIRPW 진북 방향 원수치를 보존하며 from/toward 의미는 이 비교에서 미확정입니다.',
      '각 변수의 양 끝값이 유효한 구간만 적분합니다. 결측·기간 밖을 건너 잇거나 0으로 대체하지 않습니다.',
      '공통 비교는 같은 경과시간 창에서 양쪽 모두 유효한 구간만 사용합니다. 전체 항해 차이는 양쪽 전체 coverage가 있을 때만 제공합니다.',
      '설정 기준은 사용자 비교값이며 선박 안전 한계가 아닙니다. 항해 안전·UKC·실선 정확도·기상 최적항로·연료·배출·조종 적용은 미평가입니다.',
    ]};
}
