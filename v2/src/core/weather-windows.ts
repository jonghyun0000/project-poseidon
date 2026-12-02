import type {WeatherCommon,WeatherContext,WeatherMetric,WeatherSource,WeatherThresholds} from './weather-exposure';
import type {WeatherPassage,WeatherPassageInterval,WeatherPassageMetric,WeatherPassageReason,WeatherPassageValue} from './weather-passage';

export type WeatherWindowWinner='baselineLower'|'alternativeLower'|'equal'|'unavailable';
export type WeatherWindowScalar={start:number|null;end:number|null;mean:number|null;integral:number|null};
export type WeatherWindowSegment={
  intervalIndex:number;startHours:number;endHours:number;hours:number;startUtc:string;endUtc:string;
  baseline:WeatherWindowScalar;alternative:WeatherWindowScalar;delta:WeatherWindowScalar;
  sourceRows:{baseline:[number,number]|null;alternative:[number,number]|null};
  reasons:{baseline:WeatherPassageReason[];alternative:WeatherPassageReason[]};
};
export type WeatherWindow={
  index:number;winner:WeatherWindowWinner;startHours:number;endHours:number;hours:number;startUtc:string;endUtc:string;
  sourceIntervalIndices:number[];segments:WeatherWindowSegment[];
  baselineIntegral:number|null;alternativeIntegral:number|null;deltaIntegral:number|null;
};
export type WeatherWindowCrossing={
  kind:'within_interval'|'shared_boundary';elapsedHours:number;whenUtc:string;intervalIndices:number[];
  from:'baselineLower'|'alternativeLower';to:'baselineLower'|'alternativeLower';fraction:number|null;
};
export type WeatherWindowSummary={
  totalHours:number;validHours:number;coverage:number;
  baselineLowerHours:number;alternativeLowerHours:number;equalHours:number;unavailableHours:number;
  baseline:{mean:number|null;integral:number|null};alternative:{mean:number|null;integral:number|null};delta:{mean:number|null;integral:number|null};
};
export type WeatherWindows={
  schemaVersion:'poseidon-weather-windows/1';candidateSetSha256:string;context:WeatherContext;cycle:string;
  source:WeatherSource;thresholds:WeatherThresholds;routes:WeatherPassage['routes'];commonWindowHours:number;
  metrics:Record<WeatherMetric,{windows:WeatherWindow[];crossings:WeatherWindowCrossing[];summary:WeatherWindowSummary}>;
  assumptions:{commonOnly:true;tailExcluded:true;linearDeltaBetweenPassageEndpoints:true;elapsedHoursAreIntegrationAxis:true;exactZeroOnlyTie:true;thresholdUsed:false;rankingProvided:false};
  limitations:string[];
};

