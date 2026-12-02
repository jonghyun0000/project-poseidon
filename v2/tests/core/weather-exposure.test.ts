import test from 'node:test';
import assert from 'node:assert/strict';
import {computeWeatherStudy,planWeatherRoute,WEATHER_SAMPLE_COUNT,type WeatherContext,type WeatherPlanPoint} from '../../src/core/weather-exposure';
import type {Candidate,CandidateSet} from '../../src/route-candidates';
import type {PointForecast,Route} from '../../src/data';
import {geodesicInverse} from '../../src/core/geodesy';

const HOUR=3_600_000,cycle='20261014T00',start='2026-10-14T00:00:00.000Z';
const context:WeatherContext={shipId:'test-ship',draftM:8,departureUtc:start,speedKn:6_378_137*Math.PI/180/1852/2,sea:{hsM:0,periodS:8,fromDeg:0}};
const thresholds={hsM:3,windMps:1};
const times={queriedAt:'2026-10-15T00:00:00.000Z',finishedAt:'2026-10-15T00:01:00.000Z'};
const near=(actual:number|null,expected:number,tolerance=1e-10)=>assert.ok(actual!==null&&Math.abs(actual-expected)<=tolerance,`${actual} vs ${expected}`);
function candidate(degrees:number,letter:string):Candidate {
  return {id:letter.repeat(64),label:letter,file:letter+'.json',exclusionBbox:null,route:{waypoints:[{lat:0,lon:0},{lat:0,lon:degrees}],distance_nm:6_378_137*Math.PI/180*degrees/1852} as Route};
}
const set:CandidateSet={sha256:'c'.repeat(64),computedAt:start,networkSha256:'d'.repeat(64),calculatorSha256:'e'.repeat(64),candidates:[candidate(1,'a'),candidate(2,'b')]};
const definitions={hs:'HTSGW significant combined wind-wave and swell height [m]',primary_period:'PERPW primary wave mean period [s]',primary_direction:'DIRPW primary wave direction [degree true]',wind:'UGRD/VGRD surface forcing wind [m/s]; GRIB level=surface'};
const provider='NOAA GFS-Wave / WAVEWATCH III global 0.25°';
type MutablePoint=PointForecast & {source:string;model_version:string;produced_at:string|null};
function snapshots(fixed=context):PointForecast[][] {
  return set.candidates.map((candidate,routeIndex)=>planWeatherRoute(candidate,fixed).points.map(point=>({
    cycle,lat:point.lat,lon:point.lon,source:'global',provider,corrected:false,model_version:'NOAA GFS-Wave raw',produced_at:null,retrieved_at:'2026-10-14T05:36:07.185832+00:00',
    engine:{provider,resolution_deg:.25,time_interval_h:6,definitions:{...definitions}},
    items:[0,6,12].map((hour,index)=>({valid_time:new Date(Date.parse(start)+hour*HOUR).toISOString(),status:'ok',lead_h:hour,model_version:'NOAA GFS-Wave raw; no Poseidon correction',
      values:{hs:routeIndex===0?2*point.elapsedHours:1+point.elapsedHours,primary_period:10,primary_direction:index===0?359:1},
      wind:{status:'ok',speed_ms:routeIndex===0?0:2,reference_level:'surface forcing wind, NOAA GRIB level=surface',u_ms:-2,v_ms:0}})),
  } as MutablePoint)));
}
const compute=(points=snapshots(),fixed=context,limits=thresholds)=>computeWeatherStudy(set,fixed,cycle,points,limits,times);

test('33 WGS84 samples preserve endpoints, equal distances and constant-speed passage UTC',()=>{
  const plan=planWeatherRoute(set.candidates[0],context);
  assert.equal(plan.points.length,WEATHER_SAMPLE_COUNT);
  near(plan.distanceNm,6_378_137*Math.PI/180/1852);near(plan.durationHours,2);
  for(const point of plan.points){
    near(point.lon,point.index/32,1e-13);near(point.lat,0,1e-13);
    near(point.distanceNm,plan.distanceNm*point.index/32);
    near(point.elapsedHours,2*point.index/32);
    assert.equal(point.whenUtc,new Date(Date.parse(start)+point.elapsedHours*HOUR).toISOString());
  }
  assert.deepEqual({lat:plan.points[0].lat,lon:plan.points[0].lon},set.candidates[0].route.waypoints[0]);
  assert.deepEqual({lat:plan.points.at(-1)!.lat,lon:plan.points.at(-1)!.lon},set.candidates[0].route.waypoints.at(-1));
});

