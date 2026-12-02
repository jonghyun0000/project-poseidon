import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createVesselCache,estimateVesselResources,vesselCacheKey,VESSEL_CACHE_LIMITS,type VesselResourceEstimate} from '../src/render/vessel-cache';
import type {RenderShip} from '../src/render/types';

const ship=(id='a'):RenderShip=>({id,name:`Ship ${id}`,style:'container',lengthM:399,beamM:61,color:'#123456'});
const cost=(estimatedBytes:number):VesselResourceEstimate=>({estimatedBytes,cpuBufferBytes:0,gpuBufferBytes:0,imageBytes:0,textureRgbaMipBytes:0,builderRetainedReserveBytes:0,geometryCount:0,materialCount:0,textureCount:0,imageCount:0});
function fixtures(sizes:Record<string,number>={}){
  const made:{root:T.Group;id:string;draftM:number;disposed:number;dispose():void}[]=[];
  const build=(value:RenderShip,draftM:number)=>{
    const model={root:new T.Group(),id:value.id,draftM,disposed:0,dispose(){this.disposed++;this.root.removeFromParent();}};
    model.root.name=value.name;model.root.position.y=16.3-draftM;made.push(model);return model;
  };
  return {made,build,estimate:(model:ReturnType<typeof build>)=>cost(sizes[model.id]??1)};
}

test('all seven visual inputs invalidate the key without delimiter collisions',()=>{
  const base=ship(),key=vesselCacheKey(base,14);
  for(const changed of [{id:'b'},{name:'Different name'},{style:'tanker'},{lengthM:400},{beamM:60},{color:'#654321'}])assert.notEqual(vesselCacheKey({...base,...changed},14),key);
  assert.notEqual(vesselCacheKey(base,15),key);
  assert.notEqual(vesselCacheKey({...base,id:'a|b',name:'c'},14),vesselCacheKey({...base,id:'a',name:'b|c'},14));
  const {color,...noColor}=base;assert.equal(vesselCacheKey(noColor,14),vesselCacheKey({...noColor,color:undefined},14));
});

test('returning to a recent model retains exact objects and only the active model is attached',()=>{
  const fixture=fixtures(),cache=createVesselCache(fixture.build,{estimate:fixture.estimate}),parent=new T.Group();
  const a=cache.activate(ship('a'),14);parent.add(a.root);const child=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());a.root.add(child);
  const b=cache.activate(ship('b'),14);assert.equal(parent.children.length,0);parent.add(b.root);
  assert.equal(a.disposed,0);assert.equal(cache.activate(ship('a'),14),a);assert.equal(parent.children.length,0);parent.add(a.root);
  assert.equal(a.root.children[0],child);assert.equal(cache.activate({...ship('a')},14),a);assert.equal(parent.children.length,1);
  assert.equal(fixture.made.length,2);assert.equal(cache.inspect().hits,1);assert.equal(cache.inspect().noops,1);
  child.geometry.dispose();(child.material as T.Material).dispose();cache.dispose();
});

test('callers and inspection snapshots cannot mutate a cached key, ship or estimate',()=>{
  const fixture=fixtures(),cache=createVesselCache(fixture.build,{estimate:fixture.estimate}),input=ship('a');
  const original=cache.activate(input,14);input.id='modified';input.lengthM=1;
  const snapshot=cache.inspect();snapshot.entries[0].ship.name='changed';snapshot.entries[0].estimate.estimatedBytes=99;snapshot.limits.maxEntries=0;
  assert.equal(cache.activate(ship('a'),14),original);assert.equal(cache.inspect().entries[0].ship.name,'Ship a');assert.equal(cache.inspect().activeEstimatedBytes,1);assert.equal(cache.inspect().limits.maxEntries,3);
  cache.dispose();
});

test('each changed render field and changed draft creates its own model',()=>{
  for(const update of [{id:'b'},{name:'Renamed'},{style:'tanker'},{lengthM:400},{beamM:60},{color:'#ffffff'},{}]){
    const fixture=fixtures(),cache=createVesselCache(fixture.build,{estimate:fixture.estimate}),a=cache.activate(ship(),14),nextDraft=Object.keys(update).length?14:15;
    const b=cache.activate({...ship(),...update},nextDraft);assert.notEqual(a,b);assert.equal(fixture.made.length,2);assert.equal(b.root.position.y,16.3-nextDraft);
    assert.equal(cache.activate(ship(),14),a);cache.dispose();
  }
});

