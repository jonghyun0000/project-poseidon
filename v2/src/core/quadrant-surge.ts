import data from './quadrant-surge-data.json';
function freeze(x:unknown):void{if(x&&typeof x==='object'){Object.freeze(x);Object.values(x).forEach(freeze);}}freeze(data);
export const SURGE_SOURCE=data;
export type SurgeQuadrant=keyof typeof data.quadrants;
export type SurgeInput={uMps:number;nRps:number;densityKgM3:number;approachSide?:'ahead'|'astern'};
const {lengthM:L,propellerDiameterM:D,massKg:m}=data.vessel,{resistanceCoefficient:CR,surgeAccelerationDerivativePrime:Xu,advanceRatioLimit:JMAX}=data.common;
function valid(i:SurgeInput){if(!i||![i.uMps,i.nRps,i.densityKgM3].every(Number.isFinite)||Math.abs(i.uMps)>5||Math.abs(i.nRps)>10||i.densityKgM3<800||i.densityKgM3>1300||i.approachSide!==undefined&&!['ahead','astern'].includes(i.approachSide))throw Error('속도 ±5 m/s·회전수 ±600 rpm·밀도800–1300 kg/m³ 및 유효한 접근방향만 탐색합니다.');}
function quadrant(side:number,n:number):SurgeQuadrant{return side>0?(n>0?'Q1':'Q4'):(n>0?'Q2':'Q3');}
function evaluate(q:SurgeQuadrant,u:number,n:number,rho:number){
 const c=data.quadrants[q],wakeSpeed=(1-c.wakeFraction)*u,raw=n===0?null:wakeSpeed/(n*D),J=n===0?Math.sign(u)*JMAX:Math.max(-JMAX,Math.min(JMAX,raw!));
 const kt=c.kt.reduceRight((sum,a)=>sum*J+a,0),T=rho*n*Math.abs(n)*D**4*kt,R=.5*rho*CR*L**2*u*Math.abs(u),thrust=(1-c.thrustDeduction)*T,Xudot=.5*rho*L**3*Xu,effectiveMassKg=m-Xudot,netN=thrust-R;
 return{quadrant:q,coefficients:c,rawAdvanceRatio:Number.isFinite(raw)?raw:null,rawAdvanceRatioStatus:n===0?'shaft-stopped':Number.isFinite(raw)?'finite':'overflow',appliedAdvanceRatio:J,advanceRatioLimited:n!==0&&Math.abs(raw!)>JMAX,kt:n===0?null:kt,propellerThrustN:T,hullThrustN:thrust,resistanceN:R,netN,surgeAddedMassKg:-Xudot,effectiveMassKg,accelerationMps2:netN/effectiveMassKg};
}
/** Only the declared v=r=delta=0, externally constrained surge balance.
 * Velocity-zero side is explicit: Table4 Q3/Q4 thrust deduction differs. */