test('polyline sampling follows each original WGS84 segment including a corner and duplicate vertex',()=>{
  const points=[{lat:0,lon:0},{lat:0,lon:0},{lat:0,lon:1},{lat:1,lon:1}];
  const length=points.slice(1).reduce((sum,p,i)=>sum+geodesicInverse(points[i],p).distanceM/1852,0);
  const bent={...set.candidates[0],route:{...set.candidates[0].route,waypoints:points,distance_nm:length}};
  const plan=planWeatherRoute(bent,context);
  for(const point of plan.points.slice(1,-1)){
    // A direct endpoint-to-endpoint interpolation would put every interior point diagonally.
    assert.ok(Math.abs(point.lat)<1e-12||Math.abs(point.lon-1)<1e-12);
    const travelled=point.lat<1e-12?geodesicInverse(points[0],point).distanceM:geodesicInverse(points[0],points[2]).distanceM+geodesicInverse(points[2],point).distanceM;
    near(travelled,point.distanceNm*1852,1e-7);
  }
});

test('known spatial ramps give exact trapezoid integrals, threshold crossing and common-time differences',()=>{
  const report=compute(),[baseline,alternative]=report.routes;
  near(baseline.summary.hsM.totalHours,2);near(baseline.summary.hsM.validHours,2);near(baseline.summary.hsM.coverage,1);
  near(baseline.summary.hsM.integral,4);near(baseline.summary.hsM.mean,2);near(baseline.summary.hsM.maxSample,4);near(baseline.summary.hsM.thresholdHours,.5);
  near(alternative.summary.hsM.totalHours,4);near(alternative.summary.hsM.integral,12);near(alternative.summary.hsM.mean,3);near(alternative.summary.hsM.thresholdHours,2);
  near(report.comparison.commonWindowHours,2);near(report.comparison.hsM.validHours,2);near(report.comparison.hsM.baseline.integral,4);near(report.comparison.hsM.alternative.integral,4);
  near(report.comparison.hsM.delta.integral,0);near(report.comparison.hsM.delta.mean,0);near(report.comparison.hsM.delta.thresholdHours,-.5);
  assert.equal(report.comparison.fullDifference.hsM.available,true);near(report.comparison.fullDifference.hsM.delta!.integral,8);near(report.comparison.fullDifference.hsM.delta!.mean,1);near(report.comparison.fullDifference.hsM.delta!.thresholdHours,1.5);
  near(baseline.summary.windMps.mean,0);near(baseline.summary.windMps.integral,0);near(baseline.summary.windMps.coverage,1);
  near(report.comparison.windMps.delta.integral,4);near(report.comparison.windMps.delta.mean,2);near(report.comparison.windMps.delta.thresholdHours,2);
});

test('time interpolation, circular primary direction and auxiliary PERPW use their own brackets',()=>{
  const points=snapshots();
  for(const route of points)for(const point of route)for(let i=0;i<point.items.length;i++){
    const item=point.items[i];item.values.hs=i*6;item.values.primary_period=4+i*6;item.wind!.speed_ms=i*12;
  }
  const report=compute(points),row=report.routes[0].rows[16];
  near(row.elapsedHours,1);near(row.hsM,1,1e-6);near(row.periodS,5,1e-6);near(row.windMps,2,1e-6);
  assert.ok(row.directionDeg!<360&&row.directionDeg!>359);
  assert.deepEqual(row.bracketUtc,[start,'2026-10-14T06:00:00.000Z']);
  assert.equal(row.hsStatus,'ok');assert.equal(row.windStatus,'ok');
  // Exact forecast times use the same item twice, including the horizon endpoint.
  const endContext={...context,departureUtc:'2026-10-14T12:00:00.000Z'};
  const end=compute(snapshots(endContext),endContext);
  assert.deepEqual(end.routes[0].rows[0].bracketUtc,['2026-10-14T12:00:00.000Z','2026-10-14T12:00:00.000Z']);
  assert.equal(end.routes[0].rows[0].hsStatus,'ok');assert.equal(end.routes[0].rows[1].hsStatus,'outside_horizon');
});

test('missing Hs and missing wind have separate coverage and cannot be bridged through neighbours',()=>{
  const points=snapshots();
  for(const index of [8,24])for(const item of points[0][index].items)item.values.hs=null;
  for(const item of points[0][16].items)item.wind!.speed_ms=null;
  for(const item of points[1][8].items)item.wind!.speed_ms=null;
  const report=compute(points),base=report.routes[0];
  near(base.summary.hsM.validHours,1.75);near(base.summary.hsM.coverage,.875);
  near(base.summary.windMps.validHours,1.875);near(base.summary.windMps.coverage,.9375);
  assert.equal(base.rows[8].hsStatus,'missing');assert.equal(base.rows[8].windStatus,'ok');
  assert.equal(base.rows[16].hsStatus,'ok');assert.equal(base.rows[16].windStatus,'missing');
  // Missing intervals overlap unequally on the two elapsed-time grids: their UNION is .25 h.
  near(report.comparison.windMps.validHours,1.75);near(report.comparison.windMps.coverage,.875);
  near(report.comparison.windMps.delta.mean,2);near(report.comparison.windMps.delta.integral,3.5);
  assert.equal(report.comparison.fullDifference.hsM.available,false);assert.equal(report.comparison.fullDifference.hsM.delta,null);
  assert.equal(report.comparison.fullDifference.windMps.available,false);assert.equal(report.comparison.fullDifference.windMps.delta,null);
});

