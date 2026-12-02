import test from 'node:test';
import assert from 'node:assert/strict';
import {deriveWeatherPassage,type WeatherPassageInterval} from '../../src/core/weather-passage';
import {computeWeatherStudy,planWeatherRoute,type WeatherContext,type WeatherStudy} from '../../src/core/weather-exposure';
import type {Candidate,CandidateSet} from '../../src/route-candidates';
import type {PointForecast,Route} from '../../src/data';

const HOUR=3_600_000,start='2026-10-14T00:00:00.000Z',cycle='20261014T00';
const distancePerDegree=6_378_137*Math.PI/180/1852;
const context:WeatherContext={shipId:'test-ship',draftM:8,departureUtc:start,speedKn:distancePerDegree/2,sea:{hsM:0,periodS:8,fromDeg:0}};
const definitions={hs:'HTSGW significant combined wind-wave and swell height [m]',primary_period:'PERPW primary wave mean period [s]',primary_direction:'DIRPW primary wave direction [degree true]',wind:'UGRD/VGRD surface forcing wind [m/s]; GRIB level=surface'};
const provider='NOAA GFS-Wave / WAVEWATCH III global 0.25°';
const near=(a:number|null,b:number,tolerance=1e-10)=>assert.ok(a!==null&&Math.abs(a-b)<=tolerance,`${a} vs ${b}`);
function fixture(options:{degrees?:[number,number];departure?:string;threshold?:number}={}){
  const fixed={...context,departureUtc:options.departure??start};
  const candidates=(options.degrees??[1,2]).map((degrees,i):Candidate=>({id:(i===0?'a':'b').repeat(64),label:i===0?'기본':'대안',file:i+'.json',exclusionBbox:null,route:{waypoints:[{lat:0,lon:0},{lat:0,lon:degrees}],distance_nm:distancePerDegree*degrees} as Route}));
  const set:CandidateSet={sha256:'c'.repeat(64),computedAt:start,networkSha256:'d'.repeat(64),calculatorSha256:'e'.repeat(64),candidates};
  const points=candidates.map((candidate,routeIndex)=>planWeatherRoute(candidate,fixed).points.map(point=>({
    cycle,lat:point.lat,lon:point.lon,source:'global',provider,corrected:false,model_version:'NOAA GFS-Wave raw',produced_at:null,retrieved_at:'2026-10-14T05:36:07.185832+00:00',
    engine:{provider,resolution_deg:.25,time_interval_h:6,definitions:{...definitions}},
    items:[0,6,12].map(hour=>({valid_time:new Date(Date.parse(start)+hour*HOUR).toISOString(),status:'ok',lead_h:hour,model_version:'NOAA GFS-Wave raw; no Poseidon correction',values:{hs:routeIndex===0?2*point.elapsedHours:1+point.elapsedHours,primary_period:10,primary_direction:270},wind:{status:'ok',speed_ms:routeIndex===0?0:2,reference_level:'surface forcing wind, NOAA GRIB level=surface'}})),
  } as PointForecast)));
  const compute=()=>computeWeatherStudy(set,fixed,cycle,points,{hsM:options.threshold??3,windMps:1},{queriedAt:'2026-10-15T00:00:00.000Z',finishedAt:'2026-10-15T00:01:00.000Z'});
  return {points,compute};
}
function nullDelta(piece:WeatherPassageInterval,metric:'hsM'|'windMps'){
  assert.equal(piece.metrics[metric].comparable,false);
  assert.deepEqual(piece.metrics[metric].delta,{start:null,end:null,mean:null,integral:null,thresholdHours:null});
}

