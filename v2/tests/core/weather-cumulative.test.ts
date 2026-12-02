import test from 'node:test';
import assert from 'node:assert/strict';
import {weatherCumulativeAt} from '../../src/core/weather-cumulative';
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

test('cumulative partial interval agrees with analytic linear integrals and UTC',()=>{
 const r=weatherCumulativeAt(fixture().compute(),1.234567),h=r.requestedHours;
 near(r.metrics.hsM.baseline.integral,h*h);near(r.metrics.hsM.alternative.integral,h+h*h/2);near(r.metrics.hsM.delta.integral,h-h*h/2);
 near(r.metrics.hsM.delta.mean,1-h/2);near(r.metrics.windMps.delta.integral,2*h);near(r.metrics.windMps.delta.mean,2);
 near(r.metrics.hsM.validHours,h);assert.equal(r.metrics.hsM.coverage,1);assert.equal(r.metrics.hsM.unavailableHours,0);
 assert.equal(r.intervals.at(-1)!.endHours,h);assert.ok(r.intervals.at(-1)!.hours<.0625);
 assert.equal(r.whenUtc,new Date(Date.parse(start)+h*HOUR).toISOString());assert.equal(r.throughUtc,r.whenUtc);
});
test('departure zero and all-unavailable yield null rather than invented zero exposure',()=>{
 const zero=weatherCumulativeAt(fixture().compute(),0);assert.deepEqual(zero.intervals,[]);
 for(const key of ['hsM','windMps'] as const){assert.equal(zero.metrics[key].coverage,0);assert.equal(zero.metrics[key].delta.integral,null);assert.equal(zero.metrics[key].baseline.mean,null);}
 const outside=weatherCumulativeAt(fixture({departure:'2026-10-14T13:00:00.000Z'}).compute(),1);
 assert.equal(outside.metrics.hsM.unavailableHours,1);assert.equal(outside.metrics.windMps.delta.integral,null);
 assert.ok(outside.intervals.every(p=>!p.metrics.hsM.comparable&&p.metrics.hsM.reasons.baseline.includes('outside_horizon')));
});
test('arrival endpoint reproduces shared aggregates; additional sailing never changes a paired sum',()=>{
 const study=fixture().compute(),common=study.comparison.commonWindowHours,a=weatherCumulativeAt(study,common),b=weatherCumulativeAt(study,study.routes[1].durationHours);
 assert.deepEqual(a.metrics,b.metrics);assert.deepEqual(a.intervals,b.intervals);near(b.excludedAdditionalHours,2);near(b.evaluatedThroughHours,2);
 for(const key of ['hsM','windMps'] as const)for(const side of ['baseline','alternative','delta'] as const){near(a.metrics[key][side].integral,study.comparison[key][side].integral!);near(a.metrics[key][side].mean,study.comparison[key][side].mean!);}
 const reversed=weatherCumulativeAt(fixture({degrees:[2,1]}).compute(),3);near(reversed.excludedAdditionalHours,1);near(reversed.metrics.hsM.delta.integral,0);
 const equalStudy=fixture({degrees:[1,1]}).compute(),equal=weatherCumulativeAt(equalStudy,equalStudy.routes[0].durationHours);assert.equal(equal.excludedAdditionalHours,0);
});
test('missing wave interval is clipped and excluded from both routes while wind remains evaluated',()=>{
 const f=fixture();for(const item of f.points[1][12].items){item.status='missing';item.values.hs=null;item.values.primary_period=null;item.values.primary_direction=null;}
 const study=f.compute(),r=weatherCumulativeAt(study,study.routes[1].rows[12].elapsedHours),v=r.metrics.hsM;
 near(v.validHours,1.375);near(v.unavailableHours,.125);near(v.baseline.integral,1.375**2);near(v.alternative.integral,1.375+1.375**2/2);
 near(v.delta.mean,1-1.375/2);near(r.metrics.windMps.validHours,1.5);near(r.metrics.windMps.delta.integral,3);
 const last=r.intervals.at(-1)!.metrics.hsM;assert.equal(last.comparable,false);assert.equal(last.baseline.integral,null);assert.equal(last.delta.integral,null);assert.deepEqual(last.sourceRows.alternative,[11,12]);assert.deepEqual(last.reasons.alternative,['missing']);
 const exact=weatherCumulativeAt(study,study.routes[1].rows[11].elapsedHours);assert.equal(exact.metrics.hsM.coverage,1);
});
test('partially available horizon and entirely missing wave never substitute wind or available partner',()=>{
 const partial=weatherCumulativeAt(fixture({departure:'2026-10-14T11:00:00.000Z'}).compute(),1.5);
 near(partial.metrics.hsM.validHours,1);near(partial.metrics.hsM.unavailableHours,.5);near(partial.metrics.hsM.baseline.integral,1);
 const f=fixture();for(const p of f.points[1])for(const item of p.items){item.status='missing';item.values.hs=null;item.values.primary_period=null;item.values.primary_direction=null;}
 const missing=weatherCumulativeAt(f.compute(),1);assert.equal(missing.metrics.hsM.validHours,0);assert.equal(missing.metrics.hsM.delta.integral,null);assert.equal(missing.metrics.windMps.delta.integral,2);
});
test('invalid query, mismatched cycle and corrupted aggregate are refused without mutation',()=>{
 const study=fixture().compute();for(const h of [-1,NaN,Infinity,4.001])assert.throws(()=>weatherCumulativeAt(study,h),/0~/);
 for(const mutate of [(s:WeatherStudy)=>s.cycle='20261015T00',(s:WeatherStudy)=>s.comparison.hsM.baseline.integral=999]){const bad=structuredClone(study);mutate(bad);assert.throws(()=>weatherCumulativeAt(bad,1),/계약 오류/);}
 const before=JSON.stringify(study),out=weatherCumulativeAt(study,1);out.context.sea.hsM=99;out.intervals[0].metrics.hsM.sourceRows.baseline!.push(999);out.routes[0].label='changed';assert.equal(JSON.stringify(study),before);
});
