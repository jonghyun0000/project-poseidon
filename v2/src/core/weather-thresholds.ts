import {deriveWeatherWindows} from './weather-windows';
import type {WeatherPassage} from './weather-passage';
import type {WeatherMetric} from './weather-exposure';

export type ThresholdState='baselineOnly'|'alternativeOnly'|'both'|'neither'|'unavailable';
export type ThresholdSegment={intervalIndex:number;startHours:number;endHours:number;hours:number;startUtc:string;endUtc:string;baselineSourceRows:[number,number]|null;alternativeSourceRows:[number,number]|null;baselineReasons:string[];alternativeReasons:string[]};
export type ThresholdWindow={index:number;state:ThresholdState;startHours:number;endHours:number;hours:number;startUtc:string;endUtc:string;sourceIntervalIndices:number[];segments:ThresholdSegment[]};
export type ThresholdSummary={totalHours:number;validHours:number;coverage:number;baselineOnlyHours:number;alternativeOnlyHours:number;bothHours:number;neitherHours:number;unavailableHours:number;baselineAboveHours:number|null;alternativeAboveHours:number|null};
export type WeatherThresholdWindows={schemaVersion:'poseidon-weather-threshold-windows/1';candidateSetSha256:string;context:WeatherPassage['context'];cycle:string;source:WeatherPassage['source'];thresholds:WeatherPassage['thresholds'];routes:WeatherPassage['routes'];commonWindowHours:number;metrics:Record<WeatherMetric,{windows:ThresholdWindow[];summary:ThresholdSummary}>;assumptions:{commonOnly:true;tailExcluded:true;linearBetweenPassageEndpoints:true;thresholdInclusive:true;pairedValidOnly:true;rankingProvided:false};limitations:string[]};
const fail=(message:string):never=>{throw new Error('비교기준 시간대 계약 오류: '+message);};
const close=(a:number,b:number)=>Number.isFinite(a)&&Math.abs(a-b)<=2e-8;