test('same-UTC union intervals reproduce existing common integrals, averages and threshold hours',()=>{
  const study=fixture().compute(),p=deriveWeatherPassage(study);
  assert.equal(p.schemaVersion,'poseidon-weather-passage/1');near(p.commonWindowHours,2);
  const expected=[...new Set([0,p.commonWindowHours,...study.routes.flatMap(r=>r.rows.map(row=>row.elapsedHours))].filter(t=>t<=p.commonWindowHours))].sort((a,b)=>a-b);
  assert.deepEqual(p.common.intervals.map(i=>i.startHours),expected.slice(0,-1));assert.deepEqual(p.common.intervals.map(i=>i.endHours),expected.slice(1));
  for(const piece of p.common.intervals){
    assert.ok(piece.hours>0);assert.equal(piece.startUtc,new Date(Date.parse(start)+piece.startHours*HOUR).toISOString());
    for(const metric of ['hsM','windMps'] as const){assert.equal(piece.metrics[metric].comparable,true);near(piece.metrics[metric].delta.integral,piece.metrics[metric].alternative.integral!-piece.metrics[metric].baseline.integral!);}
  }
  for(const metric of ['hsM','windMps'] as const)for(const side of ['baseline','alternative','delta'] as const)for(const key of ['mean','integral','thresholdHours'] as const)near(p.common.summary[metric][side][key],study.comparison[metric][side][key]!);
  near(p.common.summary.hsM.baseline.integral,4);near(p.common.summary.hsM.alternative.integral,4);near(p.common.summary.hsM.delta.thresholdHours,-.5);near(p.common.summary.windMps.delta.integral,4);
});

test('a longer alternative tail is separate; arrived route is null rather than zero exposure',()=>{
  const study=fixture().compute(),p=deriveWeatherPassage(study),tail=p.tail!;
  assert.equal(tail.routeIndex,1);near(tail.startHours,2);near(tail.endHours,4);near(tail.totalHours,2);near(tail.summary.hsM.integral,8);near(tail.summary.hsM.mean,4);near(tail.summary.hsM.thresholdHours,2);near(tail.summary.hsM.coverage,1);
  for(const piece of tail.intervals){for(const metric of ['hsM','windMps'] as const){assert.equal(piece.metrics[metric].baseline.status,'arrived');assert.deepEqual(piece.metrics[metric].baseline.reasons,['arrived']);assert.equal(piece.metrics[metric].baseline.start,null);assert.equal(piece.metrics[metric].baseline.end,null);assert.equal(piece.metrics[metric].baseline.sourceRows,null);nullDelta(piece,metric);}}
  near(p.common.intervals.at(-1)!.metrics.hsM.baseline.end,4);near(tail.intervals.at(-1)!.metrics.hsM.alternative.end,5);
  near(p.common.summary.hsM.alternative.integral!+tail.summary.hsM.integral!,study.routes[1].summary.hsM.integral!);
});

test('either route may own the tail; equal-duration routes have no tail',()=>{
  const p=deriveWeatherPassage(fixture({degrees:[2,1]}).compute());assert.equal(p.tail!.routeIndex,0);near(p.tail!.summary.hsM.integral,12);
  assert.ok(p.tail!.intervals.every(i=>i.metrics.hsM.alternative.status==='arrived'&&i.metrics.hsM.baseline.status==='ok'));
  const equal=deriveWeatherPassage(fixture({degrees:[1,1]}).compute());assert.equal(equal.tail,null);assert.ok(equal.common.intervals.length>0);
});

test('unequal grids retain all boundaries and sourceRows contain each complete atomic interval',()=>{
  const study=fixture({degrees:[1,1.85]}).compute(),p=deriveWeatherPassage(study);
  assert.ok(p.common.intervals.length>32);
  for(const piece of [...p.common.intervals,...p.tail!.intervals])for(const metric of ['hsM','windMps'] as const)for(const side of ['baseline','alternative'] as const){
    const value=piece.metrics[metric][side];if(value.status==='arrived')continue;
    const rows=study.routes[side==='baseline'?0:1].rows,[a,b]=value.sourceRows!;assert.equal(b,a+1);assert.ok(rows[a].elapsedHours<=piece.startHours&&rows[b].elapsedHours>=piece.endHours);
  }
});

test('missing wave and wind stay variable-specific; an available endpoint does not bridge a gap',()=>{
  const f=fixture();for(const item of f.points[0][8].items)item.values.hs=null;for(const item of f.points[1][8].items)item.wind!.speed_ms=null;
  const study=f.compute(),p=deriveWeatherPassage(study),row=study.routes[0].rows[7];
  const beforeMissing=p.common.intervals.find(i=>i.startHours===row.elapsedHours)!;
  assert.equal(beforeMissing.metrics.hsM.baseline.status,'unavailable');assert.deepEqual(beforeMissing.metrics.hsM.baseline.reasons,['missing']);near(beforeMissing.metrics.hsM.baseline.start,row.hsM!);assert.equal(beforeMissing.metrics.hsM.baseline.end,null);assert.equal(beforeMissing.metrics.hsM.baseline.integral,null);nullDelta(beforeMissing,'hsM');
  assert.equal(beforeMissing.metrics.windMps.baseline.status,'ok');near(p.common.summary.hsM.validHours,1.875);near(p.common.summary.windMps.validHours,1.75);
  const interior=p.common.intervals.filter(i=>i.metrics.windMps.alternative.status==='unavailable');assert.ok(interior.length>0);for(const i of interior)nullDelta(i,'windMps');
});