const METRICS=['hsM','windMps'] as const,HOUR_MS=3_600_000;
const SUMMARY_TOLERANCE=1e-6,HOURS_TOLERANCE=2e-8,UTC_TOLERANCE_MS=1.001;
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const nonnegative=(v:unknown):v is number=>finite(v)&&v>=0;
const object=(v:unknown):v is Record<string,unknown>=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v);
const digest=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const fail=(message:string):never=>{throw new Error('기상 노출 시간창 계약 오류: '+message);};
const close=(a:unknown,b:unknown,tolerance=SUMMARY_TOLERANCE)=>finite(a)&&finite(b)&&Math.abs(a-b)<=tolerance;
function utcMillis(value:unknown,label:string):number{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|\+00:00)$/.test(value))return fail(label+' UTC 형식');
  const result=Date.parse(value);
  if(!finite(result)||new Date(result).toISOString().slice(0,19)!==value.slice(0,19))return fail(label+' 실제 달력');
  return result;
}
function displayUtc(departure:number,hours:number):string{
  const milliseconds=departure+hours*HOUR_MS;
  if(!finite(milliseconds)||!finite(new Date(milliseconds).getTime()))return fail('표시 UTC 범위');
  return new Date(milliseconds).toISOString();
}
function mean(a:number,b:number):number{
  // Retain constant subnormal values; opposite signs use halves to avoid overflow.
  return a>=0&&b>=0||a<=0&&b<=0?a+(b-a)/2:a/2+b/2;
}
function scalar(start:number,end:number,hours:number):WeatherWindowScalar{
  const average=mean(start,end),integral=average*hours;
  if(![start,end,average,integral].every(finite))return fail('파생 수치 범위');
  return {start,end,mean:average,integral};
}
const emptyScalar=():WeatherWindowScalar=>({start:null,end:null,mean:null,integral:null});
function validateValue(value:WeatherPassageValue,hours:number):void{
  if(!object(value)||!Array.isArray(value.reasons)||!Array.isArray(value.sourceRows)||value.sourceRows.length!==2||
    !Number.isInteger(value.sourceRows[0])||value.sourceRows[0]<0||value.sourceRows[1]!==value.sourceRows[0]+1||value.sourceRows[1]>32)return fail('공통 구간 인접 원행');
  const ordered=(['missing','outside_horizon'] as const).filter(reason=>value.reasons.includes(reason));
  if(JSON.stringify(ordered)!==JSON.stringify(value.reasons))return fail('공통 구간 미평가 사유');
  if(value.status==='ok'){
    if(value.reasons.length||!nonnegative(value.start)||!nonnegative(value.end)||!nonnegative(value.mean)||!nonnegative(value.integral)||!nonnegative(value.thresholdHours)||value.thresholdHours>hours+HOURS_TOLERANCE||
      !close(value.mean,mean(value.start,value.end))||!close(value.integral,mean(value.start,value.end)*hours))return fail('유효 구간 값');
  }else if(value.status==='unavailable'){
    if(!value.reasons.length||value.start!==null&&!nonnegative(value.start)||value.end!==null&&!nonnegative(value.end)||value.mean!==null||value.integral!==null||value.thresholdHours!==null)return fail('미평가 구간 값');
  }else return fail('공통 창에 도착 상태');
}
function validateMetric(value:WeatherPassageMetric,hours:number):void{
  if(!object(value)||!object(value.delta))return fail('변수 구간');
  validateValue(value.baseline,hours);validateValue(value.alternative,hours);
  const comparable=value.baseline.status==='ok'&&value.alternative.status==='ok';
  if(value.comparable!==comparable)return fail('양쪽 유효 조건');
  for(const key of ['start','end','mean','integral','thresholdHours'] as const){
    if(!comparable){if(value.delta[key]!==null)return fail('미평가 차이');continue;}
    const expected=value.alternative[key]!-value.baseline[key]!;
    if(!finite(expected)||!finite(value.delta[key])||
      (key==='start'||key==='end'?value.delta[key]!==expected:!close(value.delta[key],expected,key==='thresholdHours'?HOURS_TOLERANCE:SUMMARY_TOLERANCE)))return fail('원 구간 선형 차이 '+key);
  }
}
function validatePassage(p:WeatherPassage):number{
  if(!object(p)||p.schemaVersion!=='poseidon-weather-passage/1'||!digest(p.candidateSetSha256)||!object(p.context)||typeof p.context.shipId!=='string'||!p.context.shipId.trim()||
    !finite(p.context.draftM)||p.context.draftM<.1||p.context.draftM>100||!finite(p.context.speedKn)||p.context.speedKn<1||p.context.speedKn>100||
    !object(p.context.sea)||!nonnegative(p.context.sea.hsM)||p.context.sea.hsM>30||!finite(p.context.sea.periodS)||p.context.sea.periodS<1||p.context.sea.periodS>40||!nonnegative(p.context.sea.fromDeg)||p.context.sea.fromDeg>=360)return fail('기존 통과 구간과 출항 조건');
  const departure=utcMillis(p.context.departureUtc,'출항');
  if(typeof p.cycle!=='string'||!/^\d{8}T(?:00|06|12|18)$/.test(p.cycle))return fail('예보 판본');
  const cycle=utcMillis(p.cycle.slice(0,4)+'-'+p.cycle.slice(4,6)+'-'+p.cycle.slice(6,8)+'T'+p.cycle.slice(9,11)+':00:00Z','예보 판본');
  if(!object(p.source)||!Array.isArray(p.source.timeAxisUtc)||!p.source.timeAxisUtc.length||typeof p.source.provider!=='string'||!p.source.provider||typeof p.source.modelVersion!=='string'||!p.source.modelVersion||p.source.source!=='global'||p.source.corrected!==false||!object(p.source.engine))return fail('동일 원천 식별');
  const axis=p.source.timeAxisUtc.map(t=>utcMillis(t,'예보 유효'));
  if(axis.some((t,i)=>t!==cycle+i*6*HOUR_MS)||utcMillis(p.source.validStartUtc,'예보 시작')!==axis[0]||utcMillis(p.source.validEndUtc,'예보 끝')!==axis.at(-1))return fail('동일 예보 시간축');
  if(!object(p.thresholds)||!nonnegative(p.thresholds.hsM)||p.thresholds.hsM>20||!nonnegative(p.thresholds.windMps)||p.thresholds.windMps>100)return fail('기준 식별');
  if(!Array.isArray(p.routes)||p.routes.length!==2||p.routes.some(route=>!object(route)||!digest(route.routeId)||typeof route.label!=='string'||!route.label||!finite(route.durationHours)||route.durationHours<=0)||p.routes[0].routeId===p.routes[1].routeId||
    !finite(p.commonWindowHours)||p.commonWindowHours<=0||p.commonWindowHours!==Math.min(...p.routes.map(route=>route.durationHours)))return fail('후보와 공통 창');
  if(!object(p.assumptions)||p.assumptions.linearBetweenAdjacentValidRows!==true||p.assumptions.elapsedHoursAreIntegrationAxis!==true||p.assumptions.commonUsesPairedValidIntervals!==true||p.assumptions.tailCompared!==false||p.assumptions.rankingProvided!==false)return fail('기존 통과 구간 가정');
  if(!object(p.common)||!Array.isArray(p.common.intervals)||!p.common.intervals.length||!object(p.common.summary))return fail('공통 구간');
  let previous=0;
  for(const [index,interval] of p.common.intervals.entries()){
    if(!object(interval)||interval.index!==index||!finite(interval.startHours)||!finite(interval.endHours)||interval.startHours!==previous||interval.endHours<=interval.startHours||interval.endHours>p.commonWindowHours||interval.hours!==interval.endHours-interval.startHours||!object(interval.metrics))return fail('공통 구간의 빈틈·중복·순서');
    if(!close(utcMillis(interval.startUtc,'구간 시작'),departure+interval.startHours*HOUR_MS,UTC_TOLERANCE_MS)||!close(utcMillis(interval.endUtc,'구간 끝'),departure+interval.endHours*HOUR_MS,UTC_TOLERANCE_MS))return fail('구간 경과시간과 UTC');
    for(const metric of METRICS)validateMetric(interval.metrics[metric],interval.hours);
    previous=interval.endHours;
  }
  if(previous!==p.commonWindowHours)return fail('공통 창 끝');
  return departure;
}
const signWinner=(value:number):'baselineLower'|'alternativeLower'=>value>0?'baselineLower':'alternativeLower';
const opposite=(a:number,b:number)=>a>0&&b<0||a<0&&b>0;
function interpolate(a:number,b:number,fraction:number):number{return fraction===0?a:fraction===1?b:a+(b-a)*fraction;}
function segment(interval:WeatherPassageInterval,value:WeatherPassageMetric,start:number,end:number,fromFraction:number,toFraction:number,departure:number,zeroStart=false,zeroEnd=false):WeatherWindowSegment{
  const hours=end-start;
  if(!(hours>0))return fail('표현 불가능한 양수 시간창');
  const result:WeatherWindowSegment={intervalIndex:interval.index,startHours:start,endHours:end,hours,startUtc:displayUtc(departure,start),endUtc:displayUtc(departure,end),
    baseline:emptyScalar(),alternative:emptyScalar(),delta:emptyScalar(),
    sourceRows:{baseline:value.baseline.sourceRows?[...value.baseline.sourceRows]:null,alternative:value.alternative.sourceRows?[...value.alternative.sourceRows]:null},
    reasons:{baseline:[...value.baseline.reasons],alternative:[...value.alternative.reasons]}};
  if(value.comparable){
    for(const side of ['baseline','alternative','delta'] as const){
      const input=value[side],from=side==='delta'&&zeroStart?0:interpolate(input.start!,input.end!,fromFraction),to=side==='delta'&&zeroEnd?0:interpolate(input.start!,input.end!,toFraction);
      result[side]=scalar(from,to,hours);
    }
  }
  return result;
}
type Classified={winner:WeatherWindowWinner;segment:WeatherWindowSegment};
function split(interval:WeatherPassageInterval,metric:WeatherMetric,departure:number):{pieces:Classified[];crossing:WeatherWindowCrossing|null}{
  const value=interval.metrics[metric],from=interval.startHours,to=interval.endHours;
  if(!value.comparable)return {pieces:[{winner:'unavailable',segment:segment(interval,value,from,to,0,1,departure)}],crossing:null};
  const a=value.delta.start!,b=value.delta.end!;
  if(opposite(a,b)){
    // Scaling avoids overflow/underflow in a product or in |a|+|b|.
    const scale=Math.max(Math.abs(a),Math.abs(b)),left=Math.abs(a)/scale,right=Math.abs(b)/scale,fraction=left/(left+right),at=from+interval.hours*fraction;
    if(!(fraction>0&&fraction<1&&at>from&&at<to))return fail('영점 양쪽을 경과시간 Number 축에 표현할 수 없음');
    return {pieces:[{winner:signWinner(a),segment:segment(interval,value,from,at,0,fraction,departure,false,true)},
      {winner:signWinner(b),segment:segment(interval,value,at,to,fraction,1,departure,true,false)}],
      crossing:{kind:'within_interval',elapsedHours:at,whenUtc:displayUtc(departure,at),intervalIndices:[interval.index],from:signWinner(a),to:signWinner(b),fraction}};
  }
  return {pieces:[{winner:a===0&&b===0?'equal':signWinner(a===0?b:a),segment:segment(interval,value,from,to,0,1,departure)}],crossing:null};
}
function append(windows:WeatherWindow[],piece:Classified):void{
  const s=piece.segment,previous=windows.at(-1);
  if(previous&&piece.winner!=='unavailable'&&previous.winner===piece.winner&&previous.endHours===s.startHours){
    previous.endHours=s.endHours;previous.endUtc=s.endUtc;previous.hours=previous.endHours-previous.startHours;previous.segments.push(s);
    if(!previous.sourceIntervalIndices.includes(s.intervalIndex))previous.sourceIntervalIndices.push(s.intervalIndex);
    previous.baselineIntegral!+=s.baseline.integral!;previous.alternativeIntegral!+=s.alternative.integral!;previous.deltaIntegral!+=s.delta.integral!;
    if(![previous.baselineIntegral,previous.alternativeIntegral,previous.deltaIntegral].every(finite))return fail('합친 시간창 적분 범위');
  }else windows.push({index:windows.length,winner:piece.winner,startHours:s.startHours,endHours:s.endHours,hours:s.hours,startUtc:s.startUtc,endUtc:s.endUtc,sourceIntervalIndices:[s.intervalIndex],segments:[s],baselineIntegral:s.baseline.integral,alternativeIntegral:s.alternative.integral,deltaIntegral:s.delta.integral});
}
function verifySummary(summary:WeatherWindowSummary,existing:WeatherCommon,pieces:WeatherPassageInterval[],metric:WeatherMetric):void{
  if(!object(existing))return fail(metric+' 기존 공통 요약');
  for(const key of ['totalHours','validHours','coverage'] as const)if(!close(summary[key],existing[key],key==='coverage'?SUMMARY_TOLERANCE:HOURS_TOLERANCE))return fail(metric+' 공통 요약 '+key);
  const scalarEqual=(a:unknown,b:unknown,tolerance:number)=>a===null||b===null?a===b:close(a,b,tolerance);
  for(const side of ['baseline','alternative','delta'] as const){
    if(!object(existing[side]))return fail(metric+' 공통 요약 '+side);
    for(const key of ['mean','integral'] as const)if(!scalarEqual(summary[side][key],existing[side][key],SUMMARY_TOLERANCE))return fail(metric+' 공통 적분·평균 '+side+'.'+key);
    const above=summary.validHours>0?pieces.reduce((sum,p)=>sum+(p.metrics[metric].comparable?p.metrics[metric][side].thresholdHours!:0),0):null;
    if(!scalarEqual(above,existing[side].thresholdHours,HOURS_TOLERANCE))return fail(metric+' 기존 기준이상시간 '+side);
  }
}
function deriveMetric(p:WeatherPassage,metric:WeatherMetric,departure:number):WeatherWindows['metrics'][WeatherMetric]{
  const windows:WeatherWindow[]=[],crossings:WeatherWindowCrossing[]=[];let previous:Classified|null=null;
  for(const interval of p.common.intervals){
    const result=split(interval,metric,departure);
    for(const piece of result.pieces){
      if(previous&&previous.segment.intervalIndex!==piece.segment.intervalIndex&&previous.segment.endHours===piece.segment.startHours&&
        previous.winner!=='equal'&&previous.winner!=='unavailable'&&piece.winner!=='equal'&&piece.winner!=='unavailable'&&previous.winner!==piece.winner&&
        previous.segment.delta.end===0&&piece.segment.delta.start===0){
        crossings.push({kind:'shared_boundary',elapsedHours:piece.segment.startHours,whenUtc:piece.segment.startUtc,intervalIndices:[previous.segment.intervalIndex,piece.segment.intervalIndex],from:previous.winner,to:piece.winner,fraction:null});
      }
      append(windows,piece);previous=piece;
    }
    if(result.crossing)crossings.push(result.crossing);
  }
  const durations={baselineLower:0,alternativeLower:0,equal:0,unavailable:0};let base=0,alternative=0,delta=0;
  for(const window of windows)for(const s of window.segments){durations[window.winner]+=s.hours;if(window.winner!=='unavailable'){base+=s.baseline.integral!;alternative+=s.alternative.integral!;delta+=s.delta.integral!;}}
  const valid=durations.baselineLower+durations.alternativeLower+durations.equal,total=valid+durations.unavailable;
  if(![base,alternative,delta,total,valid].every(finite)||!close(total,p.commonWindowHours,HOURS_TOLERANCE))return fail(metric+' 공통 창의 완전 분할');
  const totals=(integral:number)=>({mean:valid>0?integral/valid:null,integral:valid>0?integral:null});
  const summary:WeatherWindowSummary={totalHours:p.commonWindowHours,validHours:valid,coverage:valid/p.commonWindowHours,baselineLowerHours:durations.baselineLower,alternativeLowerHours:durations.alternativeLower,equalHours:durations.equal,unavailableHours:durations.unavailable,baseline:totals(base),alternative:totals(alternative),delta:totals(delta)};
  if([summary.baseline.mean,summary.alternative.mean,summary.delta.mean].some(value=>value!==null&&!finite(value)))return fail('요약 평균 범위');
  verifySummary(summary,p.common.summary[metric],p.common.intervals,metric);
  return {windows,crossings,summary};
}

