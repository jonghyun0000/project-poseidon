import * as T from 'three';
type Box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,solid?:boolean)=>T.Mesh;
/** Polar-research concept, not a surveyed Polarstern laboratory arrangement. */
export function buildPolarsternInterior(box:Box){
 const curved:T.BufferGeometry[]=[];
 function cylinder(x:number,y:number,z:number,r:number,h:number,color:string){const mesh=box(x,y,z,r*2,h,r*2,color,false),g=new T.CylinderGeometry(r,r,h,20);curved.push(g);mesh.geometry=g;return mesh;}
 box(-14,-.12,0,12,.24,12,'#577279',false);box(-14,3.6,0,12,.18,12,'#dce4e2',false);
 for (const z of [.045, 1.955]) {
  box(-8,1.54,z,.23,3.08,.09,'#859da4',false);
 }
 box(-8,3.08,1,.23,.09,2,'#859da4',false);
 box(-8,.014,1,.32,.028,1.82,'#aebec0',false);
 box(-13.52,.009,.94,10.72,.018,1.5,'#426671',false);
 for (const z of [.17,1.71]) {
  box(-13.52,.02,z,10.72,.01,.045,'#d5b47b',false);
 }
 for(const z of [-6,6])box(-14,1.8,z,12,3.6,.18,'#b5c7cb');box(-20,1.8,0,.18,3.6,12,'#b5c7cb');
 // Sample preparation tables, specimen cylinders and protected console displays.
 for(const x of [-11,-16])for(const z of [-3,3]){
  box(x,.5,z+1.25,1.4,1,.7,'#738b92');box(x,1.02,z+1.25,1.5,.08,.8,'#dce5e1',false);
  box(x,.45,z,2.6,.9,1.1,'#3f6577');box(x,1,z-.5,2.6,1.1,.16,'#3f6577');
  const sampleZ=z+1.25;
  box(x,1.068,sampleZ,1.24,.015,.38,'#7c9699',false);
  for (const edge of [-.18,.18]) {
   box(x,1.084,sampleZ+edge,1.24,.025,.035,'#d1dfdb',false);
  }
  for (const dx of [-.45, 0, .45]) {
   cylinder(x+dx,1.075,z+1.25,.125,.03,'#4e6571');
   cylinder(x+dx,1.22,z+1.25,.09,.32,'#b7d5d9');
   cylinder(x+dx,1.386,sampleZ,.096,.025,'#718c96');
   box(x+dx,1.24,sampleZ+.087,.09,.08,.013,'#e7e8cf',false);
   box(x+dx,1.247,sampleZ+.095,.057,.012,.005,dx===0?'#466c76':'#8b643f',false);
  }
  box(x,.82,z+1.61,1.2,.18,.026,'#5c7782',false);
  box(x,.84,z+1.632,.32,.035,.022,'#a3b6b9',false);
  const display=box(x,1.7,z+1.05,1,.55,.07,'#ffffff',false),canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;const c=canvas.getContext('2d')!;c.fillStyle='#123341';c.fillRect(0,0,512,256);c.fillStyle='#c6e8e4';c.font='22px monospace';c.fillText('POLAR LAB / DEMO',15,32);c.fillText('NO LIVE DATA',15,64);for(let i=0;i<8;i++){c.fillStyle=i%2?'#4a929e':'#71b4b4';c.fillRect(24+i*59,110,35,50+(i%3)*20);}const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;(display.material as T.MeshStandardMaterial).map=texture;
 }
 // Cold-store concept cabinet; no live temperature claim.
 box(-18.7,1.4,-3,1.1,2.8,2.8,'#ceddde');for(const z of [-3.7,-2.3]){box(-18.1,1.4,z,.08,2.4,1.25,'#aebfc2',false);box(-18.02,1.35,z+.35,.05,.5,.06,'#526f7c',false);}
 for (const z of [-3.7,-2.3]) {
  for (const y of [.68,1.96]) box(-18.045,y,z,.036,.035,1.12,'#78939c',false);
  box(-18.045,1.69,z,.025,.22,.48,'#536b78',false);
  for (const dx of [-.135,0,.135]) box(-18.028,1.69,z+dx,.011,.13,.092,'#8cafa9',false);
 }
 // Protective-clothing storage and bench by the laboratory perimeter.
 for(const z of [1.5,2.5,3.5]){box(-18.7,1.3,z,1.1,2.6,.9,'#758d97');box(-18.1,1.5,z,.12,1.4,.5,'#ce7d48',false);box(-18.05,.35,z,.25,.35,.5,'#293f4e',false);}
 for (const z of [-3.7, -2.3]) box(-18.049,2.32,z,.025,.075,.54,'#6f8791',false);
 for (const z of [1.5, 2.5, 3.5]) {
  box(-18.137,2.16,z,.027,.07,.64,'#4f6975',false);
 }
 for(const x of [-11,-16])box(x,3.45,0,2,.08,.4,'#f4efd1',false);
 // Work-deck crane-like handling frame and secured equipment crates.
 for(const x of [-6,6]){box(x,.35,9,2.8,.7,2.4,'#718890');box(x,1.15,9,2.4,1.6,1.7,'#b98750');for(const dx of [-.8,.8])box(x+dx,1.2,9,.08,1.8,1.8,'#394f5a',false);}
 for(const x of [-7,7])box(x,2.3,-24,.4,4.6,.4,'#d4ab4e');box(0,4.5,-24,14,.4,.4,'#d4ab4e',false);box(0,-.1,-25,16,.2,16,'#9aadb1',false);
 // Machinery monitoring: illustrative electrical cabinets, independent of simulation.
 for(const x of [16.5,18]){box(x,-2.3,3.7,1.2,2.6,.5,'#bacbcd');box(x,-1.65,3.41,.8,.45,.03,'#244d5c',false);for(let n=0;n<3;n++)box(x-.3+n*.3,-2.15,3.4,.08,.08,.03,n===2?'#c5a653':'#6ebbb1',false);}
 return()=>curved.forEach(g=>g.dispose());
}
