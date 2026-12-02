import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { createTextureSourcePool, vesselTextureSourceStats, type VesselTextureKind } from '../src/render/texture-source-pool';
import { buildVessel, type VesselModel } from '../src/render/vessel';
import type { RenderShip } from '../src/render/types';

const source=(kind:VesselTextureKind)=>({kind,width:512,height:256});

test('same kind shares one source while different kinds stay distinct and bounded',()=>{
  const pool=createTextureSourcePool(source),paint=pool.acquire('paint'),second=pool.acquire('paint'),deck=pool.acquire('deck'),container=pool.acquire('container');
  assert.equal(paint.source,second.source);assert.notEqual(paint.source,deck.source);assert.notEqual(deck.source,container.source);
  assert.equal(pool.inspect().entryCount,3);assert.equal(pool.inspect().totalRefs,4);assert.equal(pool.inspect().sourceRgbaBytes,1_572_864);assert.equal(pool.inspect().creations,3);
  for(const lease of [paint,second,deck,container])lease.release();
  assert.equal(pool.inspect().entryCount,0);assert.equal(pool.inspect().totalRefs,0);assert.equal(pool.inspect().sourceRgbaBytes,0);
});

test('leases release once in any owner order and preserve another live lease',()=>{
  const pool=createTextureSourcePool(source),first=pool.acquire('deck'),second=pool.acquire('deck'),third=pool.acquire('deck');
  second.release();second.release();assert.equal(pool.inspect().totalRefs,2);assert.equal(pool.inspect().releases,1);
  first.release();assert.equal(pool.inspect().entryCount,1);assert.equal(third.source.width,512);assert.equal(third.source.height,256);
  third.release();third.release();assert.equal(pool.inspect().entryCount,0);assert.equal(pool.inspect().releases,3);
});

test('a stale lease cannot remove a newly generated source after the last release',()=>{
  const pool=createTextureSourcePool(source),first=pool.acquire('container'),oldGeneration=pool.inspect().entries[0].generation;
  first.release();const next=pool.acquire('container');assert.notEqual(next.source,first.source);assert.ok(pool.inspect().entries[0].generation>oldGeneration);
  first.release();assert.equal(pool.inspect().totalRefs,1);assert.equal(pool.inspect().entryCount,1);assert.equal(next.source.width,512);
  next.release();assert.equal(pool.inspect().entryCount,0);
});

test('factory failure is atomic and retry creates only one complete new entry',()=>{
  let shouldFail=true;
  const pool=createTextureSourcePool(kind=>{if(kind==='container'&&shouldFail)throw new Error('intentional factory failure');return source(kind);});
  const paint=pool.acquire('paint'),before=pool.inspect();assert.throws(()=>pool.acquire('container'),/intentional factory failure/);
  assert.deepEqual(pool.inspect().entries,before.entries);assert.equal(pool.inspect().totalRefs,1);assert.equal(pool.inspect().creations,1);assert.equal(pool.inspect().failures,1);
  shouldFail=false;const container=pool.acquire('container');assert.equal(pool.inspect().creations,2);assert.equal(pool.inspect().totalRefs,2);
  paint.release();container.release();assert.equal(pool.inspect().entryCount,0);
});

test('unsupported runtime keys and wrong source dimensions cannot expand the pool',()=>{
  let calls=0;const pool=createTextureSourcePool(kind=>{calls++;return source(kind);});
  for(const key of ['other','toString','__proto__','',null,undefined,1])assert.throws(()=>pool.acquire(key as VesselTextureKind),/Invalid vessel texture source kind/);
  assert.equal(calls,0);assert.equal(pool.inspect().entryCount,0);
  const invalid=createTextureSourcePool(()=>({width:1024,height:256}));assert.throws(()=>invalid.acquire('paint'),/dimensions/);assert.equal(invalid.inspect().entryCount,0);assert.equal(invalid.inspect().totalRefs,0);
});

test('reentrant same-key creation fails without leaving a half-built entry',()=>{
  let enter=()=>{};const pool=createTextureSourcePool(kind=>{enter();return source(kind);});enter=()=>{pool.acquire('paint');};
  assert.throws(()=>pool.acquire('paint'),/Reentrant/);assert.equal(pool.inspect().entryCount,0);assert.equal(pool.inspect().totalRefs,0);
  enter=()=>{};const lease=pool.acquire('paint');assert.equal(pool.inspect().entryCount,1);lease.release();
});

