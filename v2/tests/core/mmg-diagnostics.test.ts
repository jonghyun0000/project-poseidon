import test from 'node:test';
import assert from 'node:assert/strict';
import {compareExperimentalInterval as interval,decomposePublishedDifference as gap,getExperimentalEvidence,buildMmgDiagnostics} from '../../src/core/mmg-diagnostics';
import {runMmgBenchmark,MMG_REFERENCE} from '../../src/core/mmg-reference';
const close=(a:number,b:number,t=1e-10)=>assert.ok(Math.abs(a-b)<=t,`${a} != ${b}`);
test('published interval is descriptive, inclusive at boundaries, and symmetric in deviations',()=>{
  assert.equal(interval(8,10,2).position,'inside');assert.equal(interval(12,10,2).position,'inside');
  assert.equal(interval(7,10,2).position,'below');assert.equal(interval(13,10,2).position,'above');
  close(interval(7,10,2).outsideBy!,1);close(interval(13,10,2).outsideBy!,1);
  assert.equal(interval(10,10,0).position,'inside');assert.equal(interval(11,10,0).position,'above');
  close(interval(13,10,2).difference!,3);
});
test('missing references stay unavailable and invalid/nonfinite/overflow inputs fail closed',()=>{
  assert.equal(interval(5,null,2).position,'unavailable');assert.equal(interval(5,2,null).outsideBy,null);
  for(const v of [NaN,Infinity,-Infinity]){assert.throws(()=>interval(v,2,1));assert.throws(()=>interval(5,v,1));assert.throws(()=>interval(5,null,v));}
  assert.throws(()=>interval(5,2,-1));assert.throws(()=>interval(5,-2,1));
  assert.throws(()=>interval(0,Number.MAX_VALUE,Number.MAX_VALUE));
});
test('2015 difference decomposition preserves sign and missing 20/20 second values',()=>{
  const d=gap(14.4,15.8,21.9);close(d.implementationToPaper!+d.paperToExperiment!,d.total!);
  assert.ok(d.implementationToPaper!<0&&d.paperToExperiment!<0);
  assert.deepEqual(gap(17,null,null),{implementationToPaper:null,paperToExperiment:null,total:null});
  assert.throws(()=>gap(NaN,3,4));assert.throws(()=>gap(Number.MAX_VALUE,-Number.MAX_VALUE,0));
});
test('source table direction and disputed repeat counts stay raw, not silently repaired',()=>{
  const d=getExperimentalEvidence();assert.equal(d.zigzags[0].sourceTable3N,4);assert.equal(d.zigzags[1].sourceTable3N,1);
  for(const z of d.zigzags){assert.equal(z.sourceRudderDeg,-z.initialRudderDeg);assert.equal(z.sourceYawCheckDeg,z.initialRudderDeg);}
  assert.equal(d.directionMapping.confirmedCoordinateRegistration,false);assert.equal(d.conditions.exactResistanceCurve,null);
  assert.equal(d.uncertainty.combinedValidationUncertainty,null);assert.equal(d.capabilities.physicalValidationAccepted,false);
  d.zigzags[0].meanOsaDeg[0]=999;assert.equal(getExperimentalEvidence().zigzags[0].meanOsaDeg[0],7.5);
});
test('diagnostics preserve trajectories, experimental identity and all force components',()=>{
  const b=runMmgBenchmark(),before=structuredClone(b),d=buildMmgDiagnostics(b);
  assert.deepEqual(b,before);assert.equal(d.physicalValidationAccepted,false);assert.equal(d.conditionAudit.conditionsMatched,false);
  assert.equal(d.forceContract.densityApplied,false);assert.equal(d.forceContract.units[2],'N·m/(kg/m³)');
  close(d.conditionAudit.sourceModelPropellerRps,620/60);close(d.conditionAudit.sourceModelRudderRateDegS,2.3*Math.sqrt(45.714));
  close(d.conditionAudit.currentModelRudderRateDegS,MMG_REFERENCE.steeringRateDegS);
  close(d.conditionAudit.initialSurgeForceAtEquilibriumRpsPerDensity,0);
  assert.ok(d.conditionAudit.initialSurgeForceAtSourceRpsPerDensity<0);
  for(const z of d.zigzags){assert.equal(z.forceSamples.length,1601);
    for(const s of z.forceSamples)for(let i=0;i<3;i++)close(s.total[i],s.hull[i]+s.propeller[i]+s.rudder[i]);
    for(const s of z.forceSamples){assert.equal(s.propeller[1],0);assert.equal(s.propeller[2],0);}
    close(z.forceSamples[0].total[0],0);close(z.forceSamples[0].total[2],0);
    for(const c of z.comparisons){const g=c.paper2015;if(g.implementationToPaper!==null&&g.paperToExperiment!==null)close(g.implementationToPaper+g.paperToExperiment,g.total!);}
    if(Math.abs(z.initialRudderDeg)===20){assert.equal(z.comparisons[1].paper2015.total,null);assert.notEqual(z.comparisons[1].experimental2011.mean,null);}
  }
});
