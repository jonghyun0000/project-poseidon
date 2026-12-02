import data from './actuator-response-data.json';
import {hydroCommandTimeline,type HydroPlanInput,type HydroIntegrationProfile} from './hydro-command-plan';
import type{FlowSide}from'./four-quadrant-hydro';
const freeze=(v:unknown):void=>{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}};freeze(data);export const ACTUATOR_SOURCE=data;
export type ActuatorCommand={durationS:number;rpm:number;rudderDeg:number};
export type HydroActuatorInput={initialSpeedKmh:number;densityKgM3:number;initialRpm:number;initialRudderDeg:number;shaftTauS:number;shaftRateRpmS:number;rudderTauS:number;rudderRateDegS:number;yawMomentAt210RpmNm:number;commands:ActuatorCommand[]};
const number=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
/** Exact solution of dx/dt=sat((target-x)/tau,±rate), including the linear/exponential join. */
export function responseSegment(initial:number,target:number,tauS:number,rate:number){
 if(![initial,target].every(Number.isFinite)||!number(tauS,.1,120)||!number(rate,.001,1200))throw Error('유한한 응답 초기/명령·양수 시간상수/변화율을 입력하세요.');
 const error=target-initial,sign=Math.sign(error),magnitude=Math.abs(error),exponentialError=Math.min(magnitude,tauS*rate),linearS=Math.max(0,(magnitude-tauS*rate)/rate);
 const at=(timeS:number)=>{if(!number(timeS,0,600))throw Error('응답 평가시간은0–600초여야 합니다.');return timeS<=linearS?initial+sign*rate*timeS:target-sign*exponentialError*Math.exp(-(timeS-linearS)/tauS);};
 // A zero demand approaches zero asymptotically. Do not manufacture a finite stop event.
 const zeroS=initial*target<0?(Math.abs(initial)<=rate*linearS?Math.abs(initial)/rate:linearS-tauS*Math.log(Math.abs(target)/exponentialError)):null;
 return{initial,target,tauS,rate,linearS,zeroS,at};
}
export function buildActuatorProfile(input:HydroActuatorInput){
 input=structuredClone(input);
 if(!input||!number(input.initialRpm,-600,600)||!number(input.initialRudderDeg,-60,60)||!number(input.shaftTauS,1,120)||!number(input.shaftRateRpmS,.001,1200)||!number(input.rudderTauS,.1,120)||!number(input.rudderRateDegS,.01,120)||!number(input.yawMomentAt210RpmNm,-1e6,1e6))throw Error('초기RPM/타각·시간상수·변화율·명시N0기준값을 계산범위 안으로 입력하세요.');
 const moment=(rpm:number)=>input.yawMomentAt210RpmNm===0||rpm===0?0:input.yawMomentAt210RpmNm*rpm*Math.abs(rpm)/(210*210);
 const plan:HydroPlanInput={initialSpeedKmh:input.initialSpeedKmh,densityKgM3:input.densityKgM3,commands:input.commands?.map(c=>({...c,propellerYawMomentNm:moment(c.rpm)}))};
 const timeline=hydroCommandTimeline(plan);let rpm=input.initialRpm,rudder=input.initialRudderDeg;
 const phases=timeline.map((t,i)=>{const shaft=responseSegment(rpm,t.control.rpm,input.shaftTauS,input.shaftRateRpmS),steering=responseSegment(rudder,t.control.rudderDeg,input.rudderTauS,input.rudderRateDegS),durationS=t.endS-t.startS;const zeroS=shaft.zeroS!==null&&shaft.zeroS<=durationS?t.startS+shaft.zeroS:null;const row={...t,initialRpm:rpm,initialRudderDeg:rudder,shaft,steering,shaftZeroS:zeroS};rpm=zeroS===t.endS?0:shaft.at(durationS);rudder=steering.at(durationS);return row;});
 const durationS=timeline.at(-1)!.endS,boundaries=[...new Set(phases.flatMap(p=>[p.endS,...[p.shaft.linearS,p.steering.linearS].filter(t=>t>0&&t<p.endS-p.startS).map(t=>p.startS+t),...(p.shaftZeroS!==null?[p.shaftZeroS]:[])]))].sort((a,b)=>a-b);
 const actual=(timeS:number,ci:number)=>{const p=phases[ci];if(!p||!number(timeS,p.startS,p.endS))throw Error('명령 응답 구간 밖의 평가시각입니다.');return{rpm:timeS===p.shaftZeroS?0:p.shaft.at(timeS-p.startS),rudderDeg:p.steering.at(timeS-p.startS)};};
 const profile:HydroIntegrationProfile={boundaries,controlAt:(t,ci)=>{const a=actual(t,ci);return{...a,densityKgM3:input.densityKgM3,propellerYawMomentNm:moment(a.rpm)};},shaftSideAt:(t,ci)=>{const a=actual(t,ci),target=phases[ci].control.rpm;return a.rpm===0?(target===0?undefined:target>0?'ahead':'astern'):a.rpm>0?'ahead':'astern';},detailsAt:(t,ci)=>({demand:{rpm:phases[ci].control.rpm,rudderDeg:phases[ci].control.rudderDeg},actualShaftZero:actual(t,ci).rpm===0})};
 const serializedPhases=phases.map(({shaft,steering,...p})=>({...p,shaftLinearEndS:p.startS+shaft.linearS,steeringLinearEndS:p.startS+steering.linearS}));
 return{plan,profile,phases:serializedPhases,durationS,shaftZeroEvents:serializedPhases.filter(p=>p.shaftZeroS!==null).map(p=>({timeS:p.shaftZeroS!,commandIndex:p.index,from:(p.initialRpm>0?'ahead':'astern')as FlowSide,to:(p.control.rpm>0?'ahead':'astern')as FlowSide}))};
}