test('three-entry LRU promotes cache hits, evicts the oldest inactive model and rebuilds evicted keys',()=>{
  const fixture=fixtures(),cache=createVesselCache(fixture.build,{estimate:fixture.estimate});
  const a=cache.activate(ship('a'),14),b=cache.activate(ship('b'),14),c=cache.activate(ship('c'),14);
  assert.equal(cache.activate(ship('a'),14),a);cache.activate(ship('d'),14);
  assert.equal(b.disposed,1);assert.equal(a.disposed,0);assert.equal(c.disposed,0);assert.equal(cache.inspect().entryCount,3);
  const rebuilt=cache.activate(ship('b'),14);assert.notEqual(rebuilt,b);assert.equal(cache.inspect().lastActivation?.recreatedAfterEviction,true);assert.equal(c.disposed,1);
  cache.dispose();assert.ok(fixture.made.every(model=>model.disposed===1));
});

test('inactive byte budget independently evicts models and permits one oversized active model',()=>{
  const fixture=fixtures({a:15,b:6,c:6,huge:50}),cache=createVesselCache(fixture.build,{estimate:fixture.estimate,maxInactiveBytes:20});
  const a=cache.activate(ship('a'),14);cache.activate(ship('b'),14);cache.activate(ship('c'),14);
  assert.equal(a.disposed,1);assert.equal(cache.inspect().inactiveEstimatedBytes,6);assert.equal(cache.inspect().entryCount,2);
  const huge=cache.activate(ship('huge'),14);assert.equal(cache.inspect().activeEstimatedBytes,50);assert.ok(cache.inspect().inactiveEstimatedBytes<=20);assert.equal(huge.disposed,0);
  cache.activate(ship('b'),14);assert.equal(huge.disposed,1);assert.ok(cache.inspect().inactiveEstimatedBytes<=20);cache.dispose();
});

test('failed construction preserves the current attachment, LRU entries and ownership',()=>{
  const fixture=fixtures(),cache=createVesselCache((value,draft)=>{if(value.id==='failure')throw new Error('intentional construction failure');return fixture.build(value,draft);},{estimate:fixture.estimate}),parent=new T.Group();
  cache.activate(ship('a'),14);cache.activate(ship('b'),14);const active=cache.activate(ship('c'),14);parent.add(active.root);const before=cache.inspect();
  assert.throws(()=>cache.activate(ship('failure'),14),/intentional/);
  const after=cache.inspect();assert.deepEqual(after.entries,before.entries);assert.equal(after.activeKey,before.activeKey);assert.equal(parent.children[0],active.root);assert.equal(after.evictions,0);assert.equal(after.disposals,0);assert.equal(after.failures,1);
  cache.dispose();
});

test('failed resource accounting disposes only the new model once and preserves the valid scene',()=>{
  const fixture=fixtures(),cache=createVesselCache(fixture.build,{estimate:model=>model.id==='failure'?cost(NaN):cost(1)}),parent=new T.Group();
  const a=cache.activate(ship('a'),14);parent.add(a.root);
  assert.throws(()=>cache.activate(ship('failure'),14),/resource estimate/);assert.equal(fixture.made[1].disposed,1);assert.equal(a.disposed,0);assert.equal(parent.children[0],a.root);
  cache.dispose();cache.dispose();assert.ok(fixture.made.every(model=>model.disposed===1));
});

test('context loss keeps CPU models but invalidates rendered residency until a new draw',()=>{
  const fixture=fixtures(),cache=createVesselCache(fixture.build,{estimate:fixture.estimate});
  const a=cache.activate(ship('a'),14);cache.markRendered();cache.activate(ship('b'),14);cache.markRendered();
  cache.contextLost();cache.markRendered();assert.ok(cache.inspect().entries.every(entry=>!entry.renderedInCurrentContext));
  cache.contextRestored();assert.equal(cache.inspect().contextEpoch,1);assert.equal(cache.activate(ship('a'),14),a);
  assert.equal(cache.inspect().lastActivation?.kind,'hit');assert.equal(cache.inspect().lastActivation?.renderedInCurrentContext,false);assert.equal(fixture.made.length,2);
  cache.markRendered();assert.equal(cache.inspect().entries.find(entry=>entry.active)?.renderedInCurrentContext,true);assert.equal(cache.inspect().entries.find(entry=>!entry.active)?.renderedInCurrentContext,false);
  cache.dispose();
});

test('eviction, shutdown and repeated shutdown call each owned disposer exactly once',()=>{
  const fixture=fixtures(),cache=createVesselCache(fixture.build,{estimate:fixture.estimate,maxEntries:1}),parent=new T.Group();
  const a=cache.activate(ship('a'),14);parent.add(a.root);const b=cache.activate(ship('b'),14);parent.add(b.root);
  assert.equal(a.disposed,1);cache.dispose();cache.dispose();cache.contextRestored();cache.markRendered();
  assert.equal(b.disposed,1);assert.equal(parent.children.length,0);assert.equal(cache.inspect().entryCount,0);assert.equal(cache.inspect().disposals,2);
  assert.throws(()=>cache.activate(ship('c'),14),/disposed/);assert.equal(fixture.made.length,2);
});

