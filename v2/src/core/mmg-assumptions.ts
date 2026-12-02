import evidence from './mmg-assumptions-data.json';
/** CT uses q*S; MMG R0 uses q*L*d. A change of normalization, not calibration. */
export function resistanceToMmg(ct:number,areaM2:number,lengthM:number,draftM:number):number {
  if(![ct,areaM2,lengthM,draftM].every(v=>Number.isFinite(v)&&v>0))throw new Error('저항 정규화의 양의 유한 값이 필요합니다.');
  const value=ct*areaM2/(lengthM*draftM);if(!Number.isFinite(value)||value<=0)throw new Error('저항 정규화 수치 범위 밖입니다.');return value;
}
export function forwardMidshipFromAftFp(xFromFpOverL:number):number {
  if(!Number.isFinite(xFromFpOverL)||xFromFpOverL<0||xFromFpOverL>1)throw new Error('공개 FP→AP 좌표 범위 밖입니다.');return .5-xFromFpOverL;
}
export function getMmgAssumptionAudit(){
  const r=evidence.resistance.crossScale;
  return {evidence:structuredClone(evidence),efdR0:resistanceToMmg(r.ctEfdReported,r.fullScaleBareWettedAreaM2,r.fullScaleLengthM,r.fullScaleDraftM),cfdR0:resistanceToMmg(r.ctCfd,r.fullScaleBareWettedAreaM2,r.fullScaleLengthM,r.fullScaleDraftM),l7RecomputedR0:null};
}
