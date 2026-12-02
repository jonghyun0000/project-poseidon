import {createNavigationLights} from './navigation-lights';
import {createVoyageLighting,type LightingMode} from './voyage-lighting';
import {boardingSupportFor} from '../boarding-support';
import {installMaterialViews} from './material-program-views.mjs';
import {waitForPrograms} from './program-preparation';
import {releaseObjectGpuResources} from './context-resources';
import * as T from 'three';
import {geodesicInverse} from '../core/geodesy';
import {Reflector} from 'three/examples/jsm/objects/Reflector.js';
import { buildVessel } from './vessel';
import { createVesselCache } from './vessel-cache';
import { vesselTextureSourceStats } from './texture-source-pool';
import { createOcean, createSky, createWake } from './ocean';
import { sliceWaterline, type WaterlineOutline } from './waterline';
import { buildHarborScaleGuide } from './harbor-scale-guide';
import { bearingOfDrawnDeg, drawnEastNorth, drawnFrame, drawnHeadingDeg } from './geo-frame';
import { auditModelSymmetry, type ModelSymmetry } from './model-symmetry';
import { toHarborLocal } from '../harbor';
import {buildHarbor} from './harbor';
import type {HarborPack} from '../harbor';
import type {HarborModel} from './harbor';
import type { CameraMode, Quality, RenderFrame, RenderShip, RenderStats, ProgramPreparationStats } from './types';
export type { RenderFrame, RenderShip, RenderStats, CameraMode, Quality } from './types';

// Simulation snapshots may also carry fresh controls objects. Cache only renderer inputs.
// Record requires every RenderFrame field to be declared here when its contract grows.
const renderFrameFields:Record<keyof RenderFrame,true>={elapsedS:true,headingDeg:true,speedMps:true,rudderDeg:true,lat:true,lon:true,hsM:true,periodS:true,fromDeg:true};
const renderFrameKeys=Object.keys(renderFrameFields) as (keyof RenderFrame)[];

