import {releaseObjectGpuResources} from './context-resources';
import * as T from 'three';
import type { RenderShip } from './types';

export const VESSEL_CACHE_LIMITS = Object.freeze({maxEntries:3,maxInactiveBytes:16*1024*1024});
export interface CacheableVessel {root:T.Group;dispose():void}
export interface VesselResourceEstimate {
  estimatedBytes:number;cpuBufferBytes:number;gpuBufferBytes:number;imageBytes:number;
  textureRgbaMipBytes:number;builderRetainedReserveBytes:number;
  geometryCount:number;materialCount:number;textureCount:number;imageCount:number;
}

function rgbaBytes(width:number,height:number,mipmaps:boolean):number {
  let bytes=0,w=Math.max(1,Math.floor(width)),h=Math.max(1,Math.floor(height));
  do {bytes+=w*h*4;if(!mipmaps||w===1&&h===1)break;w=Math.max(1,Math.floor(w/2));h=Math.max(1,Math.floor(h/2));} while(true);
  return bytes;
}

/** Conservative retained-resource estimate for the authored RGBA canvas models.
 * This is not measured process memory or VRAM. JS/driver/program overhead is excluded.
 * The builder retains its authored deck material in its dispose closure. Reserve its
 * resources only when the exact material and both canvas textures are not reachable.
 */
export function estimateVesselResources(root:T.Object3D):VesselResourceEstimate {
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>();
  const cpuBuffers=new Set<ArrayBufferLike>(),gpuAttributes=new Set<object>(),images=new Set<object>();
  let cpuBufferBytes=0,gpuBufferBytes=0,imageBytes=0,textureRgbaMipBytes=0;
  function cpuArray(array:ArrayBufferView){if(!cpuBuffers.has(array.buffer)){cpuBuffers.add(array.buffer);cpuBufferBytes+=array.buffer.byteLength;}}
  function attribute(value:T.BufferAttribute|T.InterleavedBufferAttribute|null){
    if(!value)return;const storage=value instanceof T.InterleavedBufferAttribute?value.data:value;
    cpuArray(storage.array);if(!gpuAttributes.has(storage)){gpuAttributes.add(storage);gpuBufferBytes+=storage.array.byteLength;}
  }
  root.traverse(object=>{
    const mesh=object as T.Mesh;
    if(mesh.geometry&&!geometries.has(mesh.geometry)){
      geometries.add(mesh.geometry);attribute(mesh.geometry.index);
      Object.values(mesh.geometry.attributes).forEach(attribute);
      Object.values(mesh.geometry.morphAttributes).forEach(list=>list?.forEach(attribute));
    }
    if(mesh.material)for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])materials.add(material);
    if(object instanceof T.InstancedMesh){attribute(object.instanceMatrix);attribute(object.instanceColor);}
  });
  for(const material of materials)for(const value of Object.values(material))if(value instanceof T.Texture)textures.add(value);
  for(const texture of textures){
    const source=texture.source.data;
    for(const image of Array.isArray(source)?source:[source]){
      if(!image||typeof image!=='object')continue;
      const width=Number(image.width),height=Number(image.height);
      if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)continue;
      textureRgbaMipBytes+=rgbaBytes(width,height,texture.generateMipmaps);
      if(!images.has(image)){images.add(image);if(ArrayBuffer.isView(image.data))cpuArray(image.data);else imageBytes+=rgbaBytes(width,height,false);}
    }
  }
  const authoredDeckReachable=[...materials].some(material=>{
    if(!(material instanceof T.MeshStandardMaterial)||material.color.getHexString()!=='717e78'||material.roughness!==.92||material.bumpScale!==.015)return false;
    const map=material.map,bump=material.bumpMap,image=map?.source.data;
    return map instanceof T.CanvasTexture&&bump instanceof T.CanvasTexture&&map!==bump&&image===bump.source.data&&image?.width===512&&image?.height===256;
  });
  const builderRetainedReserveBytes=authoredDeckReachable?0:rgbaBytes(512,256,false)+2*rgbaBytes(512,256,true);
  return {estimatedBytes:cpuBufferBytes+gpuBufferBytes+imageBytes+textureRgbaMipBytes+builderRetainedReserveBytes,cpuBufferBytes,gpuBufferBytes,imageBytes,textureRgbaMipBytes,builderRetainedReserveBytes,geometryCount:geometries.size,materialCount:materials.size,textureCount:textures.size,imageCount:images.size};
}

export function vesselCacheKey(ship:RenderShip,draftM:number):string {
  // JSON escaping prevents delimiter collisions; absent and undefined color are equivalent.
  // Number strings preserve non-finite distinctions without serializing them all as null.
  return JSON.stringify([ship.id,ship.name,ship.style,String(ship.lengthM),String(ship.beamM),ship.color??null,String(draftM)]);
}

interface Entry<M> {key:string;ship:RenderShip;draftM:number;model:M;estimate:VesselResourceEstimate;buildId:number;renderedEpoch:number;disposed:boolean}
interface CacheOptions<M extends CacheableVessel> {
  maxEntries?:number;maxInactiveBytes?:number;
  estimate?:(model:M)=>VesselResourceEstimate;
}

/** Owns every built model. Only the current model may be attached by the caller.
 * Entry/budget limits apply after activation; an atomic miss temporarily builds one
 * additional model so failure cannot remove the current valid scene or cached models.
 */
