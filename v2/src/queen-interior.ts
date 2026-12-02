import * as T from 'three';
type Box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,solid?:boolean)=>T.Mesh;
/** Ocean-liner design interpretation; not a reconstruction of a named Cunard venue. */
export function buildQueenInterior(box:Box){
 const curved:T.BufferGeometry[]=[];
 function round(x:number,y:number,z:number,r:number,h:number,c:string){const mesh=box(x,y,z,r*2,h,r*2,c,false),g=new T.CylinderGeometry(r,r,h,24);curved.push(g);mesh.geometry=g;return mesh;}
 const wood='#72533e',gold='#c3a56e',cream='#e8dfca',fabric='#813f4d';
 box(-14,-.12,0,12,.24,12,'#665267',false);box(-14,3.6,0,12,.18,12,cream,false);
 for (const z of [.05, 1.95]) {
  box(-8, 1.54, z, .24, 3.08, .1, wood, false);
  box(-7.864, 1.54, z, .026, 3.04, .035, gold, false);
 }
 box(-8, 3.08, 1, .24, .12, 2, wood, false);
 box(-8, .014, 1, .34, .028, 1.82, gold, false);
 box(-13.35, .009, .94, 10.3, .018, 1.53, '#6d485a', false);
 for (const z of [.19, 1.69]) {
  box(-13.35, .02, z, 10.3, .009, .04, gold, false);
 }
 box(-20,1.8,0,.18,3.6,12,cream);box(-14,1.8,6,12,3.6,.18,cream);
 box(-14,.55,-6,12,1.1,.18,wood);box(-14,3.35,-6,12,.5,.18,cream,false);
 for(let x=-20;x<=-8;x+=2){box(x,2.1,-6,.09,2.4,.15,gold,false);box(x,1.9,-5.85,.2,2.2,.14,fabric,false);}
 // Seating and tea tables leave an open walking route through the saloon.
 for(const x of [-11,-16])for(const z of [-3,3]){box(x,.45,z,2.6,.9,1.1,fabric);box(x,1,z-.5,2.6,1.1,.16,fabric);for(const dx of [-1.2,1.2])box(x+dx,.8,z,.16,.5,1,wood,false);box(x,.5,z+1.25,1.4,1,.7,wood);box(x,1.02,z+1.25,1.5,.08,.8,gold,false);round(x,1.16,z+1.25,.08,.2,cream);}
 // Reading shelves with individual book spines, along the perimeter.
 box(-18.7,1.4,-3,1,2.8,3,wood);
 const spineColors=['#4e6676',fabric,'#a7956d','#3a625d','#58617a'];
 for (const shelf of [.5,1.25,2]) {
  box(-18.06,shelf+.245,-3,.025,.51,2.82,'#392d28',false);
  for (let book=0;book<12;book++) {
   const height=[.37,.42,.46][book%3];
   const width=[.126,.17,.196][(book+1)%3];
   const z=-4.29+book*.23;
   box(-18.005,shelf+.032+height/2,z,.068,height,width,spineColors[book%spineColors.length],false);
   box(-17.969,shelf+.09,z,.009,.014,width*.66,gold,false);
  }
 }
 for (const z of [-4.43,-3,-1.57]) box(-17.942,1.48,z,.087,2.18,.09,wood,false);
 box(-17.942,2.6,-3,.086,.13,2.96,wood,false);
 box(-18.025,.23,-3,.105,.28,2.9,'#533e34',false);
 box(-17.965,.365,-3,.028,.032,2.94,gold,false);
 // Compact piano sample and stool, outside the central route.
 box(-18.6,.7,3,1.2,1.4,2.5,'#252b32');box(-17.92,1,3,.3,.08,2.2,cream,false);for(let n=0;n<15;n++)box(-17.84,1.05,2+n*.14,.12,.03,.045,'#20262c',false);box(-17,.4,3,.6,.8,1,'#302e37');
 // Ceiling lights and decorative columns, no collision-less floor obstacles.
 for (const x of [-11,-16]) for (const z of [-3,3]) {
  for (const dx of [-.8, 0, .8]) {
   box(x+dx,.935,z+.04,.74,.07,.88,'#9b5361',false);
   box(x+dx,1.19,z-.406,.74,.52,.04,'#96505e',false);
  }
  box(x,.82,z+1.607,1.37,.04,.022,gold,false);
 }
 for (const y of [.48, 1.23, 1.98]) {
  box(-18.095,y,-3,.045,.055,2.8,gold,false);
 }
 box(-18.6,1.416,3,1.21,.032,2.52,wood,false);
 box(-17.738,.885,3,.026,.045,2.16,gold,false);
 box(-17,.827,3,.59,.054,.96,fabric,false);
 for(const x of [-11,-16]){round(x,3.3,0,.035,.5,gold);round(x,3.05,0,.5,.12,cream);}
 for(const z of [-5.4,5.4]){box(-14,1.7,z,.35,3.4,.35,cream);box(-14,.15,z,.55,.3,.55,gold,false);}
 // Guest-room accents on the existing connected cabin layout.
 for(const side of [-1,1]){box(side*6,1.1,-3.75,2,.9,.15,wood,false);box(side*7.4,.5,-3.4,.5,1,.55,wood);round(side*7.4,1.25,-3.4,.04,.5,gold);round(side*7.4,1.5,-3.4,.23,.3,cream);box(side*6,1.02,-2,1.8,.06,.45,fabric,false);}
 // Promenade deck planking, loungers, and a clear centre passage.
 for(let x=-9;x<=9;x+=.5)box(x,.012,8.5,.025,.024,6,'#967d5c',false);
 for(const x of [-6,6]){box(x,.45,8.5,2.6,.9,.8,wood);box(x,.95,8.9,2.6,1,.12,cream);}
 box(0,-.1,-25,16,.2,16,'#a6b5b5',false);for(const x of [-6,6])box(x,.6,-24,1.5,1.2,1.4,cream);
 // Illustrative machinery monitoring cabinets; no real plant specification asserted.
 for(const x of [16.5,18]){box(x,-2.3,3.7,1.2,2.6,.5,'#c5d0ce');box(x,-1.65,3.41,.8,.45,.03,'#224651',false);for(let n=0;n<3;n++)box(x-.3+n*.3,-2.15,3.4,.09,.09,.04,n===2?'#d2b460':'#67a892',false);}
 return()=>curved.forEach(g=>g.dispose());
}