test('resource estimate deduplicates shared buffers, materials and images but counts distinct texture uploads',()=>{
  const root=new T.Group(),geometry=new T.BufferGeometry(),position=new T.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3);
  geometry.setAttribute('position',position);geometry.setAttribute('normal',position);geometry.setIndex([0,1,2]);
  const image={width:8,height:4},map=new T.Texture(image as HTMLCanvasElement),bump=new T.Texture(image as HTMLCanvasElement);bump.generateMipmaps=false;
  const material=new T.MeshStandardMaterial({map,bumpMap:bump});root.add(new T.Mesh(geometry,material),new T.Mesh(geometry,material));
  const estimate=estimateVesselResources(root);
  assert.equal(estimate.geometryCount,1);assert.equal(estimate.materialCount,1);assert.equal(estimate.textureCount,2);assert.equal(estimate.imageCount,1);
  assert.equal(estimate.cpuBufferBytes,42);assert.equal(estimate.gpuBufferBytes,42);assert.equal(estimate.imageBytes,128);assert.equal(estimate.textureRgbaMipBytes,172+128);
  assert.equal(estimate.builderRetainedReserveBytes,1_922_392);assert.equal(estimate.estimatedBytes,42+42+128+300+1_922_392);
  geometry.dispose();material.dispose();map.dispose();bump.dispose();
});

test('interleaved attributes share storage and each instance buffer contributes its own bytes',()=>{
  const root=new T.Group(),geometry=new T.BufferGeometry(),data=new T.InterleavedBuffer(new Float32Array(18),6);
  geometry.setAttribute('position',new T.InterleavedBufferAttribute(data,3,0));geometry.setAttribute('normal',new T.InterleavedBufferAttribute(data,3,3));
  const material=new T.MeshStandardMaterial(),mesh=new T.InstancedMesh(geometry,material,2);root.add(mesh);
  const estimate=estimateVesselResources(root);assert.equal(estimate.cpuBufferBytes,18*4+2*16*4);assert.equal(estimate.gpuBufferBytes,18*4+2*16*4);
  mesh.dispose();geometry.dispose();material.dispose();
});

test('reachable authored deck canvas and both textures are counted once without a duplicate private reserve',()=>{
  const root=new T.Group(),geometry=new T.BoxGeometry(),image={width:512,height:256};
  const map=new T.CanvasTexture(image as HTMLCanvasElement),bump=new T.CanvasTexture(image as HTMLCanvasElement);
  const deck=new T.MeshStandardMaterial({color:'#717e78',roughness:.92,bumpScale:.015,map,bumpMap:bump});
  root.add(new T.Mesh(geometry,deck),new T.Mesh(geometry,deck));
  const result=estimateVesselResources(root);
  assert.equal(result.builderRetainedReserveBytes,0);assert.equal(result.textureCount,2);assert.equal(result.imageCount,1);
  assert.equal(result.imageBytes,524_288);assert.equal(result.textureRgbaMipBytes,1_398_104);
  assert.equal(result.estimatedBytes,result.cpuBufferBytes+result.gpuBufferBytes+1_922_392);
  geometry.dispose();deck.dispose();map.dispose();bump.dispose();
});

test('deck reserve stays when material identity, paired texture source or dimensions cannot be verified',()=>{
  for(const mutation of ['material','missing-bump','different-source','dimensions']){
    const root=new T.Group(),geometry=new T.BoxGeometry(),image={width:512,height:256};
    const map=new T.CanvasTexture(image as HTMLCanvasElement),bump=new T.CanvasTexture(image as HTMLCanvasElement);
    const deck=new T.MeshStandardMaterial({color:'#717e78',roughness:.92,bumpScale:.015,map,bumpMap:bump});
    if(mutation==='material')deck.roughness=.91;
    if(mutation==='missing-bump')deck.bumpMap=null;
    if(mutation==='different-source')bump.image={width:512,height:256};
    if(mutation==='dimensions')image.width=256;
    root.add(new T.Mesh(geometry,deck));assert.equal(estimateVesselResources(root).builderRetainedReserveBytes,1_922_392,mutation);
    geometry.dispose();deck.dispose();map.dispose();bump.dispose();
  }
});

test('invalid limits cannot expand the hard entry or inactive budget ceilings',()=>{
  for(const options of [{maxEntries:0},{maxEntries:4},{maxEntries:1.5},{maxInactiveBytes:-1},{maxInactiveBytes:NaN},{maxInactiveBytes:VESSEL_CACHE_LIMITS.maxInactiveBytes+1}])assert.throws(()=>createVesselCache(fixtures().build,options),/cache limits/);
});