test('source wave status does not discard independently available wind; a missing wind bracket stays missing',()=>{
  const points=snapshots();
  for(const route of points)for(const point of route)for(const item of point.items){item.status='missing';item.values.hs=null;}
  const report=compute(points);
  assert.equal(report.routes[0].summary.hsM.integral,null);near(report.routes[0].summary.windMps.coverage,1);
  const wind=points[0][16].items[1].wind as unknown as Record<string,unknown>;wind.status='missing';
  const missing=compute(points).routes[0].rows[16];assert.equal(missing.windMps,null);assert.equal(missing.windStatus,'missing');
});

test('isolated valid samples retain sample maxima but contribute no evaluation hours or false zero integrals',()=>{
  const points=snapshots();
  for(const route of points)for(const point of route)for(const item of point.items){item.values.hs=null;item.wind!.speed_ms=null;}
  for(const item of points[0][16].items)item.values.hs=2;
  const report=compute(points),summary=report.routes[0].summary.hsM;
  near(summary.validHours,0);near(summary.coverage,0);near(summary.maxSample,2);
  assert.equal(summary.integral,null);assert.equal(summary.mean,null);assert.equal(summary.thresholdHours,null);
  assert.equal(report.comparison.hsM.delta.integral,null);assert.equal(report.comparison.windMps.delta.mean,null);
});

test('before/after-horizon passages remain null without extrapolation or invented zero exposure',()=>{
  for(const departureUtc of ['2026-10-13T12:00:00.000Z','2026-10-14T18:00:00.000Z']){
    const fixed={...context,departureUtc},report=compute(snapshots(fixed),fixed);
    for(const route of report.routes)for(const row of route.rows){assert.equal(row.hsM,null);assert.equal(row.windMps,null);assert.equal(row.hsStatus,'outside_horizon');assert.deepEqual(row.bracketUtc,[]);}
    for(const metric of ['hsM','windMps'] as const){assert.equal(report.routes[0].summary[metric].maxSample,null);assert.equal(report.routes[0].summary[metric].integral,null);assert.equal(report.comparison.fullDifference[metric].available,false);}
  }
});

test('threshold equality is included, crossing direction is symmetric, and recalculation reuses the same source',()=>{
  const points=snapshots(),before=JSON.stringify(points),low=compute(points,context,{hsM:0,windMps:0}),high=compute(points,context,{hsM:4,windMps:2});
  near(low.routes[0].summary.hsM.thresholdHours,2);near(low.routes[0].summary.windMps.thresholdHours,2);
  near(high.routes[0].summary.hsM.thresholdHours,0);near(high.routes[1].summary.windMps.thresholdHours,4);
  for(let i=0;i<33;i++)for(const item of points[0][i].items)item.values.hs=4-2*planWeatherRoute(set.candidates[0],context).points[i].elapsedHours;
  near(compute(points).routes[0].summary.hsM.thresholdHours,.5);
  assert.deepEqual(low.source,high.source);assert.equal(before,JSON.stringify(snapshots()));
});

test('fixed provider, correction, model, units, definitions, exact source axis and requested coordinates are enforced',()=>{
  const patches=[
    (p:MutablePoint)=>{p.provider='Other provider';},(p:MutablePoint)=>{p.corrected=true;},(p:MutablePoint)=>{p.source='regional';},
    (p:MutablePoint)=>{p.model_version='corrected-model';},(p:MutablePoint)=>{p.lat+=.25;},(p:MutablePoint)=>{p.cycle='20261014T06';},
    (p:MutablePoint)=>{p.engine.resolution_deg=.5;},(p:MutablePoint)=>{p.engine.time_interval_h=3;},
    (p:MutablePoint)=>{(p.engine.definitions as Record<string,unknown>).wind='10m wind [kn]';},
    (p:MutablePoint)=>{p.items.pop();},(p:MutablePoint)=>{p.items[1].valid_time=p.items[0].valid_time;},
    (p:MutablePoint)=>{p.items[1].valid_time='2026-10-14T07:00:00Z';},
    (p:MutablePoint)=>{(p.engine as unknown as Record<string,unknown>).extraDefinition='one point only';},
    (p:MutablePoint)=>{(p.items[1].wind as unknown as Record<string,unknown>).reference_level='10m';},
  ];
  for(const patch of patches){const points=snapshots();patch(points[1][25] as MutablePoint);assert.throws(()=>compute(points));}
  const rounded=snapshots();rounded[0][0].lon+=1e-12;assert.doesNotThrow(()=>compute(rounded));
});

