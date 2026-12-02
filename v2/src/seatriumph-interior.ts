import * as T from 'three';
type Box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,solid?:boolean)=>T.Mesh;
/** Tanker-specific authored arrangement; common accommodation circulation is reused. */
export function buildTankerDeck(box:Box){
 const geometries:T.BufferGeometry[]=[];
 function pipe(x:number,y:number,z:number,r:number,l:number,color:string,axis:'x'|'y'|'z'){
  const mesh=box(x,y,z,r*2,l,r*2,color,false),g=new T.CylinderGeometry(r,r,l,18);geometries.push(g);mesh.geometry=g;if(axis==='z')mesh.rotation.x=Math.PI/2;if(axis==='x')mesh.rotation.z=Math.PI/2;return mesh;
 }
 // Keep the central walking route clear. Visible manifolds have solid equipment guards.
 box(0,.008,8.43,2.25,.016,6.62,'#3d585d',false);
 for(const side of [-1,1]){
  box(side*1.16,.018,8.43,.05,.012,6.62,'#d8be6d',false);
  box(side*3.68,.44,8.5,.04,.075,5.72,'#b5a260',false);
  for(const z of [6.2,8.5,10.8]){
   box(side*3.74,.58,z,.085,.42,.085,'#697d7c',false);
  }
  for(const z of [7,9,10.5])box(side*4.7,1.16,z,.29,.17,.26,'#667b77',false);
  box(side*3.74,.81,8.5,.065,.065,4.67,'#a8b4a8',false);
  for(const offset of [0,.65,1.3])pipe(side*(4+offset),.7,8.4,.17,5.8,'#b4bbb0','z');
  box(side*4.7,.3,8.5,2,.6,5.8,'#7c938f');
  pipe(side*5,.9,9,.22,4,'#9eafab','x');
  for(const z of [7,9,10.5]){pipe(side*4.7,1.1,z,.12,.8,'#a9b4a6','y');const valve=box(side*4.7,1.55,z,.5,.1,.5,'#bd533c',false);const g=new T.TorusGeometry(.28,.045,8,24);geometries.push(g);valve.geometry=g;valve.rotation.x=Math.PI/2;}
  // Keep the new fittings inside the existing guarded equipment envelope.
  const steel='#718882', bolt='#ccd2bb', valveRed='#bd533c';
  for(const z of [7,9,10.5]){
   pipe(side*4.7,1.24,z,.22,.22,steel,'y');
   pipe(side*4.7,1.12,z,.26,.07,bolt,'y');
   pipe(side*4.7,1.48,z,.085,.23,steel,'y');
   box(side*4.7,1.55,z,.48,.045,.045,valveRed,false);
   box(side*4.7,1.55,z,.045,.045,.48,valveRed,false);
   pipe(side*4.7,1.58,z,.09,.05,steel,'y');
  }
  for(const offset of [0,.65,1.3])for(const z of [7.8,9.8]){
   const x=side*(4+offset);
   pipe(x,.7,z,.23,.09,steel,'z');
   for(const dx of [-.15,.15])pipe(x+dx,.83,z,.035,.12,bolt,'z');
  }
  for(const x of [3.95,5.65]){
   pipe(side*x,.9,9,.29,.1,steel,'x');
   pipe(side*x,.9,9,.245,.16,bolt,'x');
  }
  pipe(side*7,1.5,10,.16,3,'#dae1d6','y');pipe(side*7,3,10,.28,.15,'#c5cfc8','y');
 }
 // Tanker deck visible from bridge: low covers, longitudinal lines, no container stacks.
 box(0,-.1,-32,18,.2,30,'#b4b7a4',false);
 for(const x of [-5,-3,3,5]){pipe(x,.45,-32,.18,28,'#abb2a3','z');for(const z of [-22,-28,-34,-40]){pipe(x,.7,z,.55,.18,'#c4c5af','y');pipe(x,1.2,z,.09,.8,'#939f96','y');}}
 // Additional cargo monitoring consoles in the accommodation: illustrative only.
 for(const x of [3.2,4.5]){box(x,.7,-1,1.1,1.4,.7,'#597b79');const panel=box(x,1.65,-1.2,.95,.55,.08,'#173c43',false);
 box(x,1.415,-1,1.12,.03,.72,'#435e61',false);
 box(x,.77,-.64,.87,.5,.025,'#486568',false);
 box(x,.89,-.622,.26,.035,.025,'#aab8ae',false);
 for(const offset of [-.24,0,.24])box(x+offset,1.451,-.76,.085,.04,.085,'#b4b986',false);
 // Frame and controls are visual fittings on the original collision body.
 for(const side of [-1,1]){
  box(x+side*.498,1.65,-1.2,.046,.58,.12,'#567780',false);
  box(x,1.65+side*.277,-1.2,.96,.038,.12,'#567780',false);
 }
 box(x,1.448,-.925,.76,.03,.32,'#233f48',false);
 for(const offset of [-.25,-.125,0,.125,.25]){
  box(x+offset,1.47,-.88,.075,.027,.075,'#879a92',false);
 }
 for(const [index,color] of ['#658e77','#bda264','#637884'].entries()){
  box(x-.28+index*.14,1.02,-.621,.055,.055,.02,color,false);
 }
 const canvas=document.createElement('canvas');
 canvas.width=384;
 canvas.height=192;
 const ctx=canvas.getContext('2d')!;
 ctx.fillStyle='#10272e';
 ctx.fillRect(0,0,384,192);
 ctx.fillStyle='#f3f7df';
 ctx.font='bold 23px monospace';
 ctx.fillText('CARGO OVERVIEW',12,30);
 ctx.fillStyle='#efcf82';
 ctx.font='bold 16px monospace';
 ctx.fillText('DEMO DATA',12,53);
 for(let n=0;n<5;n++){
  const x=15+n*72;
  ctx.strokeStyle='#a7cfc4';
  ctx.strokeRect(x,70,48,93);
  ctx.fillStyle='#6ac4a7';
  ctx.fillRect(x+3,96+n*8,42,64-n*8);
 }
 const texture=new T.CanvasTexture(canvas);
 texture.colorSpace=T.SRGBColorSpace;
 const material=panel.material as T.MeshStandardMaterial;
 material.map=texture;
 material.emissiveMap=texture;
 material.emissive.set('#ffffff');
 material.emissiveIntensity=.52;
 }
 return()=>geometries.forEach(g=>g.dispose());
}
