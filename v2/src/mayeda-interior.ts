import * as T from 'three';
type Box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,solid?:boolean)=>T.Mesh;
/** Illustrative LNG cargo-control suite, not an Al Mayeda as-built arrangement. */
export function buildMayedaInterior(box:Box){
 const curved:T.BufferGeometry[]=[];
 function pipe(x:number,y:number,z:number,r:number,length:number,color:string,horizontal=false){const m=box(x,y,z,r*2,length,r*2,color,false),g=new T.CylinderGeometry(r,r,length,24);curved.push(g);m.geometry=g;if(horizontal)m.rotation.x=Math.PI/2;return m;}
 function valve(x:number,y:number,z:number){pipe(x,y-.2,z,.045,.4,'#667d88');const m=box(x,y,z,.5,.05,.5,'#bd6d46',false),g=new T.TorusGeometry(.23,.025,8,24);curved.push(g);m.geometry=g;m.rotation.x=Math.PI/2;for(const dx of [-.13,.13])box(x+dx,y,z,.25,.03,.03,'#bd6d46',false);}
 function display(x:number,y:number,z:number,transfer:boolean){
  box(x,y,z,1.26,.72,.11,'#283e4c',false);
  box(x,y-.48,z,.27,.24,.15,'#405c6c',false);
  const face=box(x,y,z,1.16,.62,.118,'#ffffff',false);
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=256;
  const c=canvas.getContext('2d')!;
  c.fillStyle='#102e40';
  c.fillRect(0,0,512,256);
  c.fillStyle='#d0ebf2';
  c.font='bold 31px monospace';
  c.fillText(transfer?'LNG TRANSFER':'TANK MONITOR',18,42);
  c.fillStyle='#edc77b';
  c.font='bold 24px monospace';
  c.fillText('DEMO DATA',18,76);
  c.strokeStyle='#83c9d8';
  c.lineWidth=5;
  if (transfer) {
   c.beginPath();
   c.moveTo(42,173);
   c.lineTo(469,173);
   c.stroke();
   for (const x of [145,257,369]) {
    c.fillStyle='#173e4c';
    c.fillRect(x-18,155,36,36);
    c.strokeRect(x-18,155,36,36);
   }
  } else {
   for (let i=0;i<3;i++) {
    const x=42+i*151,height=43+i*15;
    c.strokeRect(x,114,108,100);
    c.fillStyle='#4f91a8';
    c.fillRect(x+5,209-height,98,height);
   }
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  const material=face.material as T.MeshStandardMaterial;
  material.map=texture;
  material.emissive.set('#ffffff');
  material.emissiveMap=texture;
  material.emissiveIntensity=.46;
 }
 box(-14,-.12,0,12,.24,12,'#536f80',false);box(-14,3.6,0,12,.18,12,'#e1e8e9',false);
 for (const z of [.045, 1.955]) {
  box(-8,1.54,z,.23,3.08,.09,'#8fa4b0',false);
 }
 box(-8,3.08,1,.23,.09,2,'#8fa4b0',false);
 box(-8,.014,1,.32,.028,1.82,'#a9bac1',false);
 box(-13.52,.009,.94,10.72,.018,1.5,'#405f72',false);
 for (const z of [.17,1.71]) {
  box(-13.52,.02,z,10.72,.01,.045,'#d7bc71',false);
 }
 for(const z of [-6,6])box(-14,1.8,z,12,3.6,.18,'#beced5');box(-20,1.8,0,.18,3.6,12,'#beced5');
 // Four illustrative control stations. Display columns do not imply a real tank count.
 for(const x of [-11,-16])for(const z of [-3,3]){
  box(x,.5,z+1.25,1.4,1,.7,'#496775');box(x,1.02,z+1.25,1.5,.08,.8,'#b6c8cb',false);
  box(x,.45,z,.7,.15,.7,'#253e4c');box(x,.85,z-.3,.7,.8,.12,'#253e4c',false);
  display(x,1.65,z+1.05,x===-11);
  box(x+.43,1.128,z+1.445,.22,.025,.065,'#94b8b9',false);
  box(x-.46,1.125,z+1.455,.065,.026,.055,'#c99661',false);
  for(let n=0;n<5;n++)box(x-.5+n*.25,1.09,z+1.45,.1,.03,.12,n===4?'#c99259':'#668a98',false);
  box(x,.78,z+1.612,1.18,.25,.025,'#3c5664',false);
  box(x,.84,z+1.631,.35,.036,.022,'#a0b4bd',false);
  box(x,1.066,z+1.44,1.28,.016,.3,'#3c5664',false);
 }
 // Inspection cabinet and isolated pipe training mock-up; not a cargo process room.
 box(-18.7,.25,-2.9,1.2,.5,3.5,'#557585');box(-18.7,1.1,-2.9,1.1,1.7,3.4,'#8fa9b6');
 for(const z of [-3.8,-2]){pipe(-18.7,1.65,z,.22,.8,'#ccd5cf');pipe(-18.7,2.05,z,.31,.12,'#8096a1');valve(-18.7,2.5,z);}
 for (const z of [-3.8, -2]) {
  box(-18.137,.71,z,.04,.14,.66,'#647f90',false);
  box(-18.108,1.38,z,.029,.11,.42,'#9eacaa',false);
 }
 for(const z of [2,3.2,4.4]){box(-18.7,1.3,z,1.1,2.6,.95,'#a7bbc7');box(-18.1,1.8,z,.03,.4,.5,'#264859',false);box(-18.08,1.1,z,.04,.5,.04,'#dce6df',false);}
 for(const x of [-11,-16])box(x,3.45,0,2,.08,.4,'#f4efd1',false);
 // Insulated deck pipes and valve manifolds; centreline walkway is unobstructed.
 for(const x of [-6,6]){
  box(x,.25,9,2.8,.5,2.4,'#658697');box(x,.75,9,2.4,1,1.8,'#a9bdc5');
  for(const dx of [-.7,.7]){pipe(x+dx,1.2,9,.22,2.2,'#d3ded9',true);for(const z of [8.1,9.9])pipe(x+dx,1.2,z,.3,.13,'#7694a3',true);valve(x+dx,1.8,9);}
 }
 // Distant flat deck and pipe runs: no spherical tanks or interior tank-count claim.
 box(0,-.1,-25,16,.2,16,'#6f8e9c',false);
 for(const x of [-4,-2,2,4]){pipe(x,.7,-25,.2,12,'#c2d1ce',true);for(const z of [-21,-25,-29]){box(x,.3,z,.7,.6,.3,'#6c8493',false);pipe(x,.7,z,.28,.12,'#7794a4',true);}}
 for(const x of [16.5,18]){box(x,-2.3,3.7,1.2,2.6,.5,'#a5bac7');box(x,-1.65,3.41,.8,.45,.03,'#254856',false);for(let n=0;n<3;n++)box(x-.3+n*.3,-2.15,3.4,.08,.08,.03,n===2?'#c5a653':'#6ebbb1',false);}
 return()=>curved.forEach(g=>g.dispose());
}
