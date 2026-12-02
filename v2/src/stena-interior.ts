import * as T from 'three';
type Box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,solid?:boolean)=>T.Mesh;
/** Passenger-ferry design sample; not an as-built Stena deck plan. */
export function buildStenaInterior(box:Box){
 const extra:T.BufferGeometry[]=[];
 function round(x:number,y:number,z:number,r:number,h:number,color:string){const m=box(x,y,z,r*2,h,r*2,color,false),g=new T.CylinderGeometry(r,r,h,20);extra.push(g);m.geometry=g;return m;}
 // Accessible passenger lounge with an unobstructed central route.
 box(-14,-.12,0,12,.24,12,'#686f7b',false);box(-14,3.6,0,12,.18,12,'#e3e4df',false);
 for (const z of [.04, 1.96]) {
  box(-8, 1.54, z, .23, 3.08, .08, '#8695a0', false);
 }
 box(-8, 3.08, 1, .23, .085, 2, '#8695a0', false);
 box(-8, .013, 1, .32, .026, 1.84, '#adb8b8', false);
 box(-13.7, .008, .9, 10.9, .016, 1.5, '#526472', false);
 for (const z of [.12, 1.68]) {
  box(-13.7, .018, z, 10.9, .012, .045, '#b9a887', false);
 }
 box(-20,1.8,0,.18,3.6,12,'#d6dddb');box(-14,1.8,6,12,3.6,.18,'#d6dddb');
 box(-14,.55,-6,12,1.1,.15,'#d6dddb');box(-14,3.35,-6,12,.5,.15,'#d6dddb',false);
 // Interior-facing trim frames the existing window openings.
 box(-14, 1.105, -5.91, 11.85, .075, .21, '#c2b39b', false);
 box(-14, 3.06, -5.92, 11.85, .11, .2, '#8298a0', false);
 box(-14, .26, -5.91, 11.84, .29, .03, '#73888d', false);
 for (let x = -20; x <= -8; x += 2) {
  box(x, 2.1, -6, .08, 2.4, .12, '#354e63', false);
  box(x, 2.09, -5.907, .16, 1.94, .08, '#a2b2b2', false);
 }
 for (const x of [-11,-16]) {
  box(x, .012, -3.28, 3.42, .012, 2.45, '#3f5967', false);
  box(x, .022, -2.06, 3.42, .01, .06, '#ab9b7d', false);
 }
 for(const x of [-11,-16])for(const z of [-3,3]){
  box(x,.45,z,2.6,.9,1.1,'#355579');box(x,1,z-.5,2.6,1.1,.16,'#355579');
  for (const dx of [-.8, 0, .8]) {
   box(x+dx,.935,z+.045,.755,.07,.88,'#5a7891',false);
   box(x+dx,1.21,z-.402,.75,.49,.055,'#4c6b87',false);
  }
  for(const dx of [-1.2,1.2])box(x+dx,.8,z,.16,.5,1,'#b39c7b',false);
  box(x,.5,z+1.25,1.4,1,.7,'#c3ae87');box(x,1.02,z+1.25,1.5,.08,.8,'#dec7a0',false);
  box(x,.84,z+1.601,1.34,.05,.024,'#8f7c62',false);
 }
 // Information/cafe counter and luggage shelves along the perimeter.
 box(-18.7,.65,2,1,1.3,4.5,'#a88d6c');box(-18.7,1.35,2,1.2,.1,4.6,'#ded7c5',false);
 for (const z of [.5, 2, 3.5]) {
  box(-18.188,.71,z,.026,.89,1.26,'#948069',false);
  box(-18.163,1.03,z,.032,.036,.27,'#bfc5bd',false);
 }
 for(const z of [.5,1.2,1.9])round(-18.7,1.5,z,.1,.25,'#e7e4d4');
 box(-18.7,1.8,-3,1,3.2,2,'#c6ccc5');
 for(const y of [.6,1.4,2.2]){
  box(-18.1,y,-3,.05,.05,2,'#5c7480',false);
  box(-18.137,y+.07,-3,.034,.09,1.9,'#85979d',false);
 }
 for(const x of [-11,-16])box(x,3.45,0,1.8,.08,.35,'#fff1c7',false);
 // Passenger weather deck benches and illustrative enclosed survival-equipment housings.
 for(const side of [-1,1]){box(side*6,.45,8.5,3,.9,.9,'#496879');box(side*6,1,8.9,3,1.1,.12,'#496879');box(side*7.5,.5,10.6,1.6,1,1,'#dadcd2');}
 // Passenger-ferry forward outlook, without tank pipes, containers or a PV cargo field.
 box(0,-.1,-25,16,.2,16,'#9caaa8',false);
 for(const x of [-6,6]){box(x,.65,-24,1.4,1.3,1.4,'#d7ded9');for(let n=0;n<5;n++)box(x-.5+n*.25,.7,-23.28,.06,.8,.025,'#5b737e',false);}
 // Additional machinery monitoring cabinets, illustrative only.
 for(const x of [16.5,18]){box(x,-2.3,3.7,1.2,2.6,.5,'#c2ced1');box(x,-1.65,3.41,.75,.5,.03,'#1d4855',false);for(let n=0;n<3;n++)round(x-.3+n*.3,-2.2,3.4,.05,.08,n===2?'#ddb75b':'#67b7a0');}
 return()=>extra.forEach(g=>g.dispose());
}
