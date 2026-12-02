import {resolveMmgControls} from './mmg-controls';
import type {MmgControlId} from './mmg-controls';
/** Adapted equations/data: Yasukawa & Yoshimura (2015), doi:10.1007/s00773-014-0293-y,
 * CC BY 4.0 https://creativecommons.org/licenses/by/4.0/. New TS implementation.
 * Isolated L7 reference experiment; constant L3 R0 is an explicit approximation.
 * Never a coefficient provider for the product's 12 demonstration vessels. */
export const MMG_REFERENCE = Object.freeze({
  id:'kvlcc2-l7-constant-resistance/1', lengthM:7, beamM:1.27, draftM:.46,
  displacementM3:3.27, centerOfGravityM:.25, propellerDiameterM:.216,
  rudderSpanM:.345, rudderAreaM2:.0539,
  initialSpeedMps:15.5*(1852/3600)/Math.sqrt(320/7),
  steeringRateDegS:1.76*Math.sqrt(320/7), resistanceCoefficient:.022,
  propellerPositionOverL:-.5, wakeFraction:.40, gyrationRadiusM:.25*7,
  sourceUrl:'https://doi.org/10.1007/s00773-014-0293-y',
  licenceUrl:'https://creativecommons.org/licenses/by/4.0/',
  zigzagReference:[{initialRudderDeg:10,calculation:[5.2,15.8],experiment:[8.2,21.9]},
    {initialRudderDeg:-10,calculation:[7.6,10.2],experiment:[9.5,15.0]},
    {initialRudderDeg:20,calculation:[10.9,null],experiment:[13.7,null]},
    {initialRudderDeg:-20,calculation:[14.5,null],experiment:[15.1,null]}] as const,
  reference:[{rudderDeg:35,calculation:{advanceL:3.31,tacticalL:3.36},experiment:{advanceL:3.25,tacticalL:3.34}},
    {rudderDeg:-35,calculation:{advanceL:3.26,tacticalL:3.26},experiment:{advanceL:3.11,tacticalL:3.08}}] as const,
});
// Freeze nested published comparators as well as the top-level contract.
function freezeNested(v:unknown):void{if(v&&typeof v==='object'){Object.freeze(v);for(const child of Object.values(v))freezeNested(child);}}
freezeNested(MMG_REFERENCE);
export type MmgScenarioId='baseline'|'ou-position'|'chalmers-position';
export const MMG_SCENARIOS=Object.freeze({
  baseline:Object.freeze({id:'baseline' as const,label:'기존 기준 · xP/L −0.5',propellerPositionOverL:-.5,grade:'declared-assumption'}),
  'ou-position':Object.freeze({id:'ou-position' as const,label:'OU 위치 감도 · xP/L −0.48',propellerPositionOverL:-.48,grade:'cross-scale-position-sensitivity'}),
  'chalmers-position':Object.freeze({id:'chalmers-position' as const,label:'Chalmers 위치 감도 · xP/L −0.4825',propellerPositionOverL:-.4825,grade:'cross-condition-position-sensitivity'}),
});
export function resolveMmgScenario(id:unknown){if(typeof id!=='string'||!Object.hasOwn(MMG_SCENARIOS,id))throw new Error('지원하지 않는 공개 비교 조건입니다.');return MMG_SCENARIOS[id as MmgScenarioId];}
export type MmgState = Readonly<{timeS:number;forwardM:number;starboardM:number;headingRad:number;uMps:number;vMidshipMps:number;yawRadS:number;rudderRad:number}>;
export type MmgForces = Readonly<{hull:readonly number[];propeller:readonly number[];rudder:readonly number[];total:readonly number[];normalNPerDensity:number;wakeFraction:number;rudderInflowMps:readonly number[]}>;
export type MmgTurn = {rudderDeg:35|-35;stepS:number;propellerRps:number;samples:MmgState[];advanceL:number;tacticalL:number;at90:MmgState;at180:MmgState;comparison:{calculation:{advanceErrorPct:number;tacticalErrorPct:number};experiment:{advanceErrorPct:number;tacticalErrorPct:number}}};
export type MmgZigzag={initialRudderDeg:10|-10|20|-20;stepS:number;scenarioId:MmgScenarioId;propellerRps:number;samples:(MmgState&{commandRudderDeg:number})[];events:{kind:'execute'|'peak';ordinal:number;state:MmgState;commandBeforeDeg:number;commandAfterDeg:number}[];overshootDeg:readonly [number,number];comparison:{calculation:readonly (number|null)[];experiment:readonly (number|null)[]}};
export type MmgBenchmark = {schemaVersion:'poseidon-mmg-benchmark/3';controls:ReturnType<typeof getMmgControls>;scenario:ReturnType<typeof resolveMmgScenario>;zigzags:MmgZigzag[];modelId:string;computedAt:string;stepS:number;durationS:number;reference:typeof MMG_REFERENCE;turns:MmgTurn[];capabilities:{zigzag:true;realVesselValidated:false;stopping:false;reverse:false;environmentalForces:false};limitations:string[]};
const p=MMG_REFERENCE,rad=Math.PI/180;
const mx=.022*.5*p.lengthM**2*p.draftM,my=.223*.5*p.lengthM**2*p.draftM,jz=.011*.5*p.lengthM**4*p.draftM;
// Density divides out of Eq4. Forces are N/rho, moments Nm/rho, not dimensional N.
const m=p.displacementM3,A=m+my,B=p.centerOfGravityM*m,C=m*p.gyrationRadiusM**2+B*p.centerOfGravityM+jz,det=A*C-B*B;
const kt=(J:number)=>.2931-.2753*J-.1385*J*J;
function validateState(s:MmgState,n:number){
  if(!Object.values(s).every(Number.isFinite)||!Number.isFinite(n)||n<=0||n>30||s.timeS<0||s.uMps<=0||Math.abs(s.rudderRad)>35*rad+1e-12||Math.abs(s.vMidshipMps)>s.uMps)throw new Error('공개 전진·작은 횡속도 모델의 입력 범위 밖입니다.');
}
export function mmgForces(s:MmgState,n:number,scenarioId:MmgScenarioId='baseline'):MmgForces {
  validateState(s,n);const scenario=resolveMmgScenario(scenarioId);
  const {uMps:u,vMidshipMps:v,yawRadS:r,rudderRad:d}=s,U=Math.hypot(u,v),vp=v/U,rp=r*p.lengthM/U,beta=Math.atan2(-v,u),bp=beta-scenario.propellerPositionOverL*rp;
  const wake=1-(1-p.wakeFraction)*(1+(1-Math.exp(-2*Math.abs(bp)))*((bp>0?1.6:1.1)-1));
  const J=u*(1-wake)/(n*p.propellerDiameterM),KT=kt(J);
  if(KT<0)throw new Error('공개 전진 프로펠러의 양의 추력 범위 밖입니다.');
  const q=.5*p.lengthM*p.draftM*U*U;
  const hull=[q*(-p.resistanceCoefficient-.040*vp**2+.002*vp*rp+.011*rp**2+.771*vp**4),
    q*(-.315*vp+.083*rp-1.607*vp**3+.379*vp**2*rp-.391*vp*rp**2+.008*rp**3),
    q*p.lengthM*(-.137*vp-.049*rp-.030*vp**3-.294*vp**2*rp+.055*vp*rp**2-.013*rp**3)];
  const propeller=[(1-.220)*n*n*p.propellerDiameterM**4*KT,0,0];
  const br=beta+.710*rp,vR=U*(br<0?.395:.640)*br,eta=p.propellerDiameterM/p.rudderSpanM;
  const uR=1.09*u*(1-wake)*Math.sqrt(eta*(1+.50*(Math.sqrt(1+8*KT/(Math.PI*J*J))-1))**2+1-eta);
  const FN=.5*p.rudderAreaM2*(uR*uR+vR*vR)*2.747*Math.sin(d-Math.atan2(vR,uR));
  const rudder=[-(1-.387)*FN*Math.sin(d),-(1+.312)*FN*Math.cos(d),-(-.5*p.lengthM+.312*(-.464*p.lengthM))*FN*Math.cos(d)];
  const total=hull.map((v,i)=>v+propeller[i]+rudder[i]);
  if(![...hull,...propeller,...rudder,...total,FN,wake,uR,vR].every(Number.isFinite))throw new Error('수치 표현 범위 밖의 조종성 입력입니다.');
  return {hull,propeller,rudder,total,normalNPerDensity:FN,wakeFraction:wake,rudderInflowMps:[uR,vR]};
}
export function equilibriumPropellerRps():number {
  const u=p.initialSpeedMps,required=.5*p.lengthM*p.draftM*u*u*p.resistanceCoefficient;
  const thrust=(n:number)=>(1-.220)*n*n*p.propellerDiameterM**4*kt(u*(1-p.wakeFraction)/(n*p.propellerDiameterM));
  let lo=.01,hi=30;for(let i=0;i<80;i++){const mid=(lo+hi)/2;if(thrust(mid)<required)lo=mid;else hi=mid;}return (lo+hi)/2;
}
export function getMmgControls(id:MmgControlId='reference'){
  const controls=resolveMmgControls(id,p.steeringRateDegS,equilibriumPropellerRps());
  const initialAccelerationMps2=mmgForces(initialMmgState(),controls.propellerRps).total[0]/(m+mx);
  return Object.freeze({...controls,initialAccelerationMps2,initialStateInEquilibrium:Math.abs(initialAccelerationMps2)<=1e-12});
}
export function initialMmgState():MmgState{return {timeS:0,forwardM:0,starboardM:0,headingRad:0,uMps:p.initialSpeedMps,vMidshipMps:0,yawRadS:0,rudderRad:0};}
function derivative(s:MmgState,n:number,scenarioId:MmgScenarioId):number[]{
  const [X,Y,N]=mmgForces(s,n,scenarioId).total,u=s.uMps,v=s.vMidshipMps,r=s.yawRadS;
  const fy=Y-(m+mx)*u*r,fn=N-B*u*r;
  return [u*Math.cos(s.headingRad)-v*Math.sin(s.headingRad),u*Math.sin(s.headingRad)+v*Math.cos(s.headingRad),r,
    (X+(m+my)*v*r+B*r*r)/(m+mx),(C*fy-B*fn)/det,(A*fn-B*fy)/det];
}
const fields=['forwardM','starboardM','headingRad','uMps','vMidshipMps','yawRadS'] as const;
/** RK4 with exact piecewise-linear actuator; split at target arrival. */
export function stepMmg(s:MmgState,targetDeg:number,stepS:number,n=equilibriumPropellerRps(),scenarioId:MmgScenarioId='baseline',steeringRateDegS=p.steeringRateDegS):MmgState {
  validateState(s,n);resolveMmgScenario(scenarioId);
  if(!Number.isFinite(steeringRateDegS)||steeringRateDegS<=0||steeringRateDegS>30)throw new Error('타속도는 (0, 30] °/s 범위여야 합니다.');
  if(!Number.isFinite(targetDeg)||Math.abs(targetDeg)>35||!Number.isFinite(stepS)||stepS<=0||stepS>.05)throw new Error('타각 ±35° / 시간 간격 (0, 0.05] s만 지원합니다.');
  const target=targetDeg*rad,delta=target-s.rudderRad,rate=steeringRateDegS*rad,reach=Math.abs(delta)/rate;
  if(reach>1e-12&&reach<stepS-1e-12){const at=stepMmg(s,targetDeg,reach,n,scenarioId,steeringRateDegS);return stepMmg({...at,rudderRad:target},targetDeg,stepS-reach,n,scenarioId,steeringRateDegS);}
  const rudderAt=(t:number)=>s.rudderRad+Math.sign(delta)*Math.min(Math.abs(delta),rate*t);
  const shifted=(k:number[],t:number):MmgState=>({...s,timeS:s.timeS+t,rudderRad:rudderAt(t),...Object.fromEntries(fields.map((f,i)=>[f,s[f]+k[i]*t]))});
  const k1=derivative(s,n,scenarioId),k2=derivative(shifted(k1,stepS/2),n,scenarioId),k3=derivative(shifted(k2,stepS/2),n,scenarioId),k4=derivative(shifted(k3,stepS),n,scenarioId);
  const next={...s,timeS:s.timeS+stepS,rudderRad:rudderAt(stepS),...Object.fromEntries(fields.map((f,i)=>[f,s[f]+stepS*(k1[i]+2*k2[i]+2*k3[i]+k4[i])/6]))};
  validateState(next,n);return Object.freeze(next);
}
export function interpolateMmg(a:MmgState,b:MmgState,f:number):MmgState {
  if(!Number.isFinite(f)||f<0||f>1)throw new Error('사건 보간 비율 범위 밖입니다.');
  return Object.fromEntries(Object.keys(a).map(k=>[k,a[k as keyof MmgState]+f*(b[k as keyof MmgState]-a[k as keyof MmgState])])) as MmgState;
}
export function runMmgTurn(rudderDeg:35|-35,stepS=.02,durationS=160,scenarioId:MmgScenarioId='baseline',controlId:MmgControlId='reference'):MmgTurn {
  if(rudderDeg!==35&&rudderDeg!==-35)throw new Error('공개 비교는 ±35°만 지원합니다.');
  if(![.02,.01].includes(stepS)||durationS!==160)throw new Error('고정된 비교 조건만 지원합니다.');
  resolveMmgScenario(scenarioId);
  const controls=getMmgControls(controlId),n=controls.propellerRps,sign=Math.sign(rudderDeg);let s=initialMmgState(),at90:MmgState|null=null,at180:MmgState|null=null;
  const samples:MmgState[]=[s],sampleEvery=Math.round(.1/stepS),ticks=Math.round(durationS/stepS);
  for(let i=1;i<=ticks;i++){
    const prev=s;s=stepMmg(s,rudderDeg,stepS,n,scenarioId,controls.steeringRateDegS);
    const crossing=(angle:number)=>interpolateMmg(prev,s,(sign*angle-prev.headingRad)/(s.headingRad-prev.headingRad));
    if(!at90&&prev.headingRad*sign<Math.PI/2&&s.headingRad*sign>=Math.PI/2)at90=crossing(Math.PI/2);
    if(!at180&&prev.headingRad*sign<Math.PI&&s.headingRad*sign>=Math.PI)at180=crossing(Math.PI);
    if(i%sampleEvery===0)samples.push(s);
  }
  if(!at90||!at180)throw new Error('고정 시간 안에 선회 비교 사건을 완료하지 못했습니다.');
  const advanceL=at90.forwardM/p.lengthM,tacticalL=Math.abs(at180.starboardM)/p.lengthM,ref=p.reference.find(r=>r.rudderDeg===rudderDeg)!;
  const error=(r:{advanceL:number;tacticalL:number})=>({advanceErrorPct:100*(advanceL/r.advanceL-1),tacticalErrorPct:100*(tacticalL/r.tacticalL-1)});
  return {rudderDeg,stepS,propellerRps:n,samples,advanceL,tacticalL,at90,at180,comparison:{calculation:error(ref.calculation),experiment:error(ref.experiment)}};
}
export function runMmgBenchmark(stepS=.02,scenarioId:MmgScenarioId='baseline',controlId:MmgControlId='reference'):MmgBenchmark {
  return {schemaVersion:'poseidon-mmg-benchmark/3',controls:getMmgControls(controlId),scenario:resolveMmgScenario(scenarioId),zigzags:([10,-10,20,-20] as const).map(d=>runMmgZigzag(d,stepS,160,scenarioId,controlId)),modelId:p.id,computedAt:new Date().toISOString(),stepS,durationS:160,reference:p,turns:[runMmgTurn(35,stepS,160,scenarioId,controlId),runMmgTurn(-35,stepS,160,scenarioId,controlId)],capabilities:{zigzag:true,realVesselValidated:false,stopping:false,reverse:false,environmentalForces:false},limitations:[
    'L7 7 m reference only; not the 12 product vessels or a full-scale tanker.',
    'Constant R0=0.022 from L3 captive Table2; L7 Schoenherr/3D resistance extrapolation not reproduced.',
    'Baseline xP/L=-0.5 is an assumption; OU -0.48 and Chalmers -0.4825 are cross-condition sensitivity values, not measured 2015 L7 propeller positions.',
    'Explicit control preset: baseline uses initial equilibrium RPM; 2011 RPM scenarios use 620 rpm without resistance recalibration and start out of equilibrium.',
    '2011 rudder-rate/RPM substitutions are conditional studies with unchanged 2015 approximate forces; not reproductions of matched experimental trials.',
    'Deep still water, no wind/current/waves/roll/shallow-water/astern/stopping model.',
    'Tables4/5 rounded paper calculation and free-running experiment are separate comparators; physical acceptance not established.',
    'Local midship forward/starboard coordinates in metres; clockwise unwrapped heading in radians; no geographic port registration.']};
}

