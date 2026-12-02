import * as T from 'three';
type Box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,solid?:boolean)=>T.Mesh;
/** Exploration-vessel demonstration spaces; no surveyed layout or live scientific data. */
export function buildOkeanosInterior(box:Box){
 const curved:T.BufferGeometry[]=[];
 function tube(x:number,y:number,z:number,r:number,h:number,color:string){const mesh=box(x,y,z,r*2,h,r*2,color,false),g=new T.CylinderGeometry(r,r,h,18);curved.push(g);mesh.geometry=g;return mesh;}
 box(-14,-.12,0,12,.24,12,'#4c6870',false);box(-14,3.6,0,12,.18,12,'#dce4df',false);
 for (const z of [.045, 1.955]) {
  box(-8,1.54,z,.23,3.08,.09,'#859a9e',false);
 }
 box(-8,3.08,1,.23,.09,2,'#859a9e',false);
 box(-8,.014,1,.32,.028,1.82,'#aab8b4',false);
 box(-13.52,.009,.94,10.72,.018,1.5,'#405a66',false);
 for (const z of [.17,1.71]) {
  box(-13.52,.02,z,10.72,.01,.045,'#b6a673',false);
 }
 const signCanvas = document.createElement('canvas');
 signCanvas.width = 512;
 signCanvas.height = 128;
 const signContext = signCanvas.getContext('2d')!;
 signContext.fillStyle = '#173745';
 signContext.fillRect(0, 0, 512, 128);
 signContext.fillStyle = '#e9f0e8';
 signContext.font = 'bold 44px sans-serif';
 signContext.fillText('관측실', 18, 53);
 signContext.font = 'bold 29px sans-serif';
 signContext.fillText('OBSERVATION LAB', 18, 103);
 const sign = box(-7.866,2.09,-.64,1.16,.29,.03,'#ffffff',false);
 sign.rotation.y = Math.PI / 2;
 const signTexture = new T.CanvasTexture(signCanvas);
 signTexture.colorSpace = T.SRGBColorSpace;
 const signMaterial = sign.material as T.MeshStandardMaterial;
 signMaterial.map = signTexture;
 signMaterial.emissive.set('#ffffff');
 signMaterial.emissiveMap = signTexture;
 signMaterial.emissiveIntensity = .32;
 for(const z of [-6,6])box(-14,1.8,z,12,3.6,.18,'#c4d2d2');box(-20,1.8,0,.18,3.6,12,'#c4d2d2');
 // Observation benches and independent demonstration screens.
 for(const x of [-11,-16])for(const z of [-3,3]){
  box(x,.5,z+1.25,1.4,1,.7,'#758d92');box(x,1.02,z+1.25,1.5,.08,.8,'#d9dfd5',false);
  box(x,.45,z,2.6,.9,1.1,'#314c60');box(x,1,z-.5,2.6,1.1,.16,'#314c60');
  const screenZ=z+1.1;
  box(x,1.45,screenZ,1.2,.7,.105,'#223544',false);
  box(x,1.13,screenZ,.27,.2,.16,'#344c58',false);
  box(x+.27,1.083,z+1.44,.32,.048,.22,'#293e49',false);
  tube(x+.27,1.16,z+1.44,.045,.12,'#375260');
  tube(x+.27,1.23,z+1.44,.064,.07,'#29424c');
  for (let key=0;key<4;key++) box(x-.28+key*.074,1.082,z+1.44,.044,.025,.045,'#91b7b4',false);
  const panel=box(x,1.45,screenZ,1.08,.59,.112,'#ffffff',false);
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=256;
  const ctx=canvas.getContext('2d')!;
  const navigation=x===-16;
  ctx.fillStyle='#102d3e';
  ctx.fillRect(0,0,512,256);
  ctx.fillStyle='#cbeee5';
  ctx.font='bold 31px monospace';
  ctx.fillText(navigation?'ROV NAVIGATION':'ROV OBSERVATION',18,41);
  ctx.font='bold 23px monospace';
  ctx.fillStyle='#edca7b';
  ctx.fillText('DEMO DATA',18,75);
  ctx.strokeStyle='#61c5bd';
  if (navigation) {
   for (let radius=22;radius<=82;radius+=20) {
    ctx.beginPath();
    ctx.arc(256,171,radius,0,Math.PI*2);
    ctx.stroke();
   }
   ctx.beginPath();
   ctx.moveTo(209,202);
   ctx.lineTo(250,172);
   ctx.lineTo(272,177);
   ctx.lineTo(309,135);
   ctx.stroke();
  } else {
   for (let row=0;row<3;row++) {
    ctx.beginPath();
    for (let i=0;i<61;i++) {
     const x=16+i*8,y=129+row*33+Math.sin(i*.24+row)*12;
     if (i===0) ctx.moveTo(x,y);
     else ctx.lineTo(x,y);
    }
    ctx.stroke();
   }
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  const material=panel.material as T.MeshStandardMaterial;
  material.map=texture;
  material.emissive.set('#ffffff');
  material.emissiveMap=texture;
  material.emissiveIntensity=.45;
 }
 // Equipment racks, sample trays, and storage: illustrative instruments.
 box(-18.8,1.4,-3,1,2.8,3,'#72858c');for(let n=0;n<5;n++){box(-18.24,.4+n*.45,-3,.08,.35,2.4,'#243e50',false);for(let j=0;j<3;j++)box(-18.18,.4+n*.45,-3.8+j*.7,.04,.07,.07,'#5ecbb3',false);}
 box(-18.7,.65,3,1.1,1.3,3,'#849a9b');for(let n=0;n<5;n++)tube(-18.7,1.5,2+n*.45,.1,.35,'#b8d3cb');
 for (const x of [-11, -16]) for (const z of [-3, 3]) {
  box(x,.92,z+1.66,1.42,.04,.027,'#a9b8b5',false);
  box(x,.72,z+1.614,1.18,.23,.03,'#526b73',false);
  box(x,.75,z+1.635,.32,.032,.024,'#adbcb9',false);
 }
 for (const y of [.4, .85, 1.3, 1.75, 2.2]) {
  for (const z of [-4.19, -1.81]) box(-18.175,y,z,.05,.13,.1,'#8d9da1',false);
 }
 box(-18.7,1.322,3,1.04,.044,2.35,'#576d76',false);
 for (const z of [1.87, 4.13]) {
  box(-18.7,1.378,z,.98,.068,.035,'#abbab8',false);
 }
 for(const x of [-11,-16])box(x,3.45,0,2,.08,.4,'#fff2d0',false);
 // Work deck winch, cable drum and equipment cage leave a central route.
 for(const x of [-6,6]){box(x,.3,9,2.8,.6,2.6,'#647b7b');for(const dx of [-1,1])box(x+dx,1.1,9,.15,1.6,1.3,'#d7b24e');const drum=tube(x,1.3,9,.65,1.8,'#354b54');drum.rotation.z=Math.PI/2;}
 box(-6,1,6.8,2,2,.9,'#bcb6a0');box(6,1.1,6.8,2.4,2.2,.15,'#c5a54d');
 // A-frame representation is visual only: no lifting simulation or load rating.
 for(const x of [-7,7])box(x,2.4,-24,.4,4.8,.4,'#e0c365');box(0,4.7,-24,14,.4,.4,'#e0c365',false);box(0,-.1,-25,16,.2,16,'#839c9f',false);
 for(const x of [16.5,18]){box(x,-2.3,3.7,1.2,2.6,.5,'#bacbca');box(x,-1.65,3.41,.8,.45,.03,'#204b58',false);}
 return()=>curved.forEach(g=>g.dispose());
}
