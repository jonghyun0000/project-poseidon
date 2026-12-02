import test from 'node:test';
import assert from 'node:assert/strict';
import {deriveWeatherWindows} from '../../src/core/weather-windows';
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
function assertPartition(p:WeatherPassage){
  const result=deriveWeatherWindows(p);
  for(const metric of ['hsM','windMps'] as const){
    const m=result.metrics[metric],s=m.summary;let end=0;
    for(const [index,w] of m.windows.entries()){
      assert.equal(w.index,index);assert.equal(w.startHours,end);assert.ok(w.hours>0);assert.equal(w.hours,w.endHours-w.startHours);end=w.endHours;
      assert.deepEqual(w.sourceIntervalIndices,[...new Set(w.segments.map(s=>s.intervalIndex))]);
      let segmentEnd=w.startHours;for(const piece of w.segments){assert.equal(piece.startHours,segmentEnd);segmentEnd=piece.endHours;}assert.equal(segmentEnd,w.endHours);
    }
    assert.equal(end,p.commonWindowHours);near(s.baselineLowerHours+s.alternativeLowerHours+s.equalHours+s.unavailableHours,p.commonWindowHours);near(s.validHours,p.common.summary[metric].validHours);
    for(const side of ['baseline','alternative','delta'] as const)for(const key of ['mean','integral'] as const){const old=p.common.summary[metric][side][key];if(old===null)assert.equal(s[side][key],null);else near(s[side][key],old,1e-6);}
  }
  return result;
}

test('an interior sign reversal is split analytically with signed triangular integrals',()=>{
  const p=fixture([{from:0,to:2,hs:ramp(1,-1,2)}]),m=assertPartition(p).metrics.hsM;
  assert.deepEqual(m.windows.map(w=>w.winner),['baselineLower','alternativeLower']);assert.deepEqual(m.windows.map(w=>w.hours),[1,1]);
  assert.deepEqual(m.crossings,[{kind:'within_interval',elapsedHours:1,whenUtc:'2026-10-14T01:00:00.000Z',intervalIndices:[0],from:'baselineLower',to:'alternativeLower',fraction:.5}]);
  near(m.windows[0].baselineIntegral,2);near(m.windows[0].alternativeIntegral,2.5);near(m.windows[0].deltaIntegral,.5);near(m.windows[1].deltaIntegral,-.5);
  assert.equal(m.windows[0].segments[0].delta.end,0);assert.equal(m.windows[1].segments[0].delta.start,0);near(m.summary.delta.integral,0);
});

test('unequal magnitudes and the reverse direction preserve the exact fractional crossing',()=>{
  const m=assertPartition(fixture([{from:0,to:4,hs:ramp(1,-3)}])).metrics.hsM;
  near(m.crossings[0].fraction,.25);near(m.crossings[0].elapsedHours,1);near(m.summary.baselineLowerHours,1);near(m.summary.alternativeLowerHours,3);near(m.summary.delta.integral,-4);
  const reversed=assertPartition(fixture([{from:0,to:4,hs:ramp(-3,1)}])).metrics.hsM;
  near(reversed.crossings[0].fraction,.75);near(reversed.crossings[0].elapsedHours,3);assert.equal(reversed.crossings[0].from,'alternativeLower');assert.equal(reversed.crossings[0].to,'baselineLower');
});

test('an exact shared zero is a single boundary reversal; isolated endpoint zeros have no duration',()=>{
  const p=fixture([{from:0,to:1,hs:ramp(1,0)},{from:1,to:2,hs:ramp(0,-1)}]),m=assertPartition(p).metrics.hsM;
  assert.deepEqual(m.crossings,[{kind:'shared_boundary',elapsedHours:1,whenUtc:'2026-10-14T01:00:00.000Z',intervalIndices:[0,1],from:'baselineLower',to:'alternativeLower',fraction:null}]);near(m.summary.equalHours,0);
  const endpoint=assertPartition(fixture([{from:0,to:1,hs:ramp(0,1)},{from:1,to:2,hs:ramp(1,0)}])).metrics.hsM;
  assert.equal(endpoint.crossings.length,0);assert.equal(endpoint.windows.length,1);assert.deepEqual(endpoint.windows[0].sourceIntervalIndices,[0,1]);near(endpoint.summary.baselineLowerHours,2);
});

