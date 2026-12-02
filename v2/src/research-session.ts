import {hydroEnvironmentStudy,type HydroEnvironmentStudy} from './core/hydro-environment-study';
import {hydroActuatorStudy} from './core/hydro-actuator-study';
import {validateCursor,type ResearchCursor} from './core/research-inspector';

// Full transitive calculation closure, plus the locked numerical toolchain.
export const RESEARCH_KERNEL = [
  'package-lock.json','package.json','tsconfig.json',
  ...['actuator-response-data.json','actuator-response.ts','environment-loads-data.json','environment-loads.ts','four-quadrant-hydro-data.json','four-quadrant-hydro.ts','hydro-actuator-study.ts','hydro-command-plan.ts','hydro-environment-study.ts','planar-inertia-data.json','planar-motion.ts'].map(p=>'src/core/'+p),
].sort();
export type ResearchBuild={sourceTreeSha256:string;files:{path:string;sha256:string;bytes?:number}[]};
export const MAX_RESEARCH_BYTES=20*1024*1024;
const hashPattern=/^[a-f0-9]{64}$/;
const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v)||Object.getPrototypeOf(v)!==Object.prototype)throw Error('JSON 객체가 필요합니다.');return v as Record<string,unknown>;};
function keys(v:unknown,expected:string[]) {const o=object(v);if(Object.keys(o).sort().join()!==[...expected].sort().join())throw Error('파일 필드 구성이 지원 형식과 다릅니다.');return o;}
export function canonical(value:unknown):string {
  let count=0;
  function visit(v:unknown,depth:number):string {
    if(++count>1e6||depth>96)throw Error('JSON 구조 제한을 초과했습니다.');
    if(v===null||typeof v==='boolean'||typeof v==='string')return JSON.stringify(v);
    if(typeof v==='number'){if(!Number.isFinite(v))throw Error('유한한 숫자만 허용합니다.');return JSON.stringify(v);}
    if(Array.isArray(v))return '['+v.map(x=>visit(x,depth+1)).join(',')+']';
    return '{'+Object.keys(object(v)).sort().map(k=>JSON.stringify(k)+':'+visit(object(v)[k],depth+1)).join(',')+'}';
  }
  return visit(value,0);
}
export async function sha256(text:string|Uint8Array) {
  const bytes=typeof text==='string'?new TextEncoder().encode(text):text;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes as BufferSource)),n=>n.toString(16).padStart(2,'0')).join('');
}
export function kernelFrom(build:ResearchBuild) {
  if(!build||!hashPattern.test(build.sourceTreeSha256)||!Array.isArray(build.files))throw Error('코드 판본을 확인할 수 없습니다.');
  return RESEARCH_KERNEL.map(path=>{
    const records=build.files.filter(f=>f.path===path);
    if(records.length!==1||!hashPattern.test(records[0].sha256))throw Error('계산 의존파일 판본이 누락되거나 중복되었습니다: '+path);
    return {path,sha256:records[0].sha256};
  });
}
function validateInput(value:unknown) {
  const input=keys(value,['base','environment']);
  const base=keys(input.base,['initialSpeedKmh','densityKgM3','initialRpm','initialRudderDeg','shaftTauS','shaftRateRpmS','rudderTauS','rudderRateDegS','yawMomentAt210RpmNm','commands']);
  const env=keys(input.environment,['windSpeedMps','windFromDeg','currentSpeedMps','currentTowardsDeg','airDensityKgM3','frontalAreaM2','lateralAreaM2','dragCdX','dragCdY','pressureCenterXM']);
  for(const [key,n] of Object.entries(base))if(key!=='commands'&&(typeof n!=='number'||!Number.isFinite(n)))throw Error('기준 입력에 유한한 숫자가 필요합니다.');
  for(const n of Object.values(env))if(typeof n!=='number'||!Number.isFinite(n))throw Error('환경 입력에 유한한 숫자가 필요합니다.');
  if(!Array.isArray(base.commands)||base.commands.length<1||base.commands.length>12)throw Error('명령 수는1-12개입니다.');
  for(const c of base.commands)for(const n of Object.values(keys(c,['durationS','rpm','rudderDeg'])))if(typeof n!=='number'||!Number.isFinite(n))throw Error('명령에 유한한 숫자가 필요합니다.');
  return value as HydroEnvironmentStudy['inputs'];
}
export type ResearchPayload={study:HydroEnvironmentStudy;kernel:ReturnType<typeof kernelFrom>;producerSource:string;createdAt:string;cursor:ResearchCursor};
export type ResearchArchive={schemaVersion:'poseidon-research-session/1';payload:ResearchPayload;sha256:string};
export async function makeResearchArchive(study:HydroEnvironmentStudy,build:ResearchBuild,cursor:ResearchCursor):Promise<ResearchArchive> {
  const payload={study:structuredClone(study),kernel:kernelFrom(build),producerSource:build.sourceTreeSha256,createdAt:new Date().toISOString(),cursor:validateCursor(study,cursor)};
  return {schemaVersion:'poseidon-research-session/1',payload,sha256:await sha256(canonical(payload))};
}
export async function restoreResearch(text:string,current:ResearchBuild) {
  if(new TextEncoder().encode(text).length>MAX_RESEARCH_BYTES)throw Error('연구 파일은20MiB 이하여야 합니다.');
  const parsed=object(JSON.parse(text));canonical(parsed);
  let provided:HydroEnvironmentStudy,producerSource:string,cursor:ResearchCursor,storedKernel:unknown,format:string;
  if(parsed.schemaVersion==='poseidon-research-session/1'){
    keys(parsed,['schemaVersion','payload','sha256']);const payload=keys(parsed.payload,['study','kernel','producerSource','createdAt','cursor']);
    if(typeof parsed.sha256!=='string'||!hashPattern.test(parsed.sha256)||await sha256(canonical(payload))!==parsed.sha256)throw Error('연구 파일 내용 SHA가 일치하지 않습니다.');
    if(typeof payload.createdAt!=='string'||!Number.isFinite(Date.parse(payload.createdAt)))throw Error('생성시각이 유효하지 않습니다.');
    provided=payload.study as HydroEnvironmentStudy;producerSource=payload.producerSource as string;storedKernel=payload.kernel;cursor=payload.cursor as ResearchCursor;format='session/1';
  }else if(parsed.schemaVersion==='poseidon-hydro-environment-study/1'){
    const {provenance,...study}=parsed;const build=object(provenance).build as ResearchBuild;
    storedKernel=kernelFrom(build);producerSource=build.sourceTreeSha256;provided=study as HydroEnvironmentStudy;cursor={timeS:0,caseId:'water-only',speed:1};format='stage28/1';
  }else throw Error('지원하는 연구 결과 파일이 아닙니다.');
  if(typeof producerSource!=='string'||!hashPattern.test(producerSource)||canonical(storedKernel)!==canonical(kernelFrom(current)))throw Error('계산 판본이 다릅니다. 원래 판본에서 열어야 합니다.');
  const input=validateInput(object(provided).inputs),recomputed=hydroEnvironmentStudy(input);
  if(canonical(recomputed)!==canonical(provided))throw Error('재실행한 전체 결과와 파일이 정확히 일치하지 않습니다. 표본·출처·한계를 확인하세요.');
  cursor=validateCursor(recomputed,cursor);
  const basis=hydroActuatorStudy(input.base);
  return {study:recomputed,basis,cursor,receipt:{format,producerSource,validatorSource:current.sourceTreeSha256,kernel:kernelFrom(current),fullResultExact:true,integrityIsNotAuthenticity:true,checkedAt:new Date().toISOString()}};
}
export type ResearchReceipt=Awaited<ReturnType<typeof restoreResearch>>['receipt'];
