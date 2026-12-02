import * as T from 'three';
import {addCompactEngineReturnSign} from './compact-engine-return-sign';
type Box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,solid?:boolean)=>T.Mesh;
/** Crew transfer walk-through concept; dimensions/equipment are not surveyed GA data. */
export function buildFcsInterior(box:Box){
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
 const steel='#c9d6dc',deck='#486f87';
 // Main deck has an actual opening above the aft descending stairs (x=2..4).
 box(-1.5,-.12,2.5,7,.24,15,deck,false);box(4.5,-.12,3,1,.24,14,deck,false);box(3,-.12,0,2,.24,8,deck,false);
 for(const x of [-5,5]){box(x,1.25,0,.16,2.5,10,steel);for(let z=5;z<=9;z+=1)box(x,.55,z,.07,1.1,.07,'#d8e3df',false);box(x,1.05,7,.07,.07,4,'#d8e3df',false);}
 box(-3,1.4,5,4,2.8,.18,steel);for(const x of [1.5,4.5])box(x,1.4,5,1,2.8,.18,steel);box(3,2.65,5,2,.3,.18,steel,false);
 box(0,2.65,5,2,.3,.18,steel,false);
 const door=box(0,1.15,5,1.9,2.3,.16,'#ab7943',false),handle=box(.65,1.15,5.12,.06,.32,.05,'#e6ce91',false);door.attach(handle);let opened=false;
 for (const x of [-1.04, 1.04]) box(x,1.17,5,.09,2.34,.3,'#8da5b2',false);
 box(0,2.35,5,2.17,.1,.3,'#8da5b2',false);
 box(0,.014,5,1.96,.028,.35,'#adbbc0',false);
 box(0,.009,7.12,1.88,.018,3.78,'#375768',false);
 for (const x of [-.95, .95]) box(x,.021,7.12,.04,.009,3.78,'#d6b96c',false);
 // Passenger areas share a clear central passage; seating count is illustrative.
 box(-1.5,1.25,-1.5,.14,2.5,5,steel);box(-1.5,1.25,4,.14,2.5,2,steel);
 box(-3.2,2.65,.5,3.6,.16,9,'#dfe7e3',false);box(3.3,2.65,-.5,3.4,.16,7,'#dfe7e3',false);
 function seat(x:number,z:number){
  box(x,.28,z,.48,.56,.48,'#617d8b');box(x,.6,z,.72,.15,.75,'#355b77');box(x,1.15,z+.32,.72,1.1,.13,'#355b77',false);
  box(x,1.72,z+.32,.5,.23,.16,'#557992',false);
  for(const dx of [-.4,.4]){box(x+dx,.85,z,.07,.12,.7,'#8ba0a9',false);box(x+dx*.6,1.15,z+.23,.045,.9,.03,'#253a47',false);}
  box(x,.7,z,.18,.06,.12,'#b6a775',false);
  box(x,.69,z-.13,.65,.05,.43,'#52748d',false);
  for (const dx of [-.25,.25]) {
   box(x+dx,.27,z,.035,.3,.39,'#344e5d',false);
   box(x+dx,.41,z,.07,.045,.42,'#8ea5ac',false);
  }
  box(x,.75,z-.29,.095,.055,.048,'#d7b76d',false);
  box(x,1.18,z+.243,.63,.64,.034,'#496b83',false);
 }
 for(const x of [-4,-2.5,2.5,4])for(const z of [-2.7,-1.3])seat(x,z);
 // Briefing console, lifejacket lockers, luggage shelves and secured sample bags.
 box(-3.6,.7,.3,1.4,1.4,.7,'#738c9a');screen(-3.6,1.7,.1,'CREW AREA / DEMO');
 box(-3.6,1.415,.3,1.42,.03,.72,'#5b7484',false);
 box(-3.6,.8,.662,1.2,.21,.025,'#647d8c',false);
 box(-3.6,.84,.683,.36,.032,.021,'#aabcc1',false);
 for(const x of [-4.1,-3.2,-2.3]){box(x,1.05,4,.8,2.1,.6,'#93acb8');box(x,1.25,3.67,.45,1,.08,'#d99447',false);box(x,1.25,3.61,.06,.7,.03,'#eed7a0',false);}
 for(const y of [.15,.85,1.55])box(3.5,y,1.3,2.2,.08,.8,'#809aaa',false);
 for(const y of [.15,.85,1.55])box(3.5,y+.062,1.706,2.16,.07,.035,'#a8bbc1',false);
 for(const x of [2.4,4.6])box(x,.8,1.3,.08,1.6,.8,'#809aaa');
 for(const x of [2.8,3.5,4.2]){box(x,.5,1.3,.55,.6,.65,'#5d7180');box(x,1.17,1.3,.5,.5,.6,'#847865');}
 // Retaining straps and buckles on the existing sample luggage.
 for (const x of [2.8,3.5,4.2]) {
  for (const [y,z] of [[.5,1.636],[1.17,1.611]]) {
   box(x,y,z,.11,.47,.025,'#354953',false);
   box(x,y+.08,z+.016,.1,.061,.022,'#b1bdb8',false);
  }
 }
 // Twelve visible treads to the raised bridge, 2.4m rise over 4m run.
 for(let i=0;i<12;i++){const h=(i+1)*.2;box(0,h/2,-1-(i+.5)/3,2.2,h,1/3,'#899da2',false);box(0,h+.015,-1-(i+1)/3,2.2,.03,.04,'#d9bd6a',false);}
 for(const x of [-1.2,1.2])for(let i=0;i<=12;i++)box(x,i*.2+.5,-1-i/3,.05,1,.05,'#d4dedb',false);
 for (const x of [-1.2, 1.2]) {
  const rail = box(x,2.2,-3,.06,.07,Math.hypot(4,2.4),'#9eb6be',false);
  rail.rotation.x = Math.atan2(2.4,4);
 }
 box(0,2.408,-5.18,2.16,.016,.1,'#d9bf6e',false);
 box(0,2.28,-7.5,10,.24,5,deck,false);box(0,5.2,-7.5,10,.16,5,'#dbe4e2',false);
 for(const x of [-5,5])box(x,3.7,-7.5,.16,2.8,5,steel);
 box(0,2.9,-10,10,1,.16,steel);for(let x=-5;x<=5;x+=2)box(x,4.1,-10,.07,2.2,.08,'#344b56',false);
 for(const x of [-2.6,2.6]){box(x,2.95,-8.5,1.8,1.1,.8,'#345363');screen(x,3.75,-8.65,'FCS CONTROL / DEMO');box(x,2.95,-6.9,.65,.15,.65,'#263c48');box(x,3.35,-6.6,.65,.8,.12,'#263c48',false);for(const dx of [-.55,.55]){cylinder(x+dx,3.6,-8.2,.045,.25,'#232f38');cylinder(x+dx,3.74,-8.2,.1,.06,'#b59b61');}}
 // Boarding waiting bay, with equipment secured beside the walkway.
 box(-3.5,-.02,7.5,2.4,.04,2.4,'#8faab5',false);
 for(const x of [-4.6,-2.4]){for(const z of [6.4,7.5,8.6])box(x,.55,z,.07,1.1,.07,'#dbe4dd',false);box(x,1.05,7.5,.07,.07,2.2,'#dbe4dd',false);}
 box(-3.5,.35,6.2,2,.7,.55,'#859ba7');box(-3.5,.76,6.2,1.8,.12,.5,'#dbb767',false);
 for(const x of [-4.1,-2.9]){const m=box(x,1.35,5.18,.65,.65,.12,'#e69550',false),g=new T.TorusGeometry(.27,.07,10,32);curved.push(g);m.geometry=g;}
 for(const z of [6.6,7.2,7.8,8.4])box(-3.5,.015,z,1.5,.03,.06,'#e7c875',false);
 // Downward flight to the compact engine compartment, with open overhead clearance.
 for(let i=0;i<18;i++){const y=-(i+.5)*2.4/18,z=4+(i+.5)/3;box(3,y-.08,z,2,.16,1/3,'#81959d',false);box(3,y+.015,z+1/6,2,.03,.04,'#dec06b',false);for(const x of [1.9,4.1])box(x,y+.5,z,.05,1,.05,'#d2dcdb',false);}
 for(const x of [1.9,4.1])box(x,-1.2,7,.12,2.4,6,steel,false);
 for (const x of [1.9, 4.1]) {
  const rail = box(x,-.2,7,.065,.07,Math.hypot(6,2.4),'#9eb6be',false);
  rail.rotation.x = Math.atan2(2.4,6);
 }
 box(3,-2.389,10.19,1.95,.022,.11,'#d9bf6e',false);
 box(-1.5,-1.05,10,7,2.7,.16,steel);box(4.5,-1.05,10,1,2.7,.16,steel);
 addCompactEngineReturnSign(box);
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
  zone(z:number,y:number,x=0){return y<-.5?'기관실 · 콘셉트':y<1.6?'기관실 계단':y>3.9?'작업자 이송선 선교':z<-1&&Math.abs(x)<1.3?'선교 계단':x<-1.5&&z<5?'작업자 객실 · 데모':x>1.8&&z<3?'작업자 객실 / 수하물':z<5?'복도 / 기관실 계단 입구':'승선 갑판 · 대기 구역';}
 };
}
