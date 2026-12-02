import evidence from './mmg-experimental-data.json';
import {MMG_REFERENCE,initialMmgState,equilibriumPropellerRps,mmgForces} from './mmg-reference';
import type {MmgBenchmark,MmgForces} from './mmg-reference';

/** A published experimental interval comparison, never a validation pass. */
export function compareExperimentalInterval(calculated:number,mean:number|null,u95:number|null){
  if(!Number.isFinite(calculated)||[mean,u95].some(v=>v!==null&&(!Number.isFinite(v)||v<0)))throw new Error('실험 구간의 유한 값과 음이 아닌 평균/U95가 필요합니다.');
  if(mean===null||u95===null)return {mean,u95,lower:null,upper:null,difference:null,outsideBy:null,position:'unavailable' as const};
  const lower=mean-u95,upper=mean+u95,difference=calculated-mean;
  if(![lower,upper,difference].every(Number.isFinite))throw new Error('실험 구간의 수치 표현 범위 밖입니다.');
  return {mean,u95,lower,upper,difference,outsideBy:Math.max(lower-calculated,calculated-upper,0),position:calculated<lower?'below' as const:calculated>upper?'above' as const:'inside' as const};
}

export function decomposePublishedDifference(calculated:number,paperCalculation:number|null,paperExperiment:number|null){
  if(!Number.isFinite(calculated)||[paperCalculation,paperExperiment].some(x=>x!==null&&!Number.isFinite(x)))throw new Error('비교 값은 유한 값 또는 결측이어야 합니다.');
  const result={implementationToPaper:paperCalculation===null?null:calculated-paperCalculation,paperToExperiment:paperCalculation===null||paperExperiment===null?null:paperCalculation-paperExperiment,total:paperExperiment===null?null:calculated-paperExperiment};
  if(Object.values(result).some(x=>x!==null&&!Number.isFinite(x)))throw new Error('차이의 수치 표현 범위 밖입니다.');
  return result;
}

export type MmgForceSample={timeS:number;hull:readonly number[];propeller:readonly number[];rudder:readonly number[];total:readonly number[]};
export function getExperimentalEvidence(){return structuredClone(evidence);}
export function buildMmgDiagnostics(benchmark:MmgBenchmark){
  const reference=MMG_REFERENCE;
  const conditionAudit={
    sourceFullScaleRudderRateDegS:evidence.conditions.fullScaleRudderRateDegS,
    sourceModelRudderRateDegS:evidence.conditions.fullScaleRudderRateDegS*Math.sqrt(evidence.conditions.scaleRatio),
    currentModelRudderRateDegS:benchmark.controls.steeringRateDegS,
    appliedControlId:benchmark.controls.id,
    appliedModelPropellerRps:benchmark.controls.propellerRps,
    appliedInitialAccelerationMps2:benchmark.controls.initialAccelerationMps2,
    appliedInitialEquilibrium:benchmark.controls.initialStateInEquilibrium,
    appliedSteeringSource:benchmark.controls.steering,
    sourceModelPropellerRps:evidence.conditions.modelPropellerRpm/60,
    currentEquilibriumPropellerRps:equilibriumPropellerRps(),
    // One hypothetical instantaneous force evaluation, not a new simulated trial.
    initialSurgeForceAtSourceRpsPerDensity:mmgForces(initialMmgState(),evidence.conditions.modelPropellerRpm/60,benchmark.scenario.id).total[0],
    initialSurgeForceAtEquilibriumRpsPerDensity:mmgForces(initialMmgState(),equilibriumPropellerRps(),benchmark.scenario.id).total[0],
    conditionsMatched:false as const,automaticParameterReplacement:false as const,
  };
  const zigzags=benchmark.zigzags.map(z=>{
    const old=reference.zigzagReference.find(x=>x.initialRudderDeg===z.initialRudderDeg);
    const published=evidence.zigzags.find(x=>x.initialRudderDeg===z.initialRudderDeg);
    if(!old||!published||z.scenarioId!==benchmark.scenario.id)throw new Error('계산 조건과 공개 비교 조건이 일치하지 않습니다.');
    const forceSamples:MmgForceSample[]=z.samples.map(s=>{
      const f:MmgForces=mmgForces(s,z.propellerRps,z.scenarioId);
      return {timeS:s.timeS,hull:f.hull,propeller:f.propeller,rudder:f.rudder,total:f.total};
    });
    return {initialRudderDeg:z.initialRudderDeg,sourceColumn:published.sourceColumn,
      comparisons:z.overshootDeg.map((value,i)=>({ordinal:i+1,calculatedOsaDeg:value,
        paper2015:decomposePublishedDifference(value,old.calculation[i],old.experiment[i]),
        experimental2011:compareExperimentalInterval(value,published.meanOsaDeg[i],published.u95Deg[i])})),forceSamples};
  });
  return {schemaVersion:'poseidon-mmg-diagnostics/1' as const,scenarioId:benchmark.scenario.id,evidence:getExperimentalEvidence(),conditionAudit,zigzags,
    forceContract:{axes:['surge-forward','sway-starboard','yaw-clockwise'],units:['N/(kg/m³)','N/(kg/m³)','N·m/(kg/m³)'],densityApplied:false,samplingIntervalS:.1,meaning:'Hydrodynamic hull/propeller/rudder contributions, not acceleration or measured force. Inertial coupling is not included in total force.'},
    physicalValidationAccepted:false as const,
    limitations:['Published source-column mapping is provisional; repetition/side conflict retained.','2011 trial identity and conditions are not matched to the 2015 calculation.','Experimental interval membership is descriptive, not a pass or probability of model accuracy.','Difference decomposition is algebraic, not causal attribution.','No coefficient fitting, resistance replacement, reverse or stopping extension.']};
}
export type MmgDiagnostics=ReturnType<typeof buildMmgDiagnostics>;
export type MmgDiagnosticBenchmark=MmgBenchmark&{diagnostics:MmgDiagnostics};