test('horizon endpoint remains valid but the following interval cannot extrapolate it',()=>{
  const study=fixture({departure:'2026-10-14T11:00:00.000Z'}).compute(),p=deriveWeatherPassage(study),lastValid=study.routes[0].rows.find(r=>r.whenUtc==='2026-10-14T12:00:00.000Z')!;
  const before=p.common.intervals.find(i=>i.endHours===lastValid.elapsedHours)!,after=p.common.intervals.find(i=>i.startHours===lastValid.elapsedHours)!;
  assert.equal(before.metrics.hsM.baseline.status,'ok');near(before.metrics.hsM.baseline.end,lastValid.hsM!);
  assert.equal(after.metrics.hsM.baseline.status,'unavailable');near(after.metrics.hsM.baseline.start,lastValid.hsM!);assert.equal(after.metrics.hsM.baseline.end,null);assert.deepEqual(after.metrics.hsM.baseline.reasons,['outside_horizon']);nullDelta(after,'hsM');
  near(p.common.summary.hsM.validHours,1);near(p.tail!.summary.hsM.validHours,0);assert.equal(p.tail!.summary.hsM.integral,null);
});

test('outside-before-horizon and mixed missing/outside reasons are explicit and ordered',()=>{
  const before=deriveWeatherPassage(fixture({departure:'2026-10-13T23:00:00.000Z'}).compute());
  assert.deepEqual(before.common.intervals[0].metrics.hsM.baseline.reasons,['outside_horizon']);near(before.common.summary.hsM.validHours,1);
  const f=fixture({departure:'2026-10-14T11:00:00.000Z'});for(const item of f.points[0][16].items)item.values.hs=null;
  const p=deriveWeatherPassage(f.compute()),mixed=p.common.intervals.find(i=>i.metrics.hsM.baseline.reasons.length===2)!;
  assert.deepEqual(mixed.metrics.hsM.baseline.reasons,['missing','outside_horizon']);nullDelta(mixed,'hsM');
});

test('isolated valid points produce endpoint values but no false-zero exposure totals',()=>{
  const f=fixture();for(const route of f.points)for(const point of route)for(const item of point.items){item.values.hs=null;item.wind!.speed_ms=null;}
  for(const item of f.points[0][16].items)item.values.hs=2;
  const p=deriveWeatherPassage(f.compute());near(p.common.summary.hsM.validHours,0);assert.equal(p.common.summary.hsM.baseline.integral,null);assert.equal(p.common.summary.hsM.delta.mean,null);
  assert.ok(p.common.intervals.some(i=>i.metrics.hsM.baseline.start===2||i.metrics.hsM.baseline.end===2));
  assert.ok(p.common.intervals.every(i=>i.metrics.hsM.baseline.status==='unavailable'));assert.equal(p.tail!.summary.windMps.integral,null);
});

test('threshold crossings inside a piece, descending ramps and equality preserve durations',()=>{
  const f=fixture({threshold:3.03});for(let i=0;i<33;i++)for(const item of f.points[0][i].items)item.values.hs=4-2*(i/32*2);
  const p=deriveWeatherPassage(f.compute());near(p.common.summary.hsM.baseline.thresholdHours,.485);assert.ok(p.common.intervals.some(i=>{const v=i.metrics.hsM.baseline.thresholdHours;return v!==null&&v>0&&v<i.hours;}));
  const equal=fixture();for(const route of equal.points)for(const point of route)for(const item of point.items)item.values.hs=3;
  near(deriveWeatherPassage(equal.compute()).common.summary.hsM.baseline.thresholdHours,2);
  const endpoint=fixture();for(let i=0;i<33;i++)for(const item of endpoint.points[0][i].items)item.values.hs=3*i/32;
  near(deriveWeatherPassage(endpoint.compute()).common.summary.hsM.baseline.thresholdHours,0);
});

