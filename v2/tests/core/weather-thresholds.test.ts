import test from 'node:test';
import assert from 'node:assert/strict';
import {deriveThresholdWindows} from '../../src/core/weather-thresholds';
import {deriveWeatherPassage,type WeatherPassage,type WeatherPassageMetric,type WeatherPassageValue} from '../../src/core/weather-passage';
import {computeWeatherStudy,planWeatherRoute,type WeatherCommon,type WeatherMetric} from '../../src/core/weather-exposure';
import type {Candidate,CandidateSet} from '../../src/route-candidates';
import type {PointForecast,Route} from '../../src/data';

const HOUR=3_600_000,departure='2026-10-14T00:00:00.000Z';
const near=(actual:number|null,expected:number,tolerance=1e-10)=>assert.ok(actual!==null&&Math.abs(actual-expected)<=tolerance,`${actual} vs ${expected}`);
type Pair=[number|null,number|null];
type Definition={baseline:Pair;alternative:Pair;baselineReasons?:('missing'|'outside_horizon')[];alternativeReasons?:('missing'|'outside_horizon')[]};
type Piece={from:number;to:number;hs?:Definition;wind?:Definition};
const ramp=(a:number,b:number,base=4):Definition=>({baseline:[base,base],alternative:[base+a,base+b]});
function above(a:number,b:number,hours:number,threshold:number):number{
  if(a>=threshold&&b>=threshold)return hours;if(a<threshold&&b<threshold)return 0;
  const root=(threshold-a)/(b-a);return hours*(b>a?1-root:root);
}
function fixture(pieces:Piece[]):WeatherPassage{
  const engine={provider:'NOAA GFS-Wave / WAVEWATCH III global 0.25°',resolution_deg:.25,time_interval_h:6,definitions:{hs:'HTSGW significant combined wind-wave and swell height [m]',primary_period:'PERPW primary wave mean period [s]',primary_direction:'DIRPW primary wave direction [degree true]',wind:'UGRD/VGRD surface forcing wind [m/s]; GRIB level=surface'}};
  const definition=(d:Definition,hours:number,index:number,threshold:number):WeatherPassageMetric=>{
    const value=(pair:Pair,reasons:('missing'|'outside_horizon')[]=[]):WeatherPassageValue=>{
      if(reasons.length)return {start:pair[0],end:pair[1],mean:null,integral:null,thresholdHours:null,status:'unavailable',reasons:[...reasons],sourceRows:[index,index+1]};
      const mean=pair[0]!/2+pair[1]!/2;
      return {start:pair[0],end:pair[1],mean,integral:mean*hours,thresholdHours:above(pair[0]!,pair[1]!,hours,threshold),status:'ok',reasons:[],sourceRows:[index,index+1]};
    };
    const baseline=value(d.baseline,d.baselineReasons),alternative=value(d.alternative,d.alternativeReasons),comparable=baseline.status==='ok'&&alternative.status==='ok';
    return {baseline,alternative,comparable,delta:Object.fromEntries((['start','end','mean','integral','thresholdHours'] as const).map(k=>[k,comparable?alternative[k]!-baseline[k]!:null])) as WeatherPassageMetric['delta']};
  };
  const intervals=pieces.map((p,index)=>({index,startHours:p.from,endHours:p.to,hours:p.to-p.from,startUtc:new Date(Date.parse(departure)+p.from*HOUR).toISOString(),endUtc:new Date(Date.parse(departure)+p.to*HOUR).toISOString(),metrics:{hsM:definition(p.hs??ramp(1,1),p.to-p.from,index,20),windMps:definition(p.wind??ramp(0,0),p.to-p.from,index,100)}}));
  const total=pieces.at(-1)!.to;
  const summary=(metric:WeatherMetric):WeatherCommon=>{
    const valid=intervals.filter(p=>p.metrics[metric].comparable),hours=valid.reduce((sum,p)=>sum+p.hours,0);
    const side=(name:'baseline'|'alternative')=>{const integral=valid.reduce((sum,p)=>sum+p.metrics[metric][name].integral!,0),thresholdHours=valid.reduce((sum,p)=>sum+p.metrics[metric][name].thresholdHours!,0);return {mean:hours>0?integral/hours:null,integral:hours>0?integral:null,thresholdHours:hours>0?thresholdHours:null};};
    const baseline=side('baseline'),alternative=side('alternative');
    return {totalHours:total,validHours:hours,coverage:hours/total,baseline,alternative,delta:{mean:hours>0?alternative.mean!-baseline.mean!:null,integral:hours>0?alternative.integral!-baseline.integral!:null,thresholdHours:hours>0?alternative.thresholdHours!-baseline.thresholdHours!:null}};
  };
  return {schemaVersion:'poseidon-weather-passage/1',candidateSetSha256:'c'.repeat(64),context:{shipId:'test-ship',draftM:14,departureUtc:departure,speedKn:16,sea:{hsM:1.5,periodS:10,fromDeg:270}},cycle:'20261014T00',
    source:{provider:'NOAA GFS-Wave / WAVEWATCH III global 0.25°',source:'global',modelVersion:'NOAA GFS-Wave raw',corrected:false,engine,issuedAt:null,issuedAtStatus:'not_provided',validStartUtc:departure,validEndUtc:'2026-10-14T12:00:00.000Z',timeAxisUtc:[0,6,12].map(h=>new Date(Date.parse(departure)+h*HOUR).toISOString())},
    thresholds:{hsM:20,windMps:100},routes:[{routeId:'a'.repeat(64),label:'기본',durationHours:total},{routeId:'b'.repeat(64),label:'대안',durationHours:total}],commonWindowHours:total,
    common:{intervals,summary:{hsM:summary('hsM'),windMps:summary('windMps')}},tail:null,
    assumptions:{linearBetweenAdjacentValidRows:true,elapsedHoursAreIntegrationAxis:true,commonUsesPairedValidIntervals:true,tailCompared:false,rankingProvided:false},limitations:[]};
}
function result(pieces:Piece[]){return deriveThresholdWindows(fixture(pieces)).metrics.hsM;}
const pair=(a:Pair,b:Pair):Definition=>({baseline:a,alternative:b});
test('two unequal crossings partition into baseline only, neither, alternative only',()=>{
 const m=result([{from:0,to:4,hs:pair([21,17],[17,21])}]);
 assert.deepEqual(m.windows.map(w=>w.state),['baselineOnly','neither','alternativeOnly']);assert.deepEqual(m.windows.map(w=>w.hours),[1,2,1]);near(m.summary.baselineAboveHours,1);near(m.summary.alternativeAboveHours,1);
});
test('opposite simultaneous crossings have no positive both or neither duration',()=>{
 const m=result([{from:0,to:2,hs:pair([22,18],[18,22])}]);assert.deepEqual(m.windows.map(w=>w.state),['baselineOnly','alternativeOnly']);near(m.summary.bothHours,0);near(m.summary.neitherHours,0);
});
test('one rising crossing against constant above preserves overlap',()=>{
 const m=result([{from:0,to:4,hs:pair([18,22],[21,21])}]);assert.deepEqual(m.windows.map(w=>w.state),['alternativeOnly','both']);near(m.summary.bothHours,2);near(m.summary.baselineAboveHours,2);near(m.summary.alternativeAboveHours,4);
});
test('constant equality counts in full; isolated endpoint equality contributes zero',()=>{
 const m=result([{from:0,to:1,hs:pair([20,20],[19,20])},{from:1,to:2,hs:pair([20,20],[20,19])}]);assert.deepEqual(m.windows.map(w=>w.state),['baselineOnly']);near(m.summary.baselineAboveHours,2);near(m.summary.alternativeAboveHours,0);assert.deepEqual(m.windows[0].sourceIntervalIndices,[0,1]);assert.equal(m.windows[0].segments.length,2);
});
test('rising or falling from an equal endpoint counts correctly',()=>{
 for(const a of [[20,21],[21,20]] as Pair[])assert.equal(result([{from:0,to:1,hs:pair(a,[20,20])}]).windows[0].state,'both');
 for(const a of [[20,19],[19,20]] as Pair[])assert.equal(result([{from:0,to:1,hs:pair(a,[19,19])}]).windows[0].state,'neither');
});
test('tiny representable differences are not rounded to equality',()=>{
 const m=result([{from:0,to:1,hs:pair([20-1e-12,20-1e-12],[20+1e-12,20+1e-12])}]);assert.equal(m.windows[0].state,'alternativeOnly');near(m.summary.alternativeAboveHours,1);
});
test('wave-only missing data leaves wind classification intact and preserves sources',()=>{
 const p=fixture([{from:0,to:1,hs:{...pair([20,20],[null,21]),alternativeReasons:['missing']}}]),w=deriveThresholdWindows(p);
 assert.equal(w.metrics.hsM.windows[0].state,'unavailable');assert.deepEqual(w.metrics.hsM.windows[0].segments[0].alternativeReasons,['missing']);assert.deepEqual(w.metrics.hsM.windows[0].segments[0].alternativeSourceRows,[0,1]);assert.equal(w.metrics.hsM.summary.baselineAboveHours,null);assert.equal(w.metrics.windMps.summary.unavailableHours,0);
});
test('unavailable intervals do not merge across source gaps',()=>{
 const invalid:Definition={...pair([21,21],[null,null]),alternativeReasons:['outside_horizon']};
 const m=result([{from:0,to:1,hs:pair([21,21],[19,19])},{from:1,to:2,hs:invalid},{from:2,to:3,hs:invalid},{from:3,to:4,hs:pair([21,21],[19,19])}]);assert.deepEqual(m.windows.map(w=>w.state),['baselineOnly','unavailable','unavailable','baselineOnly']);near(m.summary.unavailableHours,2);near(m.summary.validHours,2);
});
test('all outside horizon has null paired totals instead of zero exposure',()=>{
 const m=result([{from:0,to:2,hs:{...pair([null,null],[null,null]),baselineReasons:['outside_horizon'],alternativeReasons:['outside_horizon']}}]);near(m.summary.unavailableHours,2);assert.equal(m.summary.baselineAboveHours,null);assert.equal(m.summary.alternativeAboveHours,null);assert.equal(m.summary.coverage,0);
});
test('tail is excluded and result owns its copied provenance',()=>{
 const p=fixture([{from:0,to:2,hs:pair([21,21],[19,19])}]);p.routes[1].durationHours=4;
 const before=structuredClone(p),w=deriveThresholdWindows(p);assert.deepEqual(p,before);assert.equal(w.commonWindowHours,2);near(w.metrics.hsM.summary.baselineAboveHours,2);w.context.sea.hsM=9;assert.equal(p.context.sea.hsM,1.5);w.metrics.hsM.windows[0].segments[0].baselineSourceRows![0]=99;assert.equal(p.common.intervals[0].metrics.hsM.baseline.sourceRows![0],0);
});
test('tampered common threshold totals, invalid threshold, cycle and interval identity reject',()=>{
 for(const change of [(p:WeatherPassage)=>p.common.summary.hsM.baseline.thresholdHours=99,(p:WeatherPassage)=>p.thresholds.hsM=NaN,(p:WeatherPassage)=>p.cycle='invalid',(p:WeatherPassage)=>p.common.intervals[0].index=8]){const p=fixture([{from:0,to:1,hs:pair([21,21],[19,19])}]);change(p);assert.throws(()=>deriveThresholdWindows(p));}
});
test('partition and old threshold duration conservation across many deterministic ramps',()=>{
 for(let i=0;i<40;i++){const p=fixture([{from:0,to:3,hs:pair([17+i*.11,23-i*.07],[23-i*.13,17+i*.17])}]),m=deriveThresholdWindows(p).metrics.hsM,s=m.summary;near(s.baselineOnlyHours+s.alternativeOnlyHours+s.bothHours+s.neitherHours+s.unavailableHours,3);near(s.baselineAboveHours,p.common.summary.hsM.baseline.thresholdHours!);near(s.alternativeAboveHours,p.common.summary.hsM.alternative.thresholdHours!);assert.equal(m.windows[0].startHours,0);assert.equal(m.windows.at(-1)!.endHours,3);for(let j=1;j<m.windows.length;j++)assert.equal(m.windows[j-1].endHours,m.windows[j].startHours);}
});
test('zero comparison threshold evaluates both nonnegative routes in full',()=>{
 const p=fixture([{from:0,to:1,hs:pair([21,22],[23,24])}]);p.thresholds.hsM=0;const m=deriveThresholdWindows(p).metrics.hsM;assert.equal(m.windows[0].state,'both');near(m.summary.bothHours,1);
});
test('a positive interior cut unrepresentable on the elapsed axis rejects explicitly',()=>{
 const p=fixture([{from:0,to:1,hs:pair([22,22],[22,22])},{from:1,to:1+Number.EPSILON,hs:pair([19,21],[22,22])}]);assert.throws(()=>deriveThresholdWindows(p),/표현할 수 없는 양수 시간대/);
});
