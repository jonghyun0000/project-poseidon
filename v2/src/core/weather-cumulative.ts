import {deriveWeatherPassage,type WeatherPassageReason} from './weather-passage';
import type {WeatherStudy,WeatherMetric} from './weather-exposure';

type Totals={integral:number|null;mean:number|null};
type MetricPiece={comparable:boolean;baseline:Totals;alternative:Totals;delta:Totals;
 sourceRows:{baseline:[number,number]|null;alternative:[number,number]|null};
 reasons:{baseline:WeatherPassageReason[];alternative:WeatherPassageReason[]}};
export type WeatherCumulative={
 schemaVersion:'poseidon-weather-cumulative/1';context:WeatherStudy['context'];cycle:string;candidateSetSha256:string;
 requestedHours:number;whenUtc:string;commonWindowHours:number;evaluatedThroughHours:number;throughUtc:string;excludedAdditionalHours:number;
 routes:{routeId:string;label:string}[];
 metrics:Record<WeatherMetric,{totalHours:number;validHours:number;unavailableHours:number;coverage:number;baseline:Totals;alternative:Totals;delta:Totals}>;
 intervals:{sourceIntervalIndex:number;startHours:number;endHours:number;hours:number;metrics:Record<WeatherMetric,MetricPiece>}[];
 assumptions:{linearBetweenAdjacentValidRows:true;pairedValidIntervalsOnly:true;additionalNavigationCompared:false;zeroDurationIsUnavailable:true;rankingProvided:false};
};
const KEYS=['hsM','windMps'] as const;
const empty=():Totals=>({integral:null,mean:null});
/** Integrate the shared valid UTC axis up to the selected passage time.
 * Keep the unrounded elapsed axis: displayed millisecond UTC is not an integration bound.
 * Missing intervals and extra sailing after one arrival never enter a paired sum. */
export function weatherCumulativeAt(study:WeatherStudy,requestedHours:number):WeatherCumulative{
 const passage=deriveWeatherPassage(study),end=Math.max(...study.routes.map(r=>r.durationHours));
 if(!Number.isFinite(requestedHours)||requestedHours<0||requestedHours>end)throw new Error('출항 후 시간은 0~'+end+' h 범위로 입력하세요.');
 const through=Math.min(requestedHours,passage.commonWindowHours);
 const intervals:WeatherCumulative['intervals']=[];
 for(const piece of passage.common.intervals){
  if(piece.startHours>=through)break;
  const to=Math.min(piece.endHours,through),hours=to-piece.startHours;
  const metrics=Object.fromEntries(KEYS.map(key=>{
   const v=piece.metrics[key];
   const integrate=(s:typeof v.baseline):Totals=>{
    if(!v.comparable)return empty();
    const endValue=s.start!+(s.end!-s.start!)*(to-piece.startHours)/piece.hours;
    const mean=s.start!/2+endValue/2;return {mean,integral:mean*hours};
   };
   const baseline=integrate(v.baseline),alternative=integrate(v.alternative);
   return [key,{comparable:v.comparable,baseline,alternative,delta:v.comparable?{integral:alternative.integral!-baseline.integral!,mean:alternative.mean!-baseline.mean!}:empty(),
    sourceRows:{baseline:v.baseline.sourceRows?[...v.baseline.sourceRows]:null,alternative:v.alternative.sourceRows?[...v.alternative.sourceRows]:null},
    reasons:{baseline:[...v.baseline.reasons],alternative:[...v.alternative.reasons]}}];
  })) as Record<WeatherMetric,MetricPiece>;
  intervals.push({sourceIntervalIndex:piece.index,startHours:piece.startHours,endHours:to,hours,metrics});
 }
 const metrics=Object.fromEntries(KEYS.map(key=>{
  let validHours=0,a=0,b=0;
  for(const piece of intervals){const v=piece.metrics[key];if(v.comparable){validHours+=piece.hours;a+=v.baseline.integral!;b+=v.alternative.integral!;}}
  const baseline=validHours>0?{integral:a,mean:a/validHours}:empty(),alternative=validHours>0?{integral:b,mean:b/validHours}:empty();
  return [key,{totalHours:through,validHours,unavailableHours:Math.max(0,through-validHours),coverage:through>0?Math.max(0,Math.min(1,validHours/through)):0,
   baseline,alternative,delta:validHours>0?{integral:b-a,mean:(b-a)/validHours}:empty()}];
 })) as WeatherCumulative['metrics'];
 const utc=(h:number)=>new Date(Date.parse(study.context.departureUtc)+h*3_600_000).toISOString();
 return {schemaVersion:'poseidon-weather-cumulative/1',context:structuredClone(study.context),cycle:study.cycle,candidateSetSha256:study.candidateSetSha256,
  requestedHours,whenUtc:utc(requestedHours),commonWindowHours:passage.commonWindowHours,evaluatedThroughHours:through,throughUtc:utc(through),excludedAdditionalHours:requestedHours-through,
  routes:passage.routes.map(({routeId,label})=>({routeId,label})),metrics,intervals,
  assumptions:{linearBetweenAdjacentValidRows:true,pairedValidIntervalsOnly:true,additionalNavigationCompared:false,zeroDurationIsUnavailable:true,rankingProvided:false}};
}
