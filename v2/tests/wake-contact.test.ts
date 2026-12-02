import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createOcean,createWake} from '../src/render/ocean';
import {approximateWaterline,halfBreadthAt,sliceWaterline} from '../src/render/waterline';
import type {RenderFrame} from '../src/render/types';

const HEADING_DEG=28,HEADING=HEADING_DEG*Math.PI/180;
const frame=(elapsedS:number,speedMps:number):RenderFrame=>({elapsedS,speedMps,headingDeg:HEADING_DEG,rudderDeg:0,lat:35,lon:129,hsM:1.5,periodS:10,fromDeg:80});
const flat=()=>({h:0});
function boxHull(lengthM:number,beamM:number,sinkM:number){
  const root=new T.Group(),hull=new T.Mesh(new T.BoxGeometry(beamM,6,lengthM),new T.MeshBasicMaterial());hull.name='curved-hull';root.add(hull);root.position.y=sinkM;return {root,hull};
}
/** Run a straight track and return the drawn vertices in the ship frame. */
function straightRun(wake:ReturnType<typeof createWake>,lengthM:number,beamM:number,speedMps:number,seconds:number){
  let x=0,z=0;
  for(let t=0;t<=seconds+1e-9;t+=.25){x=speedMps*t*Math.sin(HEADING);z=speedMps*t*Math.cos(HEADING);wake.update(frame(t,speedMps),new T.Vector2(x,z),lengthM,beamM,flat);}
  const position=wake.mesh.geometry.getAttribute('position'),index=wake.mesh.geometry.getIndex()!,used=new Set<number>(),vertices:{along:number;lateral:number;y:number}[]=[];
  for(let i=0;i<wake.mesh.geometry.drawRange.count;i++)used.add(index.getX(i));
  for(const i of used){const wx=position.getX(i),wz=position.getZ(i);vertices.push({along:wx*Math.sin(HEADING)+wz*Math.cos(HEADING),lateral:wx*Math.cos(HEADING)-wz*Math.sin(HEADING),y:position.getY(i)});}
  return vertices;
}

test('waterline slice follows the hull mesh at the still-water plane and ignores the display pose',()=>{
  const {root,hull}=boxHull(40,10,-1),pose=new T.Group();pose.add(root);
  const level=sliceWaterline(root,[hull])!;
  assert.equal(level.source,'hull-mesh-slice');assert.ok(Math.abs(level.zMin+20)<1e-9&&Math.abs(level.zMax-20)<1e-9&&Math.abs(level.maxHalf-5)<1e-9);
  assert.ok(Math.abs(halfBreadthAt(level,0)-5)<1e-9);assert.equal(halfBreadthAt(level,20.01),0);assert.equal(halfBreadthAt(level,-20.01),0);
  // Pitch, roll and heave belong to the pose group and must not move the outline.
  pose.rotation.set(.018,1.3,.023);pose.position.y=.4;pose.updateMatrixWorld(true);
  assert.deepEqual(sliceWaterline(root,[hull]),level);
  // A hull lifted clear of the water has no waterline; the caller keeps its fallback.
  root.position.y=5;assert.equal(sliceWaterline(root,[hull]),null);
  hull.geometry.dispose();
});

test('waterline slice narrows toward a pointed bow and the fallback outline is closed at both ends',()=>{
  const shape=new T.Shape();shape.moveTo(-4,-15);shape.lineTo(4,-15);shape.lineTo(4,5);shape.lineTo(0,15);shape.lineTo(-4,5);shape.closePath();
  const geometry=new T.ExtrudeGeometry(shape,{depth:6,bevelEnabled:false});geometry.rotateX(-Math.PI/2);geometry.translate(0,-3,0);
  const root=new T.Group(),hull=new T.Mesh(geometry,new T.MeshBasicMaterial());root.add(hull);
  const outline=sliceWaterline(root,[hull])!;
  // rotateX(-90 deg) maps the shape's +y to -z: the pointed end is at z=-15.
  assert.ok(Math.abs(outline.zMin+15)<1e-6&&Math.abs(outline.zMax-15)<1e-6&&Math.abs(outline.maxHalf-4)<1e-6);
  assert.ok(halfBreadthAt(outline,-13)<halfBreadthAt(outline,-8));assert.ok(halfBreadthAt(outline,-8)<halfBreadthAt(outline,-2));
  assert.ok(Math.abs(halfBreadthAt(outline,10)-4)<1e-6);
  const fallback=approximateWaterline(399,61);
  assert.equal(fallback.source,'length-beam-approximation');assert.ok(fallback.maxHalf<=30.5+1e-9&&fallback.maxHalf>28);
  assert.equal(halfBreadthAt(fallback,fallback.zMax),0);assert.equal(halfBreadthAt(fallback,fallback.zMin),0);
  assert.ok(halfBreadthAt(fallback,fallback.zMax-5)<halfBreadthAt(fallback,fallback.zMax-60));
  geometry.dispose();
});

