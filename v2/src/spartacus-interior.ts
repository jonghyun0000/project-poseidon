import * as T from 'three';
type Box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,solid?:boolean)=>T.Mesh;
/** Dredging concept only: no surveyed arrangement or live equipment telemetry. */
export function buildSpartacusInterior(box:Box){
 const curved:T.BufferGeometry[]=[];
 function pipe(x:number,y:number,z:number,r:number,length:number,color:string,horizontal=false){const m=box(x,y,z,r*2,length,r*2,color,false),g=new T.CylinderGeometry(r,r,length,20);curved.push(g);m.geometry=g;if(horizontal)m.rotation.x=Math.PI/2;return m;}
 box(-14,-.12,0,12,.24,12,'#526d65',false);box(-14,3.6,0,12,.18,12,'#e2e5df',false);
 for (const z of [.045, 1.955]) {
  box(-8,1.54,z,.23,3.08,.09,'#829a91',false);
 }
 box(-8,3.08,1,.23,.09,2,'#829a91',false);
 box(-8,.014,1,.32,.028,1.82,'#a7b4ad',false);
 box(-13.52,.009,.94,10.72,.018,1.5,'#42675d',false);
 for (const z of [.17,1.71]) {
  box(-13.52,.02,z,10.72,.01,.045,'#dbb962',false);
 }
 for(const z of [-6,6])box(-14,1.8,z,12,3.6,.18,'#bccbc7');box(-20,1.8,0,.18,3.6,12,'#bccbc7');
 // Separate operator stations; the central passage remains clear.
 for(const x of [-11,-16])for(const z of [-3,3]){
  box(x,.5,z+1.25,1.4,1,.7,'#48665e');box(x,1.02,z+1.25,1.5,.08,.8,'#aebcb1',false);
  box(x,.45,z,.7,.15,.7,'#243c3b');box(x,.85,z-.3,.7,.8,.12,'#243c3b',false);
  const screenZ=z+1.05;
  box(x,1.6,screenZ,1.22,.7,.11,'#283e39',false);
  box(x,1.18,screenZ,.32,.22,.16,'#3f584f',false);
  const screen=box(x,1.6,screenZ,1.11,.59,.118,'#ffffff',false);
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=256;
  const c=canvas.getContext('2d')!;
  const cutter=x===-11;
  c.fillStyle='#122e31';
  c.fillRect(0,0,512,256);
  c.fillStyle='#d4ebe1';
  c.font='bold 32px monospace';
  c.fillText(cutter?'CUTTER CONTROL':'SLURRY TRANSFER',18,43);
  c.fillStyle='#edc66d';
  c.font='bold 24px monospace';
  c.fillText('DEMO DATA',18,77);
  c.strokeStyle='#e3bc60';
  c.lineWidth=7;
  c.beginPath();
  if (cutter) {
   c.moveTo(46,133);
   c.lineTo(182,133);
   c.lineTo(308,203);
   c.moveTo(350,200);
   c.arc(327,200,23,0,Math.PI*2);
  } else {
   c.moveTo(38,172);
   c.lineTo(474,172);
   for (const station of [164,330]) {
    c.moveTo(station+27,172);
    c.arc(station,172,27,0,Math.PI*2);
   }
  }
  c.stroke();
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  const material=screen.material as T.MeshStandardMaterial;
  material.map=texture;
  material.emissive.set('#ffffff');
  material.emissiveMap=texture;
  material.emissiveIntensity=.45;
  box(x,1.077,z+1.45,.67,.035,.22,'#314941',false);
  box(x,1.095,z+1.52,.185,.022,.055,'#a9bc9d',false);
  for(const dx of [-.45,.45]){box(x+dx,1.12,z+1.4,.07,.2,.07,'#243c3b',false);box(x+dx,1.23,z+1.4,.14,.08,.14,'#d8a852',false);}
  box(x,.8,z+1.614,1.21,.24,.028,'#405a55',false);
  box(x,.83,z+1.634,.32,.036,.025,'#9aada5',false);
  for (const dx of [-.2, 0, .2]) {
   box(x+dx,1.078,z+1.49,.082,.035,.083,'#b6ba82',false);
  }
 }
 // Guarded service skid: collision envelope encloses illustrative pump and piping.
 box(-18.7,.25,-2.8,1.2,.5,3.6,'#405c55');box(-18.7,1.1,-2.8,1.1,1.7,3.5,'#466e65');
 for(const z of [-3.8,-1.8]){pipe(-18.7,1.2,z,.42,.7,'#b8a06c',true);pipe(-18.7,2.25,z,.14,1.1,'#b9c8c4');pipe(-18.7,2.8,z,.25,.1,'#c38c45');}
 for (const z of [-3.8, -1.8]) {
  box(-18.131,.68,z,.04,.16,.59,'#9e926e',false);
  box(-18.106,1.43,z,.035,.16,.42,'#758e83',false);
 }
 for(const z of [2,3.2,4.4]){box(-18.7,1.3,z,1.1,2.6,.95,'#c6cfc5');box(-18.1,1.8,z,.03,.4,.5,'#264e4a',false);for(let n=0;n<3;n++)box(-18.08,1.15,z-.25+n*.25,.03,.08,.08,n===2?'#d7a346':'#70b69e',false);}
 for(const x of [-11,-16])box(x,3.45,0,2,.08,.4,'#f4efd1',false);
 // Work-deck winch and pipe storage, outside the centreline walking route.
 for(const x of [-6,6]){box(x,.3,9,2.8,.6,2.4,'#466759');for(const dx of [-1,1])box(x+dx,1,9,.25,1.4,2,'#d4b255');pipe(x,1.1,9,.65,1.7,'#849d91',true);for(const z of [8.1,9.9])pipe(x,1.1,z,.8,.14,'#d4b255',true);}
 box(0,-.1,-25,16,.2,16,'#718d7c',false);for(const x of [-5,5]){pipe(x,.65,-25,.55,10,'#baab6b',true);for(const z of [-21,-25,-29])pipe(x,.65,z,.7,.16,'#566e63',true);}
 for(const x of [16.5,18]){box(x,-2.3,3.7,1.2,2.6,.5,'#a9c0b2');box(x,-1.65,3.41,.8,.45,.03,'#244d46',false);for(let n=0;n<3;n++)box(x-.3+n*.3,-2.15,3.4,.08,.08,.03,n===2?'#c5a653':'#6ebbb1',false);}
 return()=>curved.forEach(g=>g.dispose());
}
