import {createSkyBackground} from './sky-source';
import * as T from 'three';
import type { RenderFrame, Quality } from './types';
import { approximateWaterline, halfBreadthAt, WATERLINE_STATIONS, type WaterlineOutline } from './waterline';
import { createVisualSpectrum, sampleWaveCoefficients, writeWaveCoefficients, WAVE_COUNT, WAVE_GLSL, WAVE_MODEL_VERSION, WAVE_SEED } from './wave-spectrum';

const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const smooth=(a:number,b:number,v:number)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
const noiseGLSL=`
float seaHash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float seaNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(seaHash(i),seaHash(i+vec2(1.,0.)),f.x),mix(seaHash(i+vec2(0.,1.)),seaHash(i+vec2(1.)),f.x),f.y);}
`;
/** Authored normal-only detail. Exported for isolated GPU filter checks.
 * Domain scales describe value-noise cells/m, not a measured wave spectrum. */
export const OCEAN_MICRO_NORMAL_GLSL=noiseGLSL+`
float seaGrainFilter(float footprint){return exp(-2.*footprint*footprint)*(1.-smoothstep(.45,1.25,footprint));}
vec2 seaMicroSlope(vec2 p,vec2 origin,float time,float hs,float detail){
  vec2 broadP=p*.21+origin*(.21/.037)+vec2(time*.11,-time*.08);
  vec2 fineP=mat2(.8,.6,-.6,.8)*(p*.47+origin*(.47/.037))+vec2(-time*.17,time*.13);
  // Derivatives use each completed noise domain, including its rotation.
  float broadFilter=seaGrainFilter(length(fwidth(broadP))),fineFilter=seaGrainFilter(length(fwidth(fineP)));
  // Both filters are exactly zero; retain all resolved arithmetic unchanged.
  if(broadFilter==0.&&fineFilter==0.)return vec2(0.);
  vec2 broad=vec2(seaNoise(broadP),seaNoise(broadP+vec2(31.7,19.3)))-.5;
  vec2 fine=vec2(seaNoise(fineP+vec2(11.1,47.3)),seaNoise(fineP+vec2(67.2,3.7)))-.5;
  return (broad*.060*broadFilter+fine*.018*fineFilter)*detail*smoothstep(0.,.5,hs);
}
`;