// Fractions define open-interval duration. Equality at an isolated cut has zero
// duration; a constant segment exactly on the threshold counts in full.
function crossing(a:number,b:number,threshold:number):number|null{
  if(!((a<threshold&&b>threshold)||(a>threshold&&b<threshold)))return null;
  const fraction=(threshold-a)/(b-a);
  if(!(fraction>0&&fraction<1))return fail('표현할 수 없는 내부 기준 교차');
  return fraction;
}
function above(a:number,b:number,threshold:number,from:number,to:number):boolean{
  if(a>=threshold&&b>=threshold)return true;
  if(a<threshold&&b<threshold)return false;
  const root=(threshold-a)/(b-a);
  return b>a?from>=root:to<=root;
}
function deriveMetric(p:WeatherPassage,key:WeatherMetric):WeatherThresholdWindows['metrics'][WeatherMetric]{
  const windows:ThresholdWindow[]=[],threshold=p.thresholds[key],departure=Date.parse(p.context.departureUtc);
  const utc=(hours:number)=>new Date(departure+hours*3_600_000).toISOString();
  const sums:Record<ThresholdState,number>={baselineOnly:0,alternativeOnly:0,both:0,neither:0,unavailable:0};
  for(const interval of p.common.intervals){
    const v=interval.metrics[key],a=v.baseline,b=v.alternative;
    const cuts=[0,1];
    if(v.comparable)for(const value of [a,b]){const cut=crossing(value.start!,value.end!,threshold);if(cut!==null)cuts.push(cut);}
    const fractions=[...new Set(cuts)].sort((x,y)=>x-y);
    for(let i=1;i<fractions.length;i++){
      const from=fractions[i-1],to=fractions[i];
      const start=from===0?interval.startHours:interval.startHours+from*interval.hours;
      const end=to===1?interval.endHours:interval.startHours+to*interval.hours;
      if(!(end>start)||from>0&&!(start>interval.startHours)||to<1&&!(end<interval.endHours))return fail('표현할 수 없는 양수 시간대');
      const baseline=v.comparable&&above(a.start!,a.end!,threshold,from,to),alternative=v.comparable&&above(b.start!,b.end!,threshold,from,to);
      const state:ThresholdState=!v.comparable?'unavailable':baseline?(alternative?'both':'baselineOnly'):(alternative?'alternativeOnly':'neither');
      const hours=end-start,segment:ThresholdSegment={intervalIndex:interval.index,startHours:start,endHours:end,hours,startUtc:utc(start),endUtc:utc(end),baselineSourceRows:a.sourceRows&&[...a.sourceRows],alternativeSourceRows:b.sourceRows&&[...b.sourceRows],baselineReasons:[...a.reasons],alternativeReasons:[...b.reasons]};
      sums[state]+=hours;
      const previous=windows.at(-1);
      if(state!=='unavailable'&&previous?.state===state&&previous.endHours===start){
        previous.endHours=end;previous.endUtc=segment.endUtc;previous.hours+=hours;previous.segments.push(segment);
        if(previous.sourceIntervalIndices.at(-1)!==interval.index)previous.sourceIntervalIndices.push(interval.index);
      }else windows.push({index:windows.length,state,startHours:start,endHours:end,hours,startUtc:segment.startUtc,endUtc:segment.endUtc,sourceIntervalIndices:[interval.index],segments:[segment]});
    }
  }
  const valid=sums.baselineOnly+sums.alternativeOnly+sums.both+sums.neither;
  const baseline=valid>0?sums.both+sums.baselineOnly:null,alternative=valid>0?sums.both+sums.alternativeOnly:null;
  const old=p.common.summary[key];
  if(!close(valid+sums.unavailable,p.commonWindowHours)||!close(valid,old.validHours)||
    (baseline===null?old.baseline.thresholdHours!==null:!close(baseline,old.baseline.thresholdHours!))||
    (alternative===null?old.alternative.thresholdHours!==null:!close(alternative,old.alternative.thresholdHours!)))return fail(key+' 기존 시간합과 불일치');
  return {windows,summary:{totalHours:p.commonWindowHours,validHours:valid,coverage:old.coverage,baselineOnlyHours:sums.baselineOnly,alternativeOnlyHours:sums.alternativeOnly,bothHours:sums.both,neitherHours:sums.neither,unavailableHours:sums.unavailable,baselineAboveHours:baseline,alternativeAboveHours:alternative}};
}

/** Derived view only. Authentication remains the existing raw-evidence loader;
 * the unchanged windows validator also verifies the complete passage contract. */
export function deriveThresholdWindows(passage:WeatherPassage):WeatherThresholdWindows{
  deriveWeatherWindows(passage);
  return {schemaVersion:'poseidon-weather-threshold-windows/1',candidateSetSha256:passage.candidateSetSha256,context:structuredClone(passage.context),cycle:passage.cycle,source:structuredClone(passage.source),thresholds:{...passage.thresholds},routes:passage.routes.map(r=>({...r})),commonWindowHours:passage.commonWindowHours,metrics:{hsM:deriveMetric(passage,'hsM'),windMps:deriveMetric(passage,'windMps')},assumptions:{commonOnly:true,tailExcluded:true,linearBetweenPassageEndpoints:true,thresholdInclusive:true,pairedValidOnly:true,rankingProvided:false},limitations:[
    '비교기준은 사용자 설정이며 선박 안전 한계가 아닙니다. 두 변수는 각각 평가하고 종합 순위나 안전·추천 항로를 만들지 않습니다.',
    '기존 33점의 인접 유효 표본 사이 선형 근사입니다. 기준과 같은 지속구간은 이상에 포함하고 순간 등호의 지속시간은 0입니다.',
    '한쪽이라도 결측·기간 밖이면 양쪽 비교를 미평가로 남깁니다. 한 후보 도착 뒤의 추가항해는 공통 비교에서 제외합니다.',
    '반올림 전 경과시간을 계산축으로 사용합니다. UTC ms 표시는 원천 해상도·관측 정확도를 높이지 않습니다.',
  ]};
}
