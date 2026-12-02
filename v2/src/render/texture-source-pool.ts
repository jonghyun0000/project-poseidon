export type VesselTextureKind = 'paint' | 'deck' | 'container';
const KINDS: readonly VesselTextureKind[] = ['paint', 'deck', 'container'];
const WIDTH = 512, HEIGHT = 256;

export interface TextureSourceLease<T> {
  readonly source: T;
  release(): void;
}

/** Shares authored CPU image sources only. Texture wrappers and GPU ownership
 * stay with each vessel. Removing the last lease drops the registry reference;
 * it does not mutate a canvas retained by an external, already disposed model.
 */
export function createTextureSourcePool<T extends {width:number;height:number}>(factory:(kind:VesselTextureKind)=>T) {
  type Entry = {kind:VesselTextureKind;source:T;refs:number;generation:number;width:number;height:number};
  const entries = new Map<VesselTextureKind,Entry>(), creating = new Set<VesselTextureKind>();
  let generation=0, creations=0, acquires=0, releases=0, failures=0;

  function acquire(kind:VesselTextureKind):TextureSourceLease<T> {
    if(!KINDS.includes(kind))throw new RangeError('Invalid vessel texture source kind');
    let entry=entries.get(kind);
    if(!entry){
      if(creating.has(kind))throw new Error('Reentrant vessel texture source creation');
      creating.add(kind);
      try {
        const source=factory(kind);
        if(source.width!==WIDTH||source.height!==HEIGHT)throw new RangeError('Invalid vessel texture source dimensions');
        entry={kind,source,refs:0,generation:++generation,width:WIDTH,height:HEIGHT};
        // A failed factory never inserts a partial source or changes live refs.
        entries.set(kind,entry);creations++;
      }catch(error){failures++;throw error;}
      finally{creating.delete(kind);}
    }
    const owned=entry;owned.refs++;acquires++;
    let released=false;
    return {source:owned.source,release(){
      if(released)return;released=true;owned.refs--;releases++;
      // An old lease cannot remove a later generation of the same key.
      if(owned.refs===0&&entries.get(kind)===owned)entries.delete(kind);
    }};
  }

  function inspect(){
    const retained=KINDS.flatMap(kind=>{const entry=entries.get(kind);return entry?[{kind,refs:entry.refs,width:entry.width,height:entry.height,generation:entry.generation}]:[];});
    return {entryCount:retained.length,totalRefs:retained.reduce((sum,entry)=>sum+entry.refs,0),sourceRgbaBytes:retained.reduce((sum,entry)=>sum+entry.width*entry.height*4,0),entries:retained,creations,acquires,releases,failures,
      estimateNotice:'Live pooled 512x256 RGBA8 source estimate only; not measured process memory or VRAM. Disposed external model references may retain canvases until garbage collection. Texture wrappers, Three Sources and GPU uploads are model owned.'};
  }
  return {acquire,inspect};
}

// Immutable authored commands retain no Canvas, Three Source or GPU resource.
// Keep PRNG order; match Canvas RGBA color alpha quantization before drawing.
const GRAIN_COMMANDS=(()=>{
  let seed=27;const rand=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
  return Array.from({length:3600},()=>Object.freeze({alpha:Math.round(rand()*.08*255)/255,x:rand()*512,y:rand()*256,width:1+rand()*3}));
})();

function drawVesselTextureSource(kind:VesselTextureKind):HTMLCanvasElement {
  const c=document.createElement('canvas'); c.width=512; c.height=256;
  const ctx=c.getContext('2d');if(!ctx)throw new Error('Vessel texture 2D context unavailable');
  ctx.fillStyle=kind==='deck'?'#e7e7e7':'#ffffff'; ctx.fillRect(0,0,512,256);
  // Deterministic authored grain/corrugation. No third-party textures.
  ctx.fillStyle='#192327';
  for(const grain of GRAIN_COMMANDS){ctx.globalAlpha=grain.alpha;ctx.fillRect(grain.x,grain.y,grain.width,1);}
  ctx.globalAlpha=1;
  if(kind==='container'){
    for(let x=0;x<512;x+=17){const g=ctx.createLinearGradient(x,0,x+9,0);g.addColorStop(0,'#a3a3a3');g.addColorStop(.3,'#eeeeee');g.addColorStop(.5,'#ffffff');g.addColorStop(1,'#c4c4c4');ctx.fillStyle=g;ctx.fillRect(x,4,9,248);}
    ctx.strokeStyle='#777';ctx.lineWidth=5;ctx.strokeRect(2,2,508,252);
    ctx.fillStyle='#e8e8e8';ctx.fillRect(326,25,120,19);ctx.fillStyle='#555';ctx.font='12px monospace';ctx.fillText('PX  7824',336,39);
  } else if(kind==='paint'){
    ctx.strokeStyle='rgba(40,50,60,.13)';ctx.lineWidth=1;
    for(let y=0;y<256;y+=64){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(512,y);ctx.stroke();}
  }
  return c;
}

const vesselTextureSources=createTextureSourcePool(drawVesselTextureSource);
export function acquireVesselTextureSource(kind:VesselTextureKind){return vesselTextureSources.acquire(kind);}
export function vesselTextureSourceStats(){return vesselTextureSources.inspect();}
