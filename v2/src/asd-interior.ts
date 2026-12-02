import * as T from 'three';
type Box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,solid?:boolean)=>T.Mesh;
/** Compact tug walk-through concept; dimensions/equipment are not surveyed GA data. */
export function buildAsdInterior(box:Box){
 const curved:T.BufferGeometry[]=[];
 function cylinder(x:number,y:number,z:number,r:number,h:number,color:string,axis:'x'|'y'|'z'='y'){
  const m=box(x,y,z,2*r,h,2*r,color,false),g=new T.CylinderGeometry(r,r,h,24);curved.push(g);m.geometry=g;if(axis==='x')m.rotation.z=Math.PI/2;if(axis==='z')m.rotation.x=Math.PI/2;return m;
 }
 function screen(x:number,y:number,z:number,title:string){
  const m=box(x,y,z,.9,.5,.07,'#ffffff',false),canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;const c=canvas.getContext('2d')!;
  c.fillStyle='#163344';c.fillRect(0,0,512,256);c.fillStyle='#b8e6df';c.font='26px monospace';c.fillText(title,16,40);c.font='22px monospace';c.fillText('CONCEPT / NO LIVE DATA',16,78);
  for(const xx of [135,375]){c.strokeStyle='#79aeb3';c.lineWidth=4;c.beginPath();c.arc(xx,165,53,0,Math.PI*2);c.stroke();c.beginPath();c.moveTo(xx,165);c.lineTo(xx+30,135);c.stroke();}
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;(m.material as T.MeshStandardMaterial).map=texture;
 }
 const steel='#c2cfd3',deck='#496c75';
 // Main deck has an actual opening above the aft descending stairs (x=2..4).
 box(-1.5,-.12,2.5,7,.24,15,deck,false);box(4.5,-.12,3,1,.24,14,deck,false);box(3,-.12,0,2,.24,8,deck,false);
 for(const x of [-5,5]){box(x,1.25,0,.16,2.5,10,steel);for(let z=5;z<=9;z+=1)box(x,.55,z,.07,1.1,.07,'#d8e3df',false);box(x,1.05,7,.07,.07,4,'#d8e3df',false);}
 box(-3,1.4,5,4,2.8,.18,steel);for(const x of [1.5,4.5])box(x,1.4,5,1,2.8,.18,steel);box(3,2.65,5,2,.3,.18,steel,false);
 box(0,2.65,5,2,.3,.18,steel,false);
 const door=box(0,1.15,5,1.9,2.3,.16,'#ab7943',false),handle=box(.65,1.15,5.12,.06,.32,.05,'#e6ce91',false);door.attach(handle);let opened=false;
 for (const x of [-1.04, 1.04]) box(x,1.17,5,.09,2.34,.3,'#879ba3',false);
 box(0,2.35,5,2.17,.1,.3,'#879ba3',false);
 box(0,.014,5,1.96,.028,.35,'#a9b7b9',false);
 box(0,.009,7.11,1.9,.018,3.76,'#39545f',false);
 for (const x of [-.94, .94]) box(x,.022,7.11,.038,.009,3.76,'#d5b969',false);
 // Compact living area left of the central passage, with a clear doorway z=1..3.
 box(-1.5,1.25,-1.5,.14,2.5,5,steel);box(-1.5,1.25,4,.14,2.5,2,steel);
 box(-3.2,2.65,.5,3.6,.16,9,'#dfe7e3',false);
 box(-3.8,.35,-1.8,1.5,.7,3,'#7e7160');box(-3.8,.78,-1.8,1.45,.16,2.9,'#cbdcdb',false);box(-3.8,.94,-2.8,1.2,.15,.6,'#e9ece5',false);
 box(-3.6,1.1,4,1.8,2.2,.7,'#8b7c66');box(-3.6,.7,.3,1.4,1.4,.7,'#8b7c66');
 // Galley/work counter remains clear of the stair landing at z=4.
 box(3.6,.5,-1,1.6,1,2.4,'#879ca0');box(3.6,1.03,-1,1.7,.08,2.5,'#dce2db',false);box(3.6,1.5,-2.1,1.5,1,.12,'#acbbb8',false);
 // Twelve visible treads to the raised bridge, 2.4m rise over 4m run.
 for(let i=0;i<12;i++){const h=(i+1)*.2;box(0,h/2,-1-(i+.5)/3,2.2,h,1/3,'#899da2',false);box(0,h+.015,-1-(i+1)/3,2.2,.03,.04,'#d9bd6a',false);}
 for(const x of [-1.2,1.2])for(let i=0;i<=12;i++)box(x,i*.2+.5,-1-i/3,.05,1,.05,'#d4dedb',false);
 for (const x of [-1.2, 1.2]) {
  const rail = box(x,2.2,-3,.06,.07,Math.hypot(4,2.4),'#a1b4ba',false);
  rail.rotation.x = Math.atan2(2.4,4);
 }
 for (const side of [-1, 1]) {
  for (const x of [1.22, 3.08, 4.94]) box(side*x,2.9,-5.03,.06,1,.06,'#a1b4ba',false);
  for (const y of [2.9,3.4]) box(side*3.08,y,-5.03,3.77,.065,.065,'#a1b4ba',false);
 }
 box(0,2.408,-5.18,2.16,.016,.1,'#dabd68',false);
 box(0,2.28,-7.5,10,.24,5,deck,false);box(0,5.2,-7.5,10,.16,5,'#dbe4e2',false);
 for(const x of [-5,5])box(x,3.7,-7.5,.16,2.8,5,steel);
 box(0,2.9,-10,10,1,.16,steel);for(let x=-5;x<=5;x+=2)box(x,4.1,-10,.07,2.2,.08,'#344b56',false);
 for(const x of [-2.6,2.6]){box(x,2.95,-8.5,1.8,1.1,.8,'#345363');screen(x,3.75,-8.65,'TUG CONTROL / DEMO');box(x,2.95,-6.9,.65,.15,.65,'#263c48');box(x,3.35,-6.6,.65,.8,.12,'#263c48',false);for(const dx of [-.55,.55]){cylinder(x+dx,3.6,-8.2,.045,.25,'#232f38');cylinder(x+dx,3.74,-8.2,.1,.06,'#b59b61');}}
 for (const x of [-2.6, 2.6]) {
  box(x,3.512,-8.5,1.82,.024,.82,'#486773',false);
  box(x,3.05,-8.093,1.44,.24,.027,'#496570',false);
  box(x,3.084,-8.073,.32,.034,.023,'#a2b4b8',false);
  box(x,3.04,-6.9,.61,.05,.61,'#4d6670',false);
  box(x,2.66,-6.9,.16,.44,.16,'#728891',false);
 }
 // Aft work deck: winch drum, fairleads and bollards, all out of the central route.
 box(-3.5,.25,7.5,2.4,.5,2,'#526d78');box(-3.5,.85,7.5,2,1.2,1.7,'#6d828b');cylinder(-3.5,1.2,7.5,.65,1.6,'#9faeae','x');
 // Model the optional aft winch with wound rope and a guide inside its existing boundary.
 const ropeTurn=new T.TorusGeometry(.654,.024,8,32);
 curved.push(ropeTurn);
 for (let turn=0;turn<17;turn++) {
  const rope=box(-3.98+turn*.059,1.2,7.5,.048,1.36,1.36,'#39454b',false);
  rope.geometry=ropeTurn;
  rope.rotation.y=Math.PI/2;
 }
 for (const x of [-4.4,-2.6]) {
  cylinder(x,1.2,7.5,.29,.15,'#59727c','x');
  cylinder(x,1.2,7.5,.132,.19,'#bdc9c6','x');
 }
 for (const x of [-3.98,-3.02]) {
  box(x,1.48,8.04,.08,.64,.08,'#53707c',false);
  cylinder(x,1.69,8.04,.083,.23,'#a5b3b1');
 }
 cylinder(-3.5,1.76,8.04,.058,.91,'#95a9aa','x');
 box(-3.5,1.02,8.04,1.03,.08,.12,'#49616c',false);
 box(-2.275,.39,7.5,.042,.072,1.95,'#c7ad64',false);
 box(-2.485,.89,7.5,.035,.2,1.12,'#516d76',false);
 for(const x of [-4.4,-2.6]){cylinder(x,1.2,7.5,.8,.12,'#bb9a53','x');cylinder(x,.5,9,.16,1,'#738996');box(x,.95,9,.6,.1,.18,'#738996',false);}
 // Downward flight to the compact engine compartment, with open overhead clearance.
 for(let i=0;i<18;i++){const y=-(i+.5)*2.4/18,z=4+(i+.5)/3;box(3,y-.08,z,2,.16,1/3,'#81959d',false);box(3,y+.015,z+1/6,2,.03,.04,'#dec06b',false);for(const x of [1.9,4.1])box(x,y+.5,z,.05,1,.05,'#d2dcdb',false);}
 for(const x of [1.9,4.1])box(x,-1.2,7,.12,2.4,6,steel,false);
 for (const x of [1.9, 4.1]) {
  const rail = box(x,-.2,7,.065,.07,Math.hypot(6,2.4),'#9cb1b7',false);
  rail.rotation.x = Math.atan2(2.4,6);
 }
 box(3,-2.389,10.19,1.95,.022,.11,'#d6b964',false);
 box(-1.5,-1.05,10,7,2.7,.16,steel);box(4.5,-1.05,10,1,2.7,.16,steel);
 const returnSign=box(.96,-1.25,10.102,1.4,.43,.035,'#ffffff',false);
 const signCanvas=document.createElement('canvas');
 signCanvas.width=512;signCanvas.height=160;
 const signContext=signCanvas.getContext('2d');
 if(signContext){
  signContext.fillStyle='#173745';signContext.fillRect(0,0,512,160);
  signContext.strokeStyle='#a3c2b8';signContext.lineWidth=4;signContext.strokeRect(8,8,496,144);
  signContext.fillStyle='#e9f0e8';signContext.font='bold 55px sans-serif';signContext.fillText('갑판 복귀',28,72);
  signContext.font='bold 25px sans-serif';signContext.fillText('TO MAIN DECK',30,119);
  signContext.font='bold 84px sans-serif';signContext.fillText('→',382,107);
  const signTexture=new T.CanvasTexture(signCanvas);signTexture.colorSpace=T.SRGBColorSpace;
  const signMaterial=(returnSign.material as T.MeshStandardMaterial).clone();
  signMaterial.map=signTexture;returnSign.material=signMaterial;
 }
 box(0,-2.52,12,10,.24,4,deck,false);box(0,.4,12,10,.16,4,'#c4d2d3',false);
 for(const x of [-5,5])box(x,-1.05,12,.16,2.7,4,steel);box(0,-1.05,14,10,2.7,.16,steel);
 // Two generic machinery blocks; no real engine make, cylinder count or propulsion claim.
 for(const x of [-3,3]){box(x,-2.15,12.3,1.7,.5,2,'#334e59');box(x,-1.45,12.3,1.4,1.2,1.9,'#548f83');for(const z of [11.7,12.3,12.9]){box(x,-.77,z,1.15,.2,.45,'#a5b5ae',false);cylinder(x+.5,-.4,z,.07,.5,'#ae9b6a');}cylinder(x-.6,-.45,12.3,.12,2,'#b2bcb9','z');}
 for(const x of [-1,1]){box(x,-1.2,13.7,1.2,2.4,.4,'#b1c4ca');screen(x,-.7,13.47,'MACHINERY / DEMO');}
 box(0,-3.5,0,80,.1,80,'#277d95',false);
 return {
  dispose(){curved.forEach(g=>g.dispose());},toggle(){opened=!opened;door.position.x=opened?-2.05:0;return opened;},get opened(){return opened;},
  floor(x:number,z:number):number|null{
   if(Math.abs(x)>4.6||z< -9.6||z>13.6)return null;
   if(x>2&&x<4&&z>=4&&z<10)return -(z-4)*.4;
   if(z>=10)return -2.4;
   if(z<=-5)return 2.4;
   if(z< -1&&Math.abs(x)<1.05)return(-z-1)*.6;
   if(z>=-1||Math.abs(x)>1.8)return 0;
   return null;
  },
  blocked(x:number,z:number){return !opened&&Math.abs(x)<1.25&&Math.abs(z-5)<.42;},
  zone(z:number,y:number,x=0){return y<-.5?'기관실 · 콘셉트':y<1.6?'기관실 계단':y>3.9?'예인선 선교':z<-1&&Math.abs(x)<1.3?'선교 계단':x<-1.5&&z<5?'생활 공간':z<5?'복도 / 기관실 계단 입구':'작업 갑판 · 예인 장비';}
 };
}