export function surgeForces(input:SurgeInput){valid(input);const i={...input},side=i.uMps===0?(i.approachSide==='ahead'?1:i.approachSide==='astern'?-1:0):Math.sign(i.uMps);
 const common={schemaVersion:'poseidon-quadrant-surge/1' as const,input:i,source:data.source,vessel:data.vessel,withinPublishedResistanceSpeed:i.uMps>=data.limits.resistanceFullScaleSpeedMps[0]&&i.uMps<=data.limits.resistanceFullScaleSpeedMps[1],physicalValidationAccepted:false as const,axis:i.uMps===0?(i.nRps===0?'rest':'zero-speed'):i.nRps===0?'shaft-stopped':'quadrant'};
 if(i.uMps===0&&i.nRps!==0&&!side)return{...common,status:'approach-side-required' as const,applied:null,oneSided:[evaluate(quadrant(1,i.nRps),0,i.nRps,i.densityKgM3),evaluate(quadrant(-1,i.nRps),0,i.nRps,i.densityKgM3)]};
 // All published CR/Xudot values coincide at n=0; the neutral calculation is
 // independent of quadrant. Do not label a stopped shaft as Q1/Q3.
 const applied=evaluate(quadrant(side||1,i.nRps||1),i.uMps,i.nRps,i.densityKgM3);
 return{...common,status:'calculated' as const,applied:{...applied,quadrant:i.nRps===0?null:applied.quadrant},oneSided:[]};
}
export type SurgeForces=ReturnType<typeof surgeForces>;
export type SurgeSample={timeS:number;uMps:number;forwardM:number;advanceRatioLimited:boolean};
export function constrainedSurgeLeg(initialUMps:number,nRps:number,densityKgM3:number,durationS:number,stepS=.25){
 valid({uMps:initialUMps,nRps,densityKgM3});if(initialUMps===0||!Number.isFinite(durationS)||durationS<1||durationS>1800||!Number.isFinite(stepS)||stepS<=0||stepS>.25||Math.ceil(durationS/stepS)>100000)throw Error('초기속도는0이 아니고 기간1–1800s·계산간격(0,0.25]s·최대100000단계이어야 합니다.');
 const sign=Math.sign(initialUMps);if(nRps*sign>0)throw Error('이 비교는 무추진 또는 진행방향과 반대인 일정 추진만 지원합니다.');const q=quadrant(sign,nRps||sign),force=(v:number)=>evaluate(q,sign*Math.max(0,v),nRps,densityKgM3),du=(v:number)=>sign*force(v).accelerationMps2;
 const advance=(v:number,h:number)=>{const a=du(v),b=du(v+h*a/2),c=du(v+h*b/2),d=du(v+h*c);return{v:v+h*(a+2*b+2*c+d)/6,dx:sign*h*(v+2*Math.max(0,v+h*a/2)+2*Math.max(0,v+h*b/2)+Math.max(0,v+h*c))/6};};
 const crossing=(v:number,h:number,target:number)=>{let lo=0,hi=h;for(let k=0;k<45;k++){const mid=(lo+hi)/2;if(advance(v,mid).v>target)lo=mid;else hi=mid;}return(lo+hi)/2;};
 let speed=Math.abs(initialUMps),x=0,t=0,step=0,zeroCrossing:null|{timeS:number;forwardM:number}=null,thresholdCrossing:null|{timeS:number;forwardM:number}=null,limitedStepCount=0;const samples:SurgeSample[]=[{timeS:0,uMps:initialUMps,forwardM:0,advanceRatioLimited:force(speed).advanceRatioLimited}],thresholdMps=.1;
 if(speed<=thresholdMps)thresholdCrossing={timeS:0,forwardM:0};
 while(t<durationS-1e-10){let h=Math.min(stepS,durationS-t);const start=speed,next=advance(speed,h);if(!thresholdCrossing&&start>thresholdMps&&next.v<=thresholdMps){const dt=crossing(start,h,thresholdMps);thresholdCrossing={timeS:t+dt,forwardM:x+advance(start,dt).dx};}
  if(next.v<=0&&nRps!==0){h=crossing(start,h,0);const event=advance(start,h);x+=event.dx;t+=h;speed=0;zeroCrossing={timeS:t,forwardM:x};samples.push({timeS:t,uMps:0,forwardM:x,advanceRatioLimited:force(0).advanceRatioLimited});break;}
  if(force(start).advanceRatioLimited)limitedStepCount++;speed=next.v;x+=next.dx;step++;t=Math.min(durationS,step*stepS);if(step%Math.max(1,Math.round(1/stepS))===0||t===durationS)samples.push({timeS:t,uMps:sign*speed,forwardM:x,advanceRatioLimited:force(speed).advanceRatioLimited});
 }
 return{initialUMps,nRps,densityKgM3,durationS,stepS,initialWithinPublishedResistanceSpeed:initialUMps>=data.limits.resistanceFullScaleSpeedMps[0]&&initialUMps<=data.limits.resistanceFullScaleSpeedMps[1],thresholdMps,thresholdCrossing,zeroCrossing,limitedStepCount,samples,end:{timeS:t,uMps:speed===0?0:sign*speed,forwardM:x},zeroMeaning:'First longitudinal u=0 in externally constrained v=r=delta=0 model; not full-vessel stop or subsequent reverse.',physicalValidationAccepted:false};
}
export type SurgeStudyInput={speedKmh:number;reverseRpm:number;densityKgM3:number;durationS:number};
export function surgeStudy(input:SurgeStudyInput){const{speedKmh,reverseRpm,densityKgM3,durationS}=input;if(!Number.isFinite(speedKmh)||speedKmh<=0||speedKmh>18||!Number.isFinite(reverseRpm)||reverseRpm<0||reverseRpm>600)throw Error('속력(0,18]km/h·반대추진 회전수0–600rpm만 탐색합니다.');const u=speedKmh/3.6,n=reverseRpm/60;return{schemaVersion:'poseidon-constrained-surge-study/1' as const,source:data,inputs:{...input},cases:[{id:'ahead-coast',label:'전진·무추진',...constrainedSurgeLeg(u,0,densityKgM3,durationS)},{id:'ahead-reverse',label:n===0?'전진·추진0(무추진)':'전진·역추진(Q4)',...constrainedSurgeLeg(u,-n,densityKgM3,durationS)},{id:'astern-coast',label:'후진·무추진',...constrainedSurgeLeg(-u,0,densityKgM3,durationS)},{id:'astern-forward',label:n===0?'후진·추진0(무추진)':'후진·전진추진(Q2)',...constrainedSurgeLeg(-u,n,densityKgM3,durationS)}],assumptions:{constrainedVRDeltaZero:true,constantCommandRpm:true,densityIsUserScenario:true,fullPlanarModel:false,shaftReversalTransient:false,appliesToVoyageShip:false,physicalValidationAccepted:false},limits:['First longitudinal zero event only; no subsequent reverse integration.','Coasting under quadratic drag approaches zero asymptotically; horizon/threshold is explicit.','Published +/-0.7 advance-ratio cap retained and flagged, never unbounded extrapolation.','Author reversal-phase timing discrepancy about52%; original trials/full 3DOF not independently reproduced.']};}
export type SurgeStudy=ReturnType<typeof surgeStudy>;
export function surgeCsv(study:SurgeStudy,sourceTreeSha256:string){if(!/^[a-f0-9]{64}$/.test(sourceTreeSha256))throw Error('CSV에 현재 코드 SHA256이 필요합니다.');const rows=[['case','label','time_s','u_mps','forward_m','J_cap_active','density_kg_m3','shaft_rps','constraint_v_r_delta_zero','physical_validation_accepted','initial_in_resistance_speed_range','model_id','data_doi','source_tree_sha256']];for(const c of study.cases)for(const s of c.samples)rows.push([c.id,c.label,String(s.timeS),String(s.uMps),String(s.forwardM),String(s.advanceRatioLimited),String(c.densityKgM3),String(c.nRps),'true','false',String(c.initialWithinPublishedResistanceSpeed),study.schemaVersion,data.source.doi,sourceTreeSha256]);return rows.map(r=>r.map(v=>'"'+v.replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';}
