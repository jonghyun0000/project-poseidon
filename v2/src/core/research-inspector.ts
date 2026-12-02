import type {HydroEnvironmentStudy} from './hydro-environment-study';

export type ResearchCursor = {timeS:number; caseId:string; speed:1|10|60};
type Case = HydroEnvironmentStudy['cases'][number];
export type ResearchSample = Case['samples'][number];
export function recordedRows(c:Case, caseIndex:number) {
  const rows = c.samples.map((state,index)=>({state,pointer:`cases[${caseIndex}].samples[${index}]`,kind:'sample'}));
  c.transitions.forEach((event,index)=>{
    if(event.state.timeS<=c.end.timeS && !rows.some(r=>r.state.timeS===event.state.timeS))
      rows.push({state:event.state,pointer:`cases[${caseIndex}].transitions[${index}].state`,kind:event.accepted?'incoming-event':'incoming-event-rejected-outgoing'});
  });
  if(!rows.some(r=>r.state.timeS===c.end.timeS)) rows.push({state:c.end,pointer:`cases[${caseIndex}].end`,kind:'last-accepted'});
  return rows.sort((a,b)=>a.state.timeS-b.state.timeS);
}
export function recordedTimes(study:HydroEnvironmentStudy) {
  return [...new Set([study.durationS,...study.cases.flatMap((c,i)=>recordedRows(c,i).map(r=>r.state.timeS))])].sort((a,b)=>a-b);
}
export function inspectAt(study:HydroEnvironmentStudy,timeS:number) {
  if(!Number.isFinite(timeS)||timeS<0||timeS>study.durationS) throw Error('조회시각이 연구시간 범위 밖입니다.');
  return study.cases.map((c,i)=>{
    const rows=recordedRows(c,i),exact=rows.find(r=>r.state.timeS===timeS);
    if(timeS>c.end.timeS) return {id:c.id,label:c.label,status:'past-end' as const,endS:c.end.timeS,row:null,before:null,after:null};
    if(exact) return {id:c.id,label:c.label,status:'recorded' as const,endS:c.end.timeS,row:exact,before:null,after:null};
    return {id:c.id,label:c.label,status:'not-recorded' as const,endS:c.end.timeS,row:null,before:rows.filter(r=>r.state.timeS<timeS).at(-1)?.state.timeS??null,after:rows.find(r=>r.state.timeS>timeS)?.state.timeS??null};
  });
}
export function validateCursor(study:HydroEnvironmentStudy,value:unknown):ResearchCursor {
  const c=value as ResearchCursor;
  if(!c||typeof c!=='object'||Object.keys(c).sort().join()!=='caseId,speed,timeS'||!study.cases.some(x=>x.id===c.caseId)||![1,10,60].includes(c.speed)||!recordedTimes(study).includes(c.timeS)) throw Error('저장된 조회시각·조건·배속이 유효하지 않습니다.');
  return {...c};
}
export function playbackTime(times:number[],startS:number,elapsedMs:number,speed:number,endS:number) {
  const target=Math.min(endS,startS+Math.max(0,elapsedMs)*speed/1000);
  let lo=0,hi=times.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(times[mid]<=target)lo=mid+1;else hi=mid;}
  return {timeS:times[Math.max(0,lo-1)],done:target>=endS};
}