test('touching zero and returning to the same sign does not create a crossing',()=>{
  const m=assertPartition(fixture([{from:0,to:1,hs:ramp(-1,0)},{from:1,to:2,hs:ramp(0,-2)}])).metrics.hsM;
  assert.equal(m.crossings.length,0);assert.equal(m.windows.length,1);assert.equal(m.windows[0].winner,'alternativeLower');near(m.summary.alternativeLowerHours,2);
});

test('a positive-duration exact tie prevents merging or a false reversal across it',()=>{
  const m=assertPartition(fixture([{from:0,to:1,hs:ramp(1,0)},{from:1,to:2,hs:ramp(0,0)},{from:2,to:3,hs:ramp(0,-1)}])).metrics.hsM;
  assert.deepEqual(m.windows.map(w=>w.winner),['baselineLower','equal','alternativeLower']);near(m.summary.equalHours,1);assert.equal(m.crossings.length,0);
  const tie=assertPartition(fixture([{from:0,to:1,hs:ramp(0,0)},{from:1,to:2,hs:ramp(0,0)}])).metrics.hsM;
  assert.equal(tie.windows.length,1);near(tie.summary.equalHours,2);assert.deepEqual(tie.windows[0].sourceIntervalIndices,[0,1]);
});

test('adjacent same-winner intervals merge while retaining every segment and source index',()=>{
  const m=assertPartition(fixture([{from:0,to:1,hs:ramp(1,2)},{from:1,to:3,hs:ramp(2,3)}])).metrics.hsM;
  assert.equal(m.windows.length,1);assert.deepEqual(m.windows[0].sourceIntervalIndices,[0,1]);assert.equal(m.windows[0].segments.length,2);near(m.windows[0].deltaIntegral,6.5);near(m.summary.delta.integral,6.5);
});

test('missing and horizon gaps are variable-specific and neither side is exposed as comparable data',()=>{
  const p=fixture([{from:0,to:1,hs:ramp(1,0)},{from:1,to:2,hs:{baseline:[4,null],alternative:[4,3],baselineReasons:['missing']}},{from:2,to:3,hs:ramp(0,-1)}]);
  const m=assertPartition(p).metrics.hsM,missing=m.windows[1];assert.equal(missing.winner,'unavailable');assert.equal(m.crossings.length,0);near(m.summary.unavailableHours,1);near(m.summary.validHours,2);
  for(const side of ['baseline','alternative','delta'] as const)assert.deepEqual(missing.segments[0][side],{start:null,end:null,mean:null,integral:null});
  assert.equal(missing.baselineIntegral,null);assert.equal(missing.alternativeIntegral,null);assert.equal(missing.deltaIntegral,null);assert.deepEqual(missing.segments[0].reasons,{baseline:['missing'],alternative:[]});assert.deepEqual(missing.segments[0].sourceRows,{baseline:[1,2],alternative:[1,2]});
  near(deriveWeatherWindows(p).metrics.windMps.summary.validHours,3);
  const horizon=fixture([{from:0,to:1,hs:{baseline:[4,null],alternative:[4,null],baselineReasons:['outside_horizon'],alternativeReasons:['missing','outside_horizon']}}]);
  const outside=assertPartition(horizon).metrics.hsM;near(outside.summary.unavailableHours,1);assert.deepEqual(outside.windows[0].segments[0].reasons.alternative,['missing','outside_horizon']);
});

test('an all-unavailable common window has null totals and retains individual gap provenance',()=>{
  const bad:Definition={baseline:[null,null],alternative:[4,4],baselineReasons:['outside_horizon']};
  const m=assertPartition(fixture([{from:0,to:1,hs:bad},{from:1,to:2,hs:bad}])).metrics.hsM;
  assert.equal(m.windows.length,2);assert.ok(m.windows.every(w=>w.winner==='unavailable'));assert.equal(m.crossings.length,0);near(m.summary.validHours,0);near(m.summary.coverage,0);near(m.summary.unavailableHours,2);
  for(const side of ['baseline','alternative','delta'] as const)assert.deepEqual(m.summary[side],{mean:null,integral:null});
});

