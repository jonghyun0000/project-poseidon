import evidence from './mmg-experimental-data.json';

export const MMG_CONTROL_PRESETS=Object.freeze({
  reference:Object.freeze({id:'reference' as const,label:'기존 기준 · 타속도/평형회전 유지',steering:'reference',propeller:'equilibrium'}),
  'marin-steering':Object.freeze({id:'marin-steering' as const,label:'타속도만 · 2011의 2.3°/s',steering:'marin2011',propeller:'equilibrium'}),
  'marin-rpm':Object.freeze({id:'marin-rpm' as const,label:'회전수만 · 2011의 620 rpm',steering:'reference',propeller:'marin2011'}),
  'marin-both':Object.freeze({id:'marin-both' as const,label:'두 조건 · 2.3°/s + 620 rpm',steering:'marin2011',propeller:'marin2011'}),
});
export type MmgControlId=keyof typeof MMG_CONTROL_PRESETS;
export function resolveMmgControlId(id:unknown):MmgControlId {
  if(typeof id!=='string'||!Object.hasOwn(MMG_CONTROL_PRESETS,id))throw new Error('지원하지 않는 타속도·회전수 조건입니다.');
  return id as MmgControlId;
}
export function resolveMmgControls(id:unknown,referenceRateDegS:number,equilibriumRps:number){
  if(!Number.isFinite(referenceRateDegS)||referenceRateDegS<=0||!Number.isFinite(equilibriumRps)||equilibriumRps<=0)throw new Error('기준 제어조건이 유효하지 않습니다.');
  const preset=MMG_CONTROL_PRESETS[resolveMmgControlId(id)];
  return Object.freeze({...preset,
    steeringRateDegS:preset.steering==='reference'?referenceRateDegS:evidence.conditions.fullScaleRudderRateDegS*Math.sqrt(evidence.conditions.scaleRatio),
    propellerRps:preset.propeller==='equilibrium'?equilibriumRps:evidence.conditions.modelPropellerRpm/60,
    grade:preset.id==='reference'?'declared-2015-approximation':'cross-publication-condition-study',
    sourceId:preset.id==='reference'?'mmg2015':evidence.source.id,
    source2011Sha256:evidence.source.sha256,
    resistanceRecalibrated:false as const,matched2011Experiment:false as const,
  });
}