/** Display-only spectrum: no forecast, wave-force model or vessel RAO. */
export function createOcean(){
  let spectrum=createVisualSpectrum(1,8,0),elapsedS=0,quality:Quality='standard';
  const coefficients=writeWaveCoefficients(spectrum,0,0,0);
  const uniforms={uWaves:{value:coefficients},uHs:{value:1},uTime:{value:0},uNoiseOffset:{value:new T.Vector2()},uDetail:{value:.85},uReflection:{value:null as T.Texture|null},uReflectionMatrix:{value:new T.Matrix4()},uReflectionEnabled:{value:0},uReflectionTexel:{value:new T.Vector2(1/512,1/512)},
    // Hull column for the approximate reflection used when no planar reflection is bound.
    uHullHalf:{value:new Float32Array(WATERLINE_STATIONS)},uHullRange:{value:new T.Vector2(-1,1)},uHullAxis:{value:new T.Vector2(0,1)},uHullTop:{value:0},uHullRadiance:{value:new T.Vector3()},uHullReflection:{value:0}};
  let hullOutline:WaterlineOutline|null=null,hullActive=true,lightLevel=1;
  const daylightHullRadiance=new T.Vector3();
  // One dielectric lobe. The old second clearcoat lobe amplified highlight bands.
  const material=new T.MeshPhysicalMaterial({color:'#103e4c',roughness:.27,metalness:0,ior:1.333,envMapIntensity:1,clearcoat:0});
  material.userData.visualModelVersion=WAVE_MODEL_VERSION;
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader=WAVE_GLSL+'\nvarying vec2 vOcean;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',`vec3 oceanVertexField=seaGeometryField(position.xz);vec3 objectNormal=normalize(vec3(-oceanVertexField.y,1.,-oceanVertexField.z));`);
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`vOcean=position.xz;vec3 transformed=position+vec3(0.,oceanVertexField.x,0.);`);
    shader.fragmentShader=WAVE_GLSL+`
    uniform float uHs;uniform float uTime;uniform float uDetail;uniform vec2 uNoiseOffset;varying vec2 vOcean;
    uniform sampler2D uReflection;uniform mat4 uReflectionMatrix;uniform float uReflectionEnabled;uniform vec2 uReflectionTexel;
    uniform float uHullHalf[${WATERLINE_STATIONS}];uniform vec2 uHullRange;uniform vec2 uHullAxis;uniform float uHullTop;uniform vec3 uHullRadiance;uniform float uHullReflection;
    float seaHullHalf(float z){
      float f=clamp((z-uHullRange.x)/(uHullRange.y-uHullRange.x),0.,1.)*${WATERLINE_STATIONS}.-.5;int i=int(clamp(floor(f),0.,${WATERLINE_STATIONS-1}.));
      return mix(uHullHalf[i],uHullHalf[min(i+1,${WATERLINE_STATIONS-1})],clamp(f-float(i),0.,1.));
    }
    // Authored stand-in for a hull reflection: the still-water outline raised
    // to the freeboard as a column, marched along the mirrored view ray in the
    // ship frame. No superstructure or cargo, no ray tracing of the real mesh.
    float seaHullCover(vec3 origin,vec3 direction){
      if(direction.y<.002)return 0.;
      vec2 right=vec2(uHullAxis.y,-uHullAxis.x);
      vec3 o=vec3(dot(origin.xz,right),origin.y,dot(origin.xz,uHullAxis)),d=vec3(dot(direction.xz,right),direction.y,dot(direction.xz,uHullAxis));
      float reach=(uHullTop-o.y)/d.y,inside=-1e4;if(reach<=0.)return 0.;
      for(int s=0;s<10;s++){vec3 p=o+d*(reach*(float(s)+.5)/10.);inside=max(inside,min(seaHullHalf(p.z)-abs(p.x),min(p.z-uHullRange.x,uHullRange.y-p.z)));}
      float soft=.7+.035*reach;return smoothstep(-soft,soft,inside);
    }
    ${OCEAN_MICRO_NORMAL_GLSL}
    // GLSL ES 3.00 §8.9: procedural phase footprint. Unresolved slope variance
    // broadens the BRDF; it is not allowed to become specular flicker.
    vec4 seaPixelField(vec2 p){
      vec4 result=vec4(0.);float radius2=dot(p,p)+9.;
      float footprint2=seaFilterScale*seaFilterScale*pow(radius2,seaFilterPower*2.);
      for(int i=0;i<${WAVE_COUNT};i++){
        vec4 wave=uWaves[i];float phase=dot(p,wave.xy)+wave.w;
        float k2=dot(wave.xy,wave.xy),exponent=seaFilterVariance*k2*footprint2;
        float pixelWidth=fwidth(phase),resolved=exp(-exponent-.24*pixelWidth*pixelWidth);
        float amplitude=wave.z*resolved,sine=sin(phase),cosine=cos(phase);
        result.x+=amplitude*sine;
        result.yz+=amplitude*(wave.xy*cosine-4.*seaFilterPower*exponent/radius2*p*sine);
        result.w+=.5*wave.z*wave.z*k2*(1.-resolved*resolved);
      }return result;
    }
    `+shader.fragmentShader;
    // Spectrum evaluated once per fragment; reused for normal, color and BRDF.
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec4 oceanField=seaPixelField(vOcean);float oceanFootprint=length(fwidth(vOcean));
      float foamNoise=seaNoise(vOcean*.037+uNoiseOffset+vec2(uTime*.018,-uTime*.011));
      float crest=smoothstep(.18,.65,oceanField.x/max(.05,uHs));
      float oceanFoam=clamp(smoothstep(.12,.32,length(oceanField.yz))*crest*smoothstep(.43,.78,foamNoise)*smoothstep(.6,3.8,uHs),0.,.32);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.65,.64),oceanFoam);
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+min(.16,sqrt(max(0.,oceanField.w))*.85)+.11*smoothstep(2.,35.,oceanFootprint)+oceanFoam*.15,.25,.55);
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      // No geometry displacement or motion feedback. Both authored bands are
      // exactly Hs-gated and vanish once their noise cells are unresolved.
      vec2 grain=seaMicroSlope(vOcean,uNoiseOffset,uTime,uHs,uDetail);
      vec3 oceanSurfaceNormal=normalize(vec3(-oceanField.y-grain.x,1.,-oceanField.z-grain.y));
      normal=normalize(mat3(viewMatrix)*oceanSurfaceNormal);
    `);
    shader.fragmentShader=shader.fragmentShader.replace('vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;',`
      // Mean-water-plane reflection is a display approximation, not SSR or a
      // curved-surface ray trace. Replace part of the environment specular;
      // adding another reflection lobe would double-count the sky radiance.
      vec4 oceanProjected=uReflectionMatrix*vec4(vOcean.x,0.,vOcean.y,1.);
      if(uReflectionEnabled>.5&&oceanProjected.w>.0001){
        vec2 reflectedUV=oceanProjected.xy/oceanProjected.w;
        vec3 slopeDelta=mat3(viewMatrix)*(oceanSurfaceNormal-vec3(0.,1.,0.));
        reflectedUV+=clamp(slopeDelta.xy*.015*(1.-roughnessFactor*.75),vec2(-.006),vec2(.006));
        float edgeDistance=min(min(reflectedUV.x,reflectedUV.y),min(1.-reflectedUV.x,1.-reflectedUV.y));
        float reflectionWeight=.82*smoothstep(0.,.04,edgeDistance)*(1.-smoothstep(.30,.62,roughnessFactor))*(1.-oceanFoam);
        // Exact zero weight contributes no reflected radiance. RT has no mipmaps.
        if(reflectionWeight>0.){
        vec2 blur=uReflectionTexel*(.5+roughnessFactor*3.);
        vec2 sampleUV=clamp(reflectedUV,blur+uReflectionTexel,vec2(1.)-blur-uReflectionTexel);
        vec3 reflectionRadiance=texture2D(uReflection,sampleUV).rgb*.4;
        reflectionRadiance+=texture2D(uReflection,sampleUV+blur).rgb*.15;
        reflectionRadiance+=texture2D(uReflection,sampleUV-blur).rgb*.15;
        reflectionRadiance+=texture2D(uReflection,sampleUV+vec2(blur.x,-blur.y)).rgb*.15;
        reflectionRadiance+=texture2D(uReflection,sampleUV+vec2(-blur.x,blur.y)).rgb*.15;
        float viewCosine=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        float waterFresnel=.02037+.97963*pow(1.-viewCosine,5.);
        reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,reflectionRadiance*waterFresnel,clamp(reflectionWeight,0.,.82));
        }
      }
      if(uReflectionEnabled<.5&&uHullReflection>.5){
        vec3 seaPoint=vec3(vOcean.x,oceanField.x,vOcean.y),seaView=normalize(cameraPosition-seaPoint);
        float hullCover=seaHullCover(seaPoint,reflect(-seaView,oceanSurfaceNormal));
        if(hullCover>0.){
          float hullViewCosine=clamp(dot(normal,normalize(vViewPosition)),0.,1.),hullFresnel=.02037+.97963*pow(1.-hullViewCosine,5.);
          // Replace the sky the hull hides; the sun's direct highlight is cut with it.
          reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,uHullRadiance*hullFresnel,hullCover*.9*(1.-oceanFoam));
          reflectedLight.directSpecular*=1.-hullCover*.9;
        }
      }
      vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
    `);
  };
  material.customProgramCacheKey=()=>WAVE_MODEL_VERSION+'-planar-1-micro-2-hull-1';
  const geometry=new T.PlaneGeometry(2,2,256,256),position=geometry.attributes.position;
  for(let i=0;i<position.count;i++){const x=position.getX(i),y=position.getY(i);position.setXY(i,Math.sign(x)*Math.pow(Math.abs(x),2.3)*15000,Math.sign(y)*Math.pow(Math.abs(y),2.3)*15000);}geometry.rotateX(-Math.PI/2);
  const mesh=new T.Mesh(geometry,material);mesh.name='seeded-directional-visual-ocean';mesh.receiveShadow=true;mesh.frustumCulled=false;
  // Keep original triangle order and original vertex/shader arithmetic. Cull
  // only entire 16x16-cell tiles whose displaced AABB misses the actual view.
  // The extra retained copy is CPU-only; the original fixed-size index GPU
  // allocation is reused and remains owned by this ocean geometry.
  const originalIndices=(geometry.index!.array as Uint32Array).slice();
  geometry.index!.setUsage(T.DynamicDrawUsage);
  const tiles:{bounds:T.Box3;rows:{start:number;count:number}[]}[]=[];
  for(let row=0;row<256;row+=16)for(let col=0;col<256;col+=16){
    const a=row*257+col,b=(row+16)*257+col+16;
    const x0=position.getX(a),x1=position.getX(b),z0=position.getZ(a),z1=position.getZ(b);
    const margin=.01+Math.max(Math.abs(x0),Math.abs(x1),Math.abs(z0),Math.abs(z1))*Math.pow(2,-18);
    tiles.push({bounds:new T.Box3(new T.Vector3(Math.min(x0,x1)-margin,0,Math.min(z0,z1)-margin),new T.Vector3(Math.max(x0,x1)+margin,0,Math.max(z0,z1)+margin)),rows:Array.from({length:16},(_,n)=>({start:((row+n)*256+col)*6,count:16*6}))});
  }
  const selectedTiles=new Uint8Array(256),priorTiles=new Uint8Array(256).fill(255);
  const localView=new T.Matrix4(),previousView=new T.Matrix4(),viewFrustum=new T.Frustum();let previousBound=-1,visibleTiles=256,indexUpdates=0,maskHits=0,maskChecks=0;
  mesh.onBeforeRender=(_renderer,_scene,camera)=>{
    localView.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    // Sum of amplitudes bounds the unchanged filtered sine displacement.
    // A centimetre margin covers Float32 upload and shader rounding.
    let heightBound=.01;for(let n=2;n<coefficients.length;n+=4)heightBound+=Math.abs(coefficients[n])*1.00001;
    if(previousBound===heightBound&&previousView.equals(localView))return;
    previousBound=heightBound;previousView.copy(localView);viewFrustum.setFromProjectionMatrix(localView);
    visibleTiles=0;let changed=false;maskChecks++;
    for(let n=0;n<tiles.length;n++){
      const tile=tiles[n];tile.bounds.min.y=-heightBound;tile.bounds.max.y=heightBound;
      const visible=viewFrustum.intersectsBox(tile.bounds)?1:0;
      selectedTiles[n]=visible;visibleTiles+=visible;if(visible!==priorTiles[n])changed=true;
    }
    // A changed camera can retain exactly the same original triangles. Avoid
    // resending that identical index buffer while camera smoothing continues.
    if(!changed){maskHits++;return;}
    priorTiles.set(selectedTiles);
    const output=geometry.index!.array as Uint32Array;let count=0;
    // Coalesce only adjacent segments in each original row; winding and the
    // global primitive order remain identical to the original index buffer.
    for(let row=0;row<256;row++)for(let col=0;col<256;){
      const tileRow=Math.floor(row/16)*16;
      if(!selectedTiles[tileRow+col/16]){col+=16;continue;}
      const first=col;do{col+=16;}while(col<256&&selectedTiles[tileRow+col/16]);
      const start=(row*256+first)*6,end=(row*256+col)*6;
      output.set(originalIndices.subarray(start,end),count);count+=end-start;
    }
    geometry.setDrawRange(0,count);geometry.index!.clearUpdateRanges();if(count)geometry.index!.addUpdateRange(0,count);geometry.index!.needsUpdate=true;indexUpdates++;
  };
  function setQuality(value:Quality){quality=value;uniforms.uDetail.value=value==='high'?1:.85;uniforms.uReflectionEnabled.value=value==='high'&&uniforms.uReflection.value!==null?1:0;}
  /** Matrix projects ocean-local (x,0,z,1) into reflection UV homogeneous space.
   * The caller owns a linear-radiance render target and its disposal. Native
   * Reflector's matrix includes its own matrixWorld: remove that transform,
   * then append ocean.mesh.matrixWorld before passing the result here. */
  function setReflection(texture:T.Texture|null,matrix:T.Matrix4){
    uniforms.uReflection.value=texture;uniforms.uReflectionMatrix.value.copy(matrix);
    const image=texture?.image as {width?:number;height?:number}|undefined;
    const width=Number.isFinite(image?.width)&&image!.width!>0?image!.width!:512,height=Number.isFinite(image?.height)&&image!.height!>0?image!.height!:512;
    uniforms.uReflectionTexel.value.set(1/width,1/height);uniforms.uReflectionEnabled.value=texture!==null&&quality==='high'?1:0;
  }
  /** Hull stand-in for the sea's approximate reflection. `topM` is the height
   * of the hull side above still water, `radiance` its displayed linear colour.
   * Display only; null removes it. Planar reflection, when bound, replaces it. */
  function setHull(outline:WaterlineOutline|null,topM=0,radiance?:T.Color){
    hullOutline=outline&&topM>0?outline:null;
    if(hullOutline){uniforms.uHullHalf.value.set(hullOutline.half);uniforms.uHullRange.value.set(hullOutline.zMin,hullOutline.zMax);uniforms.uHullTop.value=topM;if(radiance){daylightHullRadiance.set(radiance.r,radiance.g,radiance.b);uniforms.uHullRadiance.value.copy(daylightHullRadiance).multiplyScalar(lightLevel);}}
    uniforms.uHullReflection.value=hullOutline&&hullActive?1:0;
  }
  function setLightLevel(value:number){
    lightLevel=clamp(value,0,1);
    uniforms.uHullRadiance.value.copy(daylightHullRadiance).multiplyScalar(lightLevel);
  }
  function setHullActive(value:boolean){hullActive=value;uniforms.uHullReflection.value=hullOutline&&hullActive?1:0;}
  function update(frame:RenderFrame,offset:T.Vector2){
    const hullHeading=(Number.isFinite(frame.headingDeg)?frame.headingDeg:0)*Math.PI/180;uniforms.uHullAxis.value.set(Math.sin(hullHeading),Math.cos(hullHeading));
    const hs=Number.isFinite(frame.hsM)?clamp(frame.hsM,0,18):0,period=Number.isFinite(frame.periodS)?clamp(frame.periodS,2,28):8,direction=Number.isFinite(frame.fromDeg)?((frame.fromDeg%360)+360)%360:0;
    if(hs!==spectrum.hsM||period!==spectrum.periodS||direction!==spectrum.fromDeg)spectrum=createVisualSpectrum(hs,period,direction);
    elapsedS=Number.isFinite(frame.elapsedS)?Math.max(0,frame.elapsedS):0;writeWaveCoefficients(spectrum,elapsedS,offset.x,offset.y,coefficients);
    uniforms.uHs.value=hs;uniforms.uTime.value=elapsedS;uniforms.uNoiseOffset.value.set((offset.x*.037)%4096,(offset.y*.037)%4096);
  }
  function sample(x:number,z:number){return sampleWaveCoefficients(coefficients,x,z);}
  function diagnostics(){return {lightLevel,hullReflection:{linearRadiance:uniforms.uHullRadiance.value.toArray(),bound:hullOutline!==null,active:uniforms.uHullReflection.value===1,topM:hullOutline?uniforms.uHullTop.value:null,stations:WATERLINE_STATIONS,method:'still-water hull outline raised to the hull side height, marched along the mirrored view ray; replaced by planar reflection when that is bound; no superstructure or cargo'},tileCulling:{totalTiles:tiles.length,visibleTiles,indexUpdates,maskHits,maskChecks,drawIndices:geometry.drawRange.count,originalIndices:originalIndices.length,retainedCpuBytes:originalIndices.byteLength+selectedTiles.byteLength+priorTiles.byteLength,additionalGpuBytes:0},modelVersion:WAVE_MODEL_VERSION,seed:WAVE_SEED,componentCount:WAVE_COUNT,targetHsM:spectrum.hsM,varianceM2:spectrum.varianceM2,periodS:spectrum.periodS,fromDeg:spectrum.fromDeg,currentTimeS:elapsedS,quality,reflectionAvailable:uniforms.uReflection.value!==null,reflectionEnabled:uniforms.uReflectionEnabled.value===1,reflectionMethod:'mean-water-plane; bounded replacement of environment specular; high quality only',geometryFilter:'analytic grid-footprint gaussian; derivative included',normalOnlyGrain:'2 authored bands: 0.21/0.47 cells per metre, slope strengths 0.060/0.018; Hs-gated; per-band fwidth gaussian with full cutoff at 1.25 noise cells/pixel; no geometry or vessel motion',calibration:'authored visual coefficients; no RAO/force/forecast claim'};}
  return {mesh,update,sample,setQuality,setReflection,setHull,setHullActive,setLightLevel,diagnostics,coefficientSnapshot:()=>Array.from(coefficients),dispose(){geometry.dispose();material.dispose();}};
}

export function createSky(renderer:T.WebGLRenderer){
  const source=createSkyBackground();let target:T.WebGLRenderTarget|null=null,disposed=false,generationCount=0,restoreError:string|null=null;
  function generate(){
    const generator=new T.PMREMGenerator(renderer);
    try{const next=generator.fromEquirectangular(source);generationCount++;return next;}
    finally{generator.dispose();source.dispose();} // Free the transient input GPU texture; retain this owner's Canvas for restore.
  }
  try{target=generate();}catch(error){source.image=null;throw error;}
  const width=target.width,height=target.height;
  return {
    get background(){return target?.texture??null;},get environment(){return target?.texture??null;},
    contextLost(){if(disposed)return;target?.dispose();target=null;},
    contextRestored(){
      if(disposed)return;
      try{const next=generate(),previous=target;target=next;previous?.dispose();restoreError=null;}
      catch(error){restoreError=(error as Error).message;throw error;}
    },
    diagnostics:()=>({method:'one-generated-authored-PMREM/1',width,height,generationCount,backgroundAndEnvironmentShareThisOwner:true,globalCache:false,retainedCpuAtlasBytes:0,sourceCanvasCpuBytes:source.image?1024*512*4:0,estimatedGpuAtlasBytes:target?width*height*8:0,disposed,restoreError}),
    dispose(){if(disposed)return;disposed=true;target?.dispose();target=null;source.dispose();source.image=null;}
  };
}

type WakePoint={x:number;z:number;t:number;heading:number;speed:number;track:number;distance:number};
type WakeInput={x:number;z:number;t:number;heading:number;speed:number};
const WAKE_MODEL_VERSION='poseidon-visual-wake/5',WAKE_SAMPLE_S=.5,WAKE_LIFETIME_S=120,WAKE_START_TAPER_S=2,WAKE_END_TAPER_S=1,MAX_WAKE_POINTS=260;
// Deep-water Kelvin wedge half-angle asin(1/3)=19.47 deg (Kelvin 1887, "On ship
// waves"; Lighthill 1978, Waves in Fluids, ship-wave section). Only the angle is from
// the literature: that breaking foam follows the wedge edge is an authored
// approximation, and widths, decay times and opacities are authored.
// Contact strips are short enough (about 1 % of the waterline each) that a
// strip cannot sag under the swell between its vertices.
const KELVIN_CUSP_TAN=Math.tan(Math.asin(1/3)),BOW_ARM_LIFETIME_S=48,HULL_CONTACT_PARTS=96,RUNUP_PARTS=64;
// The stern band is wide, so it is split across its width: every vertex takes
// its own sea height and long quads cannot cut through the displayed swell.
const STERN_COLUMNS=4,SHEET_LIFT_M=.10,SHEET_DEPTH_BIAS_M=.5;
const MAX_WAKE_QUADS=MAX_WAKE_POINTS*STERN_COLUMNS+2*(Math.ceil(BOW_ARM_LIFETIME_S/WAKE_SAMPLE_S)+2)+2*HULL_CONTACT_PARTS+2*RUNUP_PARTS;

/** Authored foam sheets: not a Kelvin-pattern, resistance or fluid simulation.
 * Three parts share one mesh: a turbulent stern band, two bow-wave arms and
 * strips along the displayed hull's still-water outline. */
export function createWake(){
  const positions=new Float32Array(MAX_WAKE_QUADS*12),alpha=new Float32Array(MAX_WAKE_QUADS*4),uv=new Float32Array(MAX_WAKE_QUADS*12),indices:number[]=[];
  for(let i=0;i<MAX_WAKE_QUADS;i++){const a=i*4;indices.push(a,a+1,a+2,a+2,a+1,a+3);}
  const geometry=new T.BufferGeometry();
  // foamUV: x cross-sheet (-1..1 ribbons, 0 hull..1 outer edge for contact strips), y along-track metres, z lateral metres.
  geometry.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));geometry.setAttribute('foamAlpha',new T.BufferAttribute(alpha,1).setUsage(T.DynamicDrawUsage));geometry.setAttribute('foamUV',new T.BufferAttribute(uv,3).setUsage(T.DynamicDrawUsage));geometry.setIndex(indices);geometry.setDrawRange(0,0);
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{uTime:{value:0},uLightLevel:{value:1}},
    // The sheet and the sea mesh sample one height field at different vertices.
    // Moving each vertex toward the eye along its own view ray leaves its screen
    // position unchanged and lets it win the depth test by a fixed distance.
    vertexShader:`attribute float foamAlpha;attribute vec3 foamUV;varying float vAlpha;varying vec3 vFoamUV;void main(){vAlpha=foamAlpha;vFoamUV=foamUV;vec4 eye=modelViewMatrix*vec4(position,1.);eye.xyz*=1.-${SHEET_DEPTH_BIAS_M.toFixed(2)}/max(length(eye.xyz),${(SHEET_DEPTH_BIAS_M*4).toFixed(2)});gl_Position=projectionMatrix*eye;}`,
    fragmentShader:`uniform float uTime;uniform float uLightLevel;varying float vAlpha;varying vec3 vFoamUV;${noiseGLSL}
    void main(){
      // Noise is laid out in metres on the sea surface so a wide band and a
      // narrow strip share one grain. Octaves finer than a pixel return to
      // their mean instead of shimmering in the far wake.
      vec2 metres=vec2(vFoamUV.z,vFoamUV.y);float footprint=length(fwidth(metres));
      float patches=seaNoise(metres*.043+vec2(3.1,uTime*.021));
      // Streaks run along the track: turbulent foam is drawn out behind the hull.
      float streaks=seaNoise(vec2(metres.x*.21,metres.y*.034)+vec2(9.4,-uTime*.03));
      float cells=mix(.5,seaNoise(metres*.16+vec2(uTime*.05,7.7)),1.-smoothstep(1.6,6.,footprint));
      float lace=mix(.5,seaNoise(metres*.58+vec2(1.3,-uTime*.11)),1.-smoothstep(.45,1.7,footprint));
      // Sub-metre bubbles: only resolved beside small craft or at the waterline.
      float fine=mix(.5,seaNoise(metres*2.1+vec2(-uTime*.23,4.4)),1.-smoothstep(.12,.5,footprint));
      float grain=patches*.16+streaks*.23+cells*.27+lace*.19+fine*.15;
      float density=vAlpha*(1.-smoothstep(.35,1.,abs(vFoamUV.x)));
      // Aerated water shows as a pale veil; foam on top erodes from continuous
      // cover into lace as it thins. Both are authored looks, not measured.
      float veil=density*.60,cover=smoothstep(grain-.36,grain+.30,density*1.12),foam=cover*(.22+.78*density);
      float opacity=clamp(veil+foam*(1.-veil),0.,.90);
      vec3 color=mix(vec3(.40,.66,.68),vec3(.88,.93,.92),clamp(foam*1.2,0.,1.)*(.66+.20*lace+.14*fine));
      gl_FragColor=vec4(color*uLightLevel,opacity);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  material.userData.visualModelVersion=WAKE_MODEL_VERSION;
  const mesh=new T.Mesh(geometry,material);mesh.name='curved-churn-diverging-wake-and-bow-foam';mesh.frustumCulled=false;mesh.renderOrder=3;
  let points:WakePoint[]=[],previous:WakeInput|null=null,nextSampleS=0,track=0,lastSign=0,resets=0,reversals=0,segments=0,opacityMax=0,skipped=0;
  const section=new Float32Array((MAX_WAKE_POINTS+2)*(STERN_COLUMNS+1)*4),sectionOpacity=new Float32Array(MAX_WAKE_POINTS+2);
  let lastRunUpHeadM=0,lastRunUpMaxM=0;
  let hull:WaterlineOutline|null=null,hullAbove:{outline:WaterlineOutline;heightM:number}|null=null,fallback:WaterlineOutline|null=null,fallbackKey='',lastOutline:WaterlineOutline|null=null,lastBeam=0;
  const wrappedDelta=(to:number,from:number)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
  function clearHistory(){points=[];previous=null;nextSampleS=0;lastSign=0;track=0;segments=0;opacityMax=0;skipped=0;geometry.setDrawRange(0,0);resets++;}
  function append(input:WakeInput,length:number){
    const sign=Math.sign(input.speed),magnitude=Math.abs(input.speed);if(magnitude<.10)return;
    if(lastSign!==0&&sign!==lastSign){track++;reversals++;}lastSign=sign;
    const x=input.x-Math.sin(input.heading)*length*.477*sign,z=input.z-Math.cos(input.heading)*length*.477*sign,last=points[points.length-1];
    const distance=last&&last.track===track?last.distance+Math.hypot(x-last.x,z-last.z):0;
    points.push({x,z,t:input.t,heading:input.heading,speed:input.speed,track,distance});if(points.length>MAX_WAKE_POINTS)points.shift();
  }
  // Half-width of the turbulent band: the transom outline at the hull, then
  // about the waterline breadth, widening slowly. Authored, not measured.
  function sternHalfWidth(age:number,outline:WaterlineOutline,transomHalf:number){
    const turbulent=outline.maxHalf*(.80+.20*(1-Math.exp(-age/6))+.35*(1-Math.exp(-age/60)))+Math.sqrt(age)*.28;
    return transomHalf+(turbulent-transomHalf)*(1-Math.exp(-age/1.5));
  }
  function update(frame:RenderFrame,world:T.Vector2,length:number,beam:number,sample:(x:number,z:number)=>{h:number}){
    const input:WakeInput={x:world.x,z:world.y,t:frame.elapsedS,heading:frame.headingDeg*Math.PI/180,speed:frame.speedMps};
    if(previous&&(input.t<previous.t||input.t-previous.t>20||Math.hypot(input.x-previous.x,input.z-previous.z)>Math.max(200,length*2)))clearHistory();
    if(!previous){append(input,length);nextSampleS=(Math.floor(input.t/WAKE_SAMPLE_S)+1)*WAKE_SAMPLE_S;}
    else if(input.t>previous.t){
      // Fixed simulation-time resampling. Unknown trajectories between supplied
      // frames are linearly interpolated; a seek cannot recover missing history.
      while(nextSampleS<=input.t+1e-9){const f=clamp((nextSampleS-previous.t)/(input.t-previous.t),0,1);append({x:T.MathUtils.lerp(previous.x,input.x,f),z:T.MathUtils.lerp(previous.z,input.z,f),t:nextSampleS,heading:previous.heading+wrappedDelta(input.heading,previous.heading)*f,speed:T.MathUtils.lerp(previous.speed,input.speed,f)},length);nextSampleS+=WAKE_SAMPLE_S;}
    }
    previous=input;points=points.filter(point=>input.t-point.t<WAKE_LIFETIME_S);material.uniforms.uTime.value=input.t;segments=0;opacityMax=0;skipped=0;
    if(!hull){const key=length+'/'+beam;if(fallbackKey!==key||!fallback){fallback=approximateWaterline(length,beam);fallbackKey=key;}}
    const outline=hull??fallback!;lastOutline=outline;lastBeam=beam;
    const speedNow=Math.abs(input.speed),signNow=input.speed<0?-1:1,sinH=Math.sin(input.heading),cosH=Math.cos(input.heading),span=outline.zMax-outline.zMin;
    // The unsampled present pose closes the gap between the newest fixed
    // sample and the hull. It is drawn only; the stored history is unchanged.
    const newest=points[points.length-1],liveTrack=speedNow>=.10&&!!newest&&newest.track===track&&Math.sign(input.speed)===lastSign;
    let trail=points;
    if(liveTrack&&input.t>newest.t){const x=input.x-sinH*length*.477*signNow,z=input.z-cosH*length*.477*signNow;trail=[...points,{x,z,t:input.t,heading:input.heading,speed:input.speed,track,distance:newest.distance+Math.hypot(x-newest.x,z-newest.z)}];}
    // The hull-attached texture shares the current drawn track endpoint. Using
    // the stored sample here would freeze the pattern between half-second ticks.
    const hullTravel=liveTrack?trail[trail.length-1].distance:0;
    // Sheet sizes scale with the beam and the length Froude number so a 40 m
    // craft and a 400 m ship keep their own proportions; bow foam on a short
    // hull is also shorter-lived. Authored scaling, not a resistance model.
    const froude=(speed:number)=>Math.min(.8,speed/Math.sqrt(9.80665*Math.max(1,length))),breakingDecayS=6+8*smooth(30,300,length);
    const trackBounds=new Map<number,{first:number;last:number}>();
    for(const point of trail){const bounds=trackBounds.get(point.track);if(bounds)bounds.last=point.t;else trackBounds.set(point.track,{first:point.t,last:point.t});}
    // Ship-centred world offsets; the sheet rides the displayed sea surface.
    function put(index:number,x:number,y:number,z:number,opacity:number,cross:number,along:number,lateral:number){positions[index*3]=x;positions[index*3+1]=y;positions[index*3+2]=z;alpha[index]=opacity;uv[index*3]=cross;uv[index*3+1]=along;uv[index*3+2]=lateral;opacityMax=Math.max(opacityMax,opacity);}
    function vertex(index:number,x:number,z:number,opacity:number,cross:number,along:number,lateral:number){put(index,x,sample(x,z).h+SHEET_LIFT_M,z,opacity,cross,along,lateral);}
    // Taper each separate track's ends. The live end of the track being laid
    // stays open so the sheet meets the hull instead of closing to a point.
    const taper=(point:WakePoint)=>{const bounds=trackBounds.get(point.track)!;return smooth(0,WAKE_START_TAPER_S,point.t-bounds.first)*(liveTrack&&point.track===track?1:smooth(0,WAKE_END_TAPER_S,bounds.last-point.t));};
    const joined=(a:WakePoint,b:WakePoint)=>{if(a.track!==b.track)return false;if(Math.hypot(b.x-a.x,b.z-a.z)>Math.max(30,length*.45)){skipped++;return false;}return true;};
    // 1. Turbulent stern band: short-lived aerated water over a long faint slick.
    const columns=STERN_COLUMNS+1;
    for(let i=0;i<trail.length;i++){
      const point=trail[i],age=Math.max(0,input.t-point.t),speed=Math.abs(point.speed),fade=taper(point),sign=point.speed<0?-1:1;
      const transomHalf=halfBreadthAt(outline,sign>0?outline.zMin+span*.03:outline.zMax-span*.03);
      const width=sternHalfWidth(age,outline,transomHalf)*Math.sqrt(fade);
      const churn=smooth(1.2,8.5,speed)*Math.exp(-age/11),slick=smooth(.10,6,speed)*Math.pow(Math.max(0,1-age/WAKE_LIFETIME_S),1.65);
      sectionOpacity[i]=Math.min(.95,churn*.80+slick*.30)*(sign<0?.66:1)*fade;
      for(let column=0;column<columns;column++){
        const offset=width*(column/STERN_COLUMNS*2-1),x=point.x-world.x+Math.cos(point.heading)*offset,z=point.z-world.y-Math.sin(point.heading)*offset,at=(i*columns+column)*4;
        section[at]=x;section[at+1]=sample(x,z).h+SHEET_LIFT_M;section[at+2]=z;section[at+3]=offset;
      }
    }
    for(let i=0;i<trail.length-1;i++){
      if(!joined(trail[i],trail[i+1]))continue;
      for(let column=0;column<STERN_COLUMNS;column++){
        for(let end=0;end<2;end++)for(let edge=0;edge<2;edge++){
          const row=i+end,at=(row*columns+column+edge)*4;
          put(segments*4+end*2+edge,section[at],section[at+1],section[at+2],sectionOpacity[row],(column+edge)/STERN_COLUMNS*2-1,trail[row].distance,section[at+3]);
        }segments++;
      }
    }
    // 2. Bow-wave arms: laid from the leading end of the hull at each sample,
    // spreading at the Kelvin cusp angle, and kept outside the displayed hull.
    for(let i=0;i<trail.length-1;i++){
      const a=trail[i],b=trail[i+1];if(input.t-a.t>=BOW_ARM_LIFETIME_S||a.track!==b.track||Math.hypot(b.x-a.x,b.z-a.z)>Math.max(30,length*.45))continue;
      for(const side of [-1,1]){
        for(let end=0;end<2;end++){
          const point=end?b:a,age=Math.max(0,input.t-point.t),speed=Math.abs(point.speed),fade=taper(point),sign=point.speed<0?-1:1;
          const reach=(length*.477+(sign>0?outline.zMax:-outline.zMin))*sign;
          const bowX=point.x+Math.sin(point.heading)*reach-world.x,bowZ=point.z+Math.cos(point.heading)*reach-world.y;
          const spread=age*speed*KELVIN_CUSP_TAN,halfWidth=beam*(.040+.16*froude(speed))*(1+Math.min(age,6)*.22)*Math.sqrt(fade);
          const breaking=smooth(1.5,9.5,speed)*Math.exp(-age/breakingDecayS),crest=smooth(.8,8,speed)*Math.pow(Math.max(0,1-age/BOW_ARM_LIFETIME_S),1.5);
          const opacity=Math.min(.95,breaking*.85+crest*.16)*(sign<0?.6:1)*fade;
          let inner=0;
          for(let edge=0;edge<2;edge++){
            const cross=edge?1:-1,offset=side*(spread+halfWidth*cross);
            const x=bowX+Math.cos(point.heading)*offset,z=bowZ-Math.sin(point.heading)*offset;
            // Ship frame (+z bow, +x starboard): push the sheet out of the hull.
            const shipZ=x*sinH+z*cosH,hullHalf=halfBreadthAt(outline,shipZ);let shipX=(x*cosH-z*sinH)*side;
            // Where the sheet is held against the hull its inner edge is the dense
            // side (water piled on the plating); clear of the hull it is a free
            // ribbon that fades at both edges.
            let sheetCross=cross;
            if(edge===0){sheetCross=-smooth(0,halfWidth*.8,shipX-(hullHalf-.1));shipX=Math.max(shipX,hullHalf-.1);inner=shipX;}else shipX=Math.max(shipX,inner+halfWidth*1.2,hullHalf+halfWidth);
            vertex(segments*4+end*2+edge,sinH*shipZ+cosH*shipX*side,cosH*shipZ-sinH*shipX*side,opacity,sheetCross,point.distance+Math.abs(reach),shipX*side);
          }
        }segments++;
      }
    }
    // 3. Hull contact strips on the still-water outline of the displayed hull:
    // strongest at the leading end, thin along the side, rising at the quarter.
    const contact=smooth(1,8,speedNow);
    if(contact>0){
      for(const side of [-1,1])for(let part=0;part<HULL_CONTACT_PARTS;part++){
        for(let end=0;end<2;end++){
          const u=(part+end)/HULL_CONTACT_PARTS,z=signNow>0?outline.zMax-u*span:outline.zMin+u*span,hullHalf=halfBreadthAt(outline,z);
          const profile=.62*Math.exp(-u/.16)+.48+.25*smooth(.80,1,u),thickness=beam*(.0204+.17*froude(speedNow))*(1.7*Math.exp(-u/.14)+.70+.7*smooth(.78,1,u));
          const opacity=Math.min(.95,contact*profile)*(signNow<0?.6:1);
          for(let edge=0;edge<2;edge++){const lateral=side*(edge?hullHalf+thickness:Math.max(0,hullHalf-.1));vertex(segments*4+end*2+edge,sinH*z+cosH*lateral,cosH*z-sinH*lateral,opacity,edge,hullTravel+(1-u)*span,lateral);}
        }segments++;
      }
    }
    // 4. Run-up on the plating: white water climbing the hull side behind the
    // stem. A flat sheet is only a few pixels tall from near the waterline;
    // this band stands on the sea surface and leans with the hull section
    // sliced above the water. Height is an authored share of the stagnation
    // head V^2/2g, capped by the beam; it is not a bow-wave height calculation.
    lastRunUpHeadM=0;lastRunUpMaxM=0;
    if(contact>0){
      const head=Math.min(speedNow*speedNow/(2*9.80665),beam*.12);lastRunUpHeadM=head;
      for(const side of [-1,1])for(let part=0;part<RUNUP_PARTS;part++){
        for(let end=0;end<2;end++){
          const u=(part+end)/RUNUP_PARTS*.9,z=signNow>0?outline.zMax-u*span:outline.zMin+u*span,hullHalf=halfBreadthAt(outline,z);
          const height=head*(.40*Math.exp(-u/.10)+.11)*(1-smooth(.7,.9,u))*smooth(0,.012,u);
          lastRunUpMaxM=Math.max(lastRunUpMaxM,height);
          const lean=hullAbove?T.MathUtils.lerp(hullHalf,Math.max(hullHalf,halfBreadthAt(hullAbove.outline,z)),Math.min(1,height/hullAbove.heightM)):hullHalf;
          const opacity=Math.min(.9,contact*(.50*Math.exp(-u/.18)+.50))*(signNow<0?.6:1);
          const foot=side*(hullHalf+.06),x=sinH*z+cosH*foot,y=sample(x,cosH*z-sinH*foot).h+SHEET_LIFT_M,along=hullTravel+(1-u)*span;
          put(segments*4+end*2,x,y,cosH*z-sinH*foot,opacity,0,along,0);
          const top=side*(lean+.06);put(segments*4+end*2+1,sinH*z+cosH*top,y+height,cosH*z-sinH*top,opacity,1,along,height);
        }segments++;
      }
    }
    geometry.setDrawRange(0,segments*6);geometry.attributes.position.needsUpdate=true;geometry.attributes.foamAlpha.needsUpdate=true;geometry.attributes.foamUV.needsUpdate=true;
  }
  function diagnostics(){
    // Noncryptographic hash of rounded copied history, for visual fixture checks.
    const serialized=JSON.stringify(points.map(p=>[p.x,p.z,p.t,p.heading,p.speed,p.track,p.distance].map(v=>Math.round(v*1e6)/1e6)));let hash=2166136261;for(let i=0;i<serialized.length;i++)hash=Math.imul(hash^serialized.charCodeAt(i),16777619)>>>0;
    const outline=lastOutline,sternFullWidthAt2sM=outline?2*sternHalfWidth(2,outline,halfBreadthAt(outline,outline.zMin+(outline.zMax-outline.zMin)*.03)):null;
    return {modelVersion:WAKE_MODEL_VERSION,lightLevel:material.uniforms.uLightLevel.value,pointCount:points.length,segmentCount:segments,resets,reversals,lastSampleTimeS:points.at(-1)?.t??null,historyHash:hash.toString(16).padStart(8,'0'),sampleStepS:WAKE_SAMPLE_S,lifetimeS:WAKE_LIFETIME_S,trackEndTaperS:{start:WAKE_START_TAPER_S,end:WAKE_END_TAPER_S},opacityMax,skippedSegments:skipped,runUp:{headM:lastRunUpHeadM,maxHeightM:lastRunUpMaxM,leansWithUpperSlice:hullAbove!==null},
      hullOutline:outline?{source:outline.source,zMinM:outline.zMin,zMaxM:outline.zMax,maxHalfBreadthM:outline.maxHalf,sliceSamples:outline.samples}:null,
      sternBand:{fullWidthAt2sM:sternFullWidthAt2sM,overBeamAt2s:sternFullWidthAt2sM!==null&&lastBeam>0?sternFullWidthAt2sM/lastBeam:null},bowArm:{lifetimeS:BOW_ARM_LIFETIME_S,spreadTan:KELVIN_CUSP_TAN},
      calibration:'authored visual widths, decay, opacity and plating run-up on the displayed hull outline; Kelvin cusp angle from literature; not hydrodynamics',seekBehavior:'history cleared on rewind or discontinuity; prior wake requires replayed pose history'};
  }
  function setLightLevel(value:number){material.uniforms.uLightLevel.value=clamp(value,0,1);}
  return {mesh,update,reset:clearHistory,setLightLevel,setHull(outline:WaterlineOutline|null,above:{outline:WaterlineOutline;heightM:number}|null=null){hull=outline;hullAbove=outline?above:null;},diagnostics,historySnapshot:()=>points.map(point=>({...point})),dispose(){geometry.dispose();material.dispose();}};
}