/** Locate a control/peak event by reintegration, rather than switching on a later tick. */
function locateEvent(s:MmgState,command:number,dt:number,n:number,scenario:MmgScenarioId,field:'headingRad'|'yawRadS',target:number,steeringRateDegS:number):MmgState {
  let lo=0,hi=dt;const increasing=stepMmg(s,command,dt,n,scenario,steeringRateDegS)[field]>s[field];
  for(let i=0;i<38;i++){const mid=(lo+hi)/2,value=stepMmg(s,command,mid,n,scenario,steeringRateDegS)[field];if((value<target)===increasing)lo=mid;else hi=mid;}
  return Object.freeze({...stepMmg(s,command,(lo+hi)/2,n,scenario,steeringRateDegS),[field]:target});
}
export function runMmgZigzag(initialRudderDeg:10|-10|20|-20,stepS=.02,durationS=160,scenarioId:MmgScenarioId='baseline',controlId:MmgControlId='reference'):MmgZigzag {
  if(![10,-10,20,-20].includes(initialRudderDeg)||![.02,.01].includes(stepS)||durationS!==160)throw new Error('공개 지그재그의 고정 비교 조건만 지원합니다.');
  resolveMmgScenario(scenarioId);
  const controls=getMmgControls(controlId),amplitude=Math.abs(initialRudderDeg),n=controls.propellerRps;let s=initialMmgState(),command:number=initialRudderDeg;
  const samples:MmgZigzag['samples']=[Object.freeze({...s,commandRudderDeg:command})],events:MmgZigzag['events']=[],overshoot:number[]=[];
  let executions=0,peaks=0,lastExecuted:number=initialRudderDeg;
  const ticks=Math.round(durationS/stepS),sampleEvery=Math.round(.1/stepS);
  for(let tick=1;tick<=ticks;tick++){
    const endTime=tick*stepS;let splits=0;
    while(endTime-s.timeS>1e-10){
      if(++splits>8)throw new Error('지그재그 사건 수치 경합을 완료하지 못했습니다.');
      const dt=endTime-s.timeS,next=stepMmg(s,command,dt,n,scenarioId,controls.steeringRateDegS),sign=Math.sign(command),peakSign=Math.sign(lastExecuted);
      const candidates:{kind:'execute'|'peak';state:MmgState}[]=[];
      if(sign*s.headingRad<amplitude*rad&&sign*next.headingRad>=amplitude*rad)candidates.push({kind:'execute',state:locateEvent(s,command,dt,n,scenarioId,'headingRad',sign*amplitude*rad,controls.steeringRateDegS)});
      if(executions>peaks&&peakSign*s.yawRadS>0&&peakSign*next.yawRadS<=0)candidates.push({kind:'peak',state:locateEvent(s,command,dt,n,scenarioId,'yawRadS',0,controls.steeringRateDegS)});
      candidates.sort((a,b)=>a.state.timeS-b.state.timeS);
      if(!candidates.length){s=next;break;}
      const event=candidates[0];s=event.state;
      if(event.kind==='execute'){
        executions++;lastExecuted=command;
        events.push({kind:'execute',ordinal:executions,state:s,commandBeforeDeg:command,commandAfterDeg:-command});command=-command;
      }else{
        peaks++;overshoot.push(peakSign*s.headingRad/rad-amplitude);
        events.push({kind:'peak',ordinal:peaks,state:s,commandBeforeDeg:command,commandAfterDeg:command});
      }
    }
    if(tick%sampleEvery===0)samples.push(Object.freeze({...s,commandRudderDeg:command}));
  }
  if(overshoot.length<2||overshoot.some(x=>!Number.isFinite(x)||x<0))throw new Error('고정 시간 안에 지그재그 오버슈트를 완료하지 못했습니다.');
  const ref=p.zigzagReference.find(r=>r.initialRudderDeg===initialRudderDeg)!;
  const difference=(r:readonly (number|null)[])=>r.map((v,i)=>v===null?null:overshoot[i]-v);
  return {initialRudderDeg,stepS,scenarioId,propellerRps:n,samples,events,overshootDeg:[overshoot[0],overshoot[1]],comparison:{calculation:difference(ref.calculation),experiment:difference(ref.experiment)}};
}