test('foam sheets stay outside the supplied hull outline and reach it without a gap',()=>{
  const {root,hull}=boxHull(40,10,-1),outline=sliceWaterline(root,[hull])!,wake=createWake();wake.setHull(outline);
  const vertices=straightRun(wake,40,10,9,60);
  assert.ok(vertices.length>200);assert.ok(vertices.every(v=>Number.isFinite(v.along)&&Number.isFinite(v.lateral)&&Number.isFinite(v.y)));
  // Ahead of the stern emission point every vertex is a bow arm or a contact strip.
  const alongside=vertices.filter(v=>v.along>outline.zMin+1.5&&v.along<outline.zMax-1.5);
  assert.ok(alongside.length>60);
  for(const v of alongside)assert.ok(Math.abs(v.lateral)>=halfBreadthAt(outline,v.along)-.1-1e-6,'vertex inside hull at '+v.along+','+v.lateral);
  // The inner edge of the contact strips sits on the outline (0.1 m inside), not away from it.
  const nearest=Math.min(...alongside.map(v=>Math.abs(v.lateral)-halfBreadthAt(outline,v.along)));
  assert.ok(nearest<=-.1+1e-6);
  assert.equal(wake.diagnostics().hullOutline?.source,'hull-mesh-slice');assert.equal(wake.diagnostics().skippedSegments,0);
  wake.dispose();hull.geometry.dispose();
});

test('foam strength follows speed: none at rest, restrained at dead slow, full at sea speed',()=>{
  const strength=(speed:number)=>{const wake=createWake();straightRun(wake,399,61,speed,60);const d=wake.diagnostics();wake.dispose();return d;};
  const rest=strength(0),slow=strength(2.26),sea=strength(10.05);
  assert.equal(rest.opacityMax,0);assert.equal(rest.segmentCount,0);
  assert.ok(slow.opacityMax>0&&slow.opacityMax<.25,'dead slow '+slow.opacityMax);
  assert.ok(sea.opacityMax>.8,'sea speed '+sea.opacityMax);
  // Without a hull mesh the wake reports that it used the length/beam approximation.
  assert.equal(sea.hullOutline?.source,'length-beam-approximation');
  assert.ok(sea.sternBand.overBeamAt2s!>=.6&&sea.sternBand.overBeamAt2s!<=1,'stern band over beam '+sea.sternBand.overBeamAt2s);
});

test('the live end of the sheet reaches the hull between fixed samples and leaves the stored history unchanged',()=>{
  const wake=createWake(),length=399,beam=61,speed=9;
  for(let t=0;t<=30+1e-9;t+=.25)wake.update(frame(t,speed),new T.Vector2(speed*t*Math.sin(HEADING),speed*t*Math.cos(HEADING)),length,beam,flat);
  const hash=wake.diagnostics().historyHash,count=wake.diagnostics().pointCount;
  // 0.2 s after the last fixed sample: nothing new is stored, but the sheet is drawn to the present stern.
  const t=30.2;wake.update(frame(t,speed),new T.Vector2(speed*t*Math.sin(HEADING),speed*t*Math.cos(HEADING)),length,beam,flat);
  assert.equal(wake.diagnostics().historyHash,hash);assert.equal(wake.diagnostics().pointCount,count);
  // The stern band is written first: four quads per joined pair, the live pair included.
  const position=wake.mesh.geometry.getAttribute('position');let sternmost=-Infinity;
  for(let i=0;i<count*4*4;i++)sternmost=Math.max(sternmost,position.getX(i)*Math.sin(HEADING)+position.getZ(i)*Math.cos(HEADING));
  assert.ok(Math.abs(sternmost+length*.477)<1e-3,'sheet ends '+(sternmost+length*.477)+' m from the stern point');
  wake.dispose();
});

test('hull-contact and plating foam advance between wake samples at ship speed in both directions',()=>{
  for(const speed of [10,-10]){
    const wake=createWake(),length=40,beam=10;
    const {root,hull}=boxHull(length,beam,-1);
    wake.setHull(sliceWaterline(root,[hull]));
    function drawAt(t:number){
      wake.update({...frame(t,speed),headingDeg:0},new T.Vector2(0,t*speed),length,beam,flat);
      const geometry=wake.mesh.geometry,uv=geometry.getAttribute('foamUV'),index=geometry.getIndex()!;
      const positions=geometry.getAttribute('position');
      // The plating strip stops short of the trailing end. Walking back from its
      // last corner finds the contact strip at the trailing end of the waterline.
      let contact=NaN;
      for(let i=geometry.drawRange.count-1;i>=0;i--){
        const j=index.getX(i);
        if(positions.getZ(j)===-Math.sign(speed)*length/2&&uv.getX(j)===1){contact=uv.getY(j);break;}
      }
      return [contact,uv.getY(index.getX(geometry.drawRange.count-1))];
    }
    for(let t=0;t<5;t+=.5)drawAt(t);
    const start=drawAt(5),firstHash=wake.diagnostics().historyHash;
    for(const t of [5.1,5.2,5.3,5.4,5.5]){
      const drawn=drawAt(t);
      for(let i=0;i<drawn.length;i++)assert.ok(Math.abs(drawn[i]-start[i]-Math.abs(speed)*(t-5))<1e-4,
        `speed ${speed}, strip ${i}, t=${t}: advanced ${drawn[i]-start[i]} m`);
      assert.deepEqual(drawAt(t),drawn);
      if(t<5.5)assert.equal(wake.diagnostics().historyHash,firstHash);
    }
    wake.dispose();hull.geometry.dispose();(hull.material as T.Material).dispose();
  }
});

