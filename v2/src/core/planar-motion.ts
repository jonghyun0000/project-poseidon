import source from './planar-inertia-data.json';
function freeze(v:unknown):void{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}}freeze(source);
export const PLANAR_SOURCE=source;
export type MassInput={massKg:number;xCgM:number;yawRadiusM:number;densityKgM3:number};
export type PlanarState={northM:number;eastM:number;psiRad:number;uMps:number;vMps:number;rRadS:number;workJ:number};
export type Wrench={xN:number;yN:number;originMomentNm:number};
export type PlanarInput=MassInput&Wrench&{uMps:number;vMps:number;yawDegS:number;durationS:number};
export type PlanarMass=ReturnType<typeof planarMass>;
const finite=(...n:number[])=>n.every(v=>typeof v==='number'&&Number.isFinite(v));
function wrenchValid(f:Wrench){if(!f||!finite(f.xN,f.yN,f.originMomentNm)||Math.abs(f.xN)>1e6||Math.abs(f.yN)>1e6||Math.abs(f.originMomentNm)>1e8)throw Error('비관성 입력 힘은 ±1MN, 원점 모멘트는 ±100MN·m 계산범위입니다.');}
export function planarMass(input:MassInput,added:boolean){
 if(!input||!finite(input.massKg,input.xCgM,input.yawRadiusM,input.densityKgM3)||input.massKg<1e3||input.massKg>1e10||Math.abs(input.xCgM)>200||input.yawRadiusM<.01||input.yawRadiusM>1e4||input.densityKgM3<800||input.densityKgM3>1300||typeof added!=='boolean')throw Error('유한한 질량/CG/관성반경/밀도와 부가질량 선택이 필요합니다.');
 const {massKg:m,xCgM:x,yawRadiusM:k,densityKgM3:rho}=input,L=source.particulars.lengthM,c=source.accelerationDerivativesPrime;
 const ma=added?-.5*rho*L**3*c.Xudot:0,md=added?-.5*rho*L**3*c.Yvdot:0,mb=added?-.5*rho*L**4*c.Yrdot:0,mbOther=added?-.5*rho*L**4*c.Nvdot:0,mj=added?-.5*rho*L**5*c.Nrdot:0;
 if(mb!==mbOther)throw Error('비대칭 부가질량은 이 보존형 모델에서 지원하지 않습니다.');
 const yawInertiaCgKgM2=m*k*k,yawInertiaOriginKgM2=yawInertiaCgKgM2+m*x*x,a=m+ma,d=m+md,b=m*x+mb,j=yawInertiaOriginKgM2+mj,schur=j-b*b/d;
 if(!finite(a,d,b,j,schur)||a<=0||d<=0||schur<=Math.max(1,j)*1e-12)throw Error('질량행렬은 양의 정부호이어야 합니다.');
 return{input:{...input},added,a,d,b,j,schur,matrix:[[a,0,0],[0,d,b],[0,b,j]],yawInertiaCgKgM2,yawInertiaOriginKgM2,addedMatrix:[[ma,0,0],[0,md,mb],[0,mbOther,mj]],units:[['kg','kg','kg·m'],['kg','kg','kg·m'],['kg·m','kg·m','kg·m²']],source};
}
function stateValid(s:PlanarState){if(!s||!finite(s.northM,s.eastM,s.psiRad,s.uMps,s.vMps,s.rRadS,s.workJ)||Math.abs(s.uMps)>1000||Math.abs(s.vMps)>1000||Math.abs(s.rRadS)>10)throw Error('유한 상태와 계산한계 |u,v|≤1000m/s, |r|≤10rad/s가 필요합니다.');}
function derivative(s:PlanarState,m:PlanarMass,f:Wrench):PlanarState{
 const p1=m.a*s.uMps,p2=m.d*s.vMps+m.b*s.rRadS,y=f.yN-s.rRadS*p1,n=f.originMomentNm-s.uMps*p2+s.vMps*p1;
 const rDot=(n-m.b*y/m.d)/m.schur,vDot=(y-m.b*rDot)/m.d,co=Math.cos(s.psiRad),si=Math.sin(s.psiRad);
 return{northM:co*s.uMps-si*s.vMps,eastM:si*s.uMps+co*s.vMps,psiRad:s.rRadS,uMps:(f.xN+s.rRadS*p2)/m.a,vMps:vDot,rRadS:rDot,workJ:f.xN*s.uMps+f.yN*s.vMps+f.originMomentNm*s.rRadS};
}
export function planarDerivative(s:PlanarState,m:PlanarMass,f:Wrench){stateValid(s);wrenchValid(f);return derivative(s,m,f);}
const add=(s:PlanarState,d:PlanarState,h:number)=>Object.fromEntries(Object.keys(s).map(k=>[k,s[k as keyof PlanarState]+h*d[k as keyof PlanarState]])) as PlanarState;
function advance(s:PlanarState,m:PlanarMass,f:Wrench,h:number){const a=derivative(s,m,f),b=derivative(add(s,a,h/2),m,f),c=derivative(add(s,b,h/2),m,f),d=derivative(add(s,c,h),m,f);return Object.fromEntries(Object.keys(s).map(k=>{const v=k as keyof PlanarState;return[k,s[v]+h*(a[v]+2*b[v]+2*c[v]+d[v])/6];})) as PlanarState;}
export function planarDiagnostics(s:PlanarState,m:PlanarMass,f:Wrench){
 stateValid(s);wrenchValid(f);const p1=m.a*s.uMps,p2=m.d*s.vMps+m.b*s.rRadS,p3=m.b*s.vMps+m.j*s.rRadS,co=Math.cos(s.psiRad),si=Math.sin(s.psiRad),momentumNorthNs=co*p1-si*p2,momentumEastNs=si*p1+co*p2;
 return{energyJ:.5*(s.uMps*p1+s.vMps*p2+s.rRadS*p3),powerW:f.xN*s.uMps+f.yN*s.vMps+f.originMomentNm*s.rRadS,momentumNorthNs,momentumEastNs,angularMomentumInertialKgM2S:p3+s.northM*momentumEastNs-s.eastM*momentumNorthNs,cgNorthM:s.northM+m.input.xCgM*co,cgEastM:s.eastM+m.input.xCgM*si,originSpeedMps:Math.hypot(s.uMps,s.vMps),cgSpeedMps:Math.hypot(s.uMps,s.vMps+m.input.xCgM*s.rRadS),coriolis:[[0,0,-p2],[0,0,p1],[p2,-p1,0]]};
}
export function planarLeg(input:PlanarInput,added:boolean,stepS=.05){
 const m=planarMass(input,added);wrenchValid(input);if(!finite(input.uMps,input.vMps,input.yawDegS,input.durationS,stepS)||Math.abs(input.uMps)>20||Math.abs(input.vMps)>20||Math.abs(input.yawDegS)>10||input.durationS<1||input.durationS>600||stepS<=0||stepS>.05||Math.ceil(input.durationS/stepS)>100000)throw Error('초기종횡속도±20m/s·yaw±10°/s·기간1–600s·간격(0,.05]s/최대100000단계 계산범위입니다.');
 let s:PlanarState={northM:0,eastM:0,psiRad:0,uMps:input.uMps,vMps:input.vMps,rRadS:input.yawDegS*Math.PI/180,workJ:0};const initial=planarDiagnostics(s,m,input),samples:Array<ReturnType<typeof sample>>=[];
 function sample(timeS:number,state=s){const d=planarDiagnostics(state,m,input),balanceJ=d.energyJ-initial.energyJ-state.workJ;return{timeS,...state,...d,energyWorkResidualJ:balanceJ,relativeBalanceError:Math.abs(balanceJ)/Math.max(1,initial.energyJ,Math.abs(state.workJ))};}
 samples.push(sample(0));let firstSurgeZero:ReturnType<typeof sample>|null=s.uMps===0?samples[0]:null,maxRelativeBalanceError=0;
 const count=Math.ceil(input.durationS/stepS);for(let i=0;i<count;i++){const t=i*stepS,h=Math.min(stepS,input.durationS-t),next=advance(s,m,input,h);stateValid(next);
  if(!firstSurgeZero&&s.uMps*next.uMps<=0){let lo=0,hi=h;for(let j=0;j<40;j++){const mid=(lo+hi)/2;if(Math.sign(advance(s,m,input,mid).uMps)===Math.sign(s.uMps))lo=mid;else hi=mid;}const dt=(lo+hi)/2;firstSurgeZero=sample(t+dt,advance(s,m,input,dt));}
  s=next;const row=sample(Math.min(input.durationS,(i+1)*stepS));maxRelativeBalanceError=Math.max(maxRelativeBalanceError,row.relativeBalanceError);if((i+1)%Math.max(1,Math.round(1/stepS))===0||i===count-1)samples.push(row);
 }
 if(maxRelativeBalanceError>1e-7)throw Error('수치 에너지−입력일 상대오차1e−7 초과: 시간간격을 줄여 확인하세요.');
 return{added,mass:m,stepS,initial,samples,end:samples.at(-1)!,firstSurgeZero,maxRelativeBalanceError,physicalValidationAccepted:false};
}
export const DEFAULT_PLANAR_INPUT:PlanarInput={massKg:source.particulars.massKg,xCgM:source.particulars.xCgM,yawRadiusM:source.particulars.yawRadiusM,densityKgM3:1000,uMps:10/3.6,vMps:.2,yawDegS:.5,xN:0,yN:0,originMomentNm:0,durationS:240};
export function planarStudy(input:PlanarInput){return{schemaVersion:'poseidon-planar-inertia-study/1' as const,source,inputs:{...input},cases:[{id:'rigid',label:'강체 관성',...planarLeg(input,false)},{id:'with-added',label:'강체+출판 부가질량',...planarLeg(input,true)}],assumptions:{constantBodyWrenchAtOrigin:true,forcesAreUserInputs:true,yawRadiusAboutCgIsUserAssumption:true,fullHydrodynamicModel:false,appliedToVoyage:false,physicalValidationAccepted:false,coordinates:'NED; body+x forward,+y starboard,+z down; positive yaw clockwise'}};}
export type PlanarStudy=ReturnType<typeof planarStudy>;
export function planarCsv(study:PlanarStudy,sourceSha:string){if(!/^[a-f0-9]{64}$/.test(sourceSha))throw Error('현재 코드SHA가 필요합니다.');const rows:unknown[][]=[['case','time_s','north_m','east_m','cg_north_m','cg_east_m','u_mps','v_mps','yaw_rad_s','psi_rad','energy_J','work_J','energy_work_residual_J','x_N','y_N','origin_moment_Nm','full_hydrodynamic_model','physical_validation_accepted','source_tree_sha256']];for(const c of study.cases)for(const s of c.samples)rows.push([c.id,s.timeS,s.northM,s.eastM,s.cgNorthM,s.cgEastM,s.uMps,s.vMps,s.rRadS,s.psiRad,s.energyJ,s.workJ,s.energyWorkResidualJ,study.inputs.xN,study.inputs.yN,study.inputs.originMomentNm,false,false,sourceSha]);return rows.map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';}