function degrees(v:number){return v*Math.PI/180;}
/** Renderer consumes snapshots; it never advances the simulation clock. */
export function createOceanScene(container:HTMLElement,initialShip:RenderShip,initialDraft:number,options:{preparePrograms?:boolean}={}){
  const started=performance.now();const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.07;
  renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.setClearColor('#b6c3c4');
  const canvas=renderer.domElement;canvas.className='ocean-canvas';canvas.setAttribute('aria-label','선박 3D 장면. 마우스로 회전하고 휠로 거리를 조절합니다.');canvas.style.cssText='display:block;width:100%;height:100%;touch-action:none;outline:none;';canvas.tabIndex=0;container.append(canvas);
  let boardingReference: HTMLElement | undefined;
  let boardingArrow: HTMLElement | undefined;
  let boardingRoof: T.Object3D | undefined;
  const referencePoint = new T.Vector3();
  const bowPoint = new T.Vector3();
  function setBoardingReference(marker?: HTMLElement) {
    if (boardingReference) boardingReference.hidden = true;
    boardingReference = marker;
    boardingArrow = marker?.querySelector<HTMLElement>('[data-boarding-bow]') ?? undefined;
    const referenceMesh = marker && boardingSupportFor(ship.id)?.referenceMesh;
    boardingRoof = referenceMesh ? model.root.getObjectByName(referenceMesh) : undefined;
  }
  function placeBoardingReference(view: T.Camera) {
    const marker = boardingReference!;
    if (!boardingRoof || harborView || mode === 'bridge') {
      marker.hidden = true;
      return;
    }
    // The roof center identifies the exterior superstructure. +Z is the hull bow.
    referencePoint.setFromMatrixPosition(boardingRoof.matrixWorld).project(view);
    bowPoint.copy(boardingRoof.position);
    bowPoint.z += ship.lengthM * .1;
    bowPoint.applyMatrix4(model.root.matrixWorld).project(view);
    const x = (referencePoint.x + 1) / 2, y = (1 - referencePoint.y) / 2;
    marker.hidden = !Number.isFinite(x + y) || Math.abs(referencePoint.z) > 1 || x < .16 || x > .84 || y < .16 || y > .87;
    if (marker.hidden) return;
    const dx = (bowPoint.x - referencePoint.x) * lastWidth;
    const dy = (referencePoint.y - bowPoint.y) * lastHeight;
    const position = `translate(${Math.round(x * lastWidth)}px,${Math.round(y * lastHeight)}px)`;
    if (marker.style.transform !== position) marker.style.transform = position;
    if (boardingArrow) {
      boardingArrow.hidden = !Number.isFinite(dx + dy) || Math.hypot(dx, dy) < 4;
      const rotation = `rotate(${Math.round(Math.atan2(dy, dx) * 180 / Math.PI)}deg)`;
      if (boardingArrow.style.transform !== rotation) boardingArrow.style.transform = rotation;
    }
  }
  const scene=new T.Scene();let sky:ReturnType<typeof createSky>;
  try{sky=createSky(renderer);}catch(error){renderer.dispose();renderer.forceContextLoss();canvas.remove();throw error;}
  scene.background=sky.background;scene.environment=sky.environment;scene.backgroundBlurriness=.075;scene.fog=new T.FogExp2('#becbd0',.000115);
  const camera=new T.PerspectiveCamera(42,1,.5,30000),sun=new T.DirectionalLight('#fff0d4',3.0);sun.position.set(-550,600,250);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.24;sun.shadow.bias=-.00006;sun.shadow.radius=3;scene.add(sun,sun.target);
  // Camera pose changes independently of these projection inputs. Preserve external edits by falling back.
  const projectionInputs=new Float64Array(9),projectionSeen=new Float64Array(9),savedProjection=new T.Matrix4(),savedProjectionInverse=new T.Matrix4();
  let projectionValid=false,projectionUpdates=0,projectionReuses=0;
  function updateCameraProjection(){
    projectionInputs[0]=camera.fov;projectionInputs[1]=camera.aspect;projectionInputs[2]=camera.near;projectionInputs[3]=camera.far;projectionInputs[4]=camera.zoom;projectionInputs[5]=camera.filmGauge;projectionInputs[6]=camera.filmOffset;projectionInputs[7]=camera.coordinateSystem;projectionInputs[8]=Number(camera.reversedDepth);
    let same=projectionValid&&camera.view===null&&camera.projectionMatrix.equals(savedProjection)&&camera.projectionMatrixInverse.equals(savedProjectionInverse);
    for(let i=0;same&&i<projectionInputs.length;i++)if(!Number.isFinite(projectionInputs[i])||!Object.is(projectionInputs[i],projectionSeen[i]))same=false;
    if(same){projectionReuses++;return;}
    camera.updateProjectionMatrix();projectionSeen.set(projectionInputs);savedProjection.copy(camera.projectionMatrix);savedProjectionInverse.copy(camera.projectionMatrixInverse);projectionValid=true;projectionUpdates++;
  }
  const fill=new T.HemisphereLight('#d8e4ed','#173e49',1.1);scene.add(fill);
  const lighting=createVoyageLighting(scene,sun,fill,()=>sky.background);
  const navigationLights=createNavigationLights();scene.add(navigationLights.group);
  let departureMs=NaN;
  const ocean=createOcean(),wake=createWake();scene.add(ocean.mesh,wake.mesh);
  const reflectionGeometry=new T.PlaneGeometry(30000,30000),reflector=new Reflector(reflectionGeometry,{textureWidth:960,textureHeight:540,clipBias:.002,multisample:0});
  reflector.rotation.x=-Math.PI/2;reflector.renderOrder=-20;reflector.frustumCulled=false;(reflector.material as T.Material).colorWrite=false;(reflector.material as T.Material).depthWrite=false;reflector.visible=false;scene.add(reflector);
  const reflectionTransform=new T.Matrix4(),reflectionInverse=new T.Matrix4();let reflectionPasses=0,reflectionDrawCalls=0,reflectionWorldSkips=0;
  let placementRevision=0;
  let reflectedModelId=-1,reflectedRevision=-1,reflectedPlacementRevision=-1,reflectedFrame:RenderFrame|null=null,reflectedDetail=false;
  const reflectedWorld=new T.Matrix4(),reflectedProjection=new T.Matrix4();
  const reflectionRender=reflector.onBeforeRender.bind(reflector);
  reflector.onBeforeRender=(...args)=>{
    const view=args[2];
    // Reuse only an exactly identical reflected scene and actual render camera.
    if(reflectedModelId===model.root.id&&reflectedRevision===resourceRevision&&reflectedPlacementRevision===placementRevision&&reflectedDetail===model.detail.visible&&reflectedFrame&&renderFrameKeys.every(key=>frame[key]===reflectedFrame![key])&&reflectedWorld.equals(view.matrixWorld)&&reflectedProjection.equals(view.projectionMatrix)){if('setReflection' in ocean)(ocean as any).setReflection(reflector.getRenderTarget().texture,reflectionTransform);return;}
    const seaVisible=ocean.mesh.visible,wakeVisible=wake.mesh.visible,autoWorld=scene.matrixWorldAutoUpdate;
    ocean.mesh.visible=false;wake.mesh.visible=false;
    // Outer render already established scene matrices; only the virtual camera changes.
    scene.matrixWorldAutoUpdate=false;
    try{reflectionRender(...args);reflectionPasses++;reflectionWorldSkips++;reflectionDrawCalls=renderer.info.render.calls;
      reflectionTransform.copy((reflector.material as T.ShaderMaterial).uniforms.textureMatrix.value).multiply(reflectionInverse.copy(reflector.matrixWorld).invert()).multiply(ocean.mesh.matrixWorld);
      if('setReflection' in ocean)(ocean as any).setReflection(reflector.getRenderTarget().texture,reflectionTransform);
      reflectedModelId=model.root.id;reflectedRevision=resourceRevision;reflectedPlacementRevision=placementRevision;reflectedFrame={...frame};reflectedDetail=model.detail.visible;reflectedWorld.copy(view.matrixWorld);reflectedProjection.copy(view.projectionMatrix);
    }finally{scene.matrixWorldAutoUpdate=autoWorld;ocean.mesh.visible=seaVisible;wake.mesh.visible=wakeVisible;}
  };
  const poseGroup=new T.Group();scene.add(poseGroup);  // Only active-scene occluders: borrowed authored meshes are never reparented.
  // The hull depth proxy has its own interleaved position/index storage, so the
  // frozen original-hull color-draw fingerprint cannot misclassify depth-only work.
  const depthMaterials=[T.FrontSide,T.BackSide,T.DoubleSide].map(side=>new T.MeshDepthMaterial({side,visible:false,colorWrite:false,depthWrite:true,depthTest:true}));
  const depthUploadRoot=new T.Group();depthUploadRoot.name='registered-depth-proxy-upload-only';scene.add(depthUploadRoot);
  const depthSelectionMetadata=new WeakMap<T.Object3D,T.Mesh[]>(),depthGeometryScores=new WeakMap<T.BufferGeometry,number>();
  const depthProxyPool=new Map<number,{mesh:T.Mesh;bytes:number}>();let depthProxyHits=0,depthProxyEvictions=0;
  let cachedDepthOnly=false,depthProxyBuilds=0,depthSelectionBuilds=0,depthSelectionHits=0;
  let depthHull:T.Mesh|null=null,depthModelId=-1,depthPrivateBytes=0,depthDraws=0,depthSelections:T.Mesh[]=[];
  function deactivateOpaqueDepth(){depthUploadRoot.clear();depthHull=null;depthSelections=[];depthModelId=-1;depthPrivateBytes=0;}
  function releaseOpaqueDepth(){
    const entries=[...depthProxyPool.values()];depthProxyPool.clear();deactivateOpaqueDepth();let first:unknown,failed=false;
    for(const entry of entries)try{entry.mesh.geometry.dispose();}catch(error){if(!failed){first=error;failed=true;}}
    if(failed)throw first;
  }
  function releaseDepthResources(){
    let first:unknown,failed=false;const free=(fn:()=>void)=>{try{fn();}catch(error){if(!failed){first=error;failed=true;}}};
    free(releaseOpaqueDepth);for(const material of depthMaterials)free(()=>material.dispose());if(failed)throw first;
  }
  function depthPoolCosts(){
    const cache=vesselCache.inspect(),active=cache.entries.find(entry=>entry.active)?.buildId;
    const inactiveProxyEstimatedBytes=[...depthProxyPool].reduce((sum,[id,entry])=>sum+(id===active?0:entry.bytes*2),0);
    return {activeVesselBuildId:active,retainedVesselBuildIds:cache.entries.map(entry=>entry.buildId),proxyCount:depthProxyPool.size,retainedProxyCpuBytes:[...depthProxyPool.values()].reduce((sum,entry)=>sum+entry.bytes,0),retainedProxyEstimatedGpuBytes:[...depthProxyPool.values()].reduce((sum,entry)=>sum+entry.bytes,0),activeProxyCpuBytes:active===undefined?0:depthProxyPool.get(active)?.bytes??0,inactiveProxyEstimatedBytes,combinedInactiveEstimatedBytes:cache.inactiveEstimatedBytes+inactiveProxyEstimatedBytes,maxInactiveBytes:cache.limits.maxInactiveBytes,retainedBuildIds:[...depthProxyPool.keys()]};
  }
  function pruneOpaqueDepth(){
    const cache=vesselCache.inspect(),active=cache.entries.find(entry=>entry.active)?.buildId,retained=new Set(cache.entries.map(entry=>entry.buildId));let first:unknown,failed=false;
    const drop=(id:number)=>{const entry=depthProxyPool.get(id)!;depthProxyPool.delete(id);depthProxyEvictions++;try{entry.mesh.geometry.dispose();}catch(error){if(!failed){first=error;failed=true;}}};
    for(const id of depthProxyPool.keys())if(!retained.has(id))drop(id);
    const inactive=()=>[...depthProxyPool].reduce((sum,[id,entry])=>sum+(id===active?0:entry.bytes*2),0);
    while(depthProxyPool.size>cache.limits.maxEntries||cache.inactiveEstimatedBytes+inactive()>cache.limits.maxInactiveBytes){const id=[...depthProxyPool.keys()].find(value=>value!==active);if(id===undefined)break;drop(id);}
    if(failed)throw first;
  }
  function depthSide(object:T.Mesh):T.Side|null{
    if((object as T.SkinnedMesh).isSkinnedMesh||object.morphTargetInfluences?.length||object.onBeforeRender!==T.Object3D.prototype.onBeforeRender)return null;
    const materials=Array.isArray(object.material)?object.material:[object.material];if(!materials.length)return null;
    if(materials.some(m=>!(m instanceof T.MeshStandardMaterial||m instanceof T.MeshBasicMaterial)||m.polygonOffset||m.depthFunc!==T.LessEqualDepth||m.transparent||m.opacity!==1||m.alphaTest!==0||m.alphaHash||m.alphaToCoverage||!m.colorWrite||m.stencilWrite||m.clippingPlanes?.length||(m.blending!==T.NormalBlending&&m.blending!==T.NoBlending)||m.onBeforeCompile!==T.Material.prototype.onBeforeCompile||(m as T.MeshStandardMaterial).wireframe||(m as T.MeshPhysicalMaterial).transmission||!m.depthWrite||!m.depthTest||(m as T.MeshStandardMaterial).displacementMap||m.alphaMap))return null;
    const side=materials[0].side;if(materials.some(m=>m.side!==side))return null;
    const g=object.geometry,index=g.index;if(Array.isArray(object.material)){
      const groups=[...g.groups].sort((a,b)=>a.start-b.start);let end=0;for(const group of groups){if(group.start!==end)return null;end+=group.count;}if(end!==(index?.count??g.getAttribute('position').count))return null;
    }
    return side;
  }
  function prepareOpaqueDepth(){
    if(depthModelId===model.root.id)return;deactivateOpaqueDepth();depthModelId=model.root.id;
    const buildId=vesselCache.inspect().entries.find(entry=>entry.active)!.buildId,rememberedProxy=depthProxyPool.get(buildId);
    if(rememberedProxy){depthHull=rememberedProxy.mesh;depthPrivateBytes=rememberedProxy.bytes;depthSelections=depthSelectionMetadata.get(model.root)??[];depthUploadRoot.add(depthHull);depthSelectionHits++;depthProxyHits++;depthProxyPool.delete(buildId);depthProxyPool.set(buildId,rememberedProxy);pruneOpaqueDepth();return;}
    const hull=model.root.getObjectByName('curved-hull') as T.Mesh|undefined;if(!hull||depthSide(hull)===null)return;
    const original=hull.geometry,position=original.getAttribute('position'),data=new Float32Array(position.count*4);
    for(let n=0;n<position.count;n++){data[n*4]=position.getX(n);data[n*4+1]=position.getY(n);data[n*4+2]=position.getZ(n);data[n*4+3]=1;}
    const g=new T.BufferGeometry(),interleaved=new T.InterleavedBuffer(data,4);g.setAttribute('position',new T.InterleavedBufferAttribute(interleaved,3,0));
    if(original.index)g.setIndex(new T.BufferAttribute(original.index.array.slice(),1));g.setDrawRange(original.drawRange.start,original.drawRange.count);
    depthProxyBuilds++;depthHull=new T.Mesh(g,depthMaterials[depthSide(hull)!]);depthHull.name='active-original-hull-depth-only-proxy';depthHull.matrixAutoUpdate=false;depthHull.frustumCulled=false;depthUploadRoot.add(depthHull);depthPrivateBytes=data.byteLength+(g.index?.array.byteLength??0);depthProxyPool.set(buildId,{mesh:depthHull,bytes:depthPrivateBytes});pruneOpaqueDepth();
    const remembered=depthSelectionMetadata.get(model.root);if(remembered){depthSelections=remembered;depthSelectionHits++;return;}depthSelectionBuilds++;
    const candidates:{object:T.Mesh;score:number}[]=[];
    model.root.traverse(object=>{
      const mesh=object as T.Mesh;if(!mesh.isMesh||mesh.geometry===original||mesh.name==='underwater-hull'||depthSide(mesh)===null)return;
      const p=mesh.geometry.getAttribute('position');if(!p)return;
      let area=depthGeometryScores.get(mesh.geometry);if(area===undefined){const box=new T.Box3().setFromBufferAttribute(p as T.BufferAttribute),size=box.getSize(new T.Vector3());area=size.x*size.y+size.y*size.z+size.z*size.x;depthGeometryScores.set(mesh.geometry,area);}
      const count=(mesh as T.InstancedMesh).isInstancedMesh?(mesh as T.InstancedMesh).count:1;
      const score=area*count+(mesh.name==='main-deck'?1e12:0);candidates.push({object:mesh,score});
    });
    candidates.sort((a,b)=>b.score-a.score);depthSelections=candidates.slice(0,7).map(x=>x.object);depthSelectionMetadata.set(model.root,depthSelections);
  }
  const depthFrustum=new T.Frustum(),depthView=new T.Matrix4();
  const oceanDepthBefore=ocean.mesh.onBeforeRender;
  ocean.mesh.onBeforeRender=function(...args){
    oceanDepthBefore.apply(this,args);if(!cachedDepthOnly||!poseGroup.visible||harborView)return;
    const camera=args[2],hull=model.root.getObjectByName('curved-hull') as T.Mesh|undefined;depthFrustum.setFromProjectionMatrix(depthView.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const visible=(object:T.Object3D)=>{if(!object.layers.test(camera.layers)||(object.frustumCulled&&!depthFrustum.intersectsObject(object)))return false;for(let node:T.Object3D|null=object;node&&node!==poseGroup;node=node.parent)if(!node.visible)return false;return true;};
    const draw=(object:T.Mesh,world:T.Matrix4,side:T.Side)=>{
      object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse,world);object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
      renderer.renderBufferDirect(camera,scene,object.geometry,depthMaterials[side],object,null);depthDraws++;
    };
    if(depthHull&&hull&&visible(hull)){depthHull.matrixWorld.copy(hull.matrixWorld);draw(depthHull,hull.matrixWorld,depthSide(hull)!);}
    for(const object of depthSelections)if(visible(object)){const side=depthSide(object);if(side!==null)draw(object,object.matrixWorld,side);}
  };
const vesselCache=createVesselCache(buildVessel);let ship={...initialShip},draft=initialDraft,model=vesselCache.activate(ship,draft);
  // The models are authored with +x named starboard (vessel.ts). With east
  // drawn on -x that side would lie to port, so the model is mirrored where it
  // is drawn: its files, dimensions and waterline are untouched. Mirroring
  // would reverse lettering, so each texture is flipped back along u once.
  const modelMirror=new T.Group();modelMirror.name='vessel-model-plus-x-to-starboard';modelMirror.scale.x=-1;poseGroup.add(modelMirror);
  const flippedTextures=new WeakSet<T.Texture>(),textureSlots=['map','bumpMap','normalMap','roughnessMap','metalnessMap','emissiveMap','alphaMap','aoMap'] as const;
  function unmirrorTextures(root:T.Object3D){
    root.traverse(object=>{
      const mesh=object as T.Mesh;if(!mesh.isMesh)return;
      for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])for(const slot of textureSlots){
        const texture=(material as unknown as Record<string,T.Texture|null|undefined>)[slot];if(!texture||flippedTextures.has(texture))continue;
        flippedTextures.add(texture);texture.repeat.x=-texture.repeat.x;texture.offset.x=1-texture.offset.x;texture.updateMatrix();
      }
    });
  }
  unmirrorTextures(model.root);modelMirror.add(model.root);
  // Still-water outline of the displayed hull, sliced once per built model, so
  // authored foam meets the drawn waterline. Read-only; null keeps the wake's
  // own length/beam approximation.
  const RUNUP_SLICE_M=2.5;
  const modelSymmetries=new WeakMap<object,ModelSymmetry>();
  const waterlines=new WeakMap<object,{outline:WaterlineOutline|null;above:WaterlineOutline|null;paint:T.Color}>();let waterlineFailures=0;
  function bindWaterline(){
    let entry=waterlines.get(model);
    if(entry===undefined){
      const meshes=['curved-hull','underwater-hull'].map(name=>model.root.getObjectByName(name)).filter((object):object is T.Mesh=>!!object&&(object as T.Mesh).isMesh===true);
      let outline:WaterlineOutline|null=null,above:WaterlineOutline|null=null;
      try{outline=sliceWaterline(model.root,meshes);above=outline?sliceWaterline(model.root,meshes,RUNUP_SLICE_M):null;}catch{outline=null;above=null;}
      if(!outline)waterlineFailures++;
      // Topside paint as displayed: the first hull material that is not the
      // underwater coating. Only its colour is read.
      const materials=(mesh:T.Mesh|undefined)=>mesh?(Array.isArray(mesh.material)?mesh.material:[mesh.material]) as T.MeshStandardMaterial[]:[];
      const coating=materials(meshes.find(mesh=>mesh.name==='underwater-hull'))[0]?.color,topside=materials(meshes.find(mesh=>mesh.name==='curved-hull'));
      const paint=(topside.find(material=>material.color&&(!coating||!material.color.equals(coating)))??topside[0])?.color?.clone()??new T.Color('#223e47');
      entry={outline,above,paint};waterlines.set(model,entry);
    }
    wake.setHull(entry.outline,entry.above?{outline:entry.above,heightM:RUNUP_SLICE_M}:null);
    // The sea's approximate hull reflection uses the same outline, raised to
    // the hull side's height above still water.
    ocean.setHull(entry.outline,model.freeboard+model.root.position.y,entry.paint);
  }
  bindWaterline();
  const materialProgramViews=installMaterialViews(T,renderer);
  function bindMaterialProgramViews(){const costs=depthPoolCosts();materialProgramViews.setRoot(model.root,{inactiveBytes:costs.combinedInactiveEstimatedBytes,maxInactiveBytes:costs.maxInactiveBytes,key:costs.activeVesselBuildId,retainedKeys:costs.retainedVesselBuildIds});}
  bindMaterialProgramViews();
  const inspectionCamera=new T.OrthographicCamera(-200,200,120,-120,.1,30000);let lastRenderCamera:T.Camera=camera;let inspectionView:string|null=null;
  let mode:CameraMode='orbit',quality:Quality='standard',disposed=false,contextLost=false,handle=0;let contextCleanupError:unknown=null,contextCleanupFailed=false;
  const preparation:ProgramPreparationStats={enabled:options.preparePrograms===true,phase:options.preparePrograms?'scheduled':'disabled',passes:0,cancelled:0,programs:0,parallel:null,lastDurationMs:0,firstDrawAtMs:null,error:null};
  let resourceRevision=0;const preparedModels=new WeakMap<ReturnType<typeof buildVessel>,number>();
  let worldModelId=-1,worldRevision=-1,worldPlacement=-1,worldValues:number[]|null=null,worldFullPasses=0,worldReuses=0,emptyWakeOmissions=0;
  function sameWorldInputs(){return worldValues!==null&&worldModelId===model.root.id&&worldRevision===resourceRevision&&worldPlacement===placementRevision&&renderFrameKeys.every((key,i)=>Number.isFinite(frame[key])&&Object.is(frame[key],worldValues![i]));}
  let shadowModelId=-1,shadowFrame:RenderFrame|null=null,shadowRevision=-1,shadowPlacementRevision=-1,shadowDetail=false;
  let presentCachedModel=false,active=true;
  let updatedFrame:RenderFrame|null=null,updatedModelId=-1,updatedResource=-1,updatedPlacement=-1;
  let inputUpdateHits=0,inputUpdateComputations=0;
  let cachedPresentationChannel:MessageChannel|null=null;
  let cachedPresentationQueued=false,cachedPresentationTicket=0;
  let cachedPresentation:{epoch:number;revision:number;model:ReturnType<typeof buildVessel>}|null=null;
  function cancelCachedPresentation(){cachedPresentationTicket++;cachedPresentationQueued=false;cachedPresentation=null;}
  function queueCachedPresentation(){
    // A posted message yields the input stack without waiting for another rAF.
    // Same-turn selections share one slot containing the latest committed model.
    cachedPresentation={epoch:preparationEpoch,revision:resourceRevision,model};
    if(cachedPresentationQueued)return;cachedPresentationQueued=true;
    const ticket=++cachedPresentationTicket;
    if(!cachedPresentationChannel){
      cachedPresentationChannel=new MessageChannel();
      cachedPresentationChannel.port1.onmessage=event=>{
        if(event.data!==cachedPresentationTicket)return;
        const pending=cachedPresentation;cachedPresentation=null;cachedPresentationQueued=false;
        if(!pending||disposed||!active||contextLost||document.hidden||pending.epoch!==preparationEpoch||pending.revision!==resourceRevision||pending.model!==model||preparation.phase!=='ready')return;
        // Submit older queued commands while the prepared cached draw is encoded; never wait for GPU completion.
        const gl=renderer.getContext();if(gl.isContextLost())return;gl.flush();
        animate(lastRaf||performance.now(),true);
      };
    }
    cachedPresentationChannel.port2.postMessage(ticket);
  }
  // Compile currently visible objects with the real scene's lighting and fog.
  // This proxy never reparents objects or changes their visibility/materials.
  const preparationRoot=new T.Group();preparationRoot.traverse=scene.traverseVisible.bind(scene);
  let preparationHandle=0,preparationEpoch=0,preparationController:AbortController|null=null,preparationQueuedAt=started;
  let preparationTask:ReturnType<typeof setTimeout>|null=null;
  function cancelPreparation(phase:ProgramPreparationStats['phase']){
    presentCachedModel=false;cancelCachedPresentation();
    preparationEpoch++;if(preparationHandle){cancelAnimationFrame(preparationHandle);preparationHandle=0;preparation.cancelled++;}
    if(preparationTask!==null){clearTimeout(preparationTask);preparationTask=null;preparation.cancelled++;}
    if(preparationController){preparationController.abort();preparationController=null;preparation.cancelled++;}
    if(preparation.enabled)preparation.phase=phase;
  }
  function invalidatePreparation(){
    if(!preparation.enabled||disposed)return;cancelPreparation(contextLost?'lost':'scheduled');if(contextLost||document.hidden)return;
    preparation.error=null;preparationQueuedAt=performance.now();const epoch=preparationEpoch;
    const queuePreparation=()=>{
      preparationHandle=0;if(disposed||contextLost||epoch!==preparationEpoch)return;
      // Keep construction/layout and compilation out of one rendering turn.
      // This task belongs to the same cancellable epoch as the rAF and poll.
      preparationTask=setTimeout(()=>{
      if(disposed||contextLost||document.hidden||epoch!==preparationEpoch)return;preparationTask=null;
      const controller=new AbortController();preparationController=controller;preparation.phase='compiling';preparation.passes++;
      try{
        renderer.compile(preparationRoot,camera,scene);
        const programs=(renderer.info.programs??[]).map(program=>program.program as WebGLProgram);
        if(programs.some(program=>!program))throw new Error('Native shader program handle unavailable');
        preparation.programs=programs.length;
        void waitForPrograms(renderer.getContext(),programs,controller.signal).then(result=>{
          if(disposed||contextLost||controller.signal.aborted||epoch!==preparationEpoch)return;
          preparationController=null;preparation.parallel=result.parallel;preparation.phase='draw-pending';
        },error=>failed(error));
      }catch(error){failed(error);}
      function failed(error:unknown){if(disposed||contextLost||controller.signal.aborted||epoch!==preparationEpoch)return;preparationController=null;preparation.phase='failed';preparation.error=error instanceof Error?error.message:String(error);}
      },0);
    };
    if(quality==='high'&&frames===0)queuePreparation();else preparationHandle=requestAnimationFrame(queuePreparation);
  }
  function preparationVisibility(){if(!preparation.enabled||disposed)return;if(document.hidden&&['scheduled','compiling','draw-pending'].includes(preparation.phase))cancelPreparation('scheduled');else if(!document.hidden&&preparation.phase==='scheduled')invalidatePreparation();}
  let qualityConfigured=false,lastWidth=0,lastHeight=0,lastPixelRatio=0,resizeRequired=false,initialSizeObserved=false,hasRenderableSize=false;
  let frame:RenderFrame={elapsedS:0,headingDeg:22,speedMps:0,rudderDeg:0,lat:0,lon:0,hsM:0,periodS:7,fromDeg:0};let previous:RenderFrame|null=null;
  let missionOrigin:{lat:number;lon:number}|null=null;
  const world=new T.Vector2(),target=new T.Vector3(),desired=new T.Vector3(),smoothedTarget=new T.Vector3();
  // Geographic east is drawn on -x. The native axes (+x east, +z north, +y up)
  // are a left-handed set; a right-handed renderer shows them as a mirror
  // image, so starboard appeared on the left of the screen and the harbour was
  // flipped against the chart. Every geographic quantity enters the drawn scene
  // through these conversions. The vessel model itself is not mirrored.
  // (src/render/geo-frame.ts holds the conversions and their tests.)
  const drawnWorld=new T.Vector2();
  let orbitYaw=-1.1,orbitPitch=.45,orbitDistance=ship.lengthM*1.33,bridgeYaw=0,heading=degrees(drawnHeadingDeg(frame.headingDeg)),cameraInitialized=false;
  let lastRaf=0,frames=0,renderMs=0,loadMs=0,frameDeltas:number[]=[];let distanceForLod=0;
  let harbor:HarborModel|null=null,harborView=false;
  // Harbour buffers keep +x east; this group draws them with east on -x.
  const harborMirror=new T.Group();harborMirror.name='harbor-east-on-negative-x';harborMirror.scale.x=-1;scene.add(harborMirror);
  // Size-comparison vessel in the harbour view: the caller plans where it goes
  // (src/harbor-scale.ts); here it is only drawn. Never a berth or a position
  // of the simulated voyage.
  type HarborScaleReferenceInput={center:{lat:number;lon:number};headingDeg:number;edge:[{lat:number;lon:number},{lat:number;lon:number}];clearanceLine:[{lat:number;lon:number},{lat:number;lon:number}]};
  let harborScale:HarborScaleReferenceInput|null=null,harborScaleGuide:ReturnType<typeof buildHarborScaleGuide>|null=null;
  const scaleActive=()=>harborView&&!!harbor&&!!harborScale;
  const shownHeadingDeg=()=>scaleActive()?harborScale!.headingDeg:frame.headingDeg;
  function rebuildHarborScaleGuide(){
    harborScaleGuide?.dispose();harborScaleGuide=null;
    if(!harbor||!harborScale)return;
    const local=(point:{lat:number;lon:number})=>toHarborLocal(harbor!.origin,point);
    harborScaleGuide=buildHarborScaleGuide({edge:[local(harborScale.edge[0]),local(harborScale.edge[1])],clearance:[local(harborScale.clearanceLine[0]),local(harborScale.clearanceLine[1])]});
    harbor.root.add(harborScaleGuide.mesh);harborScaleGuide.mesh.visible=harborView;
  }
  function setHarborScaleReference(value:HarborScaleReferenceInput|null){
    if(disposed)return;
    harborScale=value?structuredClone(value):null;placementRevision++;resourceRevision++;invalidatePreparation();
    rebuildHarborScaleGuide();cameraInitialized=false;updatedFrame=null;update(frame);
  }
  const harborCenter=(out:T.Vector3)=>{harbor!.root.updateWorldMatrix(true,false);return harbor!.bounds.getCenter(out).applyMatrix4(harbor!.root.matrixWorld);};
  let renderCenter:{lat:number;lon:number}={lat:0,lon:0};
  let harborGuide:{northAngleDeg:number;scaleLengthM:number;scalePixels:number}|null=null;
  function configureShadow(){const l=ship.lengthM;Object.assign(sun.shadow.camera,{left:-l*.68,right:l*.68,top:l*.68,bottom:-l*.68,near:10,far:2500});sun.shadow.camera.updateProjectionMatrix();}
  configureShadow();
  function resize(force=false){
    if(disposed)return;if(force)resizeRequired=true;
    // The product shell has just changed styles. Let its first native size
    // delivery complete layout before reading geometry or drawing this scene.
    if(preparation.enabled&&!initialSizeObserved){resizeRequired=true;return;}
    const width=container.clientWidth,height=container.clientHeight,pixelRatio=renderer.getPixelRatio();
    // A hidden tab retains its drawing buffers. Repeated same-size callbacks
    // must not clear/reallocate the WebGL canvas or reflection render target.
    hasRenderableSize=width>0&&height>0;if(!hasRenderableSize)return;
    if(!resizeRequired&&width===lastWidth&&height===lastHeight&&pixelRatio===lastPixelRatio)return;
    renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();
    const target=reflector.getRenderTarget(),targetWidth=Math.min(1024,Math.max(256,Math.round(width*.5))),targetHeight=Math.max(128,Math.round(targetWidth*height/width));
    // The target's storage may be replaced even when the camera aspect is equal.
    if(target.width!==targetWidth||target.height!==targetHeight)reflectedFrame=null;
    target.setSize(targetWidth,targetHeight);lastWidth=width;lastHeight=height;lastPixelRatio=pixelRatio;resizeRequired=false;
  }
  function setQuality(value:Quality){const pixelRatio=Math.min(devicePixelRatio||1,value==='high'?1.75:1.25);if(qualityConfigured&&quality===value&&pixelRatio===renderer.getPixelRatio())return;quality=value;resourceRevision++;invalidatePreparation();qualityConfigured=true;renderer.setPixelRatio(pixelRatio);renderer.shadowMap.enabled=true;sun.shadow.mapSize.set(value==='high'?2048:1024,value==='high'?2048:1024);sun.shadow.map?.dispose();sun.shadow.map=null;ocean.setQuality(value);reflector.visible=value==='high';if('setReflection' in ocean)(ocean as any).setReflection(null,reflectionTransform);resize();}
  setQuality('standard');
  function setShip(value:RenderShip,draftM:number){
    if(disposed)return;
    // Construction succeeds before the active model changes. Retained models keep
    // their materials/program references; only this model is attached for drawing.
    const next=vesselCache.activate(value,draftM);
    if(next===model){if(preparation.phase==='failed')invalidatePreparation();return;}
    // A retained model is reusable only after a successful draw under these
    // exact scene resources. A pending job, quality/harbor change or context
    // loss always takes the normal cancellable preparation path.
    const reusable=preparation.phase==='ready'&&preparedModels.get(next)===resourceRevision;
    if(!reusable)invalidatePreparation();
    deactivateOpaqueDepth();ship={...value};draft=draftM;model=next;pruneOpaqueDepth();bindMaterialProgramViews();unmirrorTextures(model.root);modelMirror.add(model.root);bindWaterline();orbitDistance=T.MathUtils.clamp(orbitDistance,ship.lengthM*.65,ship.lengthM*4);configureShadow();
    if (boardingReference) setBoardingReference(boardingReference);
    presentCachedModel=reusable&&!harborView;
  }
  // The product supplies tab activity immediately; ResizeObserver supplies size
  // availability after native layout, without forcing layout from a draw task.
  function setActive(value:boolean){active=value;if(!active){if(boardingReference)boardingReference.hidden=true;presentCachedModel=false;cancelCachedPresentation();lastRaf=0;}}
  function setCamera(value:CameraMode){mode=value;bridgeYaw=0;inspectionView=null;cameraInitialized=false;}
  function setInspectionView(value:string){inspectionView=value;mode='orbit';orbitYaw=value==='photo'?-Math.PI/2+.10:-1.1;orbitPitch=value==='photo'?(ship.id==='asd'?.10:.07):.45;orbitDistance=ship.lengthM*(value==='photo'?(ship.id==='asd'?1.4:.90):(ship.id==='asd'?1.85:1.33));cameraInitialized=false;}
  function setMissionOrigin(lat:number,lon:number,departureUtc?:string){departureMs=departureUtc?Date.parse(departureUtc):NaN;placementRevision++;missionOrigin={lat,lon};world.set(0,0);previous=null;wake.reset();}
  function setLightingMode(value:LightingMode){
    if(disposed||lighting.active===(value==='voyage'))return;
    lighting.setMode(value);placementRevision++;updatedFrame=null;update(frame);
    ocean.setLightLevel(lighting.level);wake.setLightLevel(lighting.level);
  }
  function update(value:RenderFrame){
    const sameInputs=updatedFrame!==null&&updatedModelId===model.root.id&&updatedResource===resourceRevision&&updatedPlacement===placementRevision&&renderFrameKeys.every(key=>Number.isFinite(value[key])&&Object.is(value[key],updatedFrame![key]));
    if(!sameInputs){
    // Stable WGS84 mission origin gives the same sea phase at the same position
    // after seeking. GPU vertices and wake buffers remain ship-centred.
    if(!missionOrigin)missionOrigin={lat:value.lat,lon:value.lon};
    if(previous&&(value.elapsedS<previous.elapsedS||geodesicInverse(previous,value).distanceM>30000))wake.reset();
    renderCenter=harborView&&harbor?(harborScale?{...harborScale.center}:{...harbor.origin}):{lat:value.lat,lon:value.lon};
    if(lighting.active){
      lighting.update(departureMs+value.elapsedS*1000,renderCenter.lat,renderCenter.lon);
      ocean.setLightLevel(lighting.level);wake.setLightLevel(lighting.level);
    }
    const offset=geodesicInverse(missionOrigin,renderCenter),bearing=degrees(offset.initialBearingDeg);
    world.set(offset.distanceM*Math.sin(bearing),offset.distanceM*Math.cos(bearing));
    frame={...value};previous={...value};
    const drawn=drawnFrame(frame);{const point=drawnEastNorth(world.x,world.y);drawnWorld.set(point.x,point.z);}
    ocean.update(harborView?{...drawn,hsM:0,headingDeg:drawnHeadingDeg(shownHeadingDeg())}:drawn,drawnWorld);
    if(!harborView)wake.update(drawn,drawnWorld,ship.lengthM,ship.beamM,(x,z)=>ocean.sample(x,z));
    wake.mesh.visible=!harborView;poseGroup.visible=!harborView||scaleActive();ocean.setHullActive(!harborView||scaleActive());if(harborScaleGuide)harborScaleGuide.mesh.visible=harborView;
    harbor?.updatePlacement(renderCenter);
    updatedFrame={...frame};updatedModelId=model.root.id;updatedResource=resourceRevision;updatedPlacement=placementRevision;inputUpdateComputations++;
    }else{frame={...value};inputUpdateHits++;}
    // Present only after the latest snapshot is committed.
    if(presentCachedModel){presentCachedModel=false;queueCachedPresentation();}
  }
  function animate(now:number,presentOnly=false){
    if(disposed)return;if(!presentOnly){handle=requestAnimationFrame(animate);if(cachedPresentationQueued)cancelCachedPresentation();}
    if(!active||document.hidden||contextLost||(preparation.enabled&&(!initialSizeObserved||!['ready','draw-pending'].includes(preparation.phase)))||!hasRenderableSize){lastRaf=0;return;}
    // Event-driven presentation neither advances camera time nor adds a second
    // animation loop or an artificial sample to the steady rAF frame rate.
    const dt=presentOnly?0:lastRaf?(now-lastRaf)/1000:1/60;if(!presentOnly){if(lastRaf){frameDeltas.push((now-lastRaf));if(frameDeltas.length>600)frameDeltas.shift();}lastRaf=now;}
    const ease=1-Math.exp(-Math.min(dt,.12)*6),headingTarget=degrees(drawnHeadingDeg(shownHeadingDeg()));heading+=Math.atan2(Math.sin(headingTarget-heading),Math.cos(headingTarget-heading))*ease;
    const surface=ocean.sample(0,0),L=ship.lengthM,B=ship.beamM,h=degrees(drawnHeadingDeg(shownHeadingDeg())),bow=ocean.sample(Math.sin(h)*L*.30,Math.cos(h)*L*.30),stern=ocean.sample(-Math.sin(h)*L*.30,-Math.cos(h)*L*.30);
    // Bounded display-only motion; no response/RAO or force fed into the solver.
    poseGroup.position.y=surface.h*.22;poseGroup.rotation.set(T.MathUtils.clamp((bow.h-stern.h)/(L*.6),-.018,.018),h,T.MathUtils.clamp((surface.sx*Math.cos(h)-surface.sz*Math.sin(h))*.16,-.023,.023),'YXZ');
    // Model frame: +x starboard, +z bow. A starboard helm (positive) swings the
    // blade's after end toward +x, a negative rotation about +y.
    for(const rudder of model.rudders??[model.rudder])rudder.rotation.y=-degrees(frame.rudderDeg);
    // One common visual command only; the existing illustrative solver does not
    // simulate independently controlled azimuth angles or differential thrust.
    for(const unit of model.azimuthUnits??[])unit.rotation.y=-degrees(frame.rudderDeg);
    for(const propeller of model.propellers??[model.propeller])propeller.rotation.z=frame.elapsedS*frame.speedMps*.43;
    let yaw=heading+orbitYaw,pitch=orbitPitch,dist=orbitDistance;target.set(0,model.freeboard*.8+model.root.position.y,0);
    if(inspectionView==='oblique'&&ship.id==='spartacus'){
      // Freeze the pre-correction inspection viewpoint across the CSD geometry
      // change. These legacy visual offsets are camera anchors, never draughts.
      const cameraFreeboard=Math.max(2.5,ship.beamM*.20),cameraDraft=Math.max(2.3,ship.beamM*.255);
      target.y=cameraFreeboard*.8+(cameraDraft-draft);
    }
    if(ship.id==='asd'&&(inspectionView==='oblique'||inspectionView==='photo'))target.set(0,4,0);
    else if(inspectionView==='photo')target.set(0,31,0);
    if(mode==='follow'){yaw=heading+Math.PI+.50;pitch=.27;dist=L*1.46;target.y=model.freeboard*.5;}
    if(mode==='overview'){yaw=-.25;pitch=1.0;dist=L*3.65;target.set(0,0,0);}
    if(mode==='bridge'){
      const bridgeZ=model.bridgeZ;desired.set(Math.sin(heading)*bridgeZ,model.bridgeHeight+model.root.position.y+1.4,Math.cos(heading)*bridgeZ);const direction=heading+bridgeYaw;target.set(desired.x+Math.sin(direction)*L,desired.y-2,desired.z+Math.cos(direction)*L);camera.near=.2;camera.fov=57;
    } else {desired.set(Math.sin(yaw)*Math.cos(pitch)*dist,target.y+Math.sin(pitch)*dist,Math.cos(yaw)*Math.cos(pitch)*dist);camera.near=Math.max(.5,L*.002);camera.fov=42;}
    if(harborView&&harbor){
      const bounds=harbor.bounds,size=bounds.getSize(new T.Vector3()),center=harborCenter(new T.Vector3());
      const span=Math.max(size.x,size.z,600),aspect=Math.max(.3,camera.aspect);
      target.copy(center);target.y=0;
      if(mode==='overview'){
        desired.set(center.x,span*1.42/Math.min(1,aspect),center.z-span*.02);
      }else{
        const distance=span*1.5/Math.min(1,aspect)*(orbitDistance/(L*1.33)),hyaw=orbitYaw,hpitch=Math.max(.38,orbitPitch);
        desired.set(center.x+Math.sin(hyaw)*Math.cos(hpitch)*distance,Math.sin(hpitch)*distance,center.z+Math.cos(hyaw)*Math.cos(hpitch)*distance);
      }
      if(scaleActive()&&mode!=='overview'){
        // Look at the gap between the vessel (scene origin) and the foot of the
        // clearance line on the quay edge, close enough to read both.
        const foot=toHarborLocal(harbor.origin,harborScale!.clearanceLine[0]);
        target.set(foot.x,0,foot.z).applyMatrix4(harbor.root.matrixWorld).multiplyScalar(.5);target.y=0;
        const reach=Math.max(L*1.25,420),distance=reach*1.5/Math.min(1,aspect)*(orbitDistance/(L*1.33)),hpitch=Math.max(.16,orbitPitch);
        desired.set(target.x+Math.sin(orbitYaw)*Math.cos(hpitch)*distance,Math.sin(hpitch)*distance,target.z+Math.cos(orbitYaw)*Math.cos(hpitch)*distance);
      }
      camera.near=Math.max(2,Math.min(span*.01,camera.position.distanceTo(target)*.05||span*.01));camera.fov=42;if(scene.fog instanceof T.FogExp2)scene.fog.density=.000025;
    }else if(scene.fog instanceof T.FogExp2)scene.fog.density=.000115;
    if(!cameraInitialized){camera.position.copy(desired);smoothedTarget.copy(target);cameraInitialized=true;}else{camera.position.lerp(desired,ease);smoothedTarget.lerp(target,ease);}
    camera.lookAt(smoothedTarget);updateCameraProjection();distanceForLod=camera.position.length();model.detail.visible=mode==='bridge'||distanceForLod<L*(quality==='high'?4:2.1);
    let renderCamera:T.Camera=camera;
    if(!harborView&&(inspectionView==='broadside'||inspectionView==='plan')){
      const span=L*(ship.id==='asd'?(inspectionView==='plan'?1.25:1.65):1.13),aspect=Math.max(1,lastWidth)/Math.max(1,lastHeight);
      if(inspectionView==='plan'){inspectionCamera.left=-span*aspect/2;inspectionCamera.right=span*aspect/2;inspectionCamera.top=span/2;inspectionCamera.bottom=-span/2;}else{inspectionCamera.left=-span/2;inspectionCamera.right=span/2;inspectionCamera.top=span/(2*aspect);inspectionCamera.bottom=-span/(2*aspect);}
      if(inspectionView==='broadside'){inspectionCamera.up.set(0,1,0);const centerY=ship.id==='asd'?4:31;inspectionCamera.position.set(-Math.cos(h)*L*2,centerY,Math.sin(h)*L*2);inspectionCamera.lookAt(0,centerY,0);}
      else {inspectionCamera.up.set(Math.sin(h),0,Math.cos(h));inspectionCamera.position.set(0,L*2,0);inspectionCamera.lookAt(0,0,0);}
      inspectionCamera.updateProjectionMatrix();renderCamera=inspectionCamera;model.detail.visible=true;
    }
    harborGuide=null;
    if(harborView&&harbor){
      const center=harborCenter(new T.Vector3());center.y=0;
      const a=center.clone().project(camera),north=center.clone().add(new T.Vector3(0,0,100)).project(camera),east=center.clone().add(new T.Vector3(1000,0,0)).project(camera);
      const width=lastWidth,height=lastHeight;
      const northAngleDeg=Math.atan2((north.x-a.x)*width,(north.y-a.y)*height)*180/Math.PI;
      const pxPerM=Math.hypot((east.x-a.x)*width/2,(east.y-a.y)*height/2)/1000;
      const lengths=[10,20,50,100,200,500,1000,2000,5000],scaleLengthM=lengths.filter(x=>x*pxPerM<=120).at(-1)||10;
      harborGuide={northAngleDeg,scaleLengthM,scalePixels:scaleLengthM*pxPerM};
    }
    if(lighting.showRunningLights||navigationLights.group.visible){
      navigationLights.update(ship,model,renderCamera,lighting.showRunningLights&&!harborView);
    }
    reflector.visible=quality==='high'&&renderCamera===camera;
    if(!reflector.visible&&'setReflection' in ocean)(ocean as any).setReflection(null,reflectionTransform);
    // Light/caster transforms depend on the committed frame, model, resources
    // and LOD, not on a repeated paused rAF or the reflected virtual camera.
    const shadowChanged=shadowModelId!==model.root.id||shadowRevision!==resourceRevision||shadowPlacementRevision!==placementRevision||shadowDetail!==model.detail.visible||!shadowFrame||renderFrameKeys.some(key=>frame[key]!==shadowFrame![key]);
    renderer.shadowMap.needsUpdate=shadowChanged;
    lastRenderCamera=renderCamera;const renderStart=performance.now();cachedDepthOnly=presentOnly;
    // Object transforms depend on committed inputs; camera matrices still update every draw.
    const reuseWorld=sameWorldInputs(),autoWorld=scene.matrixWorldAutoUpdate;
    if(reuseWorld)scene.matrixWorldAutoUpdate=false;
    // Empty geometry cannot contribute pixels; keep it visible outside render for shader preparation.
    const omitEmptyWake=wake.mesh.visible&&wake.mesh.geometry.drawRange.count===0;
    if(omitEmptyWake)wake.mesh.visible=false;
    try{if(presentOnly)prepareOpaqueDepth();renderer.render(scene,renderCamera);}finally{if(omitEmptyWake)wake.mesh.visible=!harborView;scene.matrixWorldAutoUpdate=autoWorld;cachedDepthOnly=false;}
    if (boardingReference) placeBoardingReference(renderCamera);
    if(omitEmptyWake)emptyWakeOmissions++;
    if(reuseWorld)worldReuses++;else{worldFullPasses++;worldValues=renderFrameKeys.map(key=>frame[key]);worldModelId=model.root.id;worldRevision=resourceRevision;worldPlacement=placementRevision;}
    // Commit once after the cached-render stack and its synchronous callers.
    // This is bounded to the same task; later invalidation cancels the commit.
    if(presentOnly){
      const ticket=cachedPresentationTicket,epoch=preparationEpoch,revision=resourceRevision,presented=model;
      queueMicrotask(()=>{
        if(disposed||contextLost||!active||document.hidden||ticket!==cachedPresentationTicket||epoch!==preparationEpoch||revision!==resourceRevision||presented!==model)return;
        const gl=renderer.getContext();if(!gl.isContextLost())gl.flush();
      });
    }
    if(shadowChanged){shadowModelId=model.root.id;shadowRevision=resourceRevision;shadowPlacementRevision=placementRevision;shadowDetail=model.detail.visible;shadowFrame={...frame};}
    if(poseGroup.visible)vesselCache.markRendered();renderMs=performance.now()-renderStart;frames++;if(!loadMs)loadMs=performance.now()-started;if(preparation.phase==='draw-pending'){preparation.phase='ready';preparation.lastDurationMs=performance.now()-preparationQueuedAt;preparation.firstDrawAtMs??=performance.now();}if(preparation.enabled&&preparation.phase==='ready')preparedModels.set(model,resourceRevision);
    if(frames%30===0){canvas.dataset.renderStats=JSON.stringify(stats());canvas.dataset.elapsedS=String(frame.elapsedS);canvas.dataset.camera=mode;canvas.dataset.draftM=String(draft);}
  }
  let pointer:{x:number;y:number;id:number}|null=null;
  function pointerDown(event:PointerEvent){if(event.button!==0)return;pointer={x:event.clientX,y:event.clientY,id:event.pointerId};canvas.setPointerCapture(event.pointerId);canvas.focus();}
  function pointerMove(event:PointerEvent){if(!pointer)return;const dx=event.clientX-pointer.x,dy=event.clientY-pointer.y;pointer.x=event.clientX;pointer.y=event.clientY;if(mode==='bridge'){bridgeYaw=T.MathUtils.clamp(bridgeYaw-dx*.003,-1.5,1.5);}else{mode='orbit';orbitYaw-=dx*.004;orbitPitch=T.MathUtils.clamp(orbitPitch+dy*.003,.055,1.42);}}
  function pointerUp(){pointer=null;}
  function wheel(event:WheelEvent){event.preventDefault();if(mode==='bridge')return;orbitDistance=T.MathUtils.clamp(orbitDistance*Math.exp(event.deltaY*.0007),ship.lengthM*(harborView?.045:.48),ship.lengthM*(harborView?8:5));if(mode==='overview'||mode==='follow')mode='orbit';}
  function keydown(event:KeyboardEvent){if(event.key==='Escape')pointer=null;if(event.key==='ArrowLeft'){orbitYaw-=.12;mode='orbit';event.preventDefault();}if(event.key==='ArrowRight'){orbitYaw+=.12;mode='orbit';event.preventDefault();}if(event.key==='ArrowUp'){orbitPitch=Math.min(1.42,orbitPitch+.08);mode='orbit';event.preventDefault();}if(event.key==='ArrowDown'){orbitPitch=Math.max(.055,orbitPitch-.08);mode='orbit';event.preventDefault();}}
  function lost(event:Event){
    if (boardingReference) boardingReference.hidden = true;
    resourceRevision++;cancelPreparation('lost');event.preventDefault();if(!contextLost){contextCleanupError=null;contextCleanupFailed=false;}contextLost=true;
    const release=(operation:()=>void)=>{try{operation();}catch(error){if(!contextCleanupFailed){contextCleanupFailed=true;contextCleanupError=error;}}};
    release(()=>materialProgramViews.setRoot(null));release(()=>lighting.contextLost());release(()=>sky.contextLost());scene.background=null;scene.environment=null;release(()=>vesselCache.contextLost());
    release(releaseDepthResources);
    release(()=>releaseObjectGpuResources([ocean.mesh,wake.mesh,navigationLights.group,reflector,...(harbor?[harbor.root]:[])]));
    release(()=>{sun.shadow.dispose();sun.shadow.map=null;sun.shadow.mapPass=null;sun.shadow.needsUpdate=true;});
    release(()=>reflector.getRenderTarget().dispose());canvas.dataset.contextLost='true';
    if(contextCleanupFailed)canvas.dataset.contextRestoreError=contextCleanupError instanceof Error?contextCleanupError.message:String(contextCleanupError);
  }
  function restored(){
    if(disposed)return;updatedFrame=null;
    try{if(contextCleanupFailed)throw new Error(contextCleanupError instanceof Error?contextCleanupError.message:String(contextCleanupError));sky.contextRestored();lighting.contextRestored();scene.environment=sky.environment;vesselCache.contextRestored();bindMaterialProgramViews();}
    catch(error){contextLost=true;canvas.dataset.contextLost='true';canvas.dataset.contextRestoreError=(error as Error).message;return;}
    contextLost=false;canvas.dataset.contextLost='false';delete canvas.dataset.contextRestoreError;lastRaf=0;resize(true);invalidatePreparation();
  }
  canvas.addEventListener('pointerdown',pointerDown);canvas.addEventListener('pointermove',pointerMove);canvas.addEventListener('pointerup',pointerUp);canvas.addEventListener('pointercancel',pointerUp);canvas.addEventListener('wheel',wheel,{passive:false});canvas.addEventListener('keydown',keydown);canvas.addEventListener('webglcontextlost',lost);canvas.addEventListener('webglcontextrestored',restored);
  if(preparation.enabled)document.addEventListener('visibilitychange',preparationVisibility);
  const observer=new ResizeObserver(()=>{initialSizeObserved=true;resize();});observer.observe(container);handle=requestAnimationFrame(animate);
  function stats():RenderStats{const sorted=[...frameDeltas].sort((a,b)=>a-b),average=frameDeltas.reduce((a,b)=>a+b,0)/Math.max(1,frameDeltas.length);return {fps:average?1000/average:0,p95Ms:sorted[Math.max(0,Math.ceil(sorted.length*.95)-1)]||0,p99Ms:sorted[Math.max(0,Math.ceil(sorted.length*.99)-1)]||0,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,frames,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,quality,sampleCount:frameDeltas.length,programPreparation:{...preparation},canvasWidth:canvas.width,canvasHeight:canvas.height,pixelRatio:renderer.getPixelRatio(),renderMs,contextLost,floatingOrigin:true,lod:model.detail.visible?'near':'far',initialLoadMs:loadMs};}
  function setHarbor(pack:HarborPack){
    const next=buildHarbor(pack); // Construct before replacing a valid current view.
    resourceRevision++;invalidatePreparation();
    harborScaleGuide?.dispose();harborScaleGuide=null;harborScale=null;
    harbor?.dispose();harbor=next;harborMirror.add(harbor.root);cameraInitialized=false;update(frame);
  }
  function setHarborView(value:boolean){
    const nextView=value&&!!harbor;
    if(harborView!==nextView||preparation.phase==='failed'){resourceRevision++;invalidatePreparation();}
    harborView=nextView;mode=value?'overview':'follow';inspectionView=null;orbitDistance=ship.lengthM*1.33;cameraInitialized=false;
    if(!value){updatedFrame=null;wake.reset();}update(frame);
  }
  function dispose(){if(disposed)return;cancelPreparation('disposed');disposed=true;if(cachedPresentationChannel){cachedPresentationChannel.port1.onmessage=null;cachedPresentationChannel.port1.close();cachedPresentationChannel.port2.close();cachedPresentationChannel=null;}document.removeEventListener('visibilitychange',preparationVisibility);cancelAnimationFrame(handle);observer.disconnect();canvas.removeEventListener('pointerdown',pointerDown);canvas.removeEventListener('pointermove',pointerMove);canvas.removeEventListener('pointerup',pointerUp);canvas.removeEventListener('pointercancel',pointerUp);canvas.removeEventListener('wheel',wheel);canvas.removeEventListener('keydown',keydown);canvas.removeEventListener('webglcontextlost',lost);canvas.removeEventListener('webglcontextrestored',restored);let first:unknown,failed=false;const free=(fn:()=>void)=>{try{fn();}catch(error){if(!failed){first=error;failed=true;}}};for(const fn of[()=>materialProgramViews.dispose(),releaseDepthResources,()=>vesselCache.dispose(),()=>ocean.dispose(),()=>wake.dispose(),()=>navigationLights.dispose(),()=>lighting.dispose(),()=>sky.dispose(),()=>harbor?.dispose(),()=>sun.shadow.dispose(),()=>reflector.dispose(),()=>reflectionGeometry.dispose(),()=>renderer.dispose(),()=>canvas.remove()])free(fn);if(failed)throw first;}
  function getViewStatus(){return {cameraMode:mode,solarReading:lighting.reading(),harborGuide:harborGuide?{...harborGuide}:null};}
  function inspect(){
    const hull=model.root.getObjectByName('curved-hull') as T.Mesh;
    hull?.geometry.computeBoundingBox();const box=hull?.geometry.boundingBox;
    model.root.updateWorldMatrix(true,true);
    const actuator=(group:T.Group,axis:'y'|'z')=>{const center=group.getWorldPosition(new T.Vector3());return {name:group.name,centerInModel:model.root.worldToLocal(center.clone()).toArray(),centerInWorld:center.toArray(),rotationRad:group.rotation[axis]};};
    const actuators={azimuthUnits:(model.azimuthUnits??[]).map(a=>actuator(a,'y')),propellers:(model.propellers??[model.propeller]).map(p=>actuator(p,'z')),rudders:(model.rudders??[model.rudder]).map(r=>actuator(r,'y')),calibration:'display-only rotation; ASD common-input yaw is not an independent 360-degree thruster command, shaft RPM, differential thrust or calibrated rudder/towing force'};
    const active=lastRenderCamera as T.PerspectiveCamera|T.OrthographicCamera;
    const renderCamera={type:active.type,position:active.position.toArray(),up:active.up.toArray(),matrixWorld:active.matrixWorld.toArray(),projectionMatrix:active.projectionMatrix.toArray(),near:active.near,far:active.far,...(active instanceof T.OrthographicCamera?{frustum:{left:active.left,right:active.right,top:active.top,bottom:active.bottom}}:{fov:active.fov})};
    // Screen position of source harbour features through the transforms actually
    // used for drawing (pixels from the top-left of the canvas), for orientation checks.
    const harborScreen=harbor&&harborView?(harbor.root.updateWorldMatrix(true,false),harbor.inspect().featureSamples.slice(0,24).map(sample=>{const point=new T.Vector3(sample.firstBufferPoint.x,sample.firstBufferPoint.y,sample.firstBufferPoint.z).applyMatrix4(harbor!.root.matrixWorld).project(lastRenderCamera);return {id:sample.id,name:sample.name,kind:sample.kind,screen:[(point.x*.5+.5)*lastWidth,(.5-point.y*.5)*lastHeight]};})):null;
    // Size-comparison placement as actually drawn: distances from the world
    // matrices of the hull and the harbour, not from the plan that requested them.
    let harborScaleDrawn:null|Record<string,unknown>=null;
    if(scaleActive()&&hull&&box){
      poseGroup.updateWorldMatrix(true,true);harbor!.root.updateWorldMatrix(true,false);
      const corners=[new T.Vector3(box.min.x,0,box.min.z),new T.Vector3(box.max.x,0,box.max.z)].map(v=>poseGroup.worldToLocal(hull.localToWorld(v.clone())));
      const zMin=Math.min(corners[0].z,corners[1].z),zMax=Math.max(corners[0].z,corners[1].z),halfBeam=Math.max(Math.abs(corners[0].x),Math.abs(corners[1].x));
      const world=(v:T.Vector3)=>poseGroup.localToWorld(v),bowPoint=world(new T.Vector3(0,0,zMax)),sternPoint=world(new T.Vector3(0,0,zMin)),centre=poseGroup.getWorldPosition(new T.Vector3());
      const quay=harborScale!.edge.map(point=>{const p=toHarborLocal(harbor!.origin,point);return new T.Vector3(p.x,0,p.z).applyMatrix4(harbor!.root.matrixWorld);});
      const along=quay[1].clone().sub(quay[0]).setY(0).normalize(),axis=bowPoint.clone().sub(sternPoint).setY(0).normalize(),offset=centre.clone().sub(quay[0]).setY(0);
      const distanceToEdge=Math.abs(offset.x*along.z-offset.z*along.x),parallel=Math.acos(Math.min(1,Math.abs(axis.dot(along))))*180/Math.PI;
      const screen=(v:T.Vector3)=>{const p=v.clone().project(lastRenderCamera);return [(p.x*.5+.5)*lastWidth,(.5-p.y*.5)*lastHeight];},a=screen(bowPoint),b=screen(sternPoint);
      harborScaleDrawn={active:true,modelLengthM:zMax-zMin,modelBeamM:halfBeam*2,centreToEdgeM:distanceToEdge,hullSideToEdgeM:distanceToEdge-halfBeam,parallelErrorDeg:parallel,shipScreenLengthPx:Math.hypot(a[0]-b[0],a[1]-b[1]),guidePxPerM:harborGuide?harborGuide.scalePixels/harborGuide.scaleLengthM:null,vesselVisible:poseGroup.visible};
    }else if(harborView)harborScaleDrawn={active:false,vesselVisible:poseGroup.visible};
    // One audit per built model: which authored parts sit on one side only.
    let symmetry=modelSymmetries.get(model);
    if(!symmetry){const detail=model.detail.visible;model.detail.visible=true;try{symmetry=auditModelSymmetry(model.root);}finally{model.detail.visible=detail;}modelSymmetries.set(model,symmetry);}
    // Which geographic side the model's parts are drawn on, from the world
    // matrices used for drawing: 90 deg = starboard of the drawn bow, 270 = port.
    model.root.updateWorldMatrix(true,true);
    const rootOrigin=model.root.localToWorld(new T.Vector3()),axisBearing=(local:T.Vector3)=>{const v=model.root.localToWorld(local).sub(rootOrigin);return bearingOfDrawnDeg(v.x,v.z);};
    const bowBearing=axisBearing(new T.Vector3(0,0,1)),relative=(bearing:number)=>((bearing-bowBearing)%360+360)%360;
    const sideOfWorld=(world:T.Vector3)=>{const v=world.clone().sub(rootOrigin);if(Math.hypot(v.x,v.z)<1e-6)return 'centreline';const r=relative(bearingOfDrawnDeg(v.x,v.z));return r>0&&r<180?'starboard':'port';};
    const sideOfGroup=(group:T.Object3D)=>({name:group.name,labelledSide:(group.userData.side as string|undefined)??null,drawnSide:sideOfWorld(group.getWorldPosition(new T.Vector3()))});
    const trailing=(group:T.Object3D)=>{const origin=group.getWorldPosition(new T.Vector3()),aft=group.localToWorld(new T.Vector3(0,0,-1)).sub(origin);const r=relative(bearingOfDrawnDeg(aft.x,aft.z));return {name:group.name,trailingEdgeBearingFromBowDeg:+r.toFixed(2),trailingEdgeSwungTo:Math.abs(r-180)<.01?'amidships':r<180?'starboard':'port'};};
    const modelSides={bowBearingDeg:+bowBearing.toFixed(2),modelPlusXBearingFromBowDeg:+relative(axisBearing(new T.Vector3(1,0,0))).toFixed(2),rudderDeg:frame.rudderDeg,
      labelled:[...(model.propellers??[model.propeller]),...(model.rudders??[model.rudder]),...(model.azimuthUnits??[])].filter(group=>Math.abs(model.root.worldToLocal(group.getWorldPosition(new T.Vector3())).x)>.01).map(sideOfGroup),
      steering:[...(model.rudders??[model.rudder]),...(model.azimuthUnits??[])].map(trailing),
      oneSided:symmetry.oneSidedByName.map(group=>({name:group.name,modelSide:group.side,count:group.count,drawnSide:sideOfWorld(model.root.localToWorld(new T.Vector3(...group.sample.centreM)))}))};
    return {lighting:lighting.inspect(),navigationLights:navigationLights.inspect(),modelSides,modelSymmetry:symmetry,geography:{drawnEastAxis:'-x',drawnNorthAxis:'+z',vesselModelMirrored:true,vesselTexturesFlippedAlongU:true},harborScale:harborScaleDrawn,harborScreen,waterlineFailures,materialProgramViews:materialProgramViews.stats(),emptyWakeSubmission:{omissions:emptyWakeOmissions,onlyZeroDrawRange:true,preparationVisibilityUnchanged:true},projectionCache:{updates:projectionUpdates,reuses:projectionReuses,inputCount:projectionInputs.length,viewOffsetFallback:true,externalMatrixFallback:true},worldMatrixCache:{fullPasses:worldFullPasses,reuses:worldReuses,reflectionSkips:reflectionWorldSkips,finiteScalarKeys:renderFrameKeys.length,normalRafDrawsUnchanged:true},frameInputCache:{hits:inputUpdateHits,computations:inputUpdateComputations,finiteScalarKeys:renderFrameKeys.length},contextCleanupError:contextCleanupFailed?(contextCleanupError instanceof Error?contextCleanupError.message:String(contextCleanupError)):null,sky:sky.diagnostics(),actuators,renderCamera,vesselCache:vesselCache.inspect(),depthPrepass:{...depthPoolCosts(),draws:depthDraws,proxyHits:depthProxyHits,proxyEvictions:depthProxyEvictions,proxyBuilds:depthProxyBuilds,selectionBuilds:depthSelectionBuilds,selectionHits:depthSelectionHits,onlyPreparedCachedTask:true,activeHullModelId:depthModelId,borrowedMeshes:depthSelections.map(x=>x.name),privateCpuBytes:depthPrivateBytes,estimatedPrivateGpuBytes:depthPrivateBytes,materialCount:depthMaterials.length,inactiveAccounting:'proxy CPU+GPU charged together with original model estimate under unchanged16MiB; drop proxy on overflow/eviction'},textureSources:vesselTextureSourceStats(),harbor:harbor?.inspect()||null,harborView,harborGuide,harborWaterDisplay:harborView?'flat display plane; not sea level or tide datum':null,renderCenter:{...renderCenter},camera:{position:camera.position.toArray(),target:smoothedTarget.toArray(),mode},draftM:draft,modelOriginY:model.root.position.y,nominalDraftM:model.nominalDraft,deckHeightAboveReferenceWaterM:model.freeboard+model.root.position.y,hullDimensions:box?{lengthM:box.max.z-box.min.z,beamM:box.max.x-box.min.x}:null,referenceModel:structuredClone(model.root.userData.referenceModel||null),missionOrigin:missionOrigin?{...missionOrigin}:null,worldOffsetM:{east:world.x,north:world.y},frame:{...frame},pose:{y:poseGroup.position.y,pitchRad:poseGroup.rotation.x,rollRad:poseGroup.rotation.z},surface:{origin:ocean.sample(0,0),bow:ocean.sample(Math.sin(degrees(frame.headingDeg))*ship.lengthM*.47,Math.cos(degrees(frame.headingDeg))*ship.lengthM*.47)},waveCoefficients:('coefficientSnapshot' in ocean?(ocean as any).coefficientSnapshot():null),ocean:('diagnostics' in ocean?(ocean as any).diagnostics():null),wake:('diagnostics' in wake?(wake as any).diagnostics():null),inspectionView,reflection:{enabled:reflector.visible,passes:reflectionPasses,lastPassDrawCalls:reflectionDrawCalls,width:reflector.getRenderTarget().width,height:reflector.getRenderTarget().height,method:'high quality mean-plane ship reflection; wave distortion, not ray tracing'}};
  }
  return {update,setShip,setActive,setCamera,setMissionOrigin,setLightingMode,setInspectionView,setQuality,setHarbor,setHarborView,setHarborScaleReference,setBoardingReference,resize,dispose,stats,getViewStatus,inspect};
}
