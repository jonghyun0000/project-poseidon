import * as T from 'three';
import type { RenderShip } from './types';
import { BERLIN_REFERENCE } from './berlin-reference';
import { AL_MAYEDA_REFERENCE } from './al-mayeda-reference';
import { SPARTACUS_REFERENCE } from './spartacus-reference';
import { ASD2813_REFERENCE } from './asd2813-reference';
import { SEATRIUMPH_REFERENCE } from './seatriumph-reference';
import { seatriumphHullGeometry, seatriumphDeckGeometry, seatriumphWidth, seatriumphSheer } from './seatriumph-geometry';
import { AURORA_REFERENCE } from './aurora-reference';
import { auroraHullGeometry, auroraLowerDeckGeometry, auroraCargoGeometry, auroraWeatherDeckGeometry, auroraForeBulwarkGeometry, auroraRecessAftBulkheadGeometry, auroraSideLabelGeometry, auroraBodyPoint } from './aurora-geometry';
import { acquireVesselTextureSource, type TextureSourceLease, type VesselTextureKind } from './texture-source-pool';

// Public length/beam anchor a self-authored visual model. All hull stations,
// equipment arrangement and dimensions below are illustrative, not yard CAD.
export interface VesselModel { root: T.Group; detail: T.Group; propeller: T.Group; rudder: T.Group; propellers?: readonly T.Group[]; rudders?: readonly T.Group[]; azimuthUnits?: readonly T.Group[]; bridgeHeight: number; bridgeZ: number; nominalDraft: number; freeboard: number; dispose(): void }
const CARGO_COLORS = ['#9b402f', '#244955', '#c4b38c', '#d5d9d2', '#627970', '#af663b', '#324654'];
const berlinStations=[[-.50,.78],[-.48,.88],[-.44,.965],[-.34,1],[.16,1],[.28,.95],[.36,.80],[.42,.58],[.465,.33],[.49,.12],[.50,.012]];
const stations=[[-.50,.66],[-.47,.86],[-.38,.97],[-.22,1],[.12,1],[.27,.91],[.36,.72],[.425,.47],[.47,.22],[.499,.012]];
function stationWidth(z:number,profile=stations){let i=0;while(i<profile.length-2&&z>profile[i+1][0])i++;const [a,av]=profile[i],[b,bv]=profile[i+1];const t=T.MathUtils.clamp((z-a)/(b-a),0,1);return T.MathUtils.lerp(av,bv,t*t*(3-2*t));}
// The underwater angular section is identical at all 161 longitudinal stations.
// Cache only scalar arithmetic; every model still owns all geometry resources.
const UNDERWATER_SECTION=Array.from({length:29},(_,j)=>{
  const a=Math.PI*j/28;
  let x=-Math.cos(a)*Math.pow(Math.sin(a)*.08+.92,.2);
  x*=1-.17*Math.pow(Math.sin(a),2);
  return {x,depthFactor:Math.pow(Math.sin(a),.34)};
});
// Dimension-independent topology is authored once; each model receives private attribute arrays.
type HullTopology={uv:Float32Array;index:Uint16Array;bodyCount:number;deckCount:number};
const HULL_TOPOLOGIES=new Map<string,HullTopology>();
function hullTopology(under:boolean,berlin:boolean,splitDeckRoof:boolean):HullTopology {
  const key=under?'under':berlin?'berlin':splitDeckRoof?'roof':'regular';
  const cached=HULL_TOPOLOGIES.get(key);if(cached)return cached;
  const uv:number[]=[],idx:number[]=[],deckIdx:number[]=[],nx=160,nc=under?28:12;
  for(let i=0;i<=nx;i++)for(let j=0;j<=nc;j++)uv.push(i/nx*8,j/nc);
  for(let i=0;i<nx;i++)for(let j=0;j<nc;j++){if(berlin&&!under&&(j===nc/2-1||j===nc/2))continue;let a=i*(nc+1)+j,b=a+nc+1;const indices=splitDeckRoof&&!under&&(j===nc/2-1||j===nc/2)?deckIdx:idx;indices.push(...(under?[a,a+1,b,b,a+1,b+1]:[a,b,a+1,b,b+1,a+1]));}
  for(const i of [0,nx])for(let j=1;j<nc;j++){const a=i*(nc+1);idx.push(...((i===0)!==under?[a,a+j,a+j+1]:[a,a+j+1,a+j]));}
  const topology={uv:new Float32Array(uv),index:new Uint16Array(deckIdx.length?[...idx,...deckIdx]:idx),bodyCount:idx.length,deckCount:deckIdx.length};
  HULL_TOPOLOGIES.set(key,topology);return topology;
}
function hullGeometry(L:number,B:number,D:number,F:number,under:boolean,berlin=false,splitDeckRoof=false) {
  const pos:number[]=[]; const nx=160,nc=under?28:12;
  for(let i=0;i<=nx;i++){
    const z=-.5+i/nx,w=stationWidth(z,berlin?berlinStations:stations),bow=Math.max(0,(z-.22)/.28),stern=Math.max(0,(-z-.35)/.15);
    for(let j=0;j<=nc;j++){
      let x:number,y:number;
      if(under){const section=UNDERWATER_SECTION[j];x=section.x;y=-D*section.depthFactor*(1-.66*bow*bow-.48*stern*stern);}
      else {const a=j/nc; x=a<.5?-1:1; y=F*(a<.5?a*2:(1-a)*2);if(j===nc/2){x=0;y=F;} }
      if(!under&&j===nc/2-1){x=-1;y=F;}if(!under&&j===nc/2+1){x=1;y=F;}
      const sheer=F*((berlin?.06:.18)*bow*bow+.035*stern*stern);
      const heightFraction=under?Math.max(0,-y/D):Math.max(0,y/F);
      // Flared forward stem and cut-away stern, with explicit flat transom.
      const longitudinal=berlin ? z*L-(.027*L*bow*bow)*(under?1+.55*heightFraction:1-heightFraction)+L*stern*stern*(under?.008+.047*heightFraction:.008*(1-heightFraction)) : z*L;
      const flare=berlin&&!under?1-.13*bow*bow*(1-heightFraction):1;
      pos.push(x*B*.5*w*(under?1:1-.01*y/F)*flare,y+(under?0:sheer*(y/F)),longitudinal);
    }
  }
  const topology=hullTopology(under,berlin,splitDeckRoof),g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(topology.uv,2));g.setIndex(new T.Uint16BufferAttribute(topology.index,1));
  // The Mayeda bow roof follows the existing sheer above the separate flat
  // deck plane. Paint it as deck, with two contiguous groups rather than one
  // draw group per panel; all other ships keep their original index ordering.
  if(topology.deckCount){g.addGroup(0,topology.bodyCount,0);g.addGroup(topology.bodyCount,topology.deckCount,1);}g.computeVertexNormals();return g;
}
export function buildVessel(ship:RenderShip,draft:number):VesselModel {
  const berlin=ship.id==='berlin',mayeda=ship.id==='mayeda',spartacus=ship.id==='spartacus',asd=ship.id==='asd',seat=ship.id==='seat',aurora=ship.id==='aurora',L=ship.lengthM,B=ship.beamM,D=aurora?AURORA_REFERENCE.authoredAssumptions.referenceDraftM:seat?SEATRIUMPH_REFERENCE.authoredAssumptions.referenceDraftM:berlin?BERLIN_REFERENCE.published.referenceDraftM:spartacus?SPARTACUS_REFERENCE.published.referenceDraftM:asd?ASD2813_REFERENCE.authoredAssumptions.hullDraftAtReferenceM:Math.max(2.3,B*.255),F=aurora?AURORA_REFERENCE.authoredAssumptions.freeboardM:seat?SEATRIUMPH_REFERENCE.authoredAssumptions.freeboardM:berlin?BERLIN_REFERENCE.published.keelToMainDeckM-D:spartacus?SPARTACUS_REFERENCE.published.mouldedDepthM-D:asd?ASD2813_REFERENCE.authoredAssumptions.aftDeckAtReferenceWaterM:Math.max(2.5,B*(ship.style==='container'?.28:.20)),profile=aurora?AURORA_REFERENCE.authoredAssumptions.lowerHullStations.map(p=>[p[0],p[1]]):seat?SEATRIUMPH_REFERENCE.authoredAssumptions.stations.map(p=>[p[0],p[1]]):berlin?berlinStations:asd?ASD2813_REFERENCE.authoredAssumptions.stations.map(p=>[p[0],p[1]]):stations,root=new T.Group(),detail=new T.Group();root.add(detail);root.name=ship.name;
  root.position.y=(asd?ASD2813_REFERENCE.authoredAssumptions.referenceTotalDraftM:D)-draft;
  const ownedGeometries=new Set<T.BufferGeometry>(),ownedMaterials=new Set<T.Material>(),ownedTextures=new Set<T.Texture>(),ownedInstances=new Set<T.InstancedMesh>(),sourceLeases:TextureSourceLease<HTMLCanvasElement>[]=[];
  let disposed=false;
  const ownGeometry=<G extends T.BufferGeometry>(geometry:G)=>{ownedGeometries.add(geometry);return geometry;};
  const ownMaterial=<M extends T.Material>(material:M)=>{ownedMaterials.add(material);return material;};
  const ownTexture=<X extends T.Texture>(texture:X)=>{ownedTextures.add(texture);return texture;};
  const ownInstance=(instance:T.InstancedMesh)=>{ownedInstances.add(instance);return instance;};
  function texture(kind:VesselTextureKind){
    const lease=acquireVesselTextureSource(kind);sourceLeases.push(lease);
    // Each wrapper constructs its own Three Source; only the CPU canvas is shared.
    const map=ownTexture(new T.CanvasTexture(lease.source));map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    const bump=ownTexture(new T.CanvasTexture(lease.source));bump.colorSpace=T.NoColorSpace;
    return {map,bumpMap:bump};
  }
  function dispose(){
    if(disposed)return;disposed=true;
    const instances=new Set<T.InstancedMesh>(ownedInstances);
    root.traverse(object=>{
      const mesh=object as T.Mesh;if(mesh.geometry)ownedGeometries.add(mesh.geometry);
      if(mesh.material)for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])ownedMaterials.add(material);
      if(object instanceof T.InstancedMesh)instances.add(object);
    });
    // Include private, unused materials before finding their texture wrappers.
    for(const material of ownedMaterials)for(const value of Object.values(material))if(value instanceof T.Texture)ownedTextures.add(value);
    let failure:unknown;const attempt=(operation:()=>void)=>{try{operation();}catch(error){failure??=error;}};
    for(const instance of instances)attempt(()=>instance.dispose());
    for(const texture of ownedTextures)attempt(()=>texture.dispose());
    for(const geometry of ownedGeometries)attempt(()=>geometry.dispose());
    for(const material of ownedMaterials)attempt(()=>material.dispose());
    // Wrappers release their GPU resources before the source registry lease ends.
    for(const lease of sourceLeases)attempt(()=>lease.release());
    sourceLeases.length=0;ownedTextures.clear();ownedGeometries.clear();ownedMaterials.clear();ownedInstances.clear();root.removeFromParent();
    if(failure!==undefined)throw failure;
  }
  try {
  const standard=(color:string,roughness=.65,metalness=.05)=>ownMaterial(new T.MeshStandardMaterial({color,roughness,metalness}));
  const hullColors:Record<string,string>={container:'#17232a',tanker:'#24363b',lng:'#304954',roro:'#314e66',ferry:'#e1e3dd',liner:'#182936',research:'#203e5a',icebreaker:'#a3372d',dredger:'#354e42',tug:'#253f46',catamaran:'#254b60',patrol:'#9ba9af'};
  const paint=standard(aurora?'#223b49':seat?'#163b62':mayeda?'#87343d':spartacus?'#5a9d35':asd?'#214c77':hullColors[ship.style]||ship.color||'#223e47',.51),bottom=standard(aurora?'#853b31':seat?'#b7422a':mayeda?'#d5d8d1':'#7a302b',.83),deck=standard(aurora?'#bfc5be':seat?'#d8d7c9':mayeda?'#226a58':spartacus?'#397952':asd?'#556774':'#717e78',.92),white=standard('#dadbd0',.59),steel=standard('#97a2a4',.31,.75),black=standard('#1a2529',.78),glass=ownMaterial(new T.MeshPhysicalMaterial({color:'#153e50',roughness:.1,metalness:.1,clearcoat:1,clearcoatRoughness:.12})),orange=standard('#d97734',.55),cream=standard('#d2c7aa',.68);
  Object.assign(paint,texture('paint'),{bumpScale:.014});Object.assign(deck,texture('deck'),{bumpScale:.015});
  const boxGeo=ownGeometry(new T.BoxGeometry(1,1,1)),cylinderGeo=ownGeometry(new T.CylinderGeometry(1,1,1,10)),sphereGeo=ownGeometry(new T.SphereGeometry(1,24,12));
  function box(name:string,x:number,y:number,z:number,sx:number,sy:number,sz:number,m:T.Material,parent:T.Object3D=root){const mesh=new T.Mesh(boxGeo,m);mesh.name=name;mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
  function cylinder(name:string,x:number,y:number,z:number,r:number,h:number,m:T.Material,parent:T.Object3D=detail){const mesh=new T.Mesh(cylinderGeo,m);mesh.name=name;mesh.position.set(x,y,z);mesh.scale.set(r,h,r);mesh.castShadow=true;parent.add(mesh);return mesh;}
  function sphere(name:string,x:number,y:number,z:number,sx:number,sy:number,sz:number,m:T.Material,parent:T.Object3D=root){const mesh=new T.Mesh(sphereGeo,m);mesh.name=name;mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);mesh.castShadow=true;parent.add(mesh);return mesh;}
  function beam(a:T.Vector3,b:T.Vector3,r:number,m:T.Material,parent:T.Object3D=detail){const v=b.clone().sub(a),o=cylinder('structural member',0,0,0,r,v.length(),m,parent);o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return o;}
  function taperedBlock(name:string,x:number,y:number,z:number,bottomWidth:number,topWidth:number,height:number,depth:number,m:T.Material,parent:T.Object3D=root){
    const geometry=new T.BoxGeometry(1,1,1),vertices=geometry.attributes.position;
    if(spartacus||asd||seat||aurora)ownGeometry(geometry);
    for(let i=0;i<vertices.count;i++){const yy=vertices.getY(i);vertices.setXYZ(i,vertices.getX(i)*(yy>0?topWidth:bottomWidth),yy*height,vertices.getZ(i)*depth);}
    geometry.computeVertexNormals();const mesh=new T.Mesh(geometry,m);mesh.name=name;mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  const H=spartacus?L*SPARTACUS_REFERENCE.authoredAssumptions.hullLengthOverPublishedOverall:asd?L*ASD2813_REFERENCE.authoredAssumptions.hullLengthOverOverall:L;
  const bodyBeam=asd?B*ASD2813_REFERENCE.authoredAssumptions.hullBeamOverOverall:B;
  function asdPlan(aft=-.50,fore=.50){
    const sections=[[aft,stationWidth(aft,profile)],...profile.filter(([z])=>z>aft&&z<fore),[fore,stationWidth(fore,profile)]],shape=new T.Shape();
    sections.forEach(([z,w],i)=>i?shape.lineTo(-bodyBeam*.5*w,-z*H):shape.moveTo(-bodyBeam*.5*w,-z*H));[...sections].reverse().forEach(([z,w])=>shape.lineTo(bodyBeam*.5*w,-z*H));shape.closePath();return shape;
  }
  function asdHull(under:boolean){
    const positions:number[]=[],uv:number[]=[],indices:number[]=[],nx=96,nc=under?24:3;
    for(let i=0;i<=nx;i++){
      const z=-.5+i/nx,width=stationWidth(z,profile)*bodyBeam*.5,depth=D*(1-.66*T.MathUtils.smoothstep(-z,.12,.50))*(1-.70*T.MathUtils.smoothstep(z,.20,.50));
      for(let j=0;j<=nc;j++){
        if(under){const a=Math.PI*j/nc;positions.push(-Math.cos(a)*width, -depth*Math.pow(Math.sin(a),.62),z*H);}
        else{const corners=[[-width,0],[-width,F],[width,F],[width,0]];positions.push(corners[j][0],corners[j][1],z*H);}
        uv.push(i/nx*4,j/nc);
      }
    }
    for(let i=0;i<nx;i++)for(let j=0;j<nc;j++){if(!under&&j===1)continue;const a=i*(nc+1)+j,b=a+nc+1;indices.push(...(under?[a,a+1,b,b,a+1,b+1]:[a,b,a+1,b,b+1,a+1]));}
    for(const i of [0,nx])for(let j=1;j<nc;j++){const a=i*(nc+1);indices.push(...((i===0)!==under?[a,a+j,a+j+1]:[a,a+j+1,a+j]));}
    const geometry=ownGeometry(new T.BufferGeometry());geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
  }
  function spartacusPlan(){
    // A concave polygon leaves the bow well genuinely open through the deck
    // and both hull meshes. H is an authored hull length, not published LOA.
    const points=[[-.44,-.50],[-.50,-.46],[-.50,.43],[-.46,.49],[-.37,.50],[-.20,.50],[-.17,.46],[-.17,.27],[.17,.27],[.17,.46],[.20,.50],[.37,.50],[.46,.49],[.50,.43],[.50,-.46],[.44,-.50]],shape=new T.Shape();
    points.forEach(([x,z],i)=>i?shape.lineTo(x*B,-z*H):shape.moveTo(x*B,-z*H));shape.closePath();return shape;
  }
  function spartacusHull(under:boolean){
    const geometry=ownGeometry(new T.ExtrudeGeometry(spartacusPlan(),{depth:under?D:F,bevelEnabled:false,steps:1,curveSegments:1}));
    geometry.rotateX(-Math.PI/2);if(under)geometry.translate(0,-D,0);
    if(!under){
      // main-deck supplies the sole moulded reference surface at y=F.
      // Remove the extrusion caps, avoiding coincident paint/deck faces.
      const positions=geometry.attributes.position,indices:number[]=[];
      for(let i=0;i<positions.count;i+=3){const ys=[positions.getY(i),positions.getY(i+1),positions.getY(i+2)];if(ys.every(y=>Math.abs(y)<1e-5)||ys.every(y=>Math.abs(y-F)<1e-5))continue;indices.push(i,i+1,i+2);}
      geometry.clearGroups();geometry.setIndex(indices);
    }
    return geometry;
  }
  const hull=new T.Mesh(aurora?auroraHullGeometry(L,B,D,F,false,ownGeometry):seat?seatriumphHullGeometry(L,B,D,F,false,ownGeometry):spartacus?spartacusHull(false):asd?asdHull(false):hullGeometry(L,B,D,F,false,berlin,mayeda),seat?[bottom,paint]:mayeda?[paint,deck]:paint);hull.name='curved-hull';hull.castShadow=true;hull.receiveShadow=true;root.add(hull);
  const underwater=new T.Mesh(aurora?auroraHullGeometry(L,B,D,F,true,ownGeometry):seat?seatriumphHullGeometry(L,B,D,F,true,ownGeometry):spartacus?spartacusHull(true):asd?asdHull(true):hullGeometry(L,B,D,F,true,berlin),bottom);underwater.name='underwater-hull';root.add(underwater);
  if(!spartacus&&!asd&&!aurora)sphere('bulbous-bow',0,-D*(berlin?.70:.66),L*(berlin?.435:.465),B*.067,D*.19,L*.032,bottom);
  if(berlin){sphere('bulb-fairing',0,-D*.49,L*.414,B*.080,D*.30,L*.046,bottom);sphere('stern-shaft-boss',0,-D*.62,-L*.444,B*.038,B*.038,L*.032,bottom);}
  // Deck surface follows the same stations instead of a rectangular overhang.
  const deckShape=new T.Shape();profile.forEach(([z,w],i)=>i?deckShape.lineTo(-B*(berlin?.5:.502)*w,-z*L):deckShape.moveTo(-B*(berlin?.5:.502)*w,-z*L));[...profile].reverse().forEach(([z,w])=>deckShape.lineTo(B*(berlin?.5:.502)*w,-z*L));deckShape.closePath();
  const mainDeckGeometry=aurora?auroraLowerDeckGeometry(L,B,F,ownGeometry):seat?seatriumphDeckGeometry(L,B,F,ownGeometry):new T.ShapeGeometry(spartacus?spartacusPlan():asd?asdPlan(-.5,.16):deckShape,20);if(spartacus||asd)ownGeometry(mainDeckGeometry);
  const deckMesh=new T.Mesh(mainDeckGeometry,berlin?standard('#773b31',.84):deck);deckMesh.name='main-deck';deckMesh.rotation.x=seat||aurora?0:-Math.PI/2;deckMesh.position.y=seat||aurora?0:spartacus||asd?F:F+.05;deckMesh.receiveShadow=true;root.add(deckMesh);
  // Each Q-Max screw rotates about its own axis, with the old fields aliasing
  // the first assembly. Other ships retain the preceding single-axis geometry.
  let propeller:T.Group,rudder:T.Group,propellers:T.Group[]|undefined,rudders:T.Group[]|undefined,azimuthUnits:T.Group[]|undefined;
  if(asd){
    propellers=[];rudders=[];azimuthUnits=[];
    const authored=ASD2813_REFERENCE.authoredAssumptions,bronze=standard('#a18c64',.43,.56),radius=ASD2813_REFERENCE.published.propellerDiameterM/2;
    const outline=new T.Shape();outline.moveTo(.08*radius,.11*radius);outline.bezierCurveTo(.50*radius,.25*radius,.50*radius,.76*radius,.05*radius,radius);outline.quadraticCurveTo(-.22*radius,radius,-.22*radius,.82*radius);outline.bezierCurveTo(-.22*radius,.47*radius,-.14*radius,.21*radius,-.08*radius,.11*radius);outline.closePath();
    const bladeGeometry=ownGeometry(new T.ExtrudeGeometry(outline,{depth:.085,bevelEnabled:false,curveSegments:12,steps:1})),vertices=bladeGeometry.attributes.position;let radialMax=0;
    for(let i=0;i<vertices.count;i++)radialMax=Math.max(radialMax,Math.hypot(vertices.getX(i),vertices.getY(i)));
    for(let i=0;i<vertices.count;i++){vertices.setX(i,vertices.getX(i)*radius/radialMax);vertices.setY(i,vertices.getY(i)*radius/radialMax);vertices.setZ(i,vertices.getZ(i)-.0425+vertices.getX(i)*.26);}bladeGeometry.computeVertexNormals();
    const ductProfile=[new T.Vector2(1.55,-.55),new T.Vector2(1.65,-.55),new T.Vector2(1.8,-.36),new T.Vector2(1.8,.36),new T.Vector2(1.65,.55),new T.Vector2(1.55,.55),new T.Vector2(1.55,-.55)],nozzleGeometry=ownGeometry(new T.LatheGeometry(ductProfile,32));nozzleGeometry.rotateX(Math.PI/2);
    for(const [index,side] of [-1,1].entries()){
      const unit=new T.Group();unit.name=side<0?'azimuth-assembly-port':'azimuth-assembly-starboard';unit.userData.side=side<0?'port':'starboard';unit.position.set(side*B*authored.shaftHalfSpacingOverBeam,authored.shaftAxisLocalYM,L*authored.shaftZOverOverallLength);root.add(unit);azimuthUnits.push(unit);
      const nozzle=new T.Mesh(nozzleGeometry,bottom);nozzle.name='azimuth-nozzle';nozzle.position.fromArray(authored.nozzleOffsetInUnitM);nozzle.castShadow=true;nozzle.receiveShadow=true;unit.add(nozzle);
      const leg=cylinder('azimuth-drive-leg',0,1.82,authored.driveLegZOffsetInUnitM,.38,3.04,bottom,unit);leg.userData.support='Authored vertical leg aligned to the unit yaw axis, penetrating the cut-up hull; screw and duct centers are .70m aft. Not measured gearbox construction or structural approval.';
      const [gearboxX,gearboxY,gearboxZ]=authored.gearboxOffsetInUnitM;sphere('azimuth-gearbox-pod',gearboxX,gearboxY,gearboxZ,.52,.52,.63,bottom,unit);
      const rotor=new T.Group();rotor.name=index===0?'propeller-assembly':'propeller-assembly-starboard';rotor.position.fromArray(authored.rotorOffsetInUnitM);rotor.userData.side=unit.userData.side;unit.add(rotor);propellers.push(rotor);
      sphere('propeller-hub',0,0,0,.28,.28,.40,bronze,rotor);
      for(let i=0;i<5;i++){const blade=new T.Mesh(bladeGeometry,bronze);blade.name='propeller-blade';blade.rotation.z=i*Math.PI*2/5;blade.castShadow=true;rotor.add(blade);}
    }
    propeller=propellers[0];rudder=new T.Group();rudder.name='conventional-rudder-not-authored';rudder.visible=false;
  }else if(spartacus){
    propellers=[];rudders=[];
    const authored=SPARTACUS_REFERENCE.authoredAssumptions,r=B*authored.propellerDiameterOverBeam/2,bronze=standard('#b29b66',.46,.58),nozzleMaterial=standard('#314f41',.72,.22);
    const outline=new T.Shape();outline.moveTo(.10*r,.14*r);outline.bezierCurveTo(.45*r,.23*r,.53*r,.70*r,.10*r,.99*r);outline.quadraticCurveTo(-.16*r,1.02*r,-.22*r,.86*r);outline.bezierCurveTo(-.25*r,.56*r,-.13*r,.28*r,-.10*r,.14*r);outline.closePath();
    const bladeGeometry=ownGeometry(new T.ExtrudeGeometry(outline,{depth:.13,bevelEnabled:false,curveSegments:10,steps:1})),vertices=bladeGeometry.attributes.position;
    for(let i=0;i<vertices.count;i++)vertices.setZ(i,vertices.getZ(i)+vertices.getX(i)*.33+vertices.getY(i)*.04);bladeGeometry.computeVertexNormals();
    const nozzleGeometry=ownGeometry(new T.TorusGeometry(r+.25,authored.nozzleTubeRadiusM,8,24));
    for(const [index,side] of [-1,1].entries()){
      const x=side*B*authored.shaftHalfSpacingOverBeam,z=-H*.46;
      const screw=new T.Group();screw.name=index===0?'propeller-assembly':'propeller-assembly-starboard';screw.position.set(x,authored.shaftAxisLocalYM,z);screw.userData.side=side<0?'port':'starboard';root.add(screw);
      const shaft=cylinder('propeller-shaft',0,0,1.8,.28,5.0,steel,screw);shaft.rotation.x=Math.PI/2;
      sphere('propeller-hub',0,0,0,.48,.48,.85,bronze,screw);
      for(let i=0;i<authored.propellerBladeCount;i++){const blade=new T.Mesh(bladeGeometry,bronze);blade.name='propeller-blade';blade.rotation.z=i*Math.PI*2/authored.propellerBladeCount;blade.castShadow=true;screw.add(blade);}
      const nozzle=new T.Mesh(nozzleGeometry,nozzleMaterial);nozzle.name='propulsion-nozzle';nozzle.position.set(x,authored.shaftAxisLocalYM,z);nozzle.castShadow=true;root.add(nozzle);
      sphere('shaft-boss',x,-D*.40,-H*.425,B*.025,B*.025,H*.045,bottom);
      propellers.push(screw);
    }
    propeller=propellers[0];rudder=new T.Group();rudder.name='rudder-arrangement-unconfirmed';rudder.visible=false;
    // An unattached compatibility alias is not a visible or as-built rudder.
    for(const [index,z] of [H*.19,-H*.28].entries()){
      const tunnel=new T.Group();tunnel.name='static-tunnel-thruster';tunnel.userData.equipmentIndex=index;tunnel.position.set(0,-D*.34,z);root.add(tunnel);
      const opening=cylinder('transverse-tunnel-opening',0,0,0,authored.tunnelThrusterDiameterM/2,B*.992,black,tunnel);opening.rotation.z=Math.PI/2;
      const rimGeometry=ownGeometry(new T.TorusGeometry(authored.tunnelThrusterDiameterM/2,.10,6,16));
      for(const side of [-1,1]){const rim=new T.Mesh(rimGeometry,nozzleMaterial);rim.name='tunnel-thruster-rim';rim.rotation.y=Math.PI/2;rim.position.x=side*(B*.5-.10);tunnel.add(rim);}
    }
  }else if(mayeda){
    propellers=[];rudders=[];
    const r=B*AL_MAYEDA_REFERENCE.authoredAssumptions.propellerDiameterOverBeam/2;
    const bronze=standard('#b5a074',.45,.58),outline=new T.Shape();
    outline.moveTo(.09*r,.15*r);outline.bezierCurveTo(.43*r,.20*r,.52*r,.72*r,.10*r,.99*r);outline.quadraticCurveTo(-.10*r,1.01*r,-.18*r,.90*r);outline.bezierCurveTo(-.27*r,.61*r,-.12*r,.31*r,-.10*r,.14*r);outline.closePath();
    const bladeGeometry=new T.ExtrudeGeometry(outline,{depth:.13,bevelEnabled:false,curveSegments:12,steps:1});
    const vertices=bladeGeometry.attributes.position;for(let i=0;i<vertices.count;i++)vertices.setZ(i,vertices.getZ(i)+vertices.getX(i)*.35+vertices.getY(i)*.04);bladeGeometry.computeVertexNormals();
    for(const [i,side] of [-1,1].entries()){
      const x=side*B*AL_MAYEDA_REFERENCE.authoredAssumptions.shaftHalfSpacingOverBeam;
      sphere('twin-skeg-fairing',x,-D*.58,-L*.416,B*.045,D*.20,L*.055,bottom);
      const screw=new T.Group();screw.name=i===0?'propeller-assembly':'propeller-assembly-starboard';screw.position.set(x,-D*.65,-L*.464);screw.userData.side=side<0?'port':'starboard';root.add(screw);
      const shaft=cylinder('propeller-shaft',0,0,L*.012,B*.012,L*.032,steel,screw);shaft.rotation.x=Math.PI/2;
      sphere('propeller-hub',0,0,-.5,B*.018,B*.018,B*.034,bronze,screw);
      for(let bladeIndex=0;bladeIndex<AL_MAYEDA_REFERENCE.authoredAssumptions.propellerBlades;bladeIndex++){const blade=new T.Mesh(bladeGeometry,bronze);blade.name='propeller-blade';blade.position.z=-.45;blade.rotation.z=bladeIndex*Math.PI*2/AL_MAYEDA_REFERENCE.authoredAssumptions.propellerBlades;blade.castShadow=true;screw.add(blade);}
      const steering=new T.Group();steering.name=i===0?'rudder-assembly':'rudder-assembly-starboard';steering.position.set(x,-D*.64,-L*.486);steering.userData.side=screw.userData.side;root.add(steering);
      taperedBlock('rudder-blade',0,0,0,B*.023,B*.018,D*.48,L*.018,paint,steering);
      propellers.push(screw);rudders.push(steering);
    }
    propeller=propellers[0];rudder=rudders[0];
  }else{
  // Shaft, five-blade screw and a separately steerable rudder.
  propeller=new T.Group();propeller.name='propeller-assembly';propeller.position.set(0,-D*(berlin?.62:.65),-L*.470);root.add(propeller);
  const shaft=cylinder('propeller-shaft',0,0,0,B*.016,L*.033,steel,propeller);shaft.rotation.x=Math.PI/2;
  sphere('propeller-hub',0,0,-L*.015,berlin?.90:B*.029,berlin?.90:B*.029,berlin?1.8:B*.061,cream,propeller);
  const bladeCount=berlin?6:5;
  if(berlin){
    const r=BERLIN_REFERENCE.published.propellerDiameterM/2,outline=new T.Shape();
    outline.moveTo(.1*r,.14*r);outline.bezierCurveTo(.54*r,.20*r,.59*r,.70*r,0,r);outline.quadraticCurveTo(-.13*r,r,-.13*r,.94*r);outline.bezierCurveTo(-.32*r,.65*r,-.13*r,.32*r,-.10*r,.15*r);outline.closePath();
    const bladeGeometry=new T.ExtrudeGeometry(outline,{depth:.18,bevelEnabled:false,curveSegments:18,steps:1});
    const vertices=bladeGeometry.attributes.position;for(let i=0;i<vertices.count;i++)vertices.setZ(i,vertices.getZ(i)+vertices.getX(i)*.42+vertices.getY(i)*.045);bladeGeometry.computeVertexNormals();
    for(let i=0;i<bladeCount;i++){const blade=new T.Mesh(bladeGeometry,cream);blade.name='propeller-blade';blade.position.z=-L*.013;blade.rotation.z=i*Math.PI*2/bladeCount;propeller.add(blade);}
  }else for(let i=0;i<bladeCount;i++){const blade=sphere('propeller-blade',0,0,-L*.011,B*.018,B*.075,B*.009,cream,propeller);blade.rotation.z=i*Math.PI*2/bladeCount;blade.position.x=Math.sin(blade.rotation.z)*B*.049;blade.position.y=Math.cos(blade.rotation.z)*B*.049;}
  rudder=new T.Group();rudder.name='rudder-assembly';rudder.position.set(0,berlin?-9.75:-D*.57,-L*(berlin?.487:.480));root.add(rudder);box('rudder-blade',0,berlin?0:-D*.045,berlin?0:-L*.008,B*.022,berlin?12.5:D*.50,berlin?9.2:L*.022,paint,rudder);
  }
  const cargoMetrics={containerCount:0,bayCount:0,partialFunnelBays:0,funnelSideContainerCount:0,maxRows:0,minTiers:99,maxTiers:0,bayCentersM:[] as number[]};
  let bridgeZ=-L*.23,bridgeH=Math.max(B*.49,8),bridgeWidth=B*.65;
  const style=ship.style;
  const container=/container/.test(style),tanker=/tanker/.test(style),lng=/lng|gas/.test(style),roro=/roro|vehicle/.test(style),ferry=/ferry/.test(style),liner=/liner|cruise/.test(style),tug=/tug/.test(style),cat=/catamaran/.test(style),patrol=/patrol/.test(style),ice=/icebreaker/.test(style),dredger=/dredger/.test(style),research=/research/.test(style);
  if(container){
    bridgeZ=L*(berlin?BERLIN_REFERENCE.photographicEstimates.bridgeCenterZOverLength:.16);bridgeWidth=B*(berlin?.88:.76);bridgeH=berlin?39.2:B*.55;
    const cargo=new T.Group();cargo.name='container-cargo';root.add(cargo);const tx=texture('container');
    const colors=berlin?['#dd8329','#d47b22','#df8c32','#e69738','#c87326','#e5a04d','#c98639']:CARGO_COLORS;
    const cargoMaterials=colors.map(color=>ownMaterial(new T.MeshStandardMaterial({color,roughness:.82,metalness:.025,...tx,bumpScale:.023})));
    const placement:{x:number;y:number;z:number;color:number}[]=[];
    const cw=2.438,ch=berlin?2.896:2.591,cl=12.192,rowPitch=cw+(berlin?.065:.15),bayPitch=berlin?12.88:cl+.6;
    const bays=berlin?28:Math.floor(L*.83/bayPitch),startZ=berlin?-L*.478:-L*.41;
    const tierPattern=[8,9,10,9,10,10,11,10,11,11,10,11,10,11,10,11,11,10,11,10,11,10,10,11,10,9,9,8];
    const lashing=standard('#71352c',.83),walkway=standard('#c49d79',.82);
    for(let bay=0;bay<bays;bay++){
      const z=startZ+bay*bayPitch;
      if(Math.abs(z-bridgeZ)<(berlin?15.2:L*.048))continue;
      // The source photo has continuous outer cargo beside the funnel. Only
      // clear its central equipment footprint; no dimensioned GA is available.
      const funnelBay=berlin&&Math.abs(z-L*BERLIN_REFERENCE.photographicEstimates.funnelCenterZOverLength)<12.2;
      const coreHalfWidth=funnelBay?B*.20+.8:0;
      if(funnelBay)cargoMetrics.partialFunnelBays++;
      const half=B*(berlin?.493:.43)*stationWidth(z/L,profile);
      const edge=berlin?Math.max(4,Math.min(24,Math.floor((half*2-cw)/rowPitch)+1)):Math.min(Math.floor(B*.83/rowPitch),Math.floor(half*2/rowPitch));
      const tiers=berlin?tierPattern[bay]:z>L*.31?8:z<-L*.32?8:10;
      cargoMetrics.bayCount++;cargoMetrics.bayCentersM.push(z);cargoMetrics.maxRows=Math.max(cargoMetrics.maxRows,edge);
      for(let row=0;row<edge;row++){
        const fromSide=Math.min(row,edge-row-1),rowX=(row-(edge-1)/2)*rowPitch;
        if(funnelBay&&Math.abs(rowX)<coreHalfWidth+cw*.5)continue;
        const variedTiers=berlin?Math.max(6,tiers-(fromSide===0?1:0)-((bay+row*3)%23===0?1:0)):tiers;
        const rowTiers=funnelBay?Math.min(9,Math.max(8,variedTiers)):variedTiers;
        if(funnelBay)cargoMetrics.funnelSideContainerCount+=rowTiers;
        cargoMetrics.minTiers=Math.min(cargoMetrics.minTiers,rowTiers);cargoMetrics.maxTiers=Math.max(cargoMetrics.maxTiers,rowTiers);
        for(let tier=0;tier<rowTiers;tier++){
          if(!berlin&&(row===0||row===edge-1)&&tier===tiers-1)continue;
          placement.push({x:rowX,y:F+ch*.5+tier*(ch+(berlin?.045:.10))+.8,z,color:((bay*73856093^row*19349663^tier*83492791)>>>0)%cargoMaterials.length});
        }
      }
      if(berlin){
        // Low lashing bridges and walkways remain visible through bay gaps.
        const gapZ=z+cl*.5+.28,width=Math.min(B*.94,edge*rowPitch);
        const spans=funnelBay?[[-width*.5,-coreHalfWidth],[coreHalfWidth,width*.5]]:[[-width*.5,width*.5]];
        for(const [left,right] of spans){
          for(const height of [3.0,6.0,8.8]){box('lashing-crosswalk',(left+right)*.5,F+height,gapZ,right-left,.18,.48,walkway,detail);beam(new T.Vector3(left,F+height+.75,gapZ),new T.Vector3(right,F+height+.75,gapZ),.045,lashing);}
          box('hatch-cover',(left+right)*.5,F+.25,z,right-left,.45,cl,deck,detail);
        }
        for(let row=0;row<edge;row+=3){const x=(row-(edge-1)/2)*rowPitch;if(funnelBay&&Math.abs(x)<coreHalfWidth)continue;cylinder('lashing-stanchion',x,F+4.8,gapZ,.095,9.6,lashing);}
        for(const side of [-1,1]){const x=side*width*.48;beam(new T.Vector3(x,F+.6,gapZ-.3),new T.Vector3(x-side*1.5,F+8.7,gapZ+.3),.08,lashing);}
      }
    }
    cargoMetrics.containerCount=placement.length;
    const matrix=new T.Matrix4();
    for(let k=0;k<cargoMaterials.length;k++){
      const subset=placement.filter(p=>p.color===k),mesh=new T.InstancedMesh(boxGeo,cargoMaterials[k],subset.length);mesh.name='corrugated-containers';
      subset.forEach((p,i)=>{matrix.compose(new T.Vector3(p.x,p.y,p.z),new T.Quaternion(),new T.Vector3(cw,ch,cl));mesh.setMatrixAt(i,matrix);});
      mesh.castShadow=true;mesh.receiveShadow=true;mesh.computeBoundingSphere();cargo.add(mesh);
    }
    if(!berlin)for(let i=0;i<14;i++)box('hatch-coaming',0,F+.4,-L*.4+i*L*.057,B*.87,.7,.5,steel,detail);
  } else if(tanker&&seat){
    const a=SEATRIUMPH_REFERENCE.authoredAssumptions;bridgeZ=L*a.bridgeCenterZOverLength;bridgeH=a.bridgeHeightM;bridgeWidth=B*a.bridgeWingWidthOverBeam;
    const piping=new T.Group();piping.name='cargo-pipelines';root.add(piping);
    const catwalk=new T.Group();catwalk.name='central-cargo-catwalk';root.add(catwalk);
    const aft=L*a.cargoPipeAftZOverLength,fore=L*a.cargoPipeForeZOverLength,pipePaint=standard('#deded3',.58,.14),pipeSteel=standard('#a8aaa2',.47,.40);
    for(const [index,x] of [-7,-5.1,-3.2,3.2,5.1,7].entries()){
      const y=F+1.1+(index%2)*.32;const pipe=beam(new T.Vector3(x,y,aft),new T.Vector3(x,y,fore),index%2?.18:.24,pipePaint,piping);pipe.name='longitudinal-cargo-line';
      for(let z=aft+7;z<fore;z+=20){const flange=cylinder('cargo-pipe-flange',x,y,z,index%2?.27:.34,.14,pipeSteel);flange.rotation.x=Math.PI/2;}
    }
    box('catwalk-deck',0,F+a.catwalkHeightAboveDeckM,(aft+fore)/2,a.catwalkWidthM,.22,fore-aft,pipeSteel,catwalk);
    for(let z=aft+1;z<fore;z+=11){box('cargo-pipe-support',0,F+.5,z,16,.25,.48,pipeSteel,detail);for(const side of [-1,1]){cylinder('catwalk-stanchion',side*1.18,F+2.65,z,.045,1.1,pipePaint);}}
    for(const side of [-1,1])beam(new T.Vector3(side*1.18,F+3.2,aft),new T.Vector3(side*1.18,F+3.2,fore),.045,pipePaint,catwalk);
    const manifold=new T.Group();manifold.name='cargo-manifold';root.add(manifold);
    for(const side of [-1,1])for(const z of [-7,-3.5,0,3.5,7]){
      const y=F+1.75,pipe=beam(new T.Vector3(side*3.2,y,z),new T.Vector3(side*27,y,z),.28,pipePaint,manifold);pipe.name='transverse-manifold-line';
      cylinder('manifold-riser',side*26.8,F+2.35,z,.28,1.2,pipePaint);
      const flange=cylinder('manifold-hose-connection',side*27,F+2.8,z,.43,.22,pipeSteel);flange.rotation.z=Math.PI/2;
      cylinder('cargo-valve-stem',side*18,F+2.35,z,.08,.9,pipeSteel);cylinder('cargo-valve-wheel',side*18,F+2.84,z,.42,.09,steel);
    }
    for(const side of [-1,1]){
      box('manifold-drip-tray',side*23,F+.18,0,9,.25,20,pipeSteel,detail);
      const crane=new T.Group();crane.name=side<0?'hose-handling-crane-port':'hose-handling-crane-starboard';root.add(crane);
      const base=new T.Vector3(side*13.5,F+5.4,-L*.045),elbow=new T.Vector3(side*15.5,F+9.5,-L*.035),tip=new T.Vector3(side*27,F+8,L*.015);
      cylinder('hose-crane-pedestal',base.x,F+2.7,base.z,.8,5.4,white,crane);
      const arm=beam(base,elbow,.42,white,crane);arm.name='hose-crane-lower-boom';const boom=beam(elbow,tip,.29,white,crane);boom.name='hose-crane-upper-boom';
      beam(base.clone().add(new T.Vector3(0,-1.1,0)),elbow,.15,steel,detail);beam(tip,tip.clone().add(new T.Vector3(0,-4.4,0)),.035,black,detail);
      for(const z of [-.21,-.11,-.01,.09,.19,.29]){box('low-cargo-access-cover',side*B*.24,F+.45,z*L,2.8,.9,3.4,pipePaint,detail);cylinder('cargo-tank-vent',side*B*.28,F+1.5,z*L,.18,3,pipePaint);}
    }
    for(const z of [-.17,.24]){const vent=new T.Group();vent.name='cargo-vent-mast';root.add(vent);cylinder('vent-mast-pole',B*.14,F+4,z*L,.25,8,pipePaint,vent);box('vent-mast-crossbar',B*.14,F+7.8,z*L,4,.24,.35,pipePaint,vent);}
    box('pump-room-casing',0,F+1.2,-L*.285,B*.24,2.4,L*.035,white);
    for(const side of [-1,1]){
      for(let k=0;k<50;k++){const z=-.485+k*.0194,z2=Math.min(.485,z+.0194),y=F+seatriumphSheer(z),y2=F+seatriumphSheer(z2),x=side*B*.495*seatriumphWidth(z),x2=side*B*.495*seatriumphWidth(z2);beam(new T.Vector3(x,y+1.15,z*L),new T.Vector3(x2,y2+1.15,z2*L),.05,white);cylinder('deck-rail-stanchion',x,y+.58,z*L,.045,1.16,white);}
      for(const z of [-.455,.405]){const y=F+seatriumphSheer(z);cylinder('mooring-bollard',side*B*.19,y+.7,z*L,.44,1.4,steel);box('mooring-fairlead',side*B*.32*seatriumphWidth(z),y+.5,z*L,1.0,1.0,1.8,steel,detail);}
      for(let k=0;k<11;k++){const z=.35+k*.014,z2=Math.min(.495,z+.014);beam(new T.Vector3(side*B*.495*seatriumphWidth(z),F+seatriumphSheer(z)+.45,z*L),new T.Vector3(side*B*.495*seatriumphWidth(z2),F+seatriumphSheer(z2)+.45,z2*L),.26,paint,detail);}
      const az=.438,ax=side*B*.497*seatriumphWidth(az),anchorY=F+seatriumphSheer(az)-2;
      sphere('anchor-hawse',ax,anchorY,az*L,.28,1.3,1.15,black,detail);
      box('anchor-shank',ax+side*.25,anchorY-1.7,az*L,.32,4.1,.45,steel,detail);box('anchor-crown',ax+side*.31,anchorY-3.4,az*L,.45,.7,3.2,steel,detail);
      for(const dz of [-1,1]){const fluke=box('anchor-fluke',ax+side*.33,anchorY-2.8,az*L+dz,.4,1.4,.95,steel,detail);fluke.rotation.x=-dz*.3;}
      cylinder('anchor-windlass',side*4.6,F+seatriumphSheer(.415)+1.0,L*.415,.9,1.5,pipePaint);
    }
    const foreZ=.405,foreY=F+seatriumphSheer(foreZ);
    cylinder('foremast',0,foreY+9,foreZ*L,.24,18,white,root);box('foremast-platform',0,foreY+15.5,foreZ*L,3,.16,2.4,white,detail);box('foremast-yard',0,foreY+16.7,foreZ*L,6,.18,.28,white,detail);
  } else if(tanker){bridgeZ=-L*.37;bridgeH=B*.38;
    for(let z=-L*.24;z<L*.36;z+=L*.095){box('tank-hatch',0,F+.5,z,B*.25,1.1,L*.06,cream);cylinder('tank-vent',B*.25,F+1.5,z,.4,3,steel);}
    for(let x of [-B*.13,0,B*.13])beam(new T.Vector3(x,F+1,-L*.25),new T.Vector3(x,F+1,L*.34),B*.009,cream);
    for(let z=-L*.2;z<L*.35;z+=L*.09)box('pipe-support',0,F+.8,z,B*.4,.25,.6,steel,detail);
  } else if(lng&&mayeda){
    bridgeZ=L*AL_MAYEDA_REFERENCE.authoredAssumptions.bridgeCenterZOverLength;bridgeH=B*.48;bridgeWidth=B*.90;
    const pipePaint=standard('#296b5b',.49,.22),trunkPaint=standard('#d9d3b5',.76),roofY=F+B*.12;
    // One external trunk, not five spherical tanks or an assertion about the
    // internal tank boundaries. The roof and sloping ends are self-authored.
    const aft=L*AL_MAYEDA_REFERENCE.authoredAssumptions.cargoTrunkAftZOverLength,fore=L*AL_MAYEDA_REFERENCE.authoredAssumptions.cargoTrunkForeZOverLength;
    const trunkVertices:number[]=[],trunkUvs:number[]=[],trunkSides:number[]=[],trunkRoof:number[]=[],sections=16;
    for(let k=0;k<=sections;k++){
      const z=T.MathUtils.lerp(aft,fore,k/sections),w=stationWidth(z/L,profile),topZ=z+(k===0?L*.02:k===sections?-L*.02:0);
      for(const [x,y,zz] of [[-B*.435*w,-B*.06,z],[-B*.35*w,B*.06,topZ],[B*.35*w,B*.06,topZ],[B*.435*w,-B*.06,z]])trunkVertices.push(x,y,zz-(aft+fore)/2);
      for(let j=0;j<4;j++)trunkUvs.push(k/sections*4,j/3);
    }
    for(let k=0;k<sections;k++)for(let j=0;j<4;j++){const a=k*4+j,b=k*4+(j+1)%4,c=a+4,d=b+4;(j===1?trunkRoof:trunkSides).push(a,c,b,b,c,d);}
    trunkSides.push(0,1,2,0,2,3,sections*4,sections*4+2,sections*4+1,sections*4,sections*4+3,sections*4+2);
    const indexedTrunk=new T.BufferGeometry();indexedTrunk.setAttribute('position',new T.Float32BufferAttribute(trunkVertices,3));indexedTrunk.setAttribute('uv',new T.Float32BufferAttribute(trunkUvs,2));indexedTrunk.setIndex([...trunkSides,...trunkRoof]);indexedTrunk.addGroup(0,trunkSides.length,0);indexedTrunk.addGroup(trunkSides.length,trunkRoof.length,1);
    const trunkGeometry=indexedTrunk.toNonIndexed();indexedTrunk.dispose();trunkGeometry.computeVertexNormals();
    const trunk=new T.Mesh(trunkGeometry,[trunkPaint,deck]);trunk.name='membrane-cargo-trunk';trunk.position.set(0,F+B*.06,(aft+fore)/2);trunk.castShadow=true;trunk.receiveShadow=true;root.add(trunk);
    const openProfile=[[.365,stationWidth(.365,profile)],...profile.filter(([z])=>z>.365)],openShape=new T.Shape();
    openProfile.forEach(([z,w],i)=>i?openShape.lineTo(-B*.49*w,-z*L):openShape.moveTo(-B*.49*w,-z*L));[...openProfile].reverse().forEach(([z,w])=>openShape.lineTo(B*.49*w,-z*L));openShape.closePath();
    const openDeck=new T.Mesh(new T.ShapeGeometry(openShape),deck);openDeck.name='open-bow-working-deck';openDeck.rotation.x=-Math.PI/2;openDeck.position.y=F+.075;openDeck.receiveShadow=true;root.add(openDeck);
    for(const x of [-3.8,-1.9,0,1.9,3.8])beam(new T.Vector3(x,roofY+.75,aft+L*.045),new T.Vector3(x,roofY+.75,fore-L*.045),.24,pipePaint,root);
    for(let z=aft+L*.055;z<fore-L*.03;z+=L*.045){box('cargo-pipe-support',0,roofY+.36,z,10,.36,.42,cream,detail);for(const side of [-1,1])cylinder('cargo-valve',side*2.85,roofY+1.1,z,.21,.45,pipePaint);}
    for(const z of [-L*.245,L*.12,L*.285]){
      box('access-cover-pedestal',0,roofY+.24,z,3.4,.48,4.0,cream);
      const cover=sphere('Mayeda-access-cover',0,roofY+.65,z,1.6,.65,1.9,white);cover.userData.countScope='illustrative access cover, not a tank count';
    }
    box('rear-cargo-machinery-house',0,roofY+3.2,-L*.18,B*.45,6.4,L*.105,trunkPaint);
    box('cargo-machinery-roof',0,roofY+6.5,-L*.18,B*.46,.28,L*.108,deck);
    for(const side of [-1,1])box('cargo-machinery-vent',side*B*.227,roofY+3,-L*.18,.12,2.0,L*.058,black,detail);
    const manifold=new T.Group();manifold.name='cargo-manifold';manifold.position.set(0,roofY,0);root.add(manifold);
    for(const z of [-2.4,0,2.4]){
      beam(new T.Vector3(-B*.40,1.8,z),new T.Vector3(B*.40,1.8,z),.35,pipePaint,manifold);
      for(const side of [-1,1]){cylinder('manifold-riser',side*B*.32,1.0,z,.34,2.0,pipePaint,manifold);box('manifold-flange',side*B*.40,1.8,z,.28,1.1,1.1,steel,manifold);}
    }
    const craneX=-B*.23; cylinder('cargo-crane-pedestal',craneX,roofY+2.8,-L*.012,.9,5.6,cream,root);
    beam(new T.Vector3(craneX,roofY+5.6,-L*.012),new T.Vector3(B*.22,roofY+8.3,L*.006),.27,cream,root);
    for(const z of [-L*.255,-L*.065,L*.135,L*.31]){
      cylinder('cargo-vent-mast',0,roofY+5.8,z,.22,11.6,cream,root);
      box('cargo-mast-platform',0,roofY+10.4,z,2.2,.16,2.1,white,detail);
      for(const side of [-1,1])beam(new T.Vector3(side*1.1,roofY+10.9,z-1),new T.Vector3(side*1.1,roofY+10.9,z+1),.04,white);
    }
    // Major trunk/appendage silhouettes remain at far LOD. Only small fittings
    // and their shared geometry batches disappear with the detail group.
    for(const side of [-1,1]){
      const railX=(z:number)=>side*B*.325*stationWidth(z/L,profile);
      for(let k=0;k<16;k++){const z=T.MathUtils.lerp(aft+L*.025,fore-L*.025,k/16),nextZ=T.MathUtils.lerp(aft+L*.025,fore-L*.025,(k+1)/16);beam(new T.Vector3(railX(z),roofY+1.05,z),new T.Vector3(railX(nextZ),roofY+1.05,nextZ),.045,white);}
      for(let z=aft+L*.03;z<fore-L*.025;z+=L*.024)cylinder('trunk-rail-stanchion',railX(z),roofY+.5,z,.04,1.0,white);
      for(let step=0;step<12;step++){const t=step/11;box('cargo-trunk-stair',side*B*.24,F+.22+t*(B*.12-.15),fore+L*.012-t*L*.032,1.2,.14,.8,steel,detail);}
      for(const z of [L*.405,L*.435]){cylinder('bow-mooring-winch',side*B*.115,F+1,z,1.05,2.0,pipePaint,root);box('bow-winch-base',side*B*.115,F+.2,z,3.1,.4,3.5,deck,detail);}
      const az=L*.426,ax=side*B*.5*stationWidth(.426,profile);
      box('anchor-hawse',ax,F*.65,az,.18,2.2,2.0,black,detail);box('anchor-shank',ax+side*.2,F*.65-1.0,az,.32,3.6,.38,steel,detail);box('anchor-crown',ax+side*.25,F*.65-2.6,az,.4,.65,2.4,steel,detail);
    }
  } else if(lng){bridgeZ=-L*.38;bridgeH=B*.48;
    for(let i=0;i<5;i++){const z=-L*.23+i*L*.13;sphere('LNG-containment-dome',0,F,z,B*.39,B*.33,L*.06,white);box('tank-skirt',0,F+1,z,B*.78,2,L*.115,cream);}
    beam(new T.Vector3(B*.38,F+2,-L*.28),new T.Vector3(B*.38,F+2,L*.34),.8,steel);
  } else if(roro&&aurora){
    const a=AURORA_REFERENCE.authoredAssumptions,roofY=a.weatherDeckLocalYM,floorY=roofY-a.forwardRecessDepthM,carWhite=standard('#e2e4de',.69);
    bridgeZ=L*a.bridgeCenterZOverLength;bridgeH=a.bridgeRoofLocalYM-F;bridgeWidth=B*a.bridgeWingWidthOverBeam;
    // One continuous casing replaces the generic low box. Its lower forward
    // edge follows the shortened hull; the upper bow reaches published LOA.
    const casing=new T.Mesh(auroraCargoGeometry(L,B,ownGeometry),[paint,carWhite]);casing.name='vehicle-car-casing';casing.castShadow=true;casing.receiveShadow=true;root.add(casing);
    const roof=new T.Mesh(auroraWeatherDeckGeometry(L,B,roofY,-.5,a.forwardRecessAftZOverLoa,0,ownGeometry),deck);roof.name='vehicle-weather-deck';roof.receiveShadow=true;root.add(roof);
    const foredeck=new T.Mesh(auroraWeatherDeckGeometry(L,B,floorY,a.forwardRecessAftZOverLoa,.498,.4,ownGeometry),deck);foredeck.name='fore-working-deck';foredeck.receiveShadow=true;root.add(foredeck);
    const bulwark=new T.Mesh(auroraForeBulwarkGeometry(L,B,ownGeometry),carWhite);bulwark.name='foredeck-inner-bulwark';bulwark.castShadow=true;bulwark.receiveShadow=true;root.add(bulwark);
    // Close the 2.2m step between the main roof and recessed forward floor.
    // The face ends at the inner bulwarks and is not another horizontal deck.
    const aftBulkhead=new T.Mesh(auroraRecessAftBulkheadGeometry(L,B,ownGeometry),carWhite);aftBulkhead.name='foredeck-aft-bulkhead';aftBulkhead.receiveShadow=true;root.add(aftBulkhead);
    const solar=a.solar,pvGeometry=ownGeometry(new T.BoxGeometry(solar.tileWidthM,.06,solar.tileLengthM)),pvMaterial=standard('#243945',.38,.18),pvCount=solar.columns*solar.rows;
    const panels=ownInstance(new T.InstancedMesh(pvGeometry,pvMaterial,pvCount));panels.name='solar-panel-array';panels.castShadow=true;panels.receiveShadow=true;
    const solarGrid=ownInstance(new T.InstancedMesh(boxGeo,standard('#80908f',.50,.30),pvCount*3));solarGrid.name='solar-cell-grid';
    let panelIndex=0;
    for(let row=0;row<solar.rows;row++)for(let column=0;column<solar.columns;column++){
      const x=(column-(solar.columns-1)/2)*solar.pitchXM,z=L*solar.centerZOverLoa+(row-(solar.rows-1)/2)*solar.pitchZM;
      panels.setMatrixAt(panelIndex,new T.Matrix4().makeTranslation(x,roofY+.12,z));
      for(let grid=0;grid<3;grid++)solarGrid.setMatrixAt(panelIndex*3+grid,new T.Matrix4().compose(new T.Vector3(x,roofY+.153,z+(grid-1)*.625),new T.Quaternion(),new T.Vector3(1.96,.006,.018)));
      panelIndex++;
    }
    panels.computeBoundingSphere();solarGrid.computeBoundingSphere();root.add(panels);detail.add(solarGrid);
    // Trunk counts and positions are authored from the visible repeated roof
    // arrangement. Neither vents nor PV disappear with the small-detail LOD.
    const ventCount=a.roofVentCount,vents=ownInstance(new T.InstancedMesh(boxGeo,carWhite,ventCount)),ventCaps=ownInstance(new T.InstancedMesh(boxGeo,deck,ventCount)),grilles=ownInstance(new T.InstancedMesh(boxGeo,black,ventCount*5));
    vents.name='roof-vent-trunks';ventCaps.name='roof-vent-caps';grilles.name='roof-vent-louvres';vents.castShadow=true;vents.receiveShadow=true;ventCaps.castShadow=true;
    for(let k=0;k<ventCount;k++){
      const side=k<ventCount/2?-1:1,index=k%(ventCount/2),z=L*T.MathUtils.lerp(-.445,.255,index/(ventCount/2-1)),x=side*B*.41;
      vents.setMatrixAt(k,new T.Matrix4().compose(new T.Vector3(x,roofY+1.25,z),new T.Quaternion(),new T.Vector3(2.2,2.5,5)));
      ventCaps.setMatrixAt(k,new T.Matrix4().compose(new T.Vector3(x,roofY+2.57,z),new T.Quaternion(),new T.Vector3(2.38,.14,5.18)));
      for(let louvre=0;louvre<5;louvre++)grilles.setMatrixAt(k*5+louvre,new T.Matrix4().compose(new T.Vector3(x+side*1.108,roofY+.65+louvre*.28,z),new T.Quaternion(),new T.Vector3(.025,.10,4.15)));
    }
    for(const mesh of [vents,ventCaps,grilles])mesh.computeBoundingSphere();root.add(vents,ventCaps);detail.add(grilles);
    const rampSpec=a.quarterRamp,ramp=new T.Group();ramp.name='stern-quarter-ramp';ramp.position.set(rampSpec.centerXM,F+rampSpec.panelHeightM/2,L*rampSpec.centerZOverLoa);ramp.rotation.y=rampSpec.yawRad;ramp.userData.pose=rampSpec.pose;root.add(ramp);
    box('closed-loading-ramp',0,0,0,rampSpec.panelWidthM,rampSpec.panelHeightM,rampSpec.panelThicknessM,paint,ramp);
    // These ribs stay inside the registered closed panel envelope. No deployed
    // ramp projection or actual 19m door-size claim is implied.
    for(let rib=-2;rib<=2;rib++)box('ramp-stiffener',rib*2.3,0,.07,.16,rampSpec.panelHeightM-.4,.08,steel,ramp);
    for(const y of [-rampSpec.panelHeightM/2+.16,rampSpec.panelHeightM/2-.16])box('ramp-edge-girder',0,y,.07,rampSpec.panelWidthM-.2,.22,.08,steel,ramp);
    for(const side of [-1,1]){
      for(const z of [L*.405,L*.445]){cylinder('foredeck-mooring-bollard',side*B*.17,floorY+.42,z,.30,.84,steel);box('foredeck-winch-base',side*B*.17,floorY+.12,z,2.3,.24,2.2,carWhite,detail);}
      for(let k=0;k<18;k++){
        const z=T.MathUtils.lerp(-.46,a.forwardRecessAftZOverLoa-.02,k/17),nextZ=T.MathUtils.lerp(-.46,a.forwardRecessAftZOverLoa-.02,(k+1)/17),p=auroraBodyPoint(z,roofY,side,L,B),next=auroraBodyPoint(Math.min(nextZ,a.forwardRecessAftZOverLoa),roofY,side,L,B);p.x-=side*.25;next.x-=side*.25;
        cylinder('roof-rail-stanchion',p.x,roofY+.48,p.z,.032,.96,carWhite);if(k<17)beam(p.clone().add(new T.Vector3(0,.96,0)),next.clone().add(new T.Vector3(0,.96,0)),.030,carWhite);
      }
      for(const z of [.385,.414,.443]){
        const p=auroraBodyPoint(z,11.8,side,L,B);box('upper-bow-vent-recess',p.x+side*.035,p.y,p.z,.075,1.35,3.7,black,detail);
        for(let k=0;k<5;k++)box('upper-bow-vent-louvre',p.x+side*.08,p.y-.48+k*.24,p.z,.045,.07,3.65,steel,detail);
      }
      const hawse=auroraBodyPoint(.39,3.25,side,L,B);box('anchor-hawse',hawse.x+side*.05,hawse.y,hawse.z,.12,1.3,1.45,black,detail);
      box('anchor-shank',hawse.x+side*.12,1.9,hawse.z,.20,2.2,.25,steel,detail);box('anchor-crown',hawse.x+side*.14,.95,hawse.z,.27,.4,1.45,steel,detail);
    }
    // A private atlas contains text we paint ourselves. Register its texture
    // before creating the first label geometry, so a late constructor failure
    // rolls back the atlas, wrappers, materials and unattached geometry too.
    const atlas=document.createElement('canvas');atlas.width=2048;atlas.height=512;const context=atlas.getContext('2d')!;
    context.clearRect(0,0,2048,512);context.textAlign='center';context.textBaseline='middle';context.fillStyle='#263e49';context.font='700 152px Arial';context.fillText('HÖEGH AUTOLINERS',1024,137,1950);
    context.fillStyle='#e6e8e2';context.font='700 61px Arial';context.fillText('HÖEGH AURORA',512,385,965);
    context.fillStyle='#263e49';context.font='700 65px Arial';context.fillText('LNG Powered',1536,363,925);context.strokeStyle='#263e49';context.lineWidth=9;
    for(let line=0;line<2;line++){context.beginPath();context.moveTo(1175,427+line*27);context.bezierCurveTo(1320,400+line*27,1400,454+line*27,1536,427+line*27);context.bezierCurveTo(1670,400+line*27,1750,454+line*27,1895,427+line*27);context.stroke();}
    const labelTexture=ownTexture(new T.CanvasTexture(atlas));labelTexture.colorSpace=T.SRGBColorSpace;labelTexture.anisotropy=4;
    const labelMaterial=ownMaterial(new T.MeshStandardMaterial({map:labelTexture,transparent:true,alphaTest:.08,roughness:.8,side:T.DoubleSide,depthWrite:false}));
    for(const side of [-1,1]){
      const suffix=side<0?'port':'starboard';
      const addLabel=(name:string,z0:number,z1:number,y0:number,y1:number,uv:readonly number[])=>{const geometry=auroraSideLabelGeometry(L,B,side,z0,z1,y0,y1,uv,ownGeometry),mesh=new T.Mesh(geometry,labelMaterial);mesh.name=name+'-'+suffix;root.add(mesh);};
      addLabel('operator-side-label',-.25,.25,18.0,25.2,[0,.51,1,1]);
      addLabel('vessel-name-label',.345,.455,11.9,13.8,[0,0,.5,.49]);
      addLabel('lng-side-label',-.335,-.235,18.5,24,[.5,0,1,.49]);
    }
  } else if(roro){bridgeZ=L*.29;bridgeH=B*.8;bridgeWidth=B*.92;box('vehicle-car-decks',0,F+B*.3,-L*.02,B*.9,B*.6,L*.81,white);box('stern-loading-ramp',0,F*.45,-L*.495,B*.55,F*.8,L*.025,steel);}
  else if(ferry||liner){bridgeZ=L*.27;bridgeH=B*.61;bridgeWidth=B*.84;
    const levels=liner?7:4;for(let i=0;i<levels;i++){const width=B*(.91-i*.023),z=-L*.035-i*L*.012;box('passenger-deck',0,F+2+i*3.4,z,width,3.1,L*(.78-i*.034),white);for(let side of [-1,1])box('panoramic-window-band',side*(width/2+.05),F+2.5+i*3.4,z,.12,1.5,L*(.69-i*.034),glass);}
    for(let side of [-1,1])for(let i=0;i<6;i++)sphere('lifeboat',side*B*.46,F+5,-L*.2+i*L*.075,B*.035,1.3,L*.025,orange);
  } else if(tug&&asd){
    const authored=ASD2813_REFERENCE.authoredAssumptions,foreY=F+authored.forecastleRiseM;
    bridgeZ=L*authored.bridgeCenterZOverLength;bridgeH=authored.bridgeTopLocalYM-F;bridgeWidth=B*authored.bridgeWidthOverBeam;
    const forecastle=new T.Group();forecastle.name='raised-forecastle';root.add(forecastle);
    const casing=ownGeometry(new T.ExtrudeGeometry(asdPlan(.16,.5),{depth:authored.forecastleRiseM,bevelEnabled:false,steps:1,curveSegments:1}));casing.rotateX(-Math.PI/2);casing.translate(0,F,0);
    const pp=casing.attributes.position,ii:number[]=[];for(let i=0;i<pp.count;i+=3){if([0,1,2].every(k=>Math.abs(pp.getY(i+k)-foreY)<1e-5))continue;ii.push(i,i+1,i+2);}casing.clearGroups();casing.setIndex(ii);
    const sideMesh=new T.Mesh(casing,paint);sideMesh.name='forecastle-side-casing';sideMesh.castShadow=true;sideMesh.receiveShadow=true;forecastle.add(sideMesh);
    const foreDeck=new T.Mesh(ownGeometry(new T.ShapeGeometry(asdPlan(.16,.5))),deck);foreDeck.name='raised-forecastle-deck';foreDeck.rotation.x=-Math.PI/2;foreDeck.position.y=foreY;foreDeck.receiveShadow=true;forecastle.add(foreDeck);
    const aftDeck=new T.Mesh(ownGeometry(new T.PlaneGeometry(bodyBeam*.72,L*.33)),deck);aftDeck.name='aft-working-deck';aftDeck.rotation.x=-Math.PI/2;aftDeck.position.set(0,F+.005,-L*.265);aftDeck.userData.heightScope='5mm display finish offset; not structural thickness or the aft reference datum';aftDeck.receiveShadow=true;root.add(aftDeck);
    // The lower shell uses a separate authored cut-up. A fixed centre skeg is
    // not a steerable rudder and remains above the total nozzle draft.
    const skegShape=new T.Shape(),skegA=L*(authored.skegCenterZOverLength-authored.skegLengthOverLength/2),skegB=L*(authored.skegCenterZOverLength+authored.skegLengthOverLength/2);
    skegShape.moveTo(skegA,-3.2);skegShape.lineTo(skegA+1.0,authored.skegBottomLocalYM);skegShape.lineTo(skegB-1.6,authored.skegBottomLocalYM);skegShape.lineTo(skegB,-3.2);skegShape.closePath();
    const skegGeometry=ownGeometry(new T.ExtrudeGeometry(skegShape,{depth:.55,bevelEnabled:false,steps:1}));
    const skegPosition=skegGeometry.attributes.position;for(let i=0;i<skegPosition.count;i++){const z=skegPosition.getX(i),x=.275-skegPosition.getZ(i);skegPosition.setXYZ(i,x,skegPosition.getY(i),z);}skegGeometry.computeVertexNormals();
    const skeg=new T.Mesh(skegGeometry,bottom);skeg.name='fixed-skeg';skeg.castShadow=true;root.add(skeg);
    const outline:T.Vector3[]=[];for(let i=0;i<=48;i++){const z=-.5+i/48;outline.push(new T.Vector3(-bodyBeam*.5*stationWidth(z,profile),0,z*H));}for(let i=48;i>=0;i--){const z=-.5+i/48;outline.push(new T.Vector3(bodyBeam*.5*stationWidth(z,profile),0,z*H));}
    const beltHeight=(z:number)=>F+.45+authored.forecastleRiseM*T.MathUtils.smoothstep(z/H,.10,.20);
    function perimeterStrip(name:string,section:number[][],height:(z:number)=>number,material:T.Material){
      const positions:number[]=[],uv:number[]=[],indices:number[]=[],count=outline.length,n=section.length;
      for(let i=0;i<count;i++){const p=outline[i],delta=outline[(i+1)%count].clone().sub(outline[(i+count-1)%count]).normalize(),normal=new T.Vector3(-delta.z,0,delta.x);for(let j=0;j<n;j++){const [out,y]=section[j];positions.push(p.x+normal.x*out,height(p.z)+y,p.z+normal.z*out);uv.push(i/count*4,j/n);}}
      for(let i=0;i<count;i++)for(let j=0;j<n;j++){const a=i*n+j,b=((i+1)%count)*n+j,c=i*n+(j+1)%n,d=((i+1)%count)*n+(j+1)%n;indices.push(a,b,c,b,d,c);}
      const geometry=ownGeometry(new T.BufferGeometry());geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();const mesh=new T.Mesh(geometry,material);mesh.name=name;mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);return mesh;
    }
    perimeterStrip('main-D-fender',[[0,-.28],[.18,-.28],[.40,-.12],[.40,.12],[.18,.28],[0,.28]],beltHeight,black);
    perimeterStrip('deck-bulwark',[[0,0],[.10,0],[.10,.65],[0,.65]],z=>beltHeight(z)-.1,paint);
    const bowPoints:T.Vector3[]=[];for(let i=0;i<=8;i++){const z=.35+i*.15/8;bowPoints.push(new T.Vector3(-bodyBeam*.5*stationWidth(z,profile),foreY+.30,z*H));}for(let i=8;i>=0;i--){const z=.35+i*.15/8;bowPoints.push(new T.Vector3(bodyBeam*.5*stationWidth(z,profile),foreY+.30,z*H));}
    const bowRubber=new T.Mesh(ownGeometry(new T.TubeGeometry(new T.CatmullRomCurve3(bowPoints,false,'centripetal'),48,authored.bowCylinderRadiusM,8,false)),black);bowRubber.name='bow-cylinder-fender';bowRubber.castShadow=true;root.add(bowRubber);
    const wBlocks=new T.Group();wBlocks.name='bow-W-block-fender';root.add(wBlocks);for(let i=-2;i<=2;i++){const block=box('W-fender-block',i*1.08,foreY-.30,H*.465-Math.abs(i)*.20,1.10,.64,.58,black,wBlocks);block.rotation.y=i*.12;}
    for(const side of [-1,1]){
      const points=[new T.Vector3(side*bodyBeam*.5,F+.45,-H*.36),new T.Vector3(side*bodyBeam*.49,F+.45,-H*.45),new T.Vector3(side*bodyBeam*.40,F+.45,-H*.49),new T.Vector3(side*bodyBeam*.28,F+.45,-H*.50)];
      const corner=new T.Mesh(ownGeometry(new T.TubeGeometry(new T.CatmullRomCurve3(points,false,'centripetal'),20,.42,8,false)),black);corner.name='stern-corner-fender';corner.castShadow=true;root.add(corner);
      for(const z of [-L*.39,L*.25]){const y=z>0?foreY:F;cylinder('mooring-bollard',side*B*.35,y+.36,z,.18,.72,steel);box('fairlead',side*B*.39,y+.18,z,.45,.36,.70,steel,detail);}
      for(let i=0;i<13;i++){const z=-H*.44+i*H*.073,x=side*bodyBeam*.47*stationWidth(z/H,profile),y=beltHeight(z)+.55;cylinder('rail-stanchion',x,y,z,.025,.8,white);if(i<12){const zz=z+H*.070,xx=side*bodyBeam*.47*stationWidth(zz/H,profile);beam(new T.Vector3(x,y+.4,z),new T.Vector3(xx,beltHeight(zz)+.95,zz),.025,white);}}
    }
    const winch=new T.Group();winch.name='forward-double-drum-winch';root.add(winch);
    box('winch-foundation',0,foreY+.16,L*.32,4.2,.32,4.0,paint,winch);
    for(const z of authored.frontWinchDrumZOverLength){const drum=cylinder('winch-drum',0,foreY+.88,z*L,authored.frontWinchDrumRadiusM,authored.frontWinchDrumAxialLengthM,steel,winch);drum.rotation.z=Math.PI/2;for(const side of [-1,1]){const flange=cylinder('winch-drum-flange',side*1.52,foreY+.88,z*L,.72,.15,paint,winch);flange.rotation.z=Math.PI/2;}}
    for(const side of [-1,1])box('winch-bearing',side*1.73,foreY+.62,L*.32,.35,1.25,3.7,paint,winch);
    box('bow-towing-fairlead',0,foreY+.55,L*.43,2.4,1.1,.65,steel);
  }
  else if(tug){bridgeZ=L*.12;bridgeH=B*.5;bridgeWidth=B*.58;box('work-cabin',0,F+2,L*.09,B*.65,4,L*.35,white);for(let z=-L*.35;z<L*.4;z+=L*.09)for(let side of [-1,1])sphere('rubber-fender',side*B*.49,F*.55,z,.7,1.3,.85,black);cylinder('towing-winch',0,F+1.4,-L*.21,B*.18,1.7,steel);}
  else if(cat){bridgeZ=L*.17;bridgeH=B*.39;bridgeWidth=B*.85;box('catamaran-connecting-deck',0,F+.8,0,B,2,L*.73,white);for(let side of [-1,1])box('demihull',side*B*.37,-D*.35,0,B*.22,D*1.3,L*.92,paint);hull.visible=false;underwater.visible=false;box('fast-ferry-cabin',0,F+B*.17,0,B*.82,B*.32,L*.65,white);}
  else if(ice){bridgeZ=L*.11;bridgeH=B*.60;bridgeWidth=B*.76;box('icebreaking-forecastle',0,F+2,L*.30,B*.66,4,L*.19,white);box('helicopter-deck',0,F+.4,-L*.28,B*.82,.9,L*.20,cream);}
  else if(dredger&&spartacus){
    const authored=SPARTACUS_REFERENCE.authoredAssumptions,framePaint=standard('#69a73b',.64,.12),ladderPaint=standard('#224b3d',.74,.16),spudPaint=standard('#675143',.84),stripePaint=standard('#b53b31',.68);
    bridgeZ=H*authored.accommodationCenterZOverHullLength;bridgeH=B*.68;bridgeWidth=B*.76;
    const group=(name:string)=>{const g=new T.Group();g.name=name;g.userData.pose='static raised illustrative transit pose';root.add(g);return g;};
    const girder=(name:string,a:T.Vector3,b:T.Vector3,width:number,depth:number,material:T.Material,parent:T.Object3D=root)=>{const delta=b.clone().sub(a),m=box(name,0,0,0,width,delta.length(),depth,material,parent);m.position.copy(a).add(b).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());return m;};
    const gantry=(name:string,z:number,height:number)=>{
      const g=group(name);g.position.z=z;
      for(const side of [-1,1]){box('gantry-pillar',side*B*.38,F+height/2,0,B*.052,height,B*.075,framePaint,g);box('gantry-foot',side*B*.38,F+.8,0,B*.12,1.6,B*.12,ladderPaint,g);}
      box('gantry-crosshead',0,F+height,0,B*.97,B*.09,B*.10,framePaint,g);
      for(const side of [-1,1]){beam(new T.Vector3(side*B*.38,F+height-B*.10,z),new T.Vector3(side*B*.28,F+height-B*.25,z-H*.045),.23,ladderPaint,detail);}
      return g;
    };
    const bowGantry=gantry('bow-ladder-gantry',H*authored.bowGantryZOverHullLength,B*.82);
    gantry('aft-machinery-gantry',H*authored.aftGantryZOverHullLength,B*.81);
    const pulleyGeometry=ownGeometry(new T.TorusGeometry(1.2,.24,6,16));
    for(const x of [-B*.10,B*.10]){const pulley=new T.Mesh(pulleyGeometry,ladderPaint);pulley.name='ladder-hoist-pulley';pulley.position.set(x,F+B*.68,0);bowGantry.add(pulley);}
    const ladder=group('cutter-ladder'),hinge=new T.Vector3(0,F+1.3,H*authored.ladderHingeZOverHullLength),tip=new T.Vector3(0,F+1.2,H*authored.ladderCutterCenterZOverHullLength);
    for(const side of [-1,1]){
      const a=hinge.clone().add(new T.Vector3(side*B*.095,-1.0,0)),b=tip.clone().add(new T.Vector3(side*B*.095,-1.0,-1.0));
      girder('ladder-box-girder',a,b,B*.035,B*.070,ladderPaint,ladder);
      beam(new T.Vector3(side*B*.10,F+B*.68,H*.40),tip.clone().add(new T.Vector3(side*B*.07,.2,-H*.035)),.075,black,detail);
      for(let k=0;k<=9;k++){
        const t=k/9,p=a.clone().lerp(b,t),q=p.clone().add(new T.Vector3(-side*B*.19,0,0));beam(p,q,.16,ladderPaint,detail);
        const high=p.clone().add(new T.Vector3(0,2.6,0));beam(p,high,.055,white,detail);
        if(k<9)beam(high,high.clone().add(new T.Vector3(0,0,(b.z-a.z)/9)),.055,white,detail);
      }
    }
    beam(hinge.clone().add(new T.Vector3(-B*.03,.8,0)),tip.clone().add(new T.Vector3(-B*.03,.8,-1.5)),1.05,ladderPaint,ladder);
    beam(hinge.clone().add(new T.Vector3(B*.055,1.6,0)),tip.clone().add(new T.Vector3(B*.055,1.6,-2.5)),.34,steel,ladder);
    const hingeShaft=cylinder('ladder-hinge-shaft',0,hinge.y,hinge.z,.55,B*.35,steel,ladder);hingeShaft.rotation.z=Math.PI/2;
    const cutter=new T.Group();cutter.name='cutter-head';cutter.position.copy(tip);cutter.userData.pose='static raised, no dredging rotation or forces';ladder.add(cutter);
    const advance=L-H/2-tip.z,radius=B*.064,hubGeometry=ownGeometry(new T.ConeGeometry(radius*.61,advance,12)),hub=new T.Mesh(hubGeometry,ladderPaint);hub.name='cutter-conical-hub';hub.rotation.x=Math.PI/2;hub.position.z=advance/2;cutter.add(hub);
    for(let arm=0;arm<6;arm++){
      const angle=arm*Math.PI/3,points=[new T.Vector3(Math.cos(angle)*radius,Math.sin(angle)*radius,0),new T.Vector3(Math.cos(angle+.30)*radius*.91,Math.sin(angle+.30)*radius*.91,advance*.36),new T.Vector3(Math.cos(angle+.55)*radius*.56,Math.sin(angle+.55)*radius*.56,advance*.67),new T.Vector3(Math.cos(angle+.70)*radius*.22,Math.sin(angle+.70)*radius*.22,advance*.84)];
      const armGeometry=ownGeometry(new T.TubeGeometry(new T.CatmullRomCurve3(points),12,.18,5,false)),armMesh=new T.Mesh(armGeometry,steel);armMesh.name='cutter-curved-arm';armMesh.castShadow=true;cutter.add(armMesh);
      for(let tooth=0;tooth<3;tooth++){const a=angle+.12+tooth*.14,z=advance*(.14+tooth*.22),rr=radius*(1.01-tooth*.16);const toothMesh=box('cutter-tooth',Math.cos(a)*rr,Math.sin(a)*rr,z,.37,.46,.48,cream,cutter);toothMesh.rotation.z=a;}
    }
    for(const side of [-1,1]){
      const boom=group('folded-anchor-boom'),a=new T.Vector3(side*B*.405,F+1.1,H*.365),b=new T.Vector3(side*B*.425,F+B*.49,H*.07);
      girder('anchor-boom-girder',a,b,B*.045,B*.055,framePaint,boom);
      const pivot=cylinder('anchor-boom-pivot',a.x,a.y,a.z,.95,1.8,ladderPaint,boom);pivot.rotation.z=Math.PI/2;
      beam(new T.Vector3(side*B*.39,F+B*.81,H*.40),b,.07,black,detail);
      for(let k=0;k<=7;k++){const p=a.clone().lerp(b,k/7),q=p.clone().add(new T.Vector3(0,1.4,0));beam(p,q,.055,white,detail);if(k<7)beam(q,q.clone().add(b.clone().sub(a).multiplyScalar(1/7)),.055,white,detail);}
    }
    box('aft-machinery-house',0,F+B*.29,-H*.29,B*.66,B*.58,H*.16,white);
    box('aft-machinery-lower-casing',0,F+B*.12,-H*.29,B*.68,B*.24,H*.165,ladderPaint);
    for(const side of [-1,1])box('engine-vent-louvres',side*B*.333,F+B*.34,-H*.29,.13,B*.16,H*.11,black,detail);
    const crane=group('deck-service-crane'),craneBase=new T.Vector3(B*.16,F+B*.86,-H*.20),craneElbow=new T.Vector3(B*.16,F+B*1.06,-H*.17),craneEnd=new T.Vector3(B*.16,F+B*.93,H*.12);
    cylinder('crane-slew-pedestal',craneBase.x,F+B*.835,craneBase.z,.85,B*.05,framePaint,crane);
    girder('crane-lower-boom',craneBase,craneElbow,1.0,1.6,framePaint,crane);girder('crane-upper-boom',craneElbow,craneEnd,.8,1.2,framePaint,crane);beam(craneEnd,craneEnd.clone().add(new T.Vector3(0,-7,0)),.06,black,detail);
    for(const side of [-1,1]){
      const spud=group('raised-spud'),bottomY=authored.spudBottomLocalYM,length=SPARTACUS_REFERENCE.published.spudPoleLengthM,x=side*B*authored.spudHalfSpacingOverBeam,z=H*authored.spudAxisZOverHullLength;spud.position.set(x,0,z);spud.userData.side=side<0?'port':'starboard';
      cylinder('spud-pole',0,bottomY+length/2,0,.88,length,spudPaint,spud);
      for(let stripe=0;stripe<4;stripe++)cylinder('spud-top-band',0,bottomY+length-.45-stripe*.67,0,.891,.45,stripe%2===0?stripePaint:white,spud);
      for(const height of [3.0,11.0,19.0]){box('spud-guide',0,F+height,0,3.6,1.3,3.5,framePaint,spud);for(const dx of [-1.5,1.5])box('spud-guide-leg',dx,F+height/2,0,.45,height,1.1,ladderPaint,spud);}
      box('spud-carrier-base',x,F+.9,z,5.0,1.8,H*.085,framePaint);
    }
    const discharge=cylinder('stern-discharge-pipe',0,F+1.3,-H*.455,SPARTACUS_REFERENCE.published.dischargePipeDiameterM/2,H*.075,ladderPaint,root);discharge.rotation.x=Math.PI/2;
    for(const side of [-1,1]){
      sphere('rescue-boat',side*B*.34,F+3.5,H*.015,B*.035,1.2,H*.025,orange);
      for(const z of [-H*.46,H*.435]){cylinder('mooring-bollard',side*B*.31,F+.7,z,.40,1.4,steel);box('fairlead',side*B*.40,F+.6,z,1.1,1.0,1.8,steel,detail);}
      for(let i=0;i<17;i++){const z=-H*.45+i*H*.055,x=side*B*.487;beam(new T.Vector3(x,F+.75,z),new T.Vector3(x,F+.75,z+H*.052),.055,white);cylinder('rail-stanchion',x,F+.37,z,.055,.75,white);}
    }
  }
  else if(dredger){bridgeZ=L*.29;bridgeH=B*.51;bridgeWidth=B*.72;box('open-hopper',0,F+.5,-L*.03,B*.7,1.3,L*.47,black);for(let side of [-1,1])beam(new T.Vector3(side*B*.49,F+2,-L*.25),new T.Vector3(side*B*.70,-D*.3,L*.12),B*.055,cream);}
  else if(patrol){bridgeZ=L*.13;bridgeH=B*.52;bridgeWidth=B*.62;box('angular-fore-cabin',0,F+2.5,L*.16,B*.62,5,L*.23,white);cylinder('forward-equipment',0,F+1,L*.33,B*.1,2,steel);}
  else if(research||!container){bridgeZ=L*.18;bridgeH=B*.55;bridgeWidth=B*.71;box('research-laboratory',0,F+2,0,B*.73,4,L*.38,white);for(let side of [-1,1])beam(new T.Vector3(side*B*.36,F,-L*.38),new T.Vector3(side*B*.36,F+B*.55,-L*.34),.35,cream);beam(new T.Vector3(-B*.36,F+B*.55,-L*.34),new T.Vector3(B*.36,F+B*.55,-L*.34),.4,cream);}
  const baseH=Math.max(3,bridgeH-4),bridgeY=F+baseH;
  if(berlin){
    const deckWhite=standard('#c4c9c5',.66),deckRed=standard('#823d32',.80);
    box('accommodation-block',0,F+15.5,bridgeZ,B*.44,31,L*.034,white);
    taperedBlock('bridge-diagonal-shoulders',0,F+34.4,bridgeZ,B*.44,B*.84,6.8,L*.034,white);
    box('bridge-wing',0,F+38.0,bridgeZ,bridgeWidth,2.0,14.2,white);
    box('bridge-roof',0,F+39.2,bridgeZ,bridgeWidth*1.02,.38,15.0,white);
    box('bridge-front-glazing',0,F+38.05,bridgeZ+7.16,bridgeWidth*.96,1.55,.14,glass);
    box('bridge-rear-glazing',0,F+38.05,bridgeZ-7.16,bridgeWidth*.82,1.5,.14,glass);
    for(const side of [-1,1])box('bridge-side-glazing',side*bridgeWidth*.502,F+38.05,bridgeZ,.14,1.55,13.9,glass);
    for(let x=-bridgeWidth*.46;x<=bridgeWidth*.46;x+=2.15)box('bridge-window-mullion',x,F+38.05,bridgeZ+7.28,.12,1.7,.10,white,detail);
    for(let level=0;level<9;level++){
      const y=F+2.8+level*3.1;
      for(const x of [-9,-4.5,4.5,9]){box('accommodation-window',x,y,bridgeZ+6.86,.92,1.25,.12,glass,detail);box('accommodation-window',x,y,bridgeZ-6.86,.92,1.25,.12,glass,detail);}
      for(const side of [-1,1])for(const dz of [-4.1,0,4.1])box('accommodation-side-window',side*(B*.221+.03),y,bridgeZ+dz,.12,1.25,1.0,glass,detail);
      box('accommodation-floor-reveal',0,y-1.45,bridgeZ+6.88,B*.44,.10,.08,deckWhite,detail);
    }
    // Open wing guardrails and narrow aft balconies replace a solid white slab.
    for(const side of [-1,1]){
      const x=side*bridgeWidth*.49;
      beam(new T.Vector3(x,F+39.7,bridgeZ-7.5),new T.Vector3(x,F+39.7,bridgeZ+7.5),.05,white);
      for(let dz=-7;dz<=7;dz+=2)cylinder('bridge-wing-rail',x,F+39.35,bridgeZ+dz,.045,.8,white);
      for(const y of [F+9.5,F+18.8,F+28.1]){box('aft-balcony',side*B*.16,y,bridgeZ-7.5,6,.16,1.3,deckWhite,detail);beam(new T.Vector3(side*B*.16-3,y+.9,bridgeZ-8.1),new T.Vector3(side*B*.16+3,y+.9,bridgeZ-8.1),.045,white);}
    }
    const mastBase=F+39.4;
    cylinder('signal-mast',0,mastBase+3.35,bridgeZ-1,.18,6.7,white);
    for(const dx of [-1.3,1.3])beam(new T.Vector3(dx,mastBase,bridgeZ-1.5),new T.Vector3(0,mastBase+5,bridgeZ-1),.075,white);
    for(const y of [mastBase+2.7,mastBase+4.8])box('radar-antenna',0,y,bridgeZ-1,6.8,.18,.45,white,detail);
    for(const x of [-10.5,10.5]){cylinder('communication-pedestal',x,mastBase+.65,bridgeZ-1.5,.17,1.3,white);sphere('communication-radome',x,mastBase+1.6,bridgeZ-1.5,.85,.85,.85,white,detail);}
    for(const x of [-19,-14,15,20])cylinder('whip-antenna',x,mastBase+1.8,bridgeZ-4,.025,3.6,steel);
    const stackZ=L*BERLIN_REFERENCE.photographicEstimates.funnelCenterZOverLength;
    box('engine-casing',0,F+5.8,stackZ,B*.40,11.6,12.1,white);
    taperedBlock('exhaust-stack',0,F+24.0,stackZ,B*.31,B*.27,24.8,11.5,orange);
    box('exhaust-cap',0,F+36.6,stackZ,B*.275,.5,11.7,black);
    for(let i=0;i<7;i++)cylinder('exhaust-pipe',-B*.107+i*B*.0357,F+37.3+(i%3)*.3,stackZ-2+(i%2)*3,.43,1.6+(i%3)*.6,black);
    for(const side of [-1,1])box('engine-vent-louvres',side*(B*.2+.06),F+6.1,stackZ,.12,5.8,8.3,black,detail);
    // Forecastle fittings and the red forward signal mast are visible in the photos.
    const foreZ=L*.438;
    cylinder('foremast',0,F+14.5,foreZ,.40,29,deckRed);
    for(const h of [12,23,28]){box('foremast-platform',0,F+h,foreZ,3.3,.16,2.5,deckRed,detail);beam(new T.Vector3(-3,F+h+.5,foreZ),new T.Vector3(3,F+h+.5,foreZ),.085,deckRed);}
    for(const side of [-1,1]){
      const az=L*.435,ax=side*B*.5*stationWidth(.435,profile)*.985;
      box('anchor-hawse',ax,F*.65,az,.18,2.9,2.3,black,detail);
      box('anchor-shank',ax+side*.26,F*.65-1.4,az,.45,6.2,.52,steel,detail);
      const fluke=box('anchor-crown',ax+side*.3,F*.65-4.0,az,.6,1.0,4.2,steel,detail);fluke.rotation.x=0;
      for(const dz of [-1.25,1.25]){const arm=box('anchor-fluke',ax+side*.38,F*.65-3.4,az+dz,.55,1.95,1.1,steel,detail);arm.rotation.x=-Math.sign(dz)*.3;}
      cylinder('anchor-windlass',side*4.8,F+1.2,L*.425,1.3,1.5,deckWhite);
      for(let i=0;i<8;i++)box('foredeck-chain',side*(4.8+i*.4),F+.2,L*.428+i*.6,.16,.10,.43,black,detail);
      for(let i=0;i<8;i++){const z=L*(.36+i*.02),z2=L*Math.min(.50,.38+i*.02),a=side*B*.5*stationWidth(z/L,profile),b=side*B*.5*stationWidth(z2/L,profile);beam(new T.Vector3(a,F+.7,z),new T.Vector3(b,F+.7,z2),.28,paint);}
      for(const z of [-L*.475,L*.405]){cylinder('mooring-capstan',side*B*.18,F+1,z,.7,2,steel);box('mooring-base',side*B*.18,F+.22,z,2.3,.4,3,deckRed,detail);}
    }
    // Self-authored text only, no reproduced logo or photo texture.
    const labelCanvas=document.createElement('canvas');labelCanvas.width=1024;labelCanvas.height=128;
    const labelContext=labelCanvas.getContext('2d')!;labelContext.fillStyle='#f0eee8';labelContext.font='600 88px Arial';labelContext.textAlign='center';labelContext.fillText('BERLIN EXPRESS',512,96);
    const labelTexture=ownTexture(new T.CanvasTexture(labelCanvas));labelTexture.colorSpace=T.SRGBColorSpace;
    const labelMaterial=ownMaterial(new T.MeshStandardMaterial({map:labelTexture,transparent:true,alphaTest:.12,roughness:.84,side:T.DoubleSide,depthWrite:false}));
    for(const side of [-1,1]){
      const positions:number[]=[],uv:number[]=[],index:number[]=[];
      for(let j=0;j<=12;j++){const z=L*.382+j/12*25,x=side*(B*.5*stationWidth(z/L,profile)*(1-.13*Math.pow(Math.max(0,(z/L-.22)/.28),2)*.14)+.08);for(const top of [0,1]){positions.push(x,F-2.6+top*1.65,z);uv.push(side>0?1-j/12:j/12,top);}}
      for(let j=0;j<12;j++){const a=j*2;index.push(a,a+1,a+2,a+1,a+3,a+2);}
      const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(index);geometry.computeVertexNormals();
      const label=new T.Mesh(geometry,labelMaterial);label.name='berlin-bow-name';root.add(label);
    }
  }else if(mayeda){
    const buff=standard('#c5b18a',.73),wingZ=bridgeZ+L*.0525;
    box('accommodation-block',0,F+baseH/2,bridgeZ,B*.58,baseH,L*.14,white);
    box('bridge-wing',0,bridgeY+1.5,wingZ,bridgeWidth,3,L*.035,white);
    box('bridge-roof',0,bridgeY+3.3,wingZ,bridgeWidth*1.02,.40,L*.041,white);
    box('bridge-front-glazing',0,bridgeY+1.6,bridgeZ+L*.0703,bridgeWidth*.94,1.6,.16,glass);
    for(const side of [-1,1])box('bridge-side-glazing',side*bridgeWidth*.502,bridgeY+1.6,wingZ,.15,1.5,L*.031,glass);
    const windows:number[][]=[];for(let y=F+3;y<bridgeY-1;y+=3.2)for(let x=-B*.24;x<=B*.24;x+=2.8)windows.push([x,y,bridgeZ+L*.0703]);
    if(windows.length){const m=new T.InstancedMesh(boxGeo,glass,windows.length);m.name='mayeda-accommodation-windows';windows.forEach(([x,y,z],i)=>m.setMatrixAt(i,new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion(),new T.Vector3(.85,1.0,.15))));detail.add(m);}
    for(const side of [-1,1]){sphere('communication-radome',side*B*.22,bridgeY+5.4,wingZ,1.1,1.25,1.1,white,detail);box('bridge-wing-deck',side*B*.38,bridgeY-.15,wingZ,B*.16,.23,L*.041,white,detail);}
    cylinder('signal-mast',0,bridgeY+7.6,wingZ,.20,8,white,root);box('radar-antenna',0,bridgeY+8.0,wingZ,6.2,.20,.45,steel,detail);
    const funnelZ=L*AL_MAYEDA_REFERENCE.authoredAssumptions.funnelCenterZOverLength;
    box('exhaust-stack',0,F+B*.51,funnelZ,B*.22,B*.31,L*.039,buff);
    box('exhaust-cap',0,F+B*.67,funnelZ,B*.225,.62,L*.041,black);
    for(const x of [-B*.067,B*.067])cylinder('exhaust-pipe',x,F+B*.695,funnelZ,.60,2.8,black,root);
  }else if(seat){
    const a=SEATRIUMPH_REFERENCE.authoredAssumptions,houseDepth=L*.07,wingZ=bridgeZ+L*.025;
    const house=box('accommodation-block',0,F+8,bridgeZ,B*a.bridgeHouseWidthOverBeam,16,houseDepth,white);
    house.userData.interpretation='Authored stepped accommodation; actual GA and floor count unavailable.';
    box('upper-accommodation-block',0,F+17.5,bridgeZ+L*.006,B*.37,3,L*.058,white);
    box('bridge-wing',0,F+20.3,wingZ,bridgeWidth,2.6,L*.030,white);
    box('bridge-roof',0,F+21.8,wingZ,bridgeWidth*1.015,.4,L*.033,white);
    box('bridge-front-glazing',0,F+20.4,wingZ+L*.0153,bridgeWidth*.94,1.6,.14,glass);
    box('bridge-aft-glazing',0,F+20.4,wingZ-L*.0153,bridgeWidth*.80,1.6,.14,glass,detail);
    for(const side of [-1,1])box('bridge-side-glazing',side*bridgeWidth*.501,F+20.4,wingZ,.14,1.6,L*.028,glass);
    for(let x=-bridgeWidth*.45;x<=bridgeWidth*.45;x+=2.5)box('bridge-window-mullion',x,F+20.4,wingZ+L*.0156,.11,1.75,.12,white,detail);
    for(const y of [2.6,5.8,9,12.2,15.0]){
      for(let x=-9.5;x<=9.5;x+=3.8){box('accommodation-front-window',x,F+y,bridgeZ+houseDepth*.502,.86,1.05,.13,glass,detail);box('accommodation-aft-window',x,F+y,bridgeZ-houseDepth*.502,.86,1.05,.13,glass,detail);}
      for(const side of [-1,1])for(const dz of [-7,-3.5,0,3.5,7])box('accommodation-side-window',side*B*.211,F+y,bridgeZ+dz,.13,1.05,.85,glass,detail);
      box('house-floor-reveal',0,F+y-1.4,bridgeZ+houseDepth*.505,B*.42,.10,.12,cream,detail);
    }
    for(const side of [-1,1]){
      for(const y of [5.8,12.2,18.8]){box('accommodation-side-balcony',side*B*.222,F+y,bridgeZ,1.5,.18,houseDepth*.92,white,detail);beam(new T.Vector3(side*B*.234,F+y+1,bridgeZ-houseDepth*.46),new T.Vector3(side*B*.234,F+y+1,bridgeZ+houseDepth*.46),.045,white);}
      box('bridge-wing-deck',side*B*.30,F+18.8,wingZ,B*.17,.20,L*.033,white,detail);
      for(let step=0;step<10;step++)box('aft-house-stair',side*B*.227,F+.25+step*.50,bridgeZ-houseDepth*.36+step*.45,1.0,.16,.48,steel,detail);
      sphere('rescue-boat',side*B*.29,F+5,bridgeZ-L*.012,1.3,1.1,4.4,orange,detail);
      sphere('communication-radome',side*B*.17,F+23.1,wingZ-.9,.7,.8,.7,white,detail);
      beam(new T.Vector3(side*2,F+22,wingZ),new T.Vector3(0,F+27,wingZ-1),.075,white);
    }
    cylinder('signal-mast',0,F+26.2,wingZ-1,.18,8.4,white,root);
    for(const h of [25,28.3])box('radar-antenna',0,F+h,wingZ-1,5.5,.20,.4,white,detail);
    const funnelZ=L*a.funnelCenterZOverLength;
    box('engine-casing',0,F+2.0,funnelZ,B*.22,4,L*.043,white);
    taperedBlock('exhaust-stack',0,F+12,funnelZ,B*.17,B*.145,20,L*.034,paint);
    box('exhaust-cap',0,F+22.3,funnelZ,B*.15,.6,L*.035,black);
    for(const x of [-2,2])cylinder('exhaust-pipe',x,F+23.1,funnelZ-1,.55,1.4,black,root);
    for(const side of [-1,1])box('engine-vent-louvres',side*B*.086,F+8.5,funnelZ,.15,6,L*.025,black,detail);
  }else if(aurora){
    const a=AURORA_REFERENCE.authoredAssumptions,roofY=a.weatherDeckLocalYM,floorY=roofY-a.forwardRecessDepthM,bridgePaint=standard('#e2e4de',.64),houseDepth=L*.045;
    box('accommodation-block',0,(floorY+roofY+3.5)/2,bridgeZ,B*.37,roofY+3.5-floorY,houseDepth,bridgePaint);
    box('bridge-wing',0,roofY+4.6,bridgeZ,bridgeWidth,2.2,houseDepth,bridgePaint);
    // The public bridge height reports the TOP of this .30m roof, not its
    // centre. The complete authored wheelhouse remains visible at far LOD.
    box('bridge-roof',0,a.bridgeRoofLocalYM-.15,bridgeZ,bridgeWidth*1.02,.30,L*.050,bridgePaint);
    box('bridge-front-glazing',0,roofY+4.65,bridgeZ+houseDepth*.505,bridgeWidth*.93,1.45,.12,glass);
    box('bridge-aft-glazing',0,roofY+4.65,bridgeZ-houseDepth*.505,bridgeWidth*.78,1.45,.12,glass,detail);
    for(const side of [-1,1]){
      box('bridge-side-glazing',side*bridgeWidth*.502,roofY+4.65,bridgeZ,.12,1.45,houseDepth*.88,glass);
      for(const dz of [-2.6,0,2.6])box('accommodation-side-window',side*(B*.185+.025),roofY+1.7,bridgeZ+dz,.08,.84,.65,glass,detail);
      sphere('communication-radome',side*B*.20,a.bridgeRoofLocalYM+.78,bridgeZ-2.2,.58,.68,.58,bridgePaint,detail);
      beam(new T.Vector3(side*1.5,a.bridgeRoofLocalYM,bridgeZ-1),new T.Vector3(0,roofY+11.2,bridgeZ-1),.06,bridgePaint);
    }
    for(let x=-bridgeWidth*.43;x<=bridgeWidth*.43;x+=2.1)box('bridge-window-mullion',x,roofY+4.65,bridgeZ+houseDepth*.513,.105,1.6,.09,bridgePaint,detail);
    for(const x of [-4.5,0,4.5])box('accommodation-front-window',x,roofY+1.7,bridgeZ+houseDepth*.505,.80,.85,.10,glass,detail);
    cylinder('signal-mast',0,roofY+10.2,bridgeZ-1,.145,7.8,bridgePaint,root);
    for(const y of [roofY+9,roofY+11.7])box('radar-antenna',0,y,bridgeZ-1,4.5,.15,.32,bridgePaint,detail);
    const funnelZ=L*a.funnelCenterZOverLength;
    taperedBlock('exhaust-stack',0,roofY+3.7,funnelZ,B*.22,B*.19,7.4,L*.041,paint);
    box('funnel-white-crown',0,roofY+7.14,funnelZ,B*.192,.52,L*.0415,bridgePaint);
    box('exhaust-cap',0,roofY+7.50,funnelZ,B*.195,.20,L*.042,black);
    for(const x of [-2.1,0,2.1])cylinder('exhaust-pipe',x,roofY+8.0,funnelZ-.55,.36,1.0,black,root);
    for(const side of [-1,1])box('funnel-vent-louvres',side*B*.106,roofY+2.35,funnelZ,.09,2.5,L*.029,black,detail);
  }else if(asd){
    const a=ASD2813_REFERENCE.authoredAssumptions;
    function octagon(width:number,depth:number){const x=width/2,z=depth/2,c=Math.min(width,depth)*.20;return [[-x,-z+c],[-x+c,-z],[x-c,-z],[x,-z+c],[x,z-c],[x-c,z],[-x+c,z],[-x,z-c]];}
    function angularBlock(name:string,width:number,depth:number,bottomY:number,height:number,z:number,material:T.Material){
      const points=octagon(width,depth),shape=new T.Shape();points.forEach(([x,zz],i)=>i?shape.lineTo(x,-zz):shape.moveTo(x,-zz));shape.closePath();const geometry=ownGeometry(new T.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false,steps:1}));geometry.rotateX(-Math.PI/2);const mesh=new T.Mesh(geometry,material);mesh.name=name;mesh.position.set(0,bottomY,z);mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);return mesh;
    }
    angularBlock('accommodation-block',B*a.lowerHouseWidthOverBeam,L*a.lowerHouseLengthOverLength,F,a.lowerHouseHeightM,L*a.lowerHouseCenterZOverLength,white);
    angularBlock('bridge-wheelhouse',bridgeWidth,L*a.bridgeLengthOverLength,a.bridgeBottomLocalYM,a.bridgeTopLocalYM-a.bridgeBottomLocalYM,bridgeZ,white);
    angularBlock('bridge-roof',B*.50,L*.24,a.bridgeTopLocalYM,a.bridgeRoofTopLocalYM-a.bridgeTopLocalYM,bridgeZ,white);
    const corners=octagon(bridgeWidth,L*a.bridgeLengthOverLength);
    for(let edge=0;edge<corners.length;edge++){
      const start=corners[edge],end=corners[(edge+1)%corners.length],p:number[]=[],uv=[0,0,1,0,0,1,1,1];
      for(const [x,z,y,factor] of [[start[0],start[1],a.bridgeBottomLocalYM+.25,1.012],[end[0],end[1],a.bridgeBottomLocalYM+.25,1.012],[start[0],start[1],a.bridgeTopLocalYM-.30,1.06],[end[0],end[1],a.bridgeTopLocalYM-.30,1.06]])p.push(x*factor,y,z*factor);
      const geometry=ownGeometry(new T.BufferGeometry());geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex([0,2,1,1,2,3]);geometry.computeVertexNormals();const glazing=new T.Mesh(geometry,glass);glazing.name='bridge-glazing';glazing.position.z=bridgeZ;root.add(glazing);
      beam(new T.Vector3(start[0]*1.014,a.bridgeBottomLocalYM+.25,bridgeZ+start[1]*1.014),new T.Vector3(start[0]*1.062,a.bridgeTopLocalYM-.24,bridgeZ+start[1]*1.062),.045,white);
    }
    for(const side of [-1,1]){
      for(const z of [-L*.045,L*.055,L*.14])box('accommodation-side-window',side*(B*a.lowerHouseWidthOverBeam/2+.015),F+2.1,z,.035,.65,.55,glass,detail);
      const x=side*B*a.exhaustHalfSpacingOverBeam,exhaust=new T.Group();exhaust.name=side<0?'exhaust-stack-port':'exhaust-stack-starboard';root.add(exhaust);
      const curve=new T.CatmullRomCurve3([new T.Vector3(x,F+.9,-L*.08),new T.Vector3(x,4.8,-L*.035),new T.Vector3(x,6.8,L*.01),new T.Vector3(x,7.18,L*.01)],false,'centripetal');const pipe=new T.Mesh(ownGeometry(new T.TubeGeometry(curve,16,.25,8,false)),steel);pipe.name='exhaust-pipe';pipe.castShadow=true;exhaust.add(pipe);cylinder('exhaust-cap',x,7.28,L*.01,.29,.24,black,exhaust);
      exhaust.updateWorldMatrix(true,true);
      const exhaustBounds=new T.Box3().setFromObject(exhaust,true).applyMatrix4(new T.Matrix4().copy(root.matrixWorld).invert());
      exhaust.position.z+=L*a.exhaustZOverLength-exhaustBounds.getCenter(new T.Vector3()).z;
      exhaust.userData.positionMeaning='Whole pipe-and-cap root-local bbox center z=-.035*LOA; generated geometry centering, not a Group-origin or measured manufacturer datum.';
      box('bridge-walkway',side*B*.285,4.43,bridgeZ,B*.12,.18,L*.34,white,detail);
      for(let step=0;step<8;step++)box('accommodation-stair',side*B*.29,F+.18+step*.42,-L*.08+step*.35,.82,.15,.44,steel,detail);
    }
    const mast=new T.Group();mast.name='signal-mast';root.add(mast);const mastZ=bridgeZ-L*.045;
    cylinder('mast-pole',0,9.12,mastZ,.09,3.94,white,mast);cylinder('mast-top-light',0,11.145,mastZ,.105,.11,cream,mast);
    for(const y of [8.65,9.85,10.55])box('radar-antenna',0,y,mastZ,2.2,.10,.20,steel,detail);
    for(const side of [-1,1]){beam(new T.Vector3(side*1.0,7.20,mastZ+.20),new T.Vector3(0,9.55,mastZ),.045,white);sphere('communication-radome',side*.95,7.80,bridgeZ,.25,.30,.25,white,detail);}
  }else if(spartacus){
    const houseDepth=H*SPARTACUS_REFERENCE.authoredAssumptions.accommodationDepthOverHullLength,foreZ=bridgeZ+houseDepth/2;
    box('accommodation-block',0,F+baseH/2,bridgeZ,B*.62,baseH,houseDepth,white);
    taperedBlock('bridge-shoulders',0,bridgeY+.65,bridgeZ+houseDepth*.32,B*.62,bridgeWidth,3.4,houseDepth*.36,white);
    box('bridge-wing',0,bridgeY+1.4,foreZ-houseDepth*.10,bridgeWidth,2.8,houseDepth*.31,white);
    box('bridge-roof',0,bridgeY+3.05,foreZ-houseDepth*.10,bridgeWidth*1.025,.38,houseDepth*.35,white);
    box('bridge-front-glazing',0,bridgeY+1.5,foreZ+houseDepth*.057,bridgeWidth*.92,1.6,.15,glass);
    for(const side of [-1,1])box('bridge-side-glazing',side*bridgeWidth*.501,bridgeY+1.5,foreZ-houseDepth*.10,.14,1.6,houseDepth*.29,glass);
    const windows:number[][]=[];for(let y=F+2.5;y<bridgeY-1;y+=3.1){for(let x=-B*.25;x<=B*.25;x+=3.1)windows.push([x,y,foreZ+.04]);for(const side of [-1,1])for(let k=0;k<5;k++)windows.push([side*(B*.31+.04),y,bridgeZ-houseDepth*.37+k*houseDepth*.18]);}
    if(windows.length){const front=windows.filter(([x])=>Math.abs(x)<B*.30),sides=windows.filter(([x])=>Math.abs(x)>=B*.30);for(const [index,list] of [front,sides].entries()){const m=new T.InstancedMesh(boxGeo,glass,list.length);m.name=index===0?'spartacus-accommodation-front-windows':'spartacus-accommodation-side-windows';list.forEach(([x,y,z],i)=>m.setMatrixAt(i,new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion(),new T.Vector3(index===0?.80:.13,1.0,index===0?.13:.85))));detail.add(m);}}
    const mastZ=foreZ-houseDepth*.10;
    cylinder('signal-mast',0,bridgeY+7.5,mastZ,.16,8.8,white,root);box('radar-antenna',0,bridgeY+9.0,mastZ,5.4,.18,.4,steel,detail);
    for(const side of [-1,1]){sphere('communication-radome',side*B*.26,bridgeY+4.6,mastZ,.75,.85,.75,white,detail);for(const y of [F+6.1,F+12.3])box('accommodation-balcony',side*B*.325,y,bridgeZ,1.1,.17,houseDepth*.87,white,detail);}
    box('exhaust-stack',0,F+B*.46,-H*.32,B*.26,B*.20,H*.06,paint);
    box('exhaust-cap',0,F+B*.57,-H*.32,B*.27,.55,H*.062,black);
    for(const x of [-B*.07,B*.07])cylinder('exhaust-pipe',x,F+B*.60,-H*.32,.45,2.3,black,root);
  }else{
  box('accommodation-block',0,F+baseH/2,bridgeZ,bridgeWidth*.71,baseH,L*.067,white);
  box('bridge-wing',0,bridgeY+1.5,bridgeZ,bridgeWidth,3,L*.058,white);
  box('bridge-front-glazing',0,bridgeY+1.6,bridgeZ+L*.030,bridgeWidth*.90,1.55,.18,glass);
  box('bridge-roof',0,bridgeY+3.3,bridgeZ,bridgeWidth*1.04,.45,L*.07,white);
  for(let side of [-1,1])box('bridge-side-glazing',side*bridgeWidth*.502,bridgeY+1.6,bridgeZ,.15,1.5,L*.048,glass);
  // Cabin windows are one instance buffer, avoiding hundreds of draw calls.
  const windows:number[][]=[];for(let y=F+2;y<bridgeY-1;y+=3.3)for(let x=-bridgeWidth*.27;x<=bridgeWidth*.27;x+=2.7){windows.push([x,y,bridgeZ+L*.034]);windows.push([x,y,bridgeZ-L*.034]);}
  if(windows.length){const m=new T.InstancedMesh(boxGeo,glass,windows.length);windows.forEach(([x,y,z],i)=>m.setMatrixAt(i,new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion(),new T.Vector3(.9,1.1,.15))));detail.add(m);}
  cylinder('signal-mast',0,bridgeY+7,bridgeZ,Math.max(.18,B*.005),8,white);
  box('radar-platform',0,bridgeY+7,bridgeZ,B*.15,.3,1,white,detail);box('radar-antenna',0,bridgeY+8,bridgeZ,B*.13,.4,.5,steel,detail);
  const stackZ=container?-L*.34:Math.max(-L*.38,bridgeZ-L*.105);
  box('exhaust-stack',0,F+B*.24,stackZ,B*.16,B*.48,L*.035,container?orange:paint);box('exhaust-cap',0,F+B*.49,stackZ,B*.17,.7,L*.038,black);
  }
  if(!spartacus&&!asd&&!seat&&!aurora){
  for(let side of [-1,1]){sphere('rescue-boat',side*bridgeWidth*.48,F+3,bridgeZ-L*.03,B*.032,1.4,L*.023,orange);for(let z of [-L*.40,L*.37]){cylinder('mooring-bollard',side*B*.25,F+.9,z,.45,1.8,steel);box('fairlead',side*B*.38,F+.6,z,1.2,1.2,2,steel,detail);}}
  // Handrails use a shared low-resolution cylinder geometry and are LOD hidden.
  for(let side of [-1,1]){
    for(let i=0;i<profile.length-1;i++){const [z,w]=profile[i],[z2,w2]=profile[i+1];beam(new T.Vector3(side*B*.495*w,F+1.3,z*L),new T.Vector3(side*B*.495*w2,F+1.3,z2*L),.055,white);}
    for(let i=0;i<38;i++){const z=-.47+i*.024;const w=stationWidth(z,profile);cylinder('rail-stanchion',side*B*.495*w,F+.65,z*L,.055,1.3,white);}
  }
  }
  if(berlin){
    // Primary named meshes remain addressable for independent inspection.
    // Only repeated small detail meshes are batched; moving rudder/screw stay separate.
    root.updateMatrixWorld(true);const anchorBounds=new T.Box3();
    root.traverse(object=>{if(['anchor-shank','anchor-crown','anchor-fluke'].includes(object.name))anchorBounds.expandByObject(object);});
    const anchorSize=anchorBounds.getSize(new T.Vector3());
    const batches=new Map<string,T.Mesh[]>();detail.updateMatrixWorld(true);
    const toDetail=new T.Matrix4().copy(detail.matrixWorld).invert();
    detail.traverse(object=>{if(object instanceof T.Mesh&&!(object instanceof T.InstancedMesh)&&!Array.isArray(object.material)){const key=object.geometry.uuid+object.material.uuid;const list=batches.get(key)||[];list.push(object);batches.set(key,list);}});
    for(const meshes of batches.values())if(meshes.length>1){
      const batch=new T.InstancedMesh(meshes[0].geometry,meshes[0].material,meshes.length);batch.name='detail-batch-'+meshes[0].name;batch.castShadow=true;batch.receiveShadow=true;
      meshes.forEach((mesh,index)=>{batch.setMatrixAt(index,new T.Matrix4().multiplyMatrices(toDetail,mesh.matrixWorld));mesh.removeFromParent();});batch.computeBoundingSphere();detail.add(batch);
    }
    hull.geometry.computeBoundingBox();underwater.geometry.computeBoundingBox();
    const hullSize=hull.geometry.boundingBox!.getSize(new T.Vector3());
    const propellerBlades=propeller.children.filter(child=>child.name==='propeller-blade') as T.Mesh[];
    let bladeRadius=0;for(const blade of propellerBlades){const p=blade.geometry.attributes.position;for(let i=0;i<p.count;i++)bladeRadius=Math.max(bladeRadius,Math.hypot(p.getX(i),p.getY(i)));}
    const rudderBlade=rudder.getObjectByName('rudder-blade') as T.Mesh;rudderBlade.geometry.computeBoundingBox();
    const rudderSize=rudderBlade.geometry.boundingBox!.getSize(new T.Vector3()).multiply(rudderBlade.scale);
    root.userData.referenceModel={
      ...BERLIN_REFERENCE,
      actual:{
        hullLengthM:hullSize.z,hullBeamM:hullSize.x,
        keelY:underwater.geometry.boundingBox!.min.y+root.position.y,
        mainDeckAboveKeelM:deckMesh.position.y-underwater.geometry.boundingBox!.min.y,
        scenarioDraftM:draft,mainDeckY:deckMesh.position.y+root.position.y,
        bridgeCenterZOverLength:root.getObjectByName('accommodation-block')!.position.z/L,
        funnelCenterZOverLength:root.getObjectByName('exhaust-stack')!.position.z/L,
        propellerDiameterM:bladeRadius*2,propellerBlades:propellerBlades.length,
        rudderAreaM2:rudderSize.y*rudderSize.z,anchorLengthM:anchorSize.y,anchorWidthM:anchorSize.z,
        cargo:{...cargoMetrics,heightM:2.896,loadingState:'illustrative',countIsNotTEU:true},
      },
      derivation:'actual dimensions are read from generated geometry/mesh transforms, in metres; photographic placement remains an estimate',
    };
  }
  if(mayeda){
    // Instance only the static, small detail meshes; primary named silhouettes
    // and independently moving screws/rudders retain inspectable geometry.
    root.updateMatrixWorld(true);const batches=new Map<string,T.Mesh[]>(),toDetail=new T.Matrix4().copy(detail.matrixWorld).invert();
    detail.traverse(object=>{if(object instanceof T.Mesh&&!(object instanceof T.InstancedMesh)&&!Array.isArray(object.material)){const key=object.geometry.uuid+object.material.uuid,list=batches.get(key)||[];list.push(object);batches.set(key,list);}});
    for(const meshes of batches.values())if(meshes.length>1){
      const batch=new T.InstancedMesh(meshes[0].geometry,meshes[0].material,meshes.length);batch.name='detail-batch-'+meshes[0].name;batch.castShadow=true;batch.receiveShadow=true;
      meshes.forEach((mesh,index)=>{batch.setMatrixAt(index,new T.Matrix4().multiplyMatrices(toDetail,mesh.matrixWorld));mesh.removeFromParent();});batch.computeBoundingSphere();detail.add(batch);
    }
    root.updateMatrixWorld(true);
    const named=(name:string)=>root.getObjectByName(name)!;
    const bounds=(object:T.Object3D)=>new T.Box3().setFromObject(object,true);
    const hullBounds=bounds(hull),underBounds=bounds(underwater),hullSize=hullBounds.getSize(new T.Vector3());
    const deckY=deckMesh.getWorldPosition(new T.Vector3()).y,trunk=bounds(named('membrane-cargo-trunk')),accommodation=bounds(named('accommodation-block'));
    const covers=root.children.filter(object=>object.name==='Mayeda-access-cover');
    const actualScrews=propellers!.map(screw=>{
      const blades=screw.children.filter(child=>child.name==='propeller-blade') as T.Mesh[];let radius=0;
      for(const blade of blades){blade.updateMatrix();const p=blade.geometry.attributes.position,point=new T.Vector3();for(let i=0;i<p.count;i++){point.fromBufferAttribute(p,i).applyMatrix4(blade.matrix);radius=Math.max(radius,Math.hypot(point.x,point.y));}}
      return {side:screw.userData.side,axisLocalM:screw.position.toArray(),bladeCount:blades.length,diameterM:radius*2};
    });
    const actualRudders=rudders!.map(steering=>{
      const blade=steering.getObjectByName('rudder-blade') as T.Mesh;blade.geometry.computeBoundingBox();const size=blade.geometry.boundingBox!.getSize(new T.Vector3()).multiply(blade.scale);
      return {side:steering.userData.side,axisLocalM:steering.position.toArray(),areaM2:size.y*size.z};
    });
    root.userData.referenceModel={...AL_MAYEDA_REFERENCE,
      actual:{
        hullLengthM:hullSize.z,hullBeamM:hullSize.x,keelY:underBounds.min.y,scenarioDraftM:draft,
        mainDeckAboveKeelM:deckY-underBounds.min.y,mainDeckY:deckY,
        cargoTrunk:{aftZOverLength:trunk.min.z/L,foreZOverLength:trunk.max.z/L,roofAboveMainDeckM:trunk.max.y-deckY,topY:trunk.max.y,widthM:trunk.max.x-trunk.min.x},
        bridgeCenterZOverLength:accommodation.getCenter(new T.Vector3()).z/L,accommodationForefaceZOverLength:accommodation.max.z/L,
        bridgeWingCenterZOverLength:named('bridge-wing').position.z/L,bridgeRoofAboveMainDeckM:bounds(named('bridge-roof')).max.y-deckY,
        funnelCenterZOverLength:named('exhaust-stack').position.z/L,manifoldCenterZOverLength:named('cargo-manifold').position.z/L,
        rearCargoMachineryCenterZOverLength:named('rear-cargo-machinery-house').position.z/L,openBowDeckAftZOverLength:bounds(named('open-bow-working-deck')).min.z/L,
        accessCovers:{count:covers.length,centersZOverLength:covers.map(cover=>cover.position.z/L),maxHeightAboveCargoDeckM:Math.max(...covers.map(cover=>bounds(cover).max.y-trunk.max.y)),countIsNotTankCount:true},
        propellers:actualScrews,rudders:actualRudders,largeLNGDomeCount:root.children.filter(object=>object.name==='LNG-containment-dome').length,
      },
      derivation:'Read from generated geometry bounds and mesh transforms before scene motion, in metres. Authored appendages, heights and compact access-cover count are not actual ship particulars. Photographic placement is an uncalibrated interpretation.',
    };
  }
  if(spartacus){
    // Only repeated small fittings disappear with detail LOD. The hull, open
    // bow, ladder/cutter, main gantries, folded booms and raised poles remain.
    root.updateMatrixWorld(true);
    const toDetail=new T.Matrix4().copy(detail.matrixWorld).invert(),batches=new Map<string,T.Mesh[]>();
    detail.traverse(object=>{
      if(object instanceof T.Mesh&&!(object instanceof T.InstancedMesh)&&!Array.isArray(object.material)){
        const key=[object.geometry.uuid,object.material.uuid,object.castShadow,object.receiveShadow].join('/'),list=batches.get(key)||[];list.push(object);batches.set(key,list);
      }
    });
    for(const meshes of batches.values())if(meshes.length>1){
      const first=meshes[0],batch=new T.InstancedMesh(first.geometry,first.material,meshes.length);batch.name='detail-batch-'+first.name;batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;
      meshes.forEach((mesh,index)=>{batch.setMatrixAt(index,new T.Matrix4().multiplyMatrices(toDetail,mesh.matrixWorld));mesh.removeFromParent();});batch.computeBoundingSphere();detail.add(batch);
    }
    root.updateMatrixWorld(true);
    const rootInverse=new T.Matrix4().copy(root.matrixWorld).invert();
    const named=(name:string)=>root.getObjectByName(name)!;
    const allNamed=(name:string)=>{const objects:T.Object3D[]=[];root.traverse(object=>{if(object.name===name)objects.push(object);});return objects;};
    const bounds=(object:T.Object3D)=>new T.Box3().setFromObject(object,true),localBounds=(object:T.Object3D)=>bounds(object).applyMatrix4(rootInverse);
    const boxRecord=(box:T.Box3)=>({minM:box.min.toArray(),maxM:box.max.toArray(),sizeM:box.getSize(new T.Vector3()).toArray()});
    const hullBounds=bounds(hull),underBounds=bounds(underwater),deckBounds=bounds(deckMesh),hullLocal=localBounds(hull),hullSize=hullLocal.getSize(new T.Vector3()),envelopeLocal=localBounds(root),accommodation=localBounds(named('accommodation-block')),ladder=localBounds(named('cutter-ladder'));
    const actualScrews=propellers!.map(screw=>{
      const blades=screw.children.filter(child=>child.name==='propeller-blade') as T.Mesh[];let radius=0;
      for(const blade of blades){blade.updateMatrix();const positions=blade.geometry.attributes.position,point=new T.Vector3();for(let i=0;i<positions.count;i++){point.fromBufferAttribute(positions,i).applyMatrix4(blade.matrix);radius=Math.max(radius,Math.hypot(point.x,point.y));}}
      return {side:screw.userData.side,axisLocalM:screw.position.toArray(),bladeCount:blades.length,diameterM:radius*2};
    });
    const spuds=allNamed('raised-spud').map(spud=>{
      const pole=spud.getObjectByName('spud-pole')!,poleBounds=localBounds(pole);
      return {side:spud.userData.side,axisLocalM:spud.position.toArray(),lengthM:poleBounds.max.y-poleBounds.min.y,bottomLocalYM:poleBounds.min.y,topLocalYM:poleBounds.max.y,boundsLocal:boxRecord(poleBounds)};
    });
    const notchVertices:number[][]=[],positions=hull.geometry.attributes.position;
    for(let i=0;i<positions.count;i++){const x=positions.getX(i),z=positions.getZ(i);if(z>H*.25&&Math.abs(x)<B*.205)notchVertices.push([x,positions.getY(i),z]);}
    const slotHalfWidth=Math.min(...notchVertices.map(([x])=>Math.abs(x))),slotAftZ=Math.min(...notchVertices.map(([, ,z])=>z));
    const gearNames=['cutter-ladder','bow-ladder-gantry','aft-machinery-gantry','folded-anchor-boom','raised-spud','static-tunnel-thruster'];
    root.userData.referenceModel={...SPARTACUS_REFERENCE,
      actual:{
        hullLengthM:hullSize.z,hullBeamM:hullSize.x,keelY:underBounds.min.y,scenarioDraftM:draft,
        hullTopY:hullBounds.max.y,mouldedDeckY:deckBounds.max.y,mainDeckY:deckBounds.max.y,
        mouldedDepthM:deckBounds.max.y-underBounds.min.y,mainDeckAboveKeelM:deckBounds.max.y-underBounds.min.y,
        deckSurfaceOffsetAboveHullM:deckBounds.max.y-hullBounds.max.y,platingThicknessM:null,
        overallEnvelope:{lengthM:envelopeLocal.max.z-envelopeLocal.min.z,beamM:envelopeLocal.max.x-envelopeLocal.min.x,centerZM:(envelopeLocal.min.z+envelopeLocal.max.z)/2,boundsLocal:boxRecord(envelopeLocal),classification:'authored normalized raised-equipment envelope; actual LOA inclusion boundary is unresolved'},
        bowSlot:{boundaryHalfWidthM:slotHalfWidth,boundaryAftZOverHullLength:slotAftZ/hullSize.z,geometryBoundaryVerticesLocalM:notchVertices},
        accommodationCenterZOverHullLength:accommodation.getCenter(new T.Vector3()).z/hullSize.z,
        accommodationForefaceZOverHullLength:accommodation.max.z/hullSize.z,
        bridgeWingCenterZOverHullLength:named('bridge-wing').position.z/hullSize.z,
        bridgeRoofAboveMainDeckM:bounds(named('bridge-roof')).max.y-deckBounds.max.y,
        bowGantryZOverHullLength:named('bow-ladder-gantry').position.z/hullSize.z,
        aftGantryZOverHullLength:named('aft-machinery-gantry').position.z/hullSize.z,
        ladder:{boundsLocal:boxRecord(ladder),foreZOverHullLength:ladder.max.z/hullSize.z,cutterArmCount:allNamed('cutter-curved-arm').length,pose:'static raised authored equipment'},
        spuds,propellers:actualScrews,
        nozzles:allNamed('propulsion-nozzle').map(nozzle=>({axisLocalM:nozzle.position.toArray(),boundsLocal:boxRecord(localBounds(nozzle))})),
        tunnelThrusters:allNamed('static-tunnel-thruster').map(tunnel=>({axisLocalM:tunnel.position.toArray(),boundsLocal:boxRecord(localBounds(tunnel)),motion:'static, no DP or thrust calculation'})),
        visibleRudderCount:rudders!.length,rudderArrangementStatus:'unconfirmed; empty visible array does not assert absence on the actual ship',
        staticGear:gearNames.flatMap(name=>allNamed(name).map(object=>({name,positionLocalM:object.position.toArray(),quaternion:object.quaternion.toArray(),scale:object.scale.toArray()}))),
        misleadingHopperCount:allNamed('open-hopper').length,bulbousBowCount:allNamed('bulbous-bow').length,
      },
      derivation:'Read from generated geometry bounds, indexed boundary vertices and local/world transforms before scene motion. The moulded reference plane excludes unmodelled plating. Generated sizes and normalized placement are not actual ship measurements, a GA, hydrostatics, or operational approval.',
    };
  }
  if(seat){
    // Preserve semantic names while batching repeated static details. Hull,
    // catwalk, pipes, cranes, bridge and moving appendages remain addressable.
    root.updateMatrixWorld(true);const toDetail=new T.Matrix4().copy(detail.matrixWorld).invert(),batches=new Map<string,T.Mesh[]>();
    detail.traverse(object=>{if(object instanceof T.Mesh&&!(object instanceof T.InstancedMesh)&&!Array.isArray(object.material)){const key=[object.name,object.geometry.uuid,object.material.uuid,object.castShadow,object.receiveShadow].join('/'),list=batches.get(key)||[];list.push(object);batches.set(key,list);}});
    for(const meshes of batches.values())if(meshes.length>1){const first=meshes[0],batch=new T.InstancedMesh(first.geometry,first.material,meshes.length);batch.name=first.name;batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;meshes.forEach((mesh,index)=>{batch.setMatrixAt(index,new T.Matrix4().multiplyMatrices(toDetail,mesh.matrixWorld));mesh.removeFromParent();});batch.computeBoundingSphere();detail.add(batch);}
    hull.geometry.computeBoundingBox();underwater.geometry.computeBoundingBox();const size=hull.geometry.boundingBox!.getSize(new T.Vector3());
    root.userData.referenceModel={...SEATRIUMPH_REFERENCE,actual:{hullLengthM:size.z,hullBeamM:size.x,keelY:underwater.geometry.boundingBox!.min.y+root.position.y,scenarioDraftM:draft,mainDeckY:F+root.position.y,mainDeckAboveKeelM:F+D,bridgeCenterZOverLength:bridgeZ/L,bridgeRoofAboveDeckM:22,propellerCount:1},derivation:'Generated hull bounds and transforms; authored draft/depth, pipe/equipment/house proportions are display assumptions, not surveyed ship dimensions or physics calibration.'};
  }
  if(aurora){
    // Small repeated rails, window bars and louvres share instance buffers.
    // The named body, decks, bridge, PV/vent fields, ramp and text stay at root.
    root.updateMatrixWorld(true);const toDetail=new T.Matrix4().copy(detail.matrixWorld).invert(),batches=new Map<string,T.Mesh[]>();
    detail.traverse(object=>{if(object instanceof T.Mesh&&!(object instanceof T.InstancedMesh)&&!Array.isArray(object.material)){const key=[object.name,object.geometry.uuid,object.material.uuid,object.castShadow,object.receiveShadow].join('/'),list=batches.get(key)||[];list.push(object);batches.set(key,list);}});
    for(const meshes of batches.values())if(meshes.length>1){
      const first=meshes[0],batch=ownInstance(new T.InstancedMesh(first.geometry,first.material,meshes.length));batch.name=first.name;batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;
      meshes.forEach((mesh,index)=>{batch.setMatrixAt(index,new T.Matrix4().multiplyMatrices(toDetail,mesh.matrixWorld));mesh.removeFromParent();});batch.computeBoundingSphere();detail.add(batch);
    }
    root.updateMatrixWorld(true);
    const rootInverse=new T.Matrix4().copy(root.matrixWorld).invert(),bounds=(object:T.Object3D)=>new T.Box3().setFromObject(object,true),localBounds=(object:T.Object3D)=>bounds(object).applyMatrix4(rootInverse),named=(name:string)=>root.getObjectByName(name)!;
    const record=(box:T.Box3)=>({minM:box.min.toArray(),maxM:box.max.toArray(),sizeM:box.getSize(new T.Vector3()).toArray()}),lowerHull=localBounds(hull),underwaterBounds=bounds(underwater),overall=localBounds(root),weather=bounds(named('vehicle-weather-deck')),fore=bounds(named('fore-working-deck')),casing=localBounds(named('vehicle-car-casing'));
    const solar=named('solar-panel-array') as T.InstancedMesh,vents=named('roof-vent-trunks') as T.InstancedMesh;
    root.userData.referenceModel={...AURORA_REFERENCE,actual:{
      hullLengthM:lowerHull.max.z-lowerHull.min.z,hullBeamM:lowerHull.max.x-lowerHull.min.x,keelY:underwaterBounds.min.y,scenarioDraftM:draft,
      mainDeckY:F+root.position.y,mainDeckAboveKeelM:F+D,lowerHullBoundsLocal:record(lowerHull),lowerReferenceDeckMeaning:'Authored interpretation of supplier depth14.53m; source vertical datum is unspecified.',
      overallEnvelope:{lengthM:overall.max.z-overall.min.z,beamM:overall.max.x-overall.min.x,boundsLocal:record(overall),meaning:'Published LOA/breadth anchor the authored envelope; lower hull is intentionally shorter at the flared upper bow.'},
      cargoCasingBoundsLocal:record(casing),weatherDeckY:weather.max.y,weatherDeckAboveKeelM:weather.max.y-underwaterBounds.min.y,forwardRecessDeckY:fore.max.y,forwardRecessDepthM:weather.max.y-fore.max.y,
      bridgeCenterZOverLength:named('bridge-wing').position.z/L,bridgeWingWidthM:localBounds(named('bridge-wing')).getSize(new T.Vector3()).x,bridgeRoofY:bounds(named('bridge-roof')).max.y,bridgeRoofAboveWeatherDeckM:bounds(named('bridge-roof')).max.y-weather.max.y,
      funnelCenterZOverLength:named('exhaust-stack').position.z/L,solar:{renderedTileCount:solar.count,authoredFaceAreaM2:AURORA_REFERENCE.authoredAssumptions.solar.faceAreaM2,actualPanelCountKnown:false},roofVentCount:vents.count,
      closedQuarterRampBoundsLocal:record(localBounds(named('closed-loading-ramp'))),quarterRampPose:AURORA_REFERENCE.authoredAssumptions.quarterRamp.pose,
      propellerCount:1,appendageStatus:'Preserved generic illustrative screw and rudder; no published individual diameter or dynamics calibration.',exposedFuelTankCount:0,
    },derivation:'Generated vertex/mesh bounds and transforms before scene motion. Published length/breadth are distinct from authored hull/deck heights, camera estimates, PV/vent layout and closed ramp. This visual model is not a GA, hydrostatic validation, ramp approval or calibrated physics.'};
  }
  if(asd){
    root.updateMatrixWorld(true);
    const toDetail=new T.Matrix4().copy(detail.matrixWorld).invert(),batches=new Map<string,T.Mesh[]>();
    detail.traverse(object=>{if(object instanceof T.Mesh&&!(object instanceof T.InstancedMesh)&&!Array.isArray(object.material)){const key=[object.geometry.uuid,object.material.uuid,object.castShadow,object.receiveShadow].join('/'),list=batches.get(key)||[];list.push(object);batches.set(key,list);}});
    for(const meshes of batches.values())if(meshes.length>1){const first=meshes[0],batch=new T.InstancedMesh(first.geometry,first.material,meshes.length);batch.name='detail-batch-'+first.name;batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;meshes.forEach((mesh,i)=>{batch.setMatrixAt(i,new T.Matrix4().multiplyMatrices(toDetail,mesh.matrixWorld));mesh.removeFromParent();});batch.computeBoundingSphere();detail.add(batch);}
    root.updateMatrixWorld(true);
    const rootInverse=new T.Matrix4().copy(root.matrixWorld).invert(),bounds=(object:T.Object3D)=>new T.Box3().setFromObject(object,true),localBounds=(object:T.Object3D)=>bounds(object).applyMatrix4(rootInverse),named=(name:string)=>root.getObjectByName(name)!;
    const allNamed=(name:string)=>{const objects:T.Object3D[]=[];root.traverse(object=>{if(object.name===name)objects.push(object);});return objects;};
    const record=(box:T.Box3)=>({minM:box.min.toArray(),maxM:box.max.toArray(),sizeM:box.getSize(new T.Vector3()).toArray()});
    const hullBounds=localBounds(hull),underBounds=bounds(underwater),aftBounds=bounds(deckMesh),overall=localBounds(root),foreBounds=bounds(named('raised-forecastle-deck'));
    const units=azimuthUnits!.map(unit=>{
      const rotor=propellers!.find(p=>p.parent===unit)!,unitInverse=new T.Matrix4().copy(unit.matrixWorld).invert(),rotorInverse=new T.Matrix4().copy(rotor.matrixWorld).invert(),blades=rotor.children.filter(p=>p.name==='propeller-blade') as T.Mesh[];let radius=0;
      for(const blade of blades){const matrix=new T.Matrix4().multiplyMatrices(rotorInverse,blade.matrixWorld),p=blade.geometry.attributes.position,point=new T.Vector3();for(let i=0;i<p.count;i++){point.fromBufferAttribute(p,i).applyMatrix4(matrix);radius=Math.max(radius,Math.hypot(point.x,point.y));}}
      const nozzle=unit.getObjectByName('azimuth-nozzle') as T.Mesh,geometry=nozzle.geometry.attributes.position;let inner=Infinity,outer=0;for(let i=0;i<geometry.count;i++){const rr=Math.hypot(geometry.getX(i),geometry.getY(i));inner=Math.min(inner,rr);outer=Math.max(outer,rr);}
      const leg=unit.getObjectByName('azimuth-drive-leg')!,gearbox=unit.getObjectByName('azimuth-gearbox-pod')!,centerInUnit=(object:T.Object3D)=>object.getWorldPosition(new T.Vector3()).applyMatrix4(unitInverse).toArray();
      return {name:unit.name,side:unit.userData.side,axisLocalM:unit.position.toArray(),rotorCenterInUnitM:centerInUnit(rotor),nozzleCenterInUnitM:centerInUnit(nozzle),driveLegCenterInUnitM:centerInUnit(leg),gearboxCenterInUnitM:centerInUnit(gearbox),bladeCount:blades.length,sweptPropellerDiameterM:radius*2,nozzleInnerRadiusM:inner,nozzleOuterRadiusM:outer,nozzleBoundsLocal:record(localBounds(nozzle)),localYawRad:unit.rotation.y};
    });
    root.userData.referenceModel={...ASD2813_REFERENCE,
      actual:{
        hullLengthM:hullBounds.max.z-hullBounds.min.z,hullBeamM:hullBounds.max.x-hullBounds.min.x,
        scenarioDraftM:draft,referenceTotalDraftM:ASD2813_REFERENCE.authoredAssumptions.referenceTotalDraftM,rootY:root.position.y,
        hullKeelY:underBounds.min.y,aftDeckY:aftBounds.max.y,mainDeckY:aftBounds.max.y,
        hullKeelToAftDeckM:aftBounds.max.y-underBounds.min.y,
        appendageMinimumY:Math.min(...units.map(unit=>unit.nozzleBoundsLocal.minM[1]+root.position.y)),
        raisedForecastleDeckY:foreBounds.max.y,
        overallEnvelope:{lengthM:overall.max.z-overall.min.z,beamM:overall.max.x-overall.min.x,boundsLocal:record(overall),meaning:'Generated authored envelope, not a measured manufacturer overall boundary'},
        azimuthUnits:units,propellerCount:propellers!.length,visibleRudderCount:rudders!.length,
        steeringMeaning:'Common display yaw only; two independent 360-degree thrust controls and calibrated tug forces are not implemented',
        accommodationBoundsLocal:record(localBounds(named('accommodation-block'))),bridgeBoundsLocal:record(localBounds(named('bridge-wheelhouse'))),bridgeRoofY:bounds(named('bridge-roof')).max.y,
        exhaustStacks:[...allNamed('exhaust-stack-port'),...allNamed('exhaust-stack-starboard')].map(exhaust=>{const box=localBounds(exhaust);return {name:exhaust.name,boundsLocal:record(box),bboxCenterZOverLength:box.getCenter(new T.Vector3()).z/L};}),
        equipment:{forecastle:allNamed('raised-forecastle').length,exhaustStacks:allNamed('exhaust-stack-port').length+allNamed('exhaust-stack-starboard').length,forwardWinches:allNamed('forward-double-drum-winch').length,winchDrums:allNamed('winch-drum').length,mainDFenders:allNamed('main-D-fender').length,bowCylinderFenders:allNamed('bow-cylinder-fender').length,bowWBlockFenders:allNamed('bow-W-block-fender').length,sternCornerFenders:allNamed('stern-corner-fender').length,fixedSkegs:allNamed('fixed-skeg').length},
        obsoleteBulbCount:allNamed('bulbous-bow').length,conventionalRudderBladeCount:allNamed('rudder-blade').length,
      },
      derivation:'Generated vertex/mesh bounds and local/world transforms before animation. Propeller diameter is twice the maximum blade radius about its spin axis, not the five-blade static AABB. Hull draft, total appendage draft, depth-at-sides reference and the aft/raised deck planes remain separate. Authored geometry is not an as-built survey or hydrostatic validation.',
    };
  }
  return {root,detail,propeller,rudder,...(mayeda||spartacus||asd?{propellers:propellers!,rudders:rudders!}:{}),...(asd?{azimuthUnits:azimuthUnits!}:{}),bridgeHeight:aurora?AURORA_REFERENCE.authoredAssumptions.bridgeRoofLocalYM:seat?F+22:berlin?F+39.9:asd?ASD2813_REFERENCE.authoredAssumptions.bridgeRoofTopLocalYM:mayeda||spartacus?root.getObjectByName('bridge-roof')!.position.y:bridgeY+3,bridgeZ:aurora||seat||mayeda||spartacus?root.getObjectByName('bridge-wing')!.position.z:bridgeZ,nominalDraft:asd?ASD2813_REFERENCE.authoredAssumptions.referenceTotalDraftM:D,freeboard:F,dispose};
  }catch(error){
    // The cache cannot own a model until its constructor returns. Roll back all
    // sources and wrappers here while preserving the original construction error.
    try{dispose();}catch{/* Cleanup continues across resources in dispose(). */}
    throw error;
  }
}
