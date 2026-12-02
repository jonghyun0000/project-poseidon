import test from 'node:test';
import assert from 'node:assert/strict';
import {HULL_SOURCE,lowSpeedHull,crossFlowIntegral,hullSweep,resolveHull} from '../../src/core/low-speed-hull';
const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<=1e-10+1e-10*Math.abs(b),`${a} != ${b}`);
test('published models and coefficients remain immutable and source omissions remain null',()=>{
 assert.equal(HULL_SOURCE.models.length,4);assert.ok(Object.isFrozen(HULL_SOURCE.models[0].coefficients));
 assert.equal(resolveHull('sr108').coefficients.crossFlowYaw,1.124);
 for(const m of HULL_SOURCE.models){assert.equal(m.aheadResistance,null);assert.equal(m.asternResistance,null);}
});
test('unknown identifiers and nonfinite or excessive velocities reject before calculation',()=>{
 for(const id of [null,undefined,'__proto__','constructor','berlin',3])assert.throws(()=>lowSpeedHull(id,{uMps:0,vMps:0,yawRadS:0}));
 for(const key of ['uMps','vMps','yawRadS'])for(const value of [NaN,Infinity,-Infinity,3,-3])assert.throws(()=>lowSpeedHull('pcc',{uMps:0,vMps:0,yawRadS:0,[key]:value}));
});
test('rest is zero without speed division and pure sway follows closed form',()=>{
 for(const m of HULL_SOURCE.models){const z=lowSpeedHull(m.id,{uMps:0,vMps:0,yawRadS:0});Object.values(z.total).forEach(v=>close(v!,0));assert.equal(z.coverage.rPrime,null);
 for(const v of [-.3,.3]){const a=lowSpeedHull(m.id,{uMps:0,vMps:v,yawRadS:0});close(a.total.sway,-.5*m.lengthM*m.draftM*m.coefficients.crossFlowDrag*Math.abs(v)*v);close(a.total.yaw,0);}}
});
test('pure yaw agrees with Eq10/13 CrN squared over 32, for both signs',()=>{
 for(const m of HULL_SOURCE.models)for(const r of [-.2,.2]){const a=lowSpeedHull(m.id,{uMps:0,vMps:0,yawRadS:r});close(a.total.sway,0);close(a.total.yaw,-.5*m.lengthM**4*m.draftM*m.coefficients.crossFlowDrag*m.coefficients.crossFlowYaw**2*Math.abs(r)*r/32);assert.equal(a.coverage.position,'zero-translation-analytic-extension');}
});
test('integral handles interior root, endpoint root and constant flow without discontinuity',()=>{
 for(const a of [-2,-1,0,1,2]){close(crossFlowIntegral(a,0),Math.abs(a)*a);close(crossFlowIntegral(a,0,true),0);}
 close(crossFlowIntegral(0,2),0);close(crossFlowIntegral(0,2,true),4/32);
 close(crossFlowIntegral(1,2),4/3);close(crossFlowIntegral(1,2,true),1/3);
 close(crossFlowIntegral(-1,2),-4/3);close(crossFlowIntegral(-1,2,true),1/3);
});
test('lateral reflection and positive speed scaling obey symmetry and quadratic homogeneity',()=>{
 for(const m of HULL_SOURCE.models)for(const u of [-.4,0,.4]){const a=lowSpeedHull(m.id,{uMps:u,vMps:.2,yawRadS:.1}),b=lowSpeedHull(m.id,{uMps:u,vMps:-.2,yawRadS:-.1}),c=lowSpeedHull(m.id,{uMps:2*u,vMps:.4,yawRadS:.2});close(b.total.sway,-a.total.sway);close(b.total.yaw,-a.total.yaw);close(b.components.surgeCoupling,a.components.surgeCoupling);close(c.total.sway,4*a.total.sway);close(c.total.yaw,4*a.total.yaw);}
});
test('u=0 is continuous for lateral forces while missing surge never silently becomes a resistance fit',()=>{
 for(const m of HULL_SOURCE.models){const z=lowSpeedHull(m.id,{uMps:0,vMps:.2,yawRadS:.1});for(const u of [-1e-12,1e-12]){const a=lowSpeedHull(m.id,{uMps:u,vMps:.2,yawRadS:.1});close(a.total.sway,z.total.sway);close(a.total.yaw,z.total.yaw);assert.equal(a.total.surge,null);assert.equal(a.capabilities.motionIntegration,false);}}
});
test('coordinate extent flag does not grant physical validation and survey sweep includes exact zero',()=>{
 assert.equal(lowSpeedHull('sr108',{uMps:1,vMps:0,yawRadS:.1}).coverage.position,'within-published-coordinate-extents');
 assert.equal(lowSpeedHull('sr108',{uMps:.01,vMps:0,yawRadS:.1}).coverage.position,'outside-published-coordinate-extents');
 const sweep=hullSweep('pcc',{uMps:0,vMps:.2,yawRadS:.1});assert.equal(sweep.length,101);assert.equal(sweep[50].input.uMps,0);assert.ok(sweep.every(s=>s.coverage.physicalValidationAccepted===false&&Number.isFinite(s.total.yaw)));
});