test('tiny real differences are never reclassified as ties by reconciliation tolerances',()=>{
  for(const difference of [1e-12,-1e-12]){
    const m=assertPartition(fixture([{from:0,to:1,hs:ramp(difference,difference,1)}])).metrics.hsM;
    assert.equal(m.windows[0].winner,difference>0?'baselineLower':'alternativeLower');near(m.summary.equalHours,0);assert.ok(m.summary.delta.integral!==0);
  }
  const subnormal=assertPartition(fixture([{from:0,to:1,hs:{baseline:[0,0],alternative:[Number.MIN_VALUE,Number.MIN_VALUE]}}])).metrics.hsM;
  assert.equal(subnormal.windows[0].winner,'baselineLower');near(subnormal.summary.baselineLowerHours,1);assert.equal(subnormal.windows[0].segments[0].delta.start,Number.MIN_VALUE);
});

test('positive one-ULP intervals survive identical millisecond display and preserve source rows',()=>{
  const p=fixture([{from:0,to:1},{from:1,to:1+Number.EPSILON},{from:1+Number.EPSILON,to:2}]),m=assertPartition(p).metrics.hsM;
  const tiny=m.windows[0].segments[1];assert.ok(tiny.hours>0&&tiny.hours<1e-12);assert.equal(tiny.startUtc,tiny.endUtc);assert.deepEqual(tiny.sourceRows.baseline,[1,2]);assert.equal(m.windows.length,1);
});

test('a strict crossing that cannot have two positive Number-axis pieces is explicitly rejected',()=>{
  const p=fixture([{from:0,to:1},{from:1,to:1+Number.EPSILON,hs:ramp(1,-1)},{from:1+Number.EPSILON,to:2}]);
  assert.throws(()=>deriveWeatherWindows(p),/Number 축에 표현할 수 없음/);
});

test('the real 33-point study and passage retain common integration while excluding either longer tail',()=>{
  const distancePerDegree=6_378_137*Math.PI/180/1852;
  for(const degrees of [[1,2],[2,1]] as const){
    const context={shipId:'test-ship',draftM:8,departureUtc:departure,speedKn:distancePerDegree/2,sea:{hsM:0,periodS:8,fromDeg:0}};
    const candidates=degrees.map((degrees,i):Candidate=>({id:(i===0?'a':'b').repeat(64),label:i===0?'기본':'대안',file:i+'.json',exclusionBbox:null,route:{waypoints:[{lat:0,lon:0},{lat:0,lon:degrees}],distance_nm:distancePerDegree*degrees} as Route}));
    const set:CandidateSet={sha256:'c'.repeat(64),computedAt:departure,networkSha256:'d'.repeat(64),calculatorSha256:'e'.repeat(64),candidates};
    const source=fixture([{from:0,to:2}]).source;
    const points=candidates.map((candidate,routeIndex)=>planWeatherRoute(candidate,context).points.map(point=>({cycle:'20261014T00',lat:point.lat,lon:point.lon,source:'global',provider:source.provider,corrected:false,model_version:source.modelVersion,produced_at:null,retrieved_at:'2026-10-14T05:36:07.185832+00:00',engine:source.engine,items:[0,6,12].map(hour=>({valid_time:new Date(Date.parse(departure)+hour*HOUR).toISOString(),status:'ok',lead_h:hour,model_version:'NOAA GFS-Wave raw; no Poseidon correction',values:{hs:routeIndex===0?2*point.elapsedHours:1+point.elapsedHours,primary_period:10,primary_direction:270},wind:{status:'ok',speed_ms:routeIndex===0?0:2,reference_level:'surface forcing wind, NOAA GRIB level=surface'}}))} as PointForecast)));
    const study=computeWeatherStudy(set,context,'20261014T00',points,{hsM:3,windMps:1},{queriedAt:'2026-10-15T00:00:00.000Z',finishedAt:'2026-10-15T00:01:00.000Z'}),passage=deriveWeatherPassage(study),result=assertPartition(passage);
    assert.ok(passage.tail);near(result.commonWindowHours,2);near(result.metrics.hsM.summary.baselineLowerHours,1);near(result.metrics.hsM.summary.alternativeLowerHours,1);near(result.metrics.windMps.summary.baselineLowerHours,2);
    for(const metric of ['hsM','windMps'] as const)assert.ok(result.metrics[metric].windows.every(w=>w.endHours<=passage.commonWindowHours));
  }
});