/** Compare scalar values on the existing common UTC window. This is a derived
 * display/export view, not an evidence authenticator, route ranking or safety model.
 * Numerical tolerances apply only to reconciliation, never to sign or tie detection. */
export function deriveWeatherWindows(passage:WeatherPassage):WeatherWindows{
  const departure=validatePassage(passage);
  const metrics=Object.fromEntries(METRICS.map(metric=>[metric,deriveMetric(passage,metric,departure)])) as WeatherWindows['metrics'];
  return {schemaVersion:'poseidon-weather-windows/1',candidateSetSha256:passage.candidateSetSha256,context:structuredClone(passage.context),cycle:passage.cycle,source:structuredClone(passage.source),thresholds:{...passage.thresholds},routes:passage.routes.map(route=>({...route})),commonWindowHours:passage.commonWindowHours,metrics,
    assumptions:{commonOnly:true,tailExcluded:true,linearDeltaBetweenPassageEndpoints:true,elapsedHoursAreIntegrationAxis:true,exactZeroOnlyTie:true,thresholdUsed:false,rankingProvided:false},
    limitations:[
      '검증된 기존 통과 구간의 두 끝 차이(대안 − 기본)만 선형 분할했습니다. 원형 study·예보·33점 표본을 변경하거나 새 원자료 인증을 추가하지 않습니다.',
      '낮은 파고·표면 강제풍 값의 시간은 변수별 비교이며 안전·추천·최적항로 또는 종합 순위가 아닙니다. 긴 후보의 추가항해는 제외합니다.',
      '정확한 0만 동일로 분류하고 순간 영점의 시간은 0입니다. 결측·기간 밖은 양쪽 비교 수치가 null이며 연결하지 않습니다.',
      '계산에는 반올림 전 경과시간을 사용합니다. UTC는 ms 표시 정밀도라 양수 시간창의 시작·끝이 같게 보일 수 있습니다. Number 축에서 내부 영점 양쪽을 표현할 수 없으면 명시적으로 거부합니다.',
    ]};
}
