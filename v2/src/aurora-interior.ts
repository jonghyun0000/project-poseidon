import * as T from 'three';
type Box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,solid?:boolean)=>T.Mesh;
/** Authored PCTC spaces. Deck count, actual equipment positions and dimensions are not reconstructed. */
export function buildAuroraInteriorDetails(box:Box){
 const curved:T.BufferGeometry[]=[];
 function cylinder(x:number,y:number,z:number,r:number,length:number,axis:'x'|'y',color:string){const mesh=box(x,y,z,r*2,length,r*2,color,false),g=new T.CylinderGeometry(r,r,length,16);curved.push(g);mesh.geometry=g;if(axis==='x')mesh.rotation.z=Math.PI/2;return mesh;}
 // Accessible vehicle-deck sample through an open portal off the port accommodation.
 box(-14,-.12,0,12,.24,12,'#416966',false);box(-14,3.6,0,12,.18,12,'#d5dedb',false);
 // Outline the existing portal and its continuation across the vehicle deck.
 for(const z of [.04,1.96]){
  box(-8,1.54,z,.23,3.08,.08,'#849b9d',false);
 }
 box(-8,3.08,1,.23,.085,2,'#849b9d',false);
 box(-8,.012,1,.3,.024,1.84,'#a1afab',false);
 const signCanvas = document.createElement('canvas');
 signCanvas.width = 512;
 signCanvas.height = 128;
 const signContext = signCanvas.getContext('2d')!;
 signContext.fillStyle = '#173745';
 signContext.fillRect(0, 0, signCanvas.width, signCanvas.height);
 signContext.fillStyle = '#edf1e9';
 signContext.font = 'bold 42px sans-serif';
 signContext.fillText('차량 갑판', 18, 53);
 signContext.font = 'bold 29px sans-serif';
 signContext.fillText('VEHICLE DECK', 18, 104);
 const sign = box(-7.866, 2.09, -.64, 1.16, .29, .03, '#ffffff', false);
 sign.rotation.y = Math.PI / 2;
 const signTexture = new T.CanvasTexture(signCanvas);
 signTexture.colorSpace = T.SRGBColorSpace;
 const signMaterial = sign.material as T.MeshStandardMaterial;
 signMaterial.map = signTexture;
 signMaterial.emissive.set('#ffffff');
 signMaterial.emissiveMap = signTexture;
 signMaterial.emissiveIntensity = .32;
 box(-13.65,.008,0,11.2,.016,1.76,'#315d60',false);
 for(const z of [-.93,.93]){
  box(-13.65,.019,z,11.2,.012,.045,'#dbc47b',false);
 }
 for(const z of [-6,6])box(-14,1.8,z,12,3.6,.18,'#c1cecb');box(-20,1.8,0,.18,3.6,12,'#c1cecb');
 for(const x of [-10.5,-15.5])for(const z of [-3,3]){
  const color=x< -12?'#a9bcc2':'#d2d3c8';box(x,.6,z,3.5,.75,1.6,color);box(x,1.2,z,1.8,.65,1.45,color);
  box(x,1.27,z+.74,1.55,.4,.025,'#284753',false);box(x,1.27,z-.74,1.55,.4,.025,'#284753',false);
  for(const dx of [-1.1,1.1])for(const dz of [-.82,.82]){const wheel=cylinder(x+dx,.4,z+dz,.33,.18,'x','#26333b');wheel.rotation.set(Math.PI/2,0,0);}
  for(const dx of [-1.8,1.8])box(x+dx,.7,z,.06,.18,1.1,dx<0?'#d9e4cc':'#ba6659',false);
 }
 // Illustrative securing grid. All hardware and markings are visual only.
 const lashingRim = new T.TorusGeometry(.086, .014, 6, 16);
 const lashingWell = new T.CircleGeometry(.083, 16);
 curved.push(lashingRim, lashingWell);
 for (let x = -19; x < -8; x += 1) {
  box(x, .015, .05, .6, .006, .055, '#ead38e', false);
  for (const z of [-4.8, -1.2, 1.2, 4.8]) {
   const rim = box(x, .016, z, .2, .03, .2, '#b3c4bf', false);
   rim.geometry = lashingRim;
   rim.rotation.x = -Math.PI / 2;
   const well = box(x, .008, z, .16, .01, .16, '#233c40', false);
   well.geometry = lashingWell;
   well.rotation.x = -Math.PI / 2;
   box(x, .014, z, .125, .015, .026, '#96aca7', false);
  }
 }
 for (const side of [-1, 1]) {
  const parkingEdge = side * 1.76;
  box(-13.65, .012, parkingEdge, 10.7, .01, .055, '#a5b9b5', false);
  for (const x of [-18, -13, -8.5]) {
   box(x, .012, side * 3.26, .055, .01, 3.05, '#a5b9b5', false);
  }
  for (const x of [-17.4, -12.4, -9.4]) {
   const stripe = box(x, .016, side * 1.48, .31, .008, .055, '#dbc47b', false);
   stripe.rotation.y = side * Math.PI / 4;
  }
 }
 for(const x of [-11,-16]){box(x,3.4,0,1.5,.1,.35,'#fff6d6',false);box(x,3.3,-4,.9,.35,.8,'#7b9297',false);for(let n=0;n<5;n++)box(x-.3+n*.15,3.08,-4,.04,.02,.65,'#354e58',false);}
 // Weather deck features: ventilation housings, a clear centre walkway, solar modules beyond bridge.
 for(const x of [-6,6]){box(x,.65,9,1.8,1.3,1.4,'#c5d4d2');for(let n=0;n<7;n++)box(x-.6+n*.2,.7,9.72,.05,.75,.04,'#526f79',false);}
 box(0,-.1,-28,18,.2,22,'#c0cbc7',false);
 for(let x=-7;x<=7;x+=2.8)for(let z=-20;z>=-36;z-=3){box(x,.1,z,2.4,.15,2.6,'#284958',false);for(let n=0;n<5;n++)box(x-1+n*.5,.19,z,.025,.02,2.5,'#6a8b9b',false);}
 // Machinery distribution cabinet for the concept; no fuel tank location is invented.
 for(const x of [16.5,18]){box(x,-2.3,3.7,1.2,2.6,.5,'#c6d2cb');box(x,-1.6,3.41,.8,.45,.04,'#1b4653',false);for(let n=0;n<4;n++)box(x-.35+n*.23,-2.1,3.4,.08,.08,.04,n===3?'#d5af5b':'#6dba9c',false);}
 return()=>curved.forEach(g=>g.dispose());
}