test('classification is independent of comparison thresholds while their identity is preserved',()=>{
  const p=fixture([{from:0,to:2,hs:ramp(1,-1)}]),first=deriveWeatherWindows(p);p.thresholds.hsM=10;p.thresholds.windMps=10;
  const changed=deriveWeatherWindows(p);assert.deepEqual(changed.metrics,first.metrics);assert.deepEqual(changed.thresholds,{hsM:10,windMps:10});assert.equal(changed.assumptions.thresholdUsed,false);assert.equal(changed.assumptions.rankingProvided,false);
});

test('invalid identities, malformed temporal partitions and inconsistent numeric contracts are rejected',()=>{
  const original=fixture([{from:0,to:1,hs:ramp(1,0)},{from:1,to:2,hs:ramp(0,-1)}]);
  const patches:((p:WeatherPassage)=>void)[]=[
    p=>{p.schemaVersion='wrong' as WeatherPassage['schemaVersion'];},p=>{p.candidateSetSha256='x';},p=>{p.context.departureUtc='2026-02-30T00:00:00Z';},p=>{p.context.departureUtc='2026-10-14T09:00:00+09:00';},p=>{p.context.speedKn=NaN;},p=>{p.cycle='20260230T00';},p=>{p.source.timeAxisUtc[1]='2026-10-14T07:00:00Z';},p=>{p.thresholds.hsM=Infinity;},p=>{p.routes[1].routeId=p.routes[0].routeId;},p=>{p.commonWindowHours=3;},
    p=>{p.common.intervals=[];},p=>{p.common.intervals[1].index=0;},p=>{p.common.intervals[1].startHours+=Number.EPSILON;},p=>{p.common.intervals[1].startHours=.5;},p=>{p.common.intervals[0].hours=NaN;},p=>{p.common.intervals[0].hours=2;},p=>{p.common.intervals[0].endUtc='2026-10-14T01:00:00.002Z';},
    p=>{p.common.intervals[0].metrics.hsM.baseline.start=-1;},p=>{p.common.intervals[0].metrics.hsM.baseline.sourceRows=[0,2];},p=>{p.common.intervals[0].metrics.hsM.baseline.status='arrived';},p=>{p.common.intervals[0].metrics.hsM.baseline.reasons=['missing'];},p=>{p.common.intervals[0].metrics.hsM.comparable=false;},p=>{p.common.intervals[0].metrics.hsM.delta.start!+=1e-12;},p=>{p.common.intervals[0].metrics.hsM.delta.integral!+=.001;},
    p=>{p.common.summary.hsM.baseline.integral!+=.001;},p=>{p.common.summary.hsM.validHours+=3e-8;},p=>{p.common.summary.hsM.delta.thresholdHours!+=3e-8;},p=>{p.assumptions.tailCompared=true as false;},
  ];
  for(const patch of patches){const p=structuredClone(original);patch(p);assert.throws(()=>deriveWeatherWindows(p),/기상 노출 시간창 계약 오류/);}
  assert.throws(()=>deriveWeatherWindows(null as unknown as WeatherPassage));
  const invalid=fixture([{from:0,to:1,hs:{baseline:[4,null],alternative:[4,4],baselineReasons:['missing']}}]);
  invalid.common.intervals[0].metrics.hsM.delta.start=0;assert.throws(()=>deriveWeatherWindows(invalid),/미평가 차이/);
});

test('derivation neither mutates passage nor shares mutable identity, reason or source-row objects',()=>{
  const p=fixture([{from:0,to:1,hs:{baseline:[4,null],alternative:[4,4],baselineReasons:['missing']}}]),before=JSON.stringify(p),result=deriveWeatherWindows(p);
  assert.equal(JSON.stringify(p),before);assert.deepEqual(result.context,p.context);assert.deepEqual(result.source,p.source);assert.deepEqual(result.thresholds,p.thresholds);
  result.context.sea.hsM=20;result.source.timeAxisUtc[0]='changed';result.routes[0].label='changed';result.thresholds.hsM=0;result.metrics.hsM.windows[0].segments[0].reasons.baseline.push('outside_horizon');result.metrics.hsM.windows[0].segments[0].sourceRows.baseline![0]=30;
  assert.equal(JSON.stringify(p),before);
});
