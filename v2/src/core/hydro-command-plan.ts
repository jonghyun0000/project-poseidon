import{windAcceleration,type EnvironmentEvaluation}from'./environment-loads';
import{HYDRO_SOURCE,hydroDerivative,hydroForcesOnBranch,hydroMass,hydroCrossingIsConsistent,type FlowSide,type HydroControl}from'./four-quadrant-hydro';
import type{PlanarState}from'./planar-motion';
export type HydroCommand={durationS:number;rpm:number;rudderDeg:number;propellerYawMomentNm:number};
export type HydroPlanInput={initialSpeedKmh:number;densityKgM3:number;commands:HydroCommand[]};
const KEYS=['northM','eastM','psiRad','uMps','vMps','rRadS','workJ']as const;
const validNumber=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
export function hydroCommandTimeline(input:HydroPlanInput){
 if(!input||!validNumber(input.initialSpeedKmh)||Math.abs(input.initialSpeedKmh)<.1||Math.abs(input.initialSpeedKmh)>18||!validNumber(input.densityKgM3)||input.densityKgM3<800||input.densityKgM3>1300||!Array.isArray(input.commands)||input.commands.length<1||input.commands.length>12)throw Error('초기속도크기 .1–18km/h·밀도800–1300kg/m³·명령1–12개를 입력하세요.');
 let endS=0;
 const timeline=input.commands.map((command,index)=>{
  if(!command||!validNumber(command.durationS)||command.durationS<1||command.durationS>600)throw Error('각 명령의 지속시간은1–600초여야 합니다.');
  const control={rpm:command.rpm,rudderDeg:command.rudderDeg,propellerYawMomentNm:command.propellerYawMomentNm,densityKgM3:input.densityKgM3};
  // Reuse the existing strict controls contract, including mandatory N0 and stopped-shaft N0=0.
  hydroForcesOnBranch({uMps:input.initialSpeedKmh/3.6,vMps:0,rRadS:0},control,input.initialSpeedKmh>0?'ahead':'astern');
  const startS=endS;endS+=command.durationS;if(endS>600)throw Error('명령의 총 시간은600초 이하여야 합니다.');
  return{index,startS,endS,control};
 });
 return timeline;
}
type Forces=ReturnType<typeof hydroForcesOnBranch>;
type Evaluation={loads:Forces;correctedWrench:{xN:number;yN:number;originMomentNm:number};derivative:PlanarState;totalStaticWrench:{xN:number;yN:number;originMomentNm:number};environment?:EnvironmentEvaluation};
type FailureCode='state-limit'|'source-normalization'|'static-force-limit'|'corrected-force-limit'|'nonfinite-derivative'|'energy-balance'|'boundary-ambiguous'|'wind-force-limit'|'total-force-limit';
type Rejection={code:FailureCode;message:string;timeS:number;commandIndex:number;side:FlowSide;control:HydroControl;state:Record<keyof PlanarState,number|null>;nonFiniteFields:string[];environment?:EnvironmentEvaluation;hydrodynamicCorrectedWrench?:{xN:number;yN:number;originMomentNm:number};totalStaticWrench?:{xN:number;yN:number;originMomentNm:number};loads:Forces|null;correctedWrench:Evaluation['correctedWrench']|null;exceeded:{field:string;value:number|null;limit:number;units:string}[]};
class Stop extends Error{constructor(readonly rejection:Rejection){super(rejection.message);}}
const add=(s:PlanarState,d:PlanarState,h:number)=>Object.fromEntries(KEYS.map(k=>[k,s[k]+h*d[k]]))as PlanarState;
export type HydroIntegrationProfile={environmentAt?:(state:PlanarState,timeS:number,commandIndex:number)=>EnvironmentEvaluation;controlAt:(timeS:number,commandIndex:number)=>HydroControl;shaftSideAt:(timeS:number,commandIndex:number)=>FlowSide|undefined;boundaries:number[];detailsAt:(timeS:number,commandIndex:number)=>{demand:{rpm:number;rudderDeg:number};actualShaftZero:boolean}};
export function hydroCommandLeg(input:HydroPlanInput,constrained:boolean,stepS=.02,profile?:HydroIntegrationProfile){
 const timeline=hydroCommandTimeline(input),durationS=timeline.at(-1)!.endS;
 if(profile?.environmentAt&&constrained)throw Error('바람·해류외력비교는자유결합모형에서만지원합니다.');
 if(typeof constrained!=='boolean'||!validNumber(stepS)||stepS<=0||stepS>.02||Math.ceil(durationS/stepS)>100000)throw Error('유효한 구속선택·간격(0,.02]초/최대100000단계가 필요합니다.');
 const mass=hydroMass(timeline[0].control),initial:PlanarState={northM:0,eastM:0,psiRad:0,uMps:input.initialSpeedKmh/3.6,vMps:0,rRadS:0,workJ:0};
 const energy=(s:PlanarState)=>.5*(mass.a*s.uMps**2+mass.d*s.vMps**2+2*mass.b*s.vMps*s.rRadS+mass.j*s.rRadS**2),initialEnergyJ=energy(initial);
 const balance=(s:PlanarState)=>({energyJ:energy(s),energyWorkResidualJ:energy(s)-initialEnergyJ-s.workJ,relativeBalanceError:Math.abs(energy(s)-initialEnergyJ-s.workJ)/Math.max(1,initialEnergyJ,Math.abs(s.workJ))});
 let state={...initial},t=0,side:FlowSide=state.uMps>0?'ahead':'astern',index=0,nextSampleS=1,maxRelativeBalanceError=0,unfittedSampleS=0,advanceRatioLimitedSampleS=0,iterations=0;
 let lockedShaftSide=profile?.shaftSideAt(0,0);
 const evaluate=(s:PlanarState,timeS:number,which:FlowSide,ci:number,checkEnergy=false):Evaluation=>{
  const control=profile?profile.controlAt(timeS,ci):timeline[ci].control,nonFiniteFields=KEYS.filter(k=>!Number.isFinite(s[k]));
  const context:{environment?:EnvironmentEvaluation;hydrodynamicCorrectedWrench?:Evaluation['correctedWrench'];totalStaticWrench?:Evaluation['correctedWrench'];timeS:number;commandIndex:number;side:FlowSide;control:HydroControl;state:Rejection['state'];nonFiniteFields:string[];loads:Forces|null;correctedWrench:Evaluation['correctedWrench']|null}={timeS,commandIndex:ci,side:which,control:{...control},state:Object.fromEntries(KEYS.map(k=>[k,Number.isFinite(s[k])?s[k]:null]))as Rejection['state'],nonFiniteFields,loads:null as Forces|null,correctedWrench:null as Evaluation['correctedWrench']|null};
  const stop=(code:FailureCode,message:string,exceeded:Rejection['exceeded']=[]):never=>{throw new Stop({...context,code,message,exceeded});};
  const bad:Rejection['exceeded']=[];
  for(const[k,limit,units]of [['uMps',5,'m/s'],['vMps',5,'m/s'],['rRadS',.3,'rad/s']]as const)if(!Number.isFinite(s[k])||Math.abs(s[k])>limit)bad.push({field:k,value:Number.isFinite(s[k])?s[k]:null,limit,units});
  if(nonFiniteFields.length||bad.length)return stop('state-limit','기존 유한 상태·속도·선회율 계산한계를 넘었습니다.',bad);
  let loads:Forces;try{loads=hydroForcesOnBranch(s,control,which,lockedShaftSide);}catch(e){return stop('source-normalization',(e as Error).message);}
  context.loads=loads;
  const ma=mass.addedMatrix,pa1=ma[0][0]*s.uMps,pa2=ma[1][1]*s.vMps+ma[1][2]*s.rRadS;
  context.correctedWrench=constrained?{xN:loads.xN,yN:loads.yN,originMomentNm:loads.originMomentNm}:{xN:loads.xN-pa2*s.rRadS,yN:loads.yN+pa1*s.rRadS,originMomentNm:loads.originMomentNm+pa2*s.uMps-pa1*s.vMps};
  const checkForce=(f:Evaluation['correctedWrench'],prefix:string)=>{const bad:Rejection['exceeded']=[];for(const[k,limit,units]of [['xN',1e6,'N'],['yN',1e6,'N'],['originMomentNm',1e8,'N·m']]as const)if(!Number.isFinite(f[k])||Math.abs(f[k])>limit)bad.push({field:prefix+'.'+k,value:Number.isFinite(f[k])?f[k]:null,limit,units});return bad;};
  const a=checkForce(loads,'static'),b=checkForce(context.correctedWrench,'corrected');
  const environment=profile?.environmentAt?.(s,timeS,ci),totalStaticWrench={xN:loads.xN,yN:loads.yN,originMomentNm:loads.originMomentNm};
  if(environment){context.environment=environment;context.hydrodynamicCorrectedWrench={...context.correctedWrench};totalStaticWrench.xN+=environment.wind.xN;totalStaticWrench.yN+=environment.wind.yN;totalStaticWrench.originMomentNm+=environment.wind.originMomentNm;context.totalStaticWrench={...totalStaticWrench};context.correctedWrench={xN:context.correctedWrench.xN+environment.wind.xN,yN:context.correctedWrench.yN+environment.wind.yN,originMomentNm:context.correctedWrench.originMomentNm+environment.wind.originMomentNm};}
  if(a.length)return stop('static-force-limit','기존 정적 유체력 계산한계를 넘었습니다.',a);if(b.length)return stop('corrected-force-limit','기존 관성보정 힘 계산한계를 넘었습니다.',b);
  if(environment){const w=checkForce(environment.wind,'wind'),sum=checkForce(totalStaticWrench,'total-static'),combined=checkForce(context.correctedWrench,'total-corrected');if(w.length)return stop('wind-force-limit','명시바람하중이기존힘계산한계를넘었습니다.',w);if(sum.length||combined.length)return stop('total-force-limit','유체력·바람합산힘이기존계산한계를넘었습니다.',[...sum,...combined]);}
  const derivative=hydroDerivative(s,control,which,constrained,lockedShaftSide).state;
  if(environment){const w=environment.wind;if(w.xN!==0||w.yN!==0||w.originMomentNm!==0){const delta=windAcceleration(mass,w);derivative.uMps+=delta.uMps;derivative.vMps+=delta.vMps;derivative.rRadS+=delta.rRadS;derivative.workJ=totalStaticWrench.xN*s.uMps+totalStaticWrench.yN*s.vMps+totalStaticWrench.originMomentNm*s.rRadS;}derivative.northM+=environment.driftNorthMps;derivative.eastM+=environment.driftEastMps;}

  if(!KEYS.every(k=>Number.isFinite(derivative[k])))return stop('nonfinite-derivative','유한하지 않은 운동 도함수입니다.');
  const e=balance(s);if(checkEnergy&&e.relativeBalanceError>1e-6)return stop('energy-balance','에너지−일 상대오차1e−6을 넘었습니다.',[{field:'relativeBalanceError',value:e.relativeBalanceError,limit:1e-6,units:'1'}]);
  return{loads,correctedWrench:context.correctedWrench,derivative,totalStaticWrench,...(environment?{environment}:{})};
 };
 const advance=(s:PlanarState,timeS:number,h:number,which:FlowSide,ci:number)=>{const a=evaluate(s,timeS,which,ci).derivative,b=evaluate(add(s,a,h/2),timeS+h/2,which,ci).derivative,c=evaluate(add(s,b,h/2),timeS+h/2,which,ci).derivative,d=evaluate(add(s,c,h),timeS+h,which,ci).derivative;return Object.fromEntries(KEYS.map(k=>[k,s[k]+h*(a[k]+2*b[k]+2*c[k]+d[k])/6]))as PlanarState;};
 const sample=(s:PlanarState,timeS:number,ci:number,which:FlowSide,controlSide:'right'|'left-limit'='right')=>{const evaluation=evaluate(s,timeS,which,ci,true),f=evaluation.loads,e=balance(s),co=Math.cos(s.psiRad),si=Math.sin(s.psiRad);maxRelativeBalanceError=Math.max(maxRelativeBalanceError,e.relativeBalanceError);return{timeS,...s,...e,commandIndex:ci,controlSide,control:{...f.control},...(profile?{...profile.detailsAt(timeS,ci),shaftSide:lockedShaftSide??null}:{}),side:which,quadrant:f.quadrant,fit:f.fit,advanceRatioLimited:f.advanceRatioLimited,force:{...evaluation.totalStaticWrench},...(evaluation.environment?{environment:{...evaluation.environment,hydrodynamicWrench:{xN:f.xN,yN:f.yN,originMomentNm:f.originMomentNm},cgGroundSpeedMps:Math.hypot(s.uMps+evaluation.environment.bodyCurrent.uMps,s.vMps+evaluation.environment.bodyCurrent.vMps+mass.input.xCgM*s.rRadS)}}:{}),correctedWrench:evaluate(s,timeS,which,ci).correctedWrench,cgNorthM:s.northM+mass.input.xCgM*co,cgEastM:s.eastM+mass.input.xCgM*si,originSpeedMps:Math.hypot(s.uMps,s.vMps),cgSpeedMps:Math.hypot(s.uMps,s.vMps+mass.input.xCgM*s.rRadS)};};
 type Sample=ReturnType<typeof sample>;
 const samples:Sample[]=[],transitions:{timeS:number;from:FlowSide;to:FlowSide;incomingAcceleration:number;outgoingAcceleration:number;accepted:boolean;state:Sample}[]=[];
 let firstUnfittedSample:{timeS:number;commandIndex:number;fit:Forces['fit'];state:PlanarState}|null=null;
 let failure:(Rejection&{lastAccepted:Sample})|null=null,lastAccepted=sample(state,0,0,side),zeroTimeEvents=0;
 const save=(row:Sample)=>{if(samples.at(-1)?.timeS===row.timeS)samples[samples.length-1]=row;else samples.push(row);};save(lastAccepted);
 try{
  while(t<durationS){
   if(++iterations>100000)throw Error('최대 적분단계100000회를 넘었습니다.');
   while(index<timeline.length-1&&t>=timeline[index].endS)index++;
   lockedShaftSide=profile?.shaftSideAt(t,index);
   const nextBoundary=profile?.boundaries.find(b=>b>t)??Infinity;
   const atStart=evaluate(state,t,side,index),target=Math.min(t+stepS,timeline[index].endS,nextSampleS,durationS,nextBoundary),h=target-t;
   if(!(h>0))throw Error('양수인 명령 적분구간을 구성하지 못했습니다.');
   if(t===0||t===timeline[index].startS||profile?.boundaries.includes(t)){const row=sample(state,t,index,side);if(profile)lastAccepted=row;save(row);}
   const next=advance(state,t,h,side,index),sign=side==='ahead'?1:-1;
   let dt=h,accepted=next,flip=false;
   if(next.uMps*sign<0){let lo=0,hi=h;for(let k=0;k<42;k++){const mid=(lo+hi)/2;if(advance(state,t,mid,side,index).uMps*sign>0)lo=mid;else hi=mid;}dt=(lo+hi)/2;accepted=advance(state,t,dt,side,index);accepted.uMps=0;flip=true;}
   evaluate(accepted,t+dt,side,index,true); // Reject final-state violations before accepting the RK step.
   const d=atStart.loads;if(!d.fit.withinDrift||!d.fit.withinYaw||!d.fit.withinResistance){if(!firstUnfittedSample)firstUnfittedSample={timeS:t,commandIndex:index,fit:{...d.fit},state:{...state}};unfittedSampleS+=dt;}if(d.advanceRatioLimited)advanceRatioLimitedSampleS+=dt;
   state=accepted;t=flip?t+dt:target;lastAccepted=sample(state,t,index,side,(t===timeline[index].endS&&index<timeline.length-1||profile?.boundaries.includes(t))?'left-limit':'right');
   if(flip){const to:FlowSide=side==='ahead'?'astern':'ahead',incoming=evaluate(state,t,side,index),outgoing=evaluate(state,t,to,index),consistent=hydroCrossingIsConsistent(outgoing.derivative.uMps,to)&&((dt<1e-10?++zeroTimeEvents:zeroTimeEvents=0)<5);transitions.push({timeS:t,from:side,to,incomingAcceleration:incoming.derivative.uMps,outgoingAcceleration:outgoing.derivative.uMps,accepted:consistent,state:lastAccepted});
    if(!consistent)throw new Stop({code:'boundary-ambiguous',message:'u=0 양측 벡터장의 전환방향이 모순됩니다. 평균으로 대체하지 않습니다.',timeS:t,commandIndex:index,side:to,control:{...(profile?profile.controlAt(t,index):timeline[index].control)},state:{...state},nonFiniteFields:[],loads:outgoing.loads,correctedWrench:outgoing.correctedWrench,...(outgoing.environment?{environment:outgoing.environment,totalStaticWrench:outgoing.totalStaticWrench}:{}),exceeded:[]});side=to;
   }
   if(t===nextSampleS){save(lastAccepted);nextSampleS++;}else if(profile?.boundaries.includes(t))save(lastAccepted);
  }
  lockedShaftSide=profile?.shaftSideAt(t,index);lastAccepted=sample(state,t,index,side);save(lastAccepted);
 }catch(e){if(!(e instanceof Stop))throw e;failure={...e.rejection,lastAccepted};save(lastAccepted);}
 return{constrained,inputs:structuredClone(input),durationS,stepS,mass,initialEnergyJ,samples,transitions,end:lastAccepted,complete:failure===null,termination:failure?failure.code:'horizon',failure,maxRelativeBalanceError,unfittedSampleS,firstUnfittedSample,advanceRatioLimitedSampleS,firstSurgeZero:transitions[0]?.state??null,physicalValidationAccepted:false};
}
export function hydroCommandStudy(input:HydroPlanInput){const timeline=hydroCommandTimeline(input);return{schemaVersion:'poseidon-hydro-command-study/1'as const,source:HYDRO_SOURCE,inputs:structuredClone(input),timeline,durationS:timeline.at(-1)!.endS,cases:[{id:'constrained',label:'v=r=0 구속',...hydroCommandLeg(input,true)},{id:'coupled',label:'출판 유체력 결합',...hydroCommandLeg(input,false)}],assumptions:{instantCommandChanges:true,actuatorDynamics:false,N0ExplicitPerCommand:true,failedRkStageNeverCommitted:true,partialResultIsNotCompletion:true,rightContinuousControls:true,physicalValidationAccepted:false,appliedToVoyage:false}};}
export type HydroCommandStudy=ReturnType<typeof hydroCommandStudy>;
export const DEFAULT_HYDRO_PLAN={initialSpeedKmh:10,densityKgM3:1000,commands:[{durationS:30,rpm:210,rudderDeg:0,propellerYawMomentNm:null},{durationS:30,rpm:0,rudderDeg:0,propellerYawMomentNm:null},{durationS:180,rpm:-210,rudderDeg:0,propellerYawMomentNm:null}]};
export function hydroCommandCsv(study:HydroCommandStudy,sourceSha:string){if(!/^[a-f0-9]{64}$/.test(sourceSha))throw Error('현재 코드SHA가 필요합니다.');const rows:unknown[][]=[['case','time_s','command_index','control_side','rpm','rudder_deg','N0_user_Nm','north_m','east_m','u_mps','v_mps','r_rad_s','psi_rad','cg_speed_mps','energy_J','work_J','residual_J','complete','termination','actual_end_s','physical_validation_accepted','source_tree_sha256']];for(const c of study.cases)for(const s of c.samples)rows.push([c.id,s.timeS,s.commandIndex,s.controlSide,s.control.rpm,s.control.rudderDeg,s.control.propellerYawMomentNm,s.northM,s.eastM,s.uMps,s.vMps,s.rRadS,s.psiRad,s.cgSpeedMps,s.energyJ,s.workJ,s.energyWorkResidualJ,c.complete,c.termination,c.end.timeS,false,sourceSha]);return rows.map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';}
