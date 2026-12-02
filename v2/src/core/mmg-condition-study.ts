import {MMG_CONTROL_PRESETS} from './mmg-controls';
import type {MmgControlId} from './mmg-controls';
import {runMmgBenchmark,resolveMmgScenario} from './mmg-reference';
import type {MmgScenarioId} from './mmg-reference';
import {buildMmgDiagnostics} from './mmg-diagnostics';
import type {MmgDiagnosticBenchmark} from './mmg-diagnostics';

export function buildConditionComparison(benchmarks:readonly MmgDiagnosticBenchmark[]){
  const ids=Object.keys(MMG_CONTROL_PRESETS) as MmgControlId[];
  if(benchmarks.length!==4||ids.some(id=>benchmarks.filter(b=>b.controls.id===id).length!==1)||benchmarks.some(b=>b.scenario.id!==benchmarks[0].scenario.id))throw new Error('동일 위치의 네 제어조건 결과가 필요합니다.');
  const trials=ids.map(id=>{
    const b=benchmarks.find(b=>b.controls.id===id)!;
    return {controls:b.controls,turns:b.turns.map(t=>({rudderDeg:t.rudderDeg,advanceL:t.advanceL,tacticalL:t.tacticalL})),zigzags:b.zigzags.map(z=>({initialRudderDeg:z.initialRudderDeg,overshootDeg:z.overshootDeg,endSpeedMps:Math.hypot(z.samples.at(-1)!.uMps,z.samples.at(-1)!.vMidshipMps),minSpeedMps:Math.min(...z.samples.map(s=>Math.hypot(s.uMps,s.vMidshipMps)))}))};
  });
  const effects=([10,-10,20,-20] as const).flatMap(initialRudderDeg=>[0,1].map(i=>{
    const values=trials.map(t=>t.zigzags.find(z=>z.initialRudderDeg===initialRudderDeg)!.overshootDeg[i]);
    const [base,steering,rpm,both]=values;
    return {initialRudderDeg,ordinal:i+1,referenceOsaDeg:base,steeringDeltaDeg:steering-base,rpmDeltaDeg:rpm-base,bothDeltaDeg:both-base,interactionDeg:both-steering-rpm+base};
  }));
  return {schemaVersion:'poseidon-mmg-control-comparison/1' as const,scenarioId:benchmarks[0].scenario.id,trials,effects,
    interpretation:'Within the unchanged approximate model: bothDelta = steeringDelta + rpmDelta + interaction. Not a causal attribution of experiment discrepancy.',physicalValidationAccepted:false as const};
}
export function runMmgConditionStudy(stepS=.02,scenarioId:MmgScenarioId='baseline'){
  const scenario=resolveMmgScenario(scenarioId);
  const benchmarks=(Object.keys(MMG_CONTROL_PRESETS) as MmgControlId[]).map(id=>{
    const b=runMmgBenchmark(stepS,scenarioId,id);return {...b,diagnostics:buildMmgDiagnostics(b)};
  });
  return {schemaVersion:'poseidon-mmg-condition-study/1' as const,scenario,computedAt:new Date().toISOString(),benchmarks,comparison:buildConditionComparison(benchmarks)};
}
export type MmgConditionStudy=ReturnType<typeof runMmgConditionStudy>;
export type MmgConditionComparison=ReturnType<typeof buildConditionComparison>;
