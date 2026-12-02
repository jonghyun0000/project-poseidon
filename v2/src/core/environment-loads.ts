import source from './environment-loads-data.json';import type{PlanarState,Wrench,PlanarMass}from'./planar-motion';
const freeze=(v:unknown):void=>{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}};freeze(source);export const ENVIRONMENT_LOADS_SOURCE=source;
export type EnvironmentInput={windSpeedMps:number;windFromDeg:number;currentSpeedMps:number;currentTowardsDeg:number;airDensityKgM3:number;frontalAreaM2:number;lateralAreaM2:number;dragCdX:number;dragCdY:number;pressureCenterXM:number};
const range=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const clean=(v:number)=>v===0?0:v;
export function towardsVector(speedMps:number,towardsDeg:number){if(!range(speedMps,0,60)||!range(towardsDeg,0,360))throw Error('유한 속력0–60m/s와북0/동90방위0–360°를입력하세요.');const a=towardsDeg%360;if(a===0)return{northMps:speedMps,eastMps:0};if(a===90)return{northMps:0,eastMps:speedMps};if(a===180)return{northMps:clean(-speedMps),eastMps:0};if(a===270)return{northMps:0,eastMps:clean(-speedMps)};return{northMps:clean(speedMps*Math.cos(a*Math.PI/180)),eastMps:clean(speedMps*Math.sin(a*Math.PI/180))};}
export function validateEnvironment(input:EnvironmentInput){if(!input||!range(input.windSpeedMps,0,60)||!range(input.windFromDeg,0,360)||!range(input.currentSpeedMps,0,5)||!range(input.currentTowardsDeg,0,360)||!range(input.airDensityKgM3,.8,1.5)||!range(input.frontalAreaM2,0,5000)||!range(input.lateralAreaM2,0,50000)||!range(input.dragCdX,0,5)||!range(input.dragCdY,0,5)||!range(input.pressureCenterXM,-52.5,52.5))throw Error('바람·해류·방위·공기밀도·투영면적/Cd·CP의모든수동시나리오값을계산범위안으로명시하세요.');return structuredClone(input);}
export function makeEnvironmentLoads(input:EnvironmentInput,windEnabled:boolean,currentEnabled:boolean){
 const checked=validateEnvironment(input);if(typeof windEnabled!=='boolean'||typeof currentEnabled!=='boolean')throw Error('명시적인바람·해류적용선택이필요합니다.');
 const windNe=towardsVector(checked.windSpeedMps,(checked.windFromDeg+180)%360),currentNe=currentEnabled?towardsVector(checked.currentSpeedMps,checked.currentTowardsDeg):{northMps:0,eastMps:0};
 return(s:PlanarState)=>{
  if(!s||![s.northM,s.eastM,s.psiRad,s.uMps,s.vMps,s.rRadS,s.workJ].every(Number.isFinite))throw Error('유한한상대운동상태를입력하세요.');
  const co=Math.cos(s.psiRad),si=Math.sin(s.psiRad),cu=co*currentNe.northMps+si*currentNe.eastMps,cv=-si*currentNe.northMps+co*currentNe.eastMps,gu=s.uMps+cu,gv=s.vMps+cv,x=checked.pressureCenterXM;
  const airU=co*windNe.northMps+si*windNe.eastMps-gu,airV=-si*windNe.northMps+co*windNe.eastMps-gv-x*s.rRadS;
  const wind:Wrench=windEnabled?{xN:clean(.5*checked.airDensityKgM3*checked.frontalAreaM2*checked.dragCdX*airU*Math.abs(airU)),yN:clean(.5*checked.airDensityKgM3*checked.lateralAreaM2*checked.dragCdY*airV*Math.abs(airV)),originMomentNm:0}:{xN:0,yN:0,originMomentNm:0};wind.originMomentNm=clean(x*wind.yN);
  const northMps=co*s.uMps-si*s.vMps+currentNe.northMps,eastMps=si*s.uMps+co*s.vMps+currentNe.eastMps,sog=Math.hypot(northMps,eastMps);
  return{wind,driftNorthMps:currentNe.northMps,driftEastMps:currentNe.eastMps,windEnabled,currentEnabled,trueWindNe:{...windNe},currentNe:{...currentNe},bodyCurrent:{uMps:clean(cu),vMps:clean(cv)},relativeAirAtCp:{uMps:clean(airU),vMps:clean(airV)},ground:{uMps:clean(gu),vMps:clean(gv),northMps:clean(northMps),eastMps:clean(eastMps),originSpeedMps:sog,courseTowardsDeg:sog===0?null:(Math.atan2(eastMps,northMps)*180/Math.PI+360)%360},windPowerRelativeW:clean(wind.xN*s.uMps+wind.yN*s.vMps+wind.originMomentNm*s.rRadS),windPowerGroundW:clean(wind.xN*gu+wind.yN*gv+wind.originMomentNm*s.rRadS),pressureCenterXM:x};
 };
}
export type EnvironmentEvaluation=ReturnType<ReturnType<typeof makeEnvironmentLoads>>;

/** Linear mass-matrix response to the already validated external wrench. */
export function windAcceleration(mass:PlanarMass,w:Wrench){const rRadS=(w.originMomentNm-mass.b*w.yN/mass.d)/mass.schur,vMps=(w.yN-mass.b*rRadS)/mass.d;return{uMps:w.xN/mass.a,vMps,rRadS};}