test('all numeric magnitudes are validated even outside the passage bracket; signed u/v remain valid',()=>{
  const patches=[
    (p:MutablePoint)=>{p.items[2].values.hs=-1;},(p:MutablePoint)=>{p.items[2].values.hs=NaN;},
    (p:MutablePoint)=>{p.items[2].values.primary_period=Infinity;},(p:MutablePoint)=>{p.items[2].values.primary_direction=361;},
    (p:MutablePoint)=>{(p.items[2].values as unknown as Record<string,unknown>).hs='3';},
    (p:MutablePoint)=>{(p.items[2].values as unknown as Record<string,unknown>).hs=false;},
    (p:MutablePoint)=>{p.items[2].wind!.speed_ms=-1;},(p:MutablePoint)=>{(p.items[2].wind as unknown as Record<string,unknown>).speed_ms='3';},
    (p:MutablePoint)=>{(p.items[2].wind as unknown as Record<string,unknown>).u_ms=NaN;},
    (p:MutablePoint)=>{(p.items[2].values as unknown as Record<string,unknown>).tp=-1;},
    (p:MutablePoint)=>{(p.items[2] as unknown as Record<string,unknown>).q50=-1;},
  ];
  for(const patch of patches){const points=snapshots();patch(points[1][32] as MutablePoint);assert.throws(()=>compute(points));}
  assert.doesNotThrow(()=>compute());
});

test('UTC calendar validation, period/candidate counts, context ranges and comparison threshold bounds reject malformed input',()=>{
  const badContexts=[{speedKn:0},{speedKn:Infinity},{speedKn:'12'},{draftM:-1},{departureUtc:'2026-02-30T00:00:00.000Z'},{departureUtc:'2026-10-14T09:00:00+09:00'},{sea:{hsM:-1,periodS:8,fromDeg:0}}];
  for(const patch of badContexts)assert.throws(()=>compute(snapshots(),{...context,...patch} as WeatherContext));
  for(const limits of [{hsM:-1,windMps:1},{hsM:21,windMps:1},{hsM:1,windMps:101},{hsM:NaN,windMps:1}])assert.throws(()=>compute(snapshots(),context,limits));
  assert.throws(()=>computeWeatherStudy({...set,candidates:[set.candidates[0]]},context,cycle,snapshots(),thresholds,times));
  const few=snapshots();few[1].pop();assert.throws(()=>compute(few));
  assert.throws(()=>computeWeatherStudy(set,context,'20260230T00',snapshots(),thresholds,times));
  assert.throws(()=>computeWeatherStudy(set,context,cycle,snapshots(),thresholds,{queriedAt:times.finishedAt,finishedAt:times.queriedAt}));
});

test('missing optional fields stay missing; a direction cancellation does not invent a direction',()=>{
  const fixed={...context,departureUtc:'2026-10-14T03:00:00.000Z'},points=snapshots(fixed);
  for(const route of points)for(const point of route){
    point.items[0].values.primary_direction=0;point.items[1].values.primary_direction=180;
    delete (point.items[0].values as Partial<typeof point.items[0]['values']>).primary_period;
    delete point.items[0].wind;
  }
  const row=compute(points,fixed).routes[0].rows[0];
  assert.equal(row.directionDeg,null);assert.equal(row.periodS,null);assert.equal(row.windMps,null);assert.equal(row.windStatus,'missing');assert.equal(row.hsStatus,'ok');
});

test('source issue, collection, forecast validity and query times are distinct and input objects are unmodified',()=>{
  const points=snapshots(),before=JSON.stringify({set,context,points}),report=compute(points);
  assert.equal(JSON.stringify({set,context,points}),before);
  assert.equal(report.source.issuedAt,null);assert.equal(report.source.issuedAtStatus,'not_provided');assert.equal(report.source.validStartUtc,start);
  assert.equal(report.source.validEndUtc,'2026-10-14T12:00:00.000Z');assert.equal(report.queriedAt,times.queriedAt);assert.equal(report.finishedAt,times.finishedAt);
  assert.equal(report.routes[0].rows[0].source.retrievedAt,'2026-10-14T05:36:07.185832+00:00');
  assert.deepEqual(report.routes[1].rows[32].source,{routeIndex:1,pointIndex:32,producedAt:null,retrievedAt:'2026-10-14T05:36:07.185832+00:00'});
  assert.equal(report.assumptions.rankingProvided,false);assert.equal(report.assumptions.thresholdIsSafetyLimit,false);assert.equal(report.assumptions.weatherAppliedToSimulation,false);
  report.context.sea.hsM=20;assert.equal(context.sea.hsM,0);
});
