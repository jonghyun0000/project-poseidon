import{surgeForces}from'../../src/core/quadrant-surge';
import test from 'node:test';import assert from 'node:assert/strict';
import{planarMass,planarDerivative,planarDiagnostics,planarLeg,planarStudy,planarCsv,DEFAULT_PLANAR_INPUT as defaults,PLANAR_SOURCE}from'../../src/core/planar-motion';import type{PlanarInput,PlanarState}from'../../src/core/planar-motion';
const near=(a:number,b:number,t=1e-6)=>assert.ok(Math.abs(a-b)<=t,`${a} versus ${b}, error ${Math.abs(a-b)}`);
const state:PlanarState={northM:4,eastM:3,psiRad:.4,uMps:2.7,vMps:.2,rRadS:.02,workJ:0},zero={xN:0,yN:0,originMomentNm:0};
test('source facts frozen; SPD mass uses CG parallel-axis shift and symmetric dimensional added mass',()=>{
 assert.ok(Object.isFrozen(PLANAR_SOURCE.accelerationDerivativesPrime));const m=planarMass(defaults,false);near(m.j,defaults.massKg*(defaults.yawRadiusM**2+defaults.xCgM**2),1e-5);near(m.b,defaults.massKg*defaults.xCgM);assert.ok(m.schur>0);const a=planarMass(defaults,true);assert.equal(a.addedMatrix[1][2],a.addedMatrix[2][1]);near(a.a-m.a,-.5*1000*105**3*(-.000123));assert.ok(a.d>m.d&&a.j>m.j&&a.schur>0);
});
test('coupled mass/Coriolis residual and skew power match literal equation1 and general matrix form',()=>{
 for(const added of [false,true]){const m=planarMass(defaults,added),f={xN:12000,yN:-3000,originMomentNm:55000},d=planarDerivative(state,m,f),q=planarDiagnostics(state,m,f),v=[state.uMps,state.vMps,state.rRadS],dv=[d.uMps,d.vMps,d.rRadS],force=[f.xN,f.yN,f.originMomentNm];let cpower=0;
 for(let i=0;i<3;i++){near(m.matrix[i].reduce((s,x,j)=>s+x*dv[j],0)+q.coriolis[i].reduce((s,x,j)=>s+x*v[j],0),force[i],1e-7);for(let j=0;j<3;j++){near(q.coriolis[i][j]+q.coriolis[j][i],0);cpower+=v[i]*q.coriolis[i][j]*v[j];}}near(cpower,0,1e-7);
 if(!added){const x=defaults.xCgM,mm=defaults.massKg;near(mm*(d.uMps-state.vMps*state.rRadS-x*state.rRadS**2),f.xN,1e-7);near(mm*(d.vMps+state.uMps*state.rRadS+x*d.rRadS),f.yN,1e-7);near(m.j*d.rRadS+mm*x*(d.vMps+state.uMps*state.rRadS),f.originMomentNm,1e-7);}
 }
});
test('NED and origin/CG transform follow clockwise starboard convention',()=>{const m=planarMass(defaults,false),s={...state,psiRad:Math.PI/2,uMps:2,vMps:3,rRadS:0};const d=planarDerivative(s,m,zero);near(d.northM,-3);near(d.eastM,2);const q=planarDiagnostics(s,m,zero);near(q.cgNorthM,s.northM);near(q.cgEastM,s.eastM+defaults.xCgM);});
test('unforced rigid trajectory exactly preserves inertial CG velocity, yaw and analytic origin orbit',()=>{
 const i={...defaults,durationS:240},x=i.xCgM,vc=i.vMps+x*i.yawDegS*Math.PI/180,r=i.yawDegS*Math.PI/180,leg=planarLeg(i,false);
 for(const s of leg.samples){const t=s.timeS,psi=r*t;near(s.psiRad,psi);near(s.rRadS,r);near(s.northM,x+i.uMps*t-x*Math.cos(psi));near(s.eastM,vc*t-x*Math.sin(psi));near(s.uMps,Math.cos(psi)*i.uMps+Math.sin(psi)*vc);near(s.vMps,-Math.sin(psi)*i.uMps+Math.cos(psi)*vc-x*r);}
 assert.ok(leg.firstSurgeZero);near(leg.firstSurgeZero!.uMps,0);assert.ok(leg.firstSurgeZero!.originSpeedMps>1&&Math.abs(leg.firstSurgeZero!.rRadS)>0);assert.ok(leg.maxRelativeBalanceError<1e-7);
});
test('pure CG moment gives analytic angular acceleration and CG straight motion',()=>{
 const i={...defaults,durationS:60,originMomentNm:1e6},leg=planarLeg(i,false),ig=i.massKg*i.yawRadiusM**2,r0=i.yawDegS*Math.PI/180,vc=i.vMps+i.xCgM*r0;
 for(const s of leg.samples){const angle=r0*s.timeS+.5*i.originMomentNm/ig*s.timeS**2;near(s.psiRad,angle);near(s.rRadS,r0+i.originMomentNm/ig*s.timeS);near(s.cgNorthM,i.xCgM+i.uMps*s.timeS);near(s.cgEastM,vc*s.timeS);}
});
test('force applied at CG cancels moment about CG and produces analytic inertial acceleration at zero yaw',()=>{
 const i={...defaults,uMps:0,vMps:0,yawDegS:0,durationS:30,yN:10000,originMomentNm:10000*defaults.xCgM},leg=planarLeg(i,false);near(leg.end.rRadS,0);near(leg.end.vMps,i.yN/i.massKg*30);near(leg.end.eastM,.5*i.yN/i.massKg*30**2);near(leg.end.northM,0);assert.ok(leg.maxRelativeBalanceError<1e-7);
});
test('both inertia models conserve unforced energy and total inertial linear/angular momentum',()=>{
 for(const added of [false,true]){const leg=planarLeg({...defaults,durationS:120},added),a=leg.samples[0];for(const s of leg.samples){near(s.energyJ,a.energyJ,Math.max(1,a.energyJ)*1e-7);near(s.momentumNorthNs,a.momentumNorthNs,Math.max(1,Math.abs(a.momentumNorthNs))*1e-7);near(s.momentumEastNs,a.momentumEastNs,Math.max(1,Math.abs(a.momentumEastNs))*1e-7);near(s.angularMomentumInertialKgM2S,a.angularMomentumInertialKgM2S,Math.max(1,Math.abs(a.angularMomentumInertialKgM2S))*1e-7);}}
});
test('forced energy minus integrated power and half-step convergence remain within preregistered accuracy',()=>{
 const input={...defaults,durationS:60,xN:-20000,yN:10000,originMomentNm:1e6};for(const added of [false,true]){const a=planarLeg(input,added,.05),b=planarLeg(input,added,.025);assert.ok(a.maxRelativeBalanceError<=1e-7);for(const key of ['northM','eastM','psiRad','uMps','vMps','rRadS'] as const)near(a.end[key],b.end[key],1e-6);}
});
test('rest and zero longitudinal speed are finite without advance-ratio or speed regularization',()=>{
 for(const added of [false,true]){const x=planarLeg({...defaults,uMps:0,vMps:0,yawDegS:0,durationS:2},added);assert.equal(x.end.energyJ,0);assert.equal(x.end.northM,0);assert.equal(x.firstSurgeZero?.timeS,0);assert.ok(Number.isFinite(planarLeg({...defaults,uMps:0,vMps:.1,yawDegS:1,durationS:1},added).end.energyJ));}
});
test('invalid parameters/time/wrench/step reject without changing prior input',()=>{
 const before=JSON.stringify(defaults);for(const patch of [{massKg:0},{yawRadiusM:NaN},{densityKgM3:0},{xCgM:Infinity},{durationS:0},{xN:Infinity},{yawDegS:11}])assert.throws(()=>planarLeg({...defaults,...patch},false));assert.throws(()=>planarLeg(defaults,false,Number.MIN_VALUE));assert.throws(()=>planarDerivative({...state,rRadS:undefined} as unknown as PlanarState,planarMass(defaults,false),zero));assert.equal(JSON.stringify(defaults),before);
});
test('study preserves equal initial conditions and exports all rows with current provenance and model limits',()=>{
 const study=planarStudy({...defaults,durationS:2});assert.equal(study.cases.length,2);assert.equal(study.cases[0].samples[0].uMps,study.cases[1].samples[0].uMps);assert.equal(study.assumptions.fullHydrodynamicModel,false);assert.equal(study.assumptions.appliedToVoyage,false);assert.throws(()=>planarCsv(study,'absent'));const csv=planarCsv(study,'a'.repeat(64));assert.equal(csv.trimEnd().split('\r\n').length,7);assert.equal(csv.split('\r\n')[0].split(',').length,19);assert.match(csv,/full_hydrodynamic_model/);
});

test('coupled inertia has the same longitudinal reduction as the published constrained surge balance',()=>{const s={...state,uMps:10/3.6,vMps:0,rRadS:0},f=surgeForces({uMps:s.uMps,nRps:-3.5,densityKgM3:1000}).applied!;const d=planarDerivative(s,planarMass(defaults,true),{xN:f.netN,yN:0,originMomentNm:0});near(d.uMps,f.accelerationMps2,1e-12);near(d.vMps,0);near(d.rRadS,0);});