test('plating run-up is absent at rest, capped by the beam, and leans with the section sliced above the water',()=>{
  const wake=createWake();straightRun(wake,399,61,0,20);assert.equal(wake.diagnostics().runUp.maxHeightM,0);wake.dispose();
  // Berlin-sized hull at 19.5 kn: an authored share of V^2/2g, well below the 0.12 B cap.
  const large=createWake();straightRun(large,399,61,10.05,60);const big=large.diagnostics().runUp;large.dispose();
  assert.ok(Math.abs(big.headM-10.05*10.05/(2*9.80665))<1e-9);assert.ok(big.maxHeightM>1&&big.maxHeightM<big.headM*.52);
  // A 7.1 m beam craft at 26.5 kn would get 9.5 m from speed alone; the beam cap holds it under a metre.
  const small=createWake();straightRun(small,42.8,7.1,13.63,40);const craft=small.diagnostics().runUp;small.dispose();
  assert.ok(Math.abs(craft.headM-7.1*.12)<1e-9);assert.ok(craft.maxHeightM<.45);
  // With a flared section 2.5 m above the water the top edge moves outboard; the foot stays on the waterline.
  const {root,hull}=boxHull(40,10,-1),outline=sliceWaterline(root,[hull])!,flared={...outline,half:outline.half.map(v=>v+1),maxHalf:outline.maxHalf+1};
  const upright=createWake();upright.setHull(outline);const a=straightRun(upright,40,10,9,30);upright.dispose();
  const leaning=createWake();leaning.setHull(outline,{outline:flared,heightM:2.5});const b=straightRun(leaning,40,10,9,30);assert.equal(leaning.diagnostics().runUp.leansWithUpperSlice,true);leaning.dispose();
  const raised=(v:{along:number;lateral:number;y:number}[])=>v.filter(p=>p.y>.2&&Math.abs(p.along)<18);
  assert.ok(raised(a).length>20&&raised(a).every(p=>Math.abs(Math.abs(p.lateral)-5.06)<1e-6));
  assert.ok(raised(b).every(p=>Math.abs(p.lateral)>5.06-1e-6&&Math.abs(p.lateral)<=6.06+1e-6)&&raised(b).some(p=>Math.abs(p.lateral)>5.1));
  hull.geometry.dispose();
});

test('the sea binds its hull stand-in only with an outline and a positive side height, and the caller can switch it off',()=>{
  const ocean=createOcean(),outline=approximateWaterline(399,61);
  assert.deepEqual([ocean.diagnostics().hullReflection.bound,ocean.diagnostics().hullReflection.active],[false,false]);
  ocean.setHull(outline,0);assert.equal(ocean.diagnostics().hullReflection.bound,false);
  ocean.setHull(outline,17.3,new T.Color('#17232a'));assert.deepEqual([ocean.diagnostics().hullReflection.bound,ocean.diagnostics().hullReflection.active,ocean.diagnostics().hullReflection.topM],[true,true,17.3]);
  ocean.setHullActive(false);assert.equal(ocean.diagnostics().hullReflection.active,false);
  ocean.setHullActive(true);assert.equal(ocean.diagnostics().hullReflection.active,true);
  // The displayed height field is untouched by the reflection stand-in.
  ocean.update(frame(32,9),new T.Vector2(4500000,2200000));const sample=ocean.sample(40,170);ocean.setHull(null);assert.deepEqual(ocean.sample(40,170),sample);assert.equal(ocean.diagnostics().hullReflection.bound,false);
  ocean.dispose();
});

test('night exposure scales only the displayed foam and hull radiance, including on vessel changes',()=>{
  const ocean=createOcean(),wake=createWake(),outline=approximateWaterline(40,10);
  const daylight=new T.Color(.5,.25,1);
  ocean.setHull(outline,3,daylight);ocean.update(frame(20,8),new T.Vector2(4,8));
  straightRun(wake,40,10,8,8);
  const waves=ocean.coefficientSnapshot(),hash=wake.diagnostics().historyHash,opacity=wake.diagnostics().opacityMax;
  for(const level of [.02,.5,1]){
    ocean.setLightLevel(level);wake.setLightLevel(level);
    assert.deepEqual(ocean.diagnostics().hullReflection.linearRadiance,[.5*level,.25*level,level]);
    assert.equal(wake.mesh.material.uniforms.uLightLevel.value,level);
    assert.deepEqual(ocean.coefficientSnapshot(),waves);
    assert.equal(wake.diagnostics().historyHash,hash);assert.equal(wake.diagnostics().opacityMax,opacity);
  }
  ocean.setLightLevel(.25);ocean.setHull(null);ocean.setHull(outline,4,new T.Color(1,.5,.25));
  assert.deepEqual(ocean.diagnostics().hullReflection.linearRadiance,[.25,.125,.0625]);
  ocean.dispose();wake.dispose();
});
