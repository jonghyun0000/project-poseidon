import test from 'node:test';
import assert from 'node:assert/strict';
import {weatherAtElapsed} from '../../src/core/weather-instant';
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

test('instant exact departure, interior interpolation, signed difference and UTC use identical conditions',()=>{
 const study=fixture().compute(),a=weatherAtElapsed(study,.03125);
 assert.equal(a.phase,'common');assert.equal(a.whenUtc,'2026-10-14T00:01:52.500Z');
 near(a.routes[0].metrics.hsM.value,.0625);near(a.routes[1].metrics.hsM.value,1.03125);near(a.delta.hsM,.96875);near(a.delta.windMps,2);
 assert.deepEqual(a.routes.map(r=>r.metrics.hsM.sourceRows),[[0,1],[0,1]]);assert.deepEqual(a.context,study.context);assert.notEqual(a.context,study.context);
 const zero=weatherAtElapsed(study,0);assert.deepEqual(zero.routes.map(r=>r.metrics.hsM.sourceRows),[[0],[0]]);near(zero.delta.hsM,1);
});
test('arrival instant remains a sample; strictly later is null and cannot become zero exposure',()=>{
 const study=fixture().compute(),short=study.routes[0].durationHours,long=study.routes[1].durationHours;
 const arrival=weatherAtElapsed(study,short);assert.equal(arrival.phase,'common');assert.deepEqual(arrival.routes[0].metrics.hsM.sourceRows,[32]);near(arrival.routes[0].metrics.hsM.value,4);
 const tail=weatherAtElapsed(study,short+.25);assert.equal(tail.phase,'additional_navigation');assert.equal(tail.routes[0].distanceNm,null);assert.deepEqual(tail.routes[0].metrics.hsM,{value:null,status:'arrived',reasons:['arrived'],sourceRows:[]});assert.deepEqual(tail.delta,{hsM:null,windMps:null});near(tail.routes[1].metrics.hsM.value,3.25);
 const end=weatherAtElapsed(study,long);assert.deepEqual(end.routes[1].metrics.hsM.sourceRows,[32]);assert.equal(end.routes[0].metrics.windMps.status,'arrived');
});
test('equal duration and either route owning the tail keep orientation of alternative minus baseline',()=>{
 const equal=fixture({degrees:[1,1]}).compute(),end=weatherAtElapsed(equal,equal.routes[0].durationHours);assert.equal(end.phase,'common');assert.equal(end.routes[0].metrics.hsM.status,'ok');assert.equal(end.routes[1].metrics.hsM.status,'ok');near(end.delta.hsM,-1);
 const reverse=fixture({degrees:[2,1]}).compute(),tail=weatherAtElapsed(reverse,3);assert.equal(tail.routes[1].metrics.hsM.status,'arrived');near(tail.routes[0].metrics.hsM.value,6);assert.equal(tail.delta.hsM,null);
});
test('a missing wave sample affects only its adjacent interiors; exact valid neighbors remain usable',()=>{
 const f=fixture();for(const item of f.points[1][12].items){item.status='missing';item.values.hs=null;item.values.primary_period=null;item.values.primary_direction=null;}
 const study=f.compute(),a=study.routes[1].rows[11].elapsedHours,b=study.routes[1].rows[12].elapsedHours;
 const good=weatherAtElapsed(study,a);assert.equal(good.routes[1].metrics.hsM.status,'ok');assert.deepEqual(good.routes[1].metrics.hsM.sourceRows,[11]);
 const mid=weatherAtElapsed(study,(a+b)/2);assert.deepEqual(mid.routes[1].metrics.hsM,{value:null,status:'unavailable',reasons:['missing'],sourceRows:[11,12]});assert.equal(mid.delta.hsM,null);near(mid.delta.windMps,2);
 const missing=weatherAtElapsed(study,b);assert.deepEqual(missing.routes[1].metrics.hsM.sourceRows,[12]);assert.equal(missing.routes[1].metrics.hsM.value,null);
});
test('outside horizon is explicit even for exact samples and partial coverage is not substituted',()=>{
 const study=fixture({departure:'2026-10-14T11:00:00.000Z'}).compute(),value=weatherAtElapsed(study,1.5);
 assert.equal(value.routes[0].metrics.hsM.status,'unavailable');assert.deepEqual(value.routes[0].metrics.hsM.reasons,['outside_horizon']);assert.equal(value.delta.hsM,null);
 assert.equal(weatherAtElapsed(study,0).routes[0].metrics.hsM.status,'ok');
});
test('invalid elapsed time and contaminated context/axis/value contracts are rejected',()=>{
 const study=fixture().compute();for(const h of [-1,NaN,Infinity,4.001])assert.throws(()=>weatherAtElapsed(study,h),/0~/);
 for(const mutate of [(s:WeatherStudy)=>s.cycle='20261015T00',(s:WeatherStudy)=>s.routes[1].rows[1].hsM=NaN,(s:WeatherStudy)=>s.context.speedKn=0,(s:WeatherStudy)=>s.routes[0].rows[1].whenUtc='2026-10-14T00:00:00Z']){const bad=structuredClone(study);mutate(bad);assert.throws(()=>weatherAtElapsed(bad,0),/계약 오류/);}
});
test('query never mutates the frozen study, and output context and reasons are independent',()=>{
 const study=fixture().compute(),before=JSON.stringify(study);const exact=study.routes[0].rows[8].elapsedHours;const value=weatherAtElapsed(study,exact);value.context.sea.hsM=99;value.routes[0].metrics.hsM.sourceRows.push(999);assert.equal(JSON.stringify(study),before);assert.deepEqual(weatherAtElapsed(study,exact).routes[0].metrics.hsM.sourceRows,[8]);
});