test('inspection is serializable, defensive and contains no source object',()=>{
  const pool=createTextureSourcePool(source),lease=pool.acquire('paint'),stats=pool.inspect();assert.deepEqual(JSON.parse(JSON.stringify(stats)),stats);
  assert.equal('source' in stats.entries[0],false);stats.entries[0].refs=999;stats.entries.length=0;stats.entryCount=99;
  assert.equal(pool.inspect().entries[0].refs,1);assert.equal(pool.inspect().entryCount,1);lease.release();
});

// Minimal CPU-only canvas fixture. Real pixels are verified separately in Chrome;
// these tests exercise Three wrappers and constructor/disposal ownership, no GPU.
function fakeDocument(throwOnCanvas=Infinity){
  let created=0,fillRectCalls=0;
  const canvases:{width:number;height:number;getContext:()=>unknown}[]=[];
  return {canvases,get created(){return created;},get fillRectCalls(){return fillRectCalls;},document:{createElement(tag:string){
    assert.equal(tag,'canvas');if(++created===throwOnCanvas)throw new Error('intentional canvas failure');
    const context={fillRect(){fillRectCalls++;},createLinearGradient(){return {addColorStop(){}};},strokeRect(){},fillText(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}};
    const canvas={width:0,height:0,getContext:()=>context};canvases.push(canvas);return canvas;
  }}};
}
function installDocument(value:unknown){
  const old=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{value,configurable:true,writable:true});
  return ()=>{if(old)Object.defineProperty(globalThis,'document',old);else delete (globalThis as {document?:unknown}).document;};
}
const ship=(id='test-tanker',style='tanker'):RenderShip=>({id,name:id,style,lengthM:300,beamM:50});
function hullPaint(model:VesselModel){return (model.root.getObjectByName('curved-hull') as T.Mesh).material as T.MeshStandardMaterial;}

test('real models share CPU canvases but own independent texture wrappers and Three Sources',()=>{
  assert.equal(vesselTextureSourceStats().entryCount,0);const dom=fakeDocument(),restore=installDocument(dom.document);let first:VesselModel|undefined,second:VesselModel|undefined;
  try{
    first=buildVessel(ship('first'),14);second=buildVessel(ship('second'),12);
    const a=hullPaint(first),b=hullPaint(second);assert.equal(a.map!.image,b.map!.image);assert.notEqual(a.map,b.map);assert.notEqual(a.bumpMap,b.bumpMap);assert.notEqual(a.map!.source,b.map!.source);assert.notEqual(a.map!.source,a.bumpMap!.source);
    assert.equal(a.map!.colorSpace,T.SRGBColorSpace);assert.equal(a.map!.anisotropy,4);assert.equal(a.bumpMap!.colorSpace,T.NoColorSpace);assert.equal(a.bumpScale,.014);
    assert.equal(dom.created,2);assert.equal(dom.fillRectCalls,2*3601);assert.equal(vesselTextureSourceStats().entryCount,2);assert.equal(vesselTextureSourceStats().totalRefs,4);
    const shared=a.map!.image;first.dispose();first.dispose();assert.equal(vesselTextureSourceStats().totalRefs,2);assert.equal(shared.width,512);assert.equal(shared.height,256);assert.equal(b.map!.image,shared);
    second.dispose();second.dispose();assert.equal(vesselTextureSourceStats().entryCount,0);assert.equal(vesselTextureSourceStats().totalRefs,0);assert.equal(shared.width,512);assert.equal(shared.height,256);
  }finally{first?.dispose();second?.dispose();restore();}
});