export function createVesselCache<M extends CacheableVessel>(build:(ship:RenderShip,draftM:number)=>M,options:CacheOptions<M>={}) {
  const maxEntries=options.maxEntries??VESSEL_CACHE_LIMITS.maxEntries,maxInactiveBytes=options.maxInactiveBytes??VESSEL_CACHE_LIMITS.maxInactiveBytes;
  if(!Number.isInteger(maxEntries)||maxEntries<1||maxEntries>3||!Number.isFinite(maxInactiveBytes)||maxInactiveBytes<0||maxInactiveBytes>VESSEL_CACHE_LIMITS.maxInactiveBytes)throw new RangeError('Invalid vessel cache limits');
  const estimate=options.estimate??((model:M)=>estimateVesselResources(model.root));
  const entries=new Map<string,Entry<M>>(),recentEvictions=new Set<string>();
  let active:Entry<M>|null=null,disposed=false,contextAvailable=true,contextEpoch=0,builds=0,hits=0,misses=0,noops=0,evictions=0,disposals=0,failures=0;
  let lastActivation:{key:string;kind:'build'|'hit'|'same';recreatedAfterEviction:boolean;contextEpoch:number;renderedInCurrentContext:boolean;buildId:number}|null=null;
  function release(entry:Entry<M>){if(entry.disposed)return;entry.disposed=true;entry.model.root.removeFromParent();entry.model.dispose();disposals++;}
  const inactiveBytes=()=>[...entries.values()].reduce((sum,entry)=>sum+(entry===active?0:entry.estimate.estimatedBytes),0);
  function trim(){
    while(entries.size>maxEntries||inactiveBytes()>maxInactiveBytes){
      const oldest=[...entries.values()].find(entry=>entry!==active);if(!oldest)break;
      entries.delete(oldest.key);evictions++;recentEvictions.delete(oldest.key);recentEvictions.add(oldest.key);
      if(recentEvictions.size>64)recentEvictions.delete(recentEvictions.values().next().value!);
      release(oldest);
    }
  }
  function activate(value:RenderShip,draftM:number):M {
    if(disposed)throw new Error('Vessel cache is disposed');
    const key=vesselCacheKey(value,draftM);
    if(active?.key===key){noops++;lastActivation={key,kind:'same',recreatedAfterEviction:false,contextEpoch,renderedInCurrentContext:contextAvailable&&active.renderedEpoch===contextEpoch,buildId:active.buildId};return active.model;}
    let next=entries.get(key);const hit=!!next,recreated=recentEvictions.has(key);
    if(!next){
      const ship=Object.freeze({id:value.id,name:value.name,style:value.style,lengthM:value.lengthM,beamM:value.beamM,color:value.color});
      let model:M|undefined;
      try {
        model=build(ship,draftM);const cost=estimate(model);
        if(!Number.isFinite(cost.estimatedBytes)||cost.estimatedBytes<0)throw new RangeError('Invalid vessel resource estimate');
        next={key,ship,draftM,model,estimate:{...cost},buildId:++builds,renderedEpoch:-1,disposed:false};
      }catch(error){failures++;if(model){model.root.removeFromParent();model.dispose();disposals++;}throw error;}
      misses++;
    }else hits++;
    active?.model.root.removeFromParent();next.model.root.removeFromParent();active=next;
    entries.delete(key);entries.set(key,next);trim();
    lastActivation={key,kind:hit?'hit':'build',recreatedAfterEviction:!hit&&recreated,contextEpoch,renderedInCurrentContext:contextAvailable&&next.renderedEpoch===contextEpoch,buildId:next.buildId};
    return next.model;
  }
  function markRendered(){if(!disposed&&contextAvailable&&active)active.renderedEpoch=contextEpoch;}
  function contextLost(){if(disposed||!contextAvailable)return;contextAvailable=false;releaseObjectGpuResources([...entries.values()].map(entry=>entry.model.root));}
  function contextRestored(){if(!disposed){contextEpoch++;contextAvailable=true;}}
  function inspect(){
    const retained=[...entries.values()];
    return {limits:{maxEntries,maxInactiveBytes},entryCount:entries.size,inactiveCount:entries.size-(active?1:0),inactiveEstimatedBytes:inactiveBytes(),activeEstimatedBytes:active?.estimate.estimatedBytes??0,totalEstimatedBytes:retained.reduce((sum,entry)=>sum+entry.estimate.estimatedBytes,0),activeKey:active?.key??null,contextEpoch,contextAvailable,builds,hits,misses,noops,evictions,disposals,failures,disposed,lastActivation:lastActivation?{...lastActivation}:null,
      entries:retained.map(entry=>({key:entry.key,ship:{...entry.ship},draftM:entry.draftM,active:entry===active,buildId:entry.buildId,renderedInCurrentContext:contextAvailable&&entry.renderedEpoch===contextEpoch,estimate:{...entry.estimate}})),
      estimateNotice:'Deduplicated reachable CPU buffers, estimated GPU buffers, RGBA texture mip chains and source images, plus conservative private builder reserve; excludes JS/driver/program overhead. Not measured process memory or VRAM. Active model is exempt from the inactive budget; one temporary model may coexist during atomic construction.',
      recentEvictionHistoryLimit:64};
  }
  function dispose(){if(disposed)return;disposed=true;const owned=[...entries.values()];entries.clear();active=null;recentEvictions.clear();for(const entry of owned)release(entry);}
  return {activate,markRendered,contextLost,contextRestored,inspect,dispose};
}