test('an invalid first tail interval does not bias the common comparison or bridge its endpoint',()=>{
  const f=fixture();for(const item of f.points[1][17].items)item.values.hs=null;
  const study=f.compute(),p=deriveWeatherPassage(study),first=p.tail!.intervals[0];near(p.common.summary.hsM.validHours,2);near(p.common.summary.hsM.alternative.integral,4);
  assert.equal(first.metrics.hsM.alternative.status,'unavailable');near(first.metrics.hsM.alternative.start,3);assert.equal(first.metrics.hsM.alternative.end,null);nullDelta(first,'hsM');
  near(p.tail!.summary.hsM.validHours,1.75);assert.equal(first.metrics.hsM.baseline.status,'arrived');
});

test('one-ULP union boundaries remain positive, finite and distinct despite identical UTC display',()=>{
  const study=fixture().compute(),row=study.routes[1].rows[8];row.elapsedHours=study.routes[0].rows[16].elapsedHours+Number.EPSILON;row.distanceNm=row.elapsedHours*study.context.speedKn;row.whenUtc=new Date(Date.parse(start)+row.elapsedHours*HOUR).toISOString();
  const p=deriveWeatherPassage(study),tiny=p.common.intervals.find(i=>i.hours>0&&i.hours<1e-12)!;
  assert.ok(tiny);assert.equal(tiny.startUtc,tiny.endUtc);assert.equal(tiny.metrics.hsM.comparable,true);assert.ok(Number.isFinite(tiny.metrics.hsM.baseline.integral));near(p.common.summary.hsM.validHours,2);
});

test('malformed input and altered existing common summaries are rejected without silent repair',()=>{
  const original=fixture().compute();
  const patches:((s:WeatherStudy)=>void)[]=[
    s=>{s.schemaVersion='wrong' as WeatherStudy['schemaVersion'];},s=>{s.routes.pop();},s=>{s.routes[1].routeId=s.routes[0].routeId;},s=>{s.routes[0].rows.pop();},
    s=>{s.routes[0].rows[4].elapsedHours=s.routes[0].rows[3].elapsedHours;},s=>{s.routes[0].rows[4].elapsedHours=NaN;},s=>{s.routes[0].rows[4].hsM=-1;},s=>{s.routes[0].rows[4].windMps=Infinity;},
    s=>{s.routes[0].rows[4].hsStatus='missing';},s=>{s.routes[0].rows[4].hsM=null;},s=>{s.routes[0].rows[4].source.pointIndex=3;},
    s=>{s.routes[0].rows[4].whenUtc=new Date(Date.parse(s.routes[0].rows[4].whenUtc)+2).toISOString();},
    s=>{s.context.departureUtc='2026-02-30T00:00:00.000Z';},s=>{s.context.departureUtc='2026-10-14T09:00:00+09:00';},s=>{s.thresholds.hsM=NaN;},
    s=>{s.comparison.hsM.baseline.integral!+=.001;},s=>{s.comparison.hsM.validHours+=3e-8;},s=>{s.comparison.commonWindowHours+=1;},s=>{s.source.timeAxisUtc[1]='2026-10-14T07:00:00.000Z';},
  ];
  for(const patch of patches){const s=structuredClone(original);patch(s);assert.throws(()=>deriveWeatherPassage(s),/통과 시각 기상 구간 계약 오류/);}
  assert.throws(()=>deriveWeatherPassage(null as unknown as WeatherStudy));
});

test('derivation preserves validated study and returns independent identity/context/source objects',()=>{
  const study=fixture().compute(),before=JSON.stringify(study),p=deriveWeatherPassage(study);assert.equal(JSON.stringify(study),before);
  assert.deepEqual(p.context,study.context);assert.deepEqual(p.source,study.source);assert.equal(p.cycle,study.cycle);assert.equal(p.candidateSetSha256,study.candidateSetSha256);
  p.context.sea.hsM=20;p.source.timeAxisUtc[0]='changed';p.thresholds.hsM=20;p.routes[0].label='changed';assert.equal(JSON.stringify(study),before);assert.equal(p.assumptions.tailCompared,false);assert.equal(p.assumptions.rankingProvided,false);
});