test('Berlin disposes all seven wrappers including private deck before dropping source leases',()=>{
  assert.equal(vesselTextureSourceStats().entryCount,0);const dom=fakeDocument(),restore=installDocument(dom.document),original=T.Texture.prototype.dispose,disposals=new Set<T.Texture>();let model:VesselModel|undefined;
  T.Texture.prototype.dispose=function(){assert.ok(vesselTextureSourceStats().totalRefs>0);assert.equal(disposals.has(this),false);disposals.add(this);original.call(this);};
  try{
    model=buildVessel({...ship('berlin','container'),name:'Berlin Express',lengthM:399.8,beamM:61},14);
    assert.equal(dom.created,4);assert.equal(vesselTextureSourceStats().entryCount,3);assert.equal(vesselTextureSourceStats().totalRefs,3);
    // The current hatch covers use deck. Simulate a later material replacement
    // so this test specifically covers private, no-longer-reachable ownership.
    const deckSource=dom.canvases[1],paint=hullPaint(model);model.root.traverse(object=>{const mesh=object as T.Mesh;if(mesh.material)mesh.material=Array.isArray(mesh.material)?mesh.material.map(mat=>(mat as T.MeshStandardMaterial).map?.image===deckSource?paint:mat):(mesh.material as T.MeshStandardMaterial).map?.image===deckSource?paint:mesh.material;});
    const visible=new Set<T.Texture>();model.root.traverse(object=>{const mesh=object as T.Mesh;if(mesh.material)for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material])for(const value of Object.values(mat))if(value instanceof T.Texture)visible.add(value);});
    assert.equal(visible.size,5);model.dispose();assert.equal(disposals.size,7);assert.equal(vesselTextureSourceStats().entryCount,0);
    const privateDeck=[...disposals].filter(texture=>!visible.has(texture));assert.equal(privateDeck.length,2);assert.equal(privateDeck[0].image,privateDeck[1].image);
    model.dispose();assert.equal(disposals.size,7);
  }finally{model?.dispose();T.Texture.prototype.dispose=original;restore();}
});

test('failure after the first source rolls back its wrappers and lease with an empty registry',()=>{
  assert.equal(vesselTextureSourceStats().entryCount,0);const dom=fakeDocument(2),restore=installDocument(dom.document),original=T.Texture.prototype.dispose;let disposals=0;
  T.Texture.prototype.dispose=function(){disposals++;assert.equal(vesselTextureSourceStats().totalRefs,1);original.call(this);};
  try{
    assert.throws(()=>buildVessel(ship(),14),/intentional canvas failure/);assert.equal(disposals,2);assert.equal(vesselTextureSourceStats().entryCount,0);assert.equal(vesselTextureSourceStats().totalRefs,0);
  }finally{T.Texture.prototype.dispose=original;restore();}
});

test('a failed new container source preserves an existing model, images and reference counts',()=>{
  assert.equal(vesselTextureSourceStats().entryCount,0);const dom=fakeDocument(3),restore=installDocument(dom.document);let active:VesselModel|undefined;
  try{
    active=buildVessel(ship('active'),14);const before=vesselTextureSourceStats(),paint=hullPaint(active),image=paint.map!.image,parent=new T.Group();parent.add(active.root);
    assert.throws(()=>buildVessel({...ship('berlin','container'),lengthM:399.8,beamM:61},14),/intentional canvas failure/);
    assert.deepEqual(vesselTextureSourceStats().entries,before.entries);assert.equal(vesselTextureSourceStats().totalRefs,2);assert.equal(parent.children[0],active.root);assert.equal(paint.map!.image,image);assert.equal(image.width,512);assert.equal(image.height,256);
    active.dispose();assert.equal(vesselTextureSourceStats().entryCount,0);
  }finally{active?.dispose();restore();}
});

test('texture disposal listeners cannot prevent other wrappers or source leases from releasing',()=>{
  assert.equal(vesselTextureSourceStats().entryCount,0);const dom=fakeDocument(),restore=installDocument(dom.document);let model:VesselModel|undefined;
  try{
    model=buildVessel(ship(),14);const paint=hullPaint(model);let bumpDisposed=0;paint.map!.addEventListener('dispose',()=>{throw new Error('intentional dispose listener');});paint.bumpMap!.addEventListener('dispose',()=>{bumpDisposed++;});
    assert.throws(()=>model!.dispose(),/intentional dispose listener/);assert.equal(bumpDisposed,1);assert.equal(vesselTextureSourceStats().entryCount,0);assert.equal(vesselTextureSourceStats().totalRefs,0);assert.doesNotThrow(()=>model!.dispose());
  }finally{model?.dispose();restore();}
});
