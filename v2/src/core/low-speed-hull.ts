import raw from './low-speed-hull-data.json';
function freeze(v:unknown):void{if(v&&typeof v==='object'){Object.freeze(v);Object.values(v).forEach(freeze);}}
freeze(raw);
export const HULL_SOURCE=raw;
export type HullInput=Readonly<{uMps:number;vMps:number;yawRadS:number}>;
export function resolveHull(id:unknown){
  const model=typeof id==='string'?HULL_SOURCE.models.find(m=>m.id===id):undefined;
  if(!model)throw new Error('지원하지 않는 공개 선체 모형입니다.');return model;
}
/** Exact for degree <=3 polynomials on each sign-consistent interval. x is x/L. */
export function crossFlowIntegral(v:number,crLr:number,moment=false):number{
  if(!Number.isFinite(v)||!Number.isFinite(crLr)||Math.abs(v)>2||Math.abs(crLr)>100)throw new Error('횡류 적분 입력 범위 밖입니다.');
  const points=[-.5,.5],root=crLr===0?Infinity:-v/crLr;
  if(root>-.5&&root<.5)points.splice(1,0,root);
  let sum=0;
  for(let i=1;i<points.length;i++){
    const mid=(points[i]+points[i-1])/2,half=(points[i]-points[i-1])/2;
    for(const sign of [-1,1]){const x=mid+sign*half/Math.sqrt(3),w=v+crLr*x;sum+=half*Math.abs(w)*w*(moment?x:1);}
  }
  return sum===0?0:sum;
}
export function lowSpeedHull(id:unknown,input:HullInput){
  const model=resolveHull(id),{uMps:u,vMps:v,yawRadS:r}=input;
  if(![u,v,r].every(Number.isFinite)||Math.abs(u)>2||Math.abs(v)>2||Math.abs(r)>1)throw new Error('모형 속도 u/v는 ±2 m/s, 선회율 r은 ±1 rad/s의 유한값이어야 합니다.');
  const {lengthM:L,draftM:d,coefficients:c}=model,q=.5*L*d,U=Math.hypot(u,v);
  const swayLinear=q*(c.swayV*v*Math.abs(u)+c.swayR*L*r*u);
  const swayCrossFlow=-q*c.crossFlowDrag*crossFlowIntegral(v,c.crossFlowSway*L*r);
  const yawLinear=q*L*(c.yawV*v*u+c.yawR*L*r*Math.abs(u));
  const yawCrossFlow=-q*L*c.crossFlowDrag*crossFlowIntegral(v,c.crossFlowYaw*L*r,true);
  const surgeCoupling=q*c.surgeVr*L*v*r;
  return {schemaVersion:'poseidon-low-speed-hull/1' as const,model,input:{...input},source:HULL_SOURCE.source,interpretation:HULL_SOURCE.interpretation,
    components:{surgeCoupling,swayLinear,swayCrossFlow,yawLinear,yawCrossFlow},
    total:{surge:u===0?surgeCoupling:null,sway:swayLinear+swayCrossFlow,yaw:yawLinear+yawCrossFlow},
    coverage:{speedMps:U,betaDeg:U===0?null:Math.atan2(-v,u)*180/Math.PI,rPrime:U===0?null:r*L/U,
      position:U===0?(r===0?'at-rest':'zero-translation-analytic-extension'):(Math.abs(r*L/U)<=model.maxPublishedRPrime?'within-published-coordinate-extents':'outside-published-coordinate-extents'),
      physicalValidationAccepted:false},
    capabilities:{hullLateralForce:true,hullYawMoment:true,completeSurgeForce:u===0,propeller:false,rudder:false,motionIntegration:false,stoppingDistance:false,realVesselValidated:false},
    limitations:['Source models are not KVLCC2 or the 12 voyage vessels.','Ahead/astern resistance coefficients absent: total surge is null when u is nonzero.','Coordinate extents are not measured coverage; harbour free-running validation unavailable in source.','No density, mass, propeller, rudder or motion integration has been assumed.']};
}
export type HullResult=ReturnType<typeof lowSpeedHull>;
export function hullSweep(id:string,input:HullInput){return Array.from({length:101},(_,i)=>lowSpeedHull(id,{...input,uMps:(i-50)/25}));}
