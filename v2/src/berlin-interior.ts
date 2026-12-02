import * as T from 'three';
import {buildMayedaInterior} from './mayeda-interior';
import {buildSpartacusInterior} from './spartacus-interior';
import {buildPolarsternInterior} from './polarstern-interior';
import {buildOkeanosInterior} from './okeanos-interior';
import {buildQueenInterior} from './queen-interior';
import {buildStenaInterior} from './stena-interior';
import {buildAuroraInteriorDetails} from './aurora-interior';
import {buildTankerDeck} from './seatriumph-interior';
import {addEngineServiceAisle, addEngineStairDetails, buildBerlinEngineRoom} from './berlin-engine-room';
type Box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,solid?:boolean)=>T.Mesh;

function addBerlinBridgeDetails(box: Box) {
 const handrail = '#9baeb9';
 const rise = 3.6;
 const run = 6;
 for (const x of [-1.7, 1.7]) {
  const rail = box(x, 1.18 + rise / 2, -5, .065, .07, Math.hypot(rise, run), handrail, false);
  rail.rotation.x = Math.atan2(rise, run);
 }
 // Match the edge of the upper floor while leaving the stair opening clear.
 for (const side of [-1, 1]) {
  for (const x of [1.7, 3.75, 5.8, 7.85]) {
   box(side * x, 4.18, -8.03, .065, 1.16, .065, handrail, false);
  }
  for (const y of [4.2, 4.78]) {
   box(side * 4.775, y, -8.03, 6.21, .065, .065, handrail, false);
  }
 }
 box(0, 3.605, -8.22, 2.9, .01, .12, '#e5b858', false);
 box(0, 3.605, -10.25, 13.8, .01, 3.5, '#34454c', false);
 for (const x of [-6.95, 6.95]) {
  box(x, 3.611, -10.25, .04, .009, 3.5, '#9aabad', false);
 }
}

function addBerlinConsoleDetails(box: Box, x: number) {
 const trim = '#6d838e';
 box(x, 4.712, -13.8, 2.02, .024, 1.02, '#41606b', false);
 box(x, 4.57, -13.289, 1.94, .055, .022, trim, false);
 for (const side of [-1, 1]) {
  box(x + side * .59, 4.31, -13.292, .52, .26, .025, '#304c56', false);
  box(x + side * .59, 4.38, -13.273, .18, .025, .016, trim, false);
  box(x + side * .34, 4.245, -12, .045, .035, .48, '#43525c', false);
 }
 box(x, 4.23, -12, .62, .047, .61, '#4a606b', false);
 box(x, 4.55, -11.758, .58, .64, .032, '#415764', false);
 box(x, 3.86, -12, .17, .45, .17, trim, false);
 box(x, 3.642, -12, .48, .072, .44, '#263c45', false);
}

const berlinRoutePlanner={x:2.8,y:4.83,z:-13.66,tilt:.23};
export const berlinRoutePlannerAnchor={
 x:berlinRoutePlanner.x,
 y:berlinRoutePlanner.y+.083,
 z:berlinRoutePlanner.z,
};

export const berlinDemoWaypoints=[[120,440],[260,342],[424,334],[538,243],[658,136]] as const;
export function createBerlinRoutePlannerDisplay(){
 const canvas=document.createElement('canvas');
 canvas.width=1024;
 canvas.height=512;
 drawBerlinRoutePlannerDisplay(canvas);
 return canvas;
}
export function drawBerlinRoutePlannerDisplay(canvas:HTMLCanvasElement,selected?:number){
 const context=canvas.getContext('2d');
 if(!context)return;
 context.fillStyle='#112d3b';
 context.fillRect(0,0,1024,512);
 context.fillStyle='#21434c';
 context.fillRect(22,68,704,420);
 context.fillStyle='#76958a';
 context.beginPath();
 context.moveTo(22,68);
 context.lineTo(385,68);
 context.lineTo(305,154);
 context.lineTo(385,210);
 context.lineTo(152,248);
 context.lineTo(106,380);
 context.lineTo(22,341);
 context.fill();
 context.strokeStyle='#50757d';
 context.lineWidth=2;
 for(let i=0;i<6;i++){
  context.beginPath();
  context.moveTo(45,106+i*64);
  context.lineTo(706,106+i*64);
  context.stroke();
 }
 const route=berlinDemoWaypoints;
 context.strokeStyle='#ffd37c';
 context.lineWidth=13;
 context.beginPath();
 for(const [index,[px,py]] of route.entries()){
  if(index===0)context.moveTo(px,py);
  else context.lineTo(px,py);
 }
 context.stroke();
 if(selected!==undefined&&route[selected]&&route[selected+1]){
  const [fromX,fromY]=route[selected], [toX,toY]=route[selected+1];
  context.strokeStyle='#64e5ee';
  context.lineWidth=18;
  context.beginPath();
  context.moveTo(fromX,fromY);
  context.lineTo(toX,toY);
  context.stroke();
 }
 context.font='bold 35px sans-serif';
 for(const [index,[px,py]] of route.entries()){
  context.fillStyle=index===selected?'#64e5ee':'#fcf5dc';
  context.beginPath();
  context.arc(px,py,index===selected?21:12,0,2*Math.PI);
  context.fill();
  context.fillText(String(index+1),px+19,py-9);
 }
 context.fillStyle='#c6e7e5';
 context.font='bold 39px sans-serif';
 context.fillText('ROUTE PLAN',26,49);
 context.fillStyle='#ffd37c';
 context.fillText('DEMO',875,49);
 context.font='bold 33px sans-serif';
 for(const [index,label] of ['WAYPOINTS','ROUTE','SCALE'].entries()){
  const py=82+index*133;
  context.fillStyle='#315664';
  context.fillRect(746,py,256,98);
  context.fillStyle='#d9f1ec';
  context.fillText(label,766,py+61);
 }
}

function addBerlinRoutePlanner(box: Box) {
 const {x,y,z,tilt}=berlinRoutePlanner;
 const housing=box(x,y,z,1.22,.11,.63,'#243943',false);
 housing.rotation.x=tilt;
 const screen=box(x,y+.062,z,1.10,.018,.53,'#ffffff',false);
 screen.rotation.x=tilt;
 const canvas=createBerlinRoutePlannerDisplay();
 const texture=new T.CanvasTexture(canvas);
 texture.colorSpace=T.SRGBColorSpace;
 const material=screen.material as T.MeshStandardMaterial;
 material.map=texture;
 material.emissive.set('#ffffff');
 material.emissiveMap=texture;
 material.emissiveIntensity=.35;
 for(const offset of [-.44,-.29,-.14]){
  const key=box(x+offset,y+.022,z+.29,.085,.027,.034,'#6f8c99',false);
  key.rotation.x=tilt;
 }
}

function addBerlinEntryDetails(box: Box, door: T.Mesh) {
 const frame = '#748992';
 for (const x of [-1.04, 1.04]) {
  box(x, 1.17, 5, .09, 2.34, .32, frame, false);
 }
 box(0, 2.35, 5, 2.17, .1, .32, frame, false);
 box(0, .012, 5, 1.98, .024, .39, '#8b9ba2', false);
 box(0, 2.46, 5.14, 2.96, .09, .14, '#465b64', false);
 box(0, .008, 6.66, 1.86, .016, 2.85, '#3a5059', false);
 box(0, .008, 3.45, 1.86, .016, 2.67, '#536469', false);
 for (const x of [-.89, .89]) {
  box(x, .018, 6.66, .035, .012, 2.85, '#c1a462', false);
 }
 for (const z of [4.914, 5.086]) {
  door.attach(box(0, .22, z, 1.76, .23, .015, '#79603c', false));
  door.attach(box(0, 1.78, z, 1.65, .045, .015, '#d0aa62', false));
 }
}

function addBerlinCabinDetails(box: Box) {
 const frame = '#819396';
 for (const z of [.04, 1.96]) {
  box(-2, 1.16, z, .22, 2.32, .075, frame, false);
 }
 box(-2, 2.34, 1, .22, .095, 2, frame, false);
 box(-2.05, .012, 1, .38, .024, 1.84, '#9da5a2', false);
 box(-4.55, .008, .54, 4.5, .016, 2.8, '#536369', false);

 for (const side of [-1, 1]) {
  const bed = side * 6;
  box(bed, .856, -1.72, 1.8, .08, 2.28, '#82989b', false);
  box(bed, .975, -3.71, 1.88, .63, .09, '#624e41', false);
  box(bed, .43, -.242, 1.48, .19, .03, '#6e5c4e', false);

  const desk = side * 4;
  box(desk, 1.455, -3.9, 1.53, .03, .82, '#aa9078', false);
  box(desk + side * .43, .96, -3.485, .48, .22, .035, '#736657', false);
  box(desk + side * .43, .99, -3.46, .18, .035, .026, frame, false);
  box(desk, 1.47, -3.78, .36, .022, .14, '#394b51', false);
 }
 for (const x of [-6.48, -5.52]) {
  box(x, 1.16, 2.634, .91, 1.97, .035, '#806e5b', false);
 }
 for (const x of [-6.11, -5.89]) {
  box(x, 1.12, 2.606, .032, .19, .035, frame, false);
 }
}

function addBerlinEngineDetails(box: Box) {
 const steel = '#a2b5bb';
 for (const z of [2.5, 4.5]) {
  const rail = box(5, -.69, z, Math.hypot(6, 3.6), .075, .075, steel, false);
  rail.rotation.z = -Math.atan2(3.6, 6);
  for (const [edgeX, landingY, direction] of [[2, 0, -1], [8, -3.6, 1]] as const) {
   box(edgeX + direction * .18, landingY + 1.11, z, .36, .075, .075, steel, false);
   box(edgeX + direction * .34, landingY + .55, z, .06, 1.12, .06, steel, false);
  }
 }
 // Close the riser faces visually while keeping the existing walk surface.
 for (let step = 0; step < 18; step++) {
  const x = 2 + step / 3;
  const y = -(step + .5) * .2;
  box(x, y, 3.5, .025, .2, 1.8, '#516a77', false);
 }
 // Join the stair stringers to the adjoining bulkheads below the deck.
 box(1.96, -1.8, 3.5, .08, 3.6, 2.18, '#55717c', false);
 box(8.04, -1.8, 4.775, .08, 3.6, .45, '#55717c', false);
 box(7.97, -3.37, 2.55, .10, .46, .11, '#55717c', false);
 // Flush marking on the upper landing, before the first tread.
 box(1.91, .006, 3.5, .15, .012, 1.3, '#d5ad52', false);
 box(8.26, -3.587, 3.5, .14, .026, 1.55, '#d5ad52', false);
 for (const x of [10.25, 11.65]) {
  box(x, -3.592, -.6, .035, .016, 6.7, '#b6a167', false);
 }
 // Center marks stay between the main engine and generator foundations.
 for (const z of [-3.9, -2.7, -1.5, -.3, .9, 2.1]) {
  box(16.3, -3.594, z, .055, .012, .56, '#d5ad52', false);
 }
 for (const z of [-3.4, -1.2, 1]) {
  box(12.387, -3.36, z, .028, .19, .82, '#64777c', false);
 }
 for (const x of [10, 11.2, 12.4]) {
  box(x, -1.27, -5.13, .56, .17, .048, '#526a70', false);
  box(x, -1.25, -5.098, .32, .035, .022, '#c0b986', false);
 }
}

function addEngineReturnSign(box: Box, lower = false) {
 const canvas = document.createElement('canvas');
 canvas.width = 384;
 canvas.height = 192;
 const context = canvas.getContext('2d');
 if (!context) return;

 context.fillStyle = '#173745';
 context.fillRect(0, 0, canvas.width, canvas.height);
 context.strokeStyle = '#a3c2b8';
 context.lineWidth = 4;
 context.strokeRect(8, 8, 368, 176);
 context.fillStyle = '#e9f0e8';
 context.font = 'bold 82px sans-serif';
 context.fillText('←', 26, 115);
 context.font = 'bold 48px sans-serif';
 context.fillText('갑판 복귀', 135, 85);
 context.font = 'bold 26px sans-serif';
 context.fillText('TO MAIN DECK', 135, 132);

 // Mount on the engine-room side of the bulkhead, beside the stair opening.
 const sign = lower
  ? box(8.115, -2.35, 2.15, .88, .44, .035, '#ffffff', false)
  : box(8.115, -1.03, 1.8, 1.18, .59, .035, '#ffffff', false);
 sign.rotation.y = Math.PI / 2;
 const texture = new T.CanvasTexture(canvas);
 texture.colorSpace = T.SRGBColorSpace;
 const material = sign.material as T.MeshStandardMaterial;
 material.map = texture;
 material.emissive.set('#ffffff');
 material.emissiveMap = texture;
 material.emissiveIntensity = .35;
}

function addBerlinWayfinding(box: Box) {
 const canvas = document.createElement('canvas');
 canvas.width = 768;
 canvas.height = 240;
 const context = canvas.getContext('2d');
 if (!context) return;

 context.fillStyle = '#173745';
 context.fillRect(0, 0, canvas.width, canvas.height);
 context.fillStyle = '#e9f0e8';
 const directions = [
  ['↑', '선교', 'BRIDGE'],
  ['←', '생활실', 'CREW CABINS'],
  ['→', '기관실', 'ENGINE ROOM'],
 ];
 for (const [index, [arrow, label, english]] of directions.entries()) {
  const baseline = 59 + index * 74;
  context.font = 'bold 56px sans-serif';
  context.fillText(arrow, 30, baseline);
  context.fillText(label, 128, baseline);
  context.font = 'bold 35px sans-serif';
  context.fillText(english, 395, baseline);
 }

 const sign = box(0, 2.75, -1.91, 2.35, .735, .038, '#ffffff', false);
 const texture = new T.CanvasTexture(canvas);
 texture.colorSpace = T.SRGBColorSpace;
 const material = sign.material as T.MeshStandardMaterial;
 material.map = texture;
 material.emissive.set('#ffffff');
 material.emissiveMap = texture;
 material.emissiveIntensity = .32;
}

/** Walkable design proposal, not an as-built interior survey. */
export function buildBerlinInterior(box:Box,profile:'berlin'|'seatriumph'|'aurora'|'stena'|'queen'|'okeanos'|'polarstern'|'spartacus'|'mayeda'='berlin'){
 const steel='#c3d0d1',deck='#47636b',wood='#8c735b';
 // Exterior promenade and continuous ground deck.
 box(-4,-.12,3,12,.24,18,deck,false);box(9,-.12,3,2,.24,18,deck,false);box(5,-.12,-1.75,6,.24,8.5,deck,false);box(5,-.12,8.25,6,.24,7.5,deck,false);
 for(const side of [-1,1]){
  const sideOpening = (profile === 'aurora' || profile === 'stena' || profile === 'queen' || profile === 'okeanos' || profile === 'polarstern' || profile === 'spartacus' || profile === 'mayeda') && side < 0;
  for(let z=-5;z<12;z+=1.5){
   if(sideOpening && z>0 && z<2) continue;
   box(side*9.6,.55,z,.07,1.1,.07,'#e5dfbc',false);
  }
  if(sideOpening){
   for(const z of [0,2]) box(-9.6,.55,z,.07,1.1,.07,'#e5dfbc',false);
   box(-9.6,1.05,-3,.08,.08,6,'#e5dfbc',false);
   box(-9.6,1.05,7,.08,.08,10,'#e5dfbc',false);
  }else box(side*9.6,1.05,3,.08,.08,18,'#e5dfbc',false);
  if((profile==='aurora'||profile==='stena'||profile==='queen'||profile==='okeanos'||profile==='polarstern'||profile==='spartacus'||profile==='mayeda')&&side<0){
   box(-9.9,1,-3,.15,2,6,deck);
   box(-9.9,1,7,.15,2,10,deck);
  }else box(side*9.9,1,3,.15,2,18,deck);
 }
 box(0,1,11.8,20,2,.15,deck);
 // Entry bulkhead with a two metre opening. Door slides visibly aside.
 for(const x of [-4.5,4.5])box(x,1.6,5,7,3.2,.2,steel);
 box(0,2.85,5,2,.7,.2,steel,false);
 const door=box(0,1.15,5,1.9,2.3,.16,'#b27836',false);const handle=box(.65,1.15,5.12,.08,.35,.06,'#e8d9a1',false);door.attach(handle);
 if (profile === 'berlin') addBerlinEntryDetails(box, door);
 for(const side of [-1,1]){
 if((profile==='aurora'||profile==='stena'||profile==='queen'||profile==='okeanos'||profile==='polarstern'||profile==='spartacus'||profile==='mayeda')&&side<0){box(-8,1.6,-3,.2,3.2,6,steel);box(-8,1.6,3.5,.2,3.2,3,steel);}else box(side*8,1.6,-.5,.2,3.2,11,steel);
 box(side*5,3.25,0,6,.15,10,'#e0e6e2',false);box(side*5,3.13,0,1.4,.06,.35,'#fff5cd',false);
 // Corridor partitions have open cabin entrances at z=1.
 if(side<0)box(side*2,1.6,3.5,.15,3.2,3,steel);else{box(2,1.6,2.15,.15,3.2,.3,steel);box(2,1.6,4.85,.15,3.2,.3,steel);}box(side*2,1.6,-2.5,.15,3.2,5,steel);
 box(side*5,1.6,-5,6,3.2,.15,steel);
 box(side*6,.35,-2,2,.7,3.5,wood);box(side*6,.77,-2,1.9,.15,3.4,'#d4e1dc',false);box(side*6,.92,-3.2,1.5,.15,.7,'#f0eee3',false);
 if(side<0)box(side*6,1.1,3,2,2.2,.7,wood);box(side*4,.72,-3.9,1.5,1.44,.8,wood);
 box(side*4,1.65,-4.2,.8,.5,.07,'#213b46',false);
 }
 box(0,3.25,1.5,4,.15,7,'#e0e6e2',false);
 if (profile === 'berlin') {
  addBerlinCabinDetails(box);
  addBerlinWayfinding(box);
 }
 // Straight flight rises continuously, with visible treads and side guards.
 for(let i=0;i<18;i++){const h=(i+1)*.2;box(0,h/2,-2-(i+.5)/3,3,h,1/3,'#87989e',false);box(0,h+.015,-2-(i+1)/3,3,.03,.04,'#efcc72',false);}
 for(const x of [-1.7,1.7])for(let i=0;i<19;i++)box(x,i*.2+.6,-2-i/3,.06,1.2,.06,'#dae3df',false);
 // Upper landing and bridge; no floor across the stair opening.
 box(0,3.48,-12,16,.24,8,'#324b59',false);
 for(const x of [-8,8])box(x,5.1,-12,.2,3,8,steel);
 box(0,4.1,-16,16,1,.18,steel);box(0,6.45,-12,16,.16,8,'#dce4df',false);
 if (profile === 'berlin') addBerlinBridgeDetails(box);
 for(let x=-8;x<=8;x+=2)box(x,5.6,-16,.08,2,.12,'#263f4c',false);
 for(const x of [-5.5,-2.8,0,2.8,5.5]){
 box(x,4.15,-13.8,2,1.1,1,'#243f4a');box(x,4.9,-14,.95,.55,.1,'#152b39',false);
 // Radar rings, display bars and tangible panel buttons.
 const display=box(x,4.9,-13.93,.84,.43,.02,'#ffffff',false);
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;const ctx=canvas.getContext('2d')!;ctx.fillStyle='#08292d';ctx.fillRect(0,0,512,256);ctx.strokeStyle='#31bba5';
 for(let radius=25;radius<=95;radius+=25){ctx.beginPath();ctx.arc(130,130,radius,0,Math.PI*2);ctx.stroke();}ctx.beginPath();ctx.moveTo(30,130);ctx.lineTo(230,130);ctx.moveTo(130,30);ctx.lineTo(130,230);ctx.stroke();ctx.fillStyle='#b5f3df';ctx.font='18px monospace';ctx.fillText('CONCEPT / DEMO',260,42);ctx.fillText(profile==='berlin'?'BERLIN EXPRESS':profile==='aurora'?'HOEGH AURORA':profile==='stena'?'STENA HOLLANDICA':profile==='queen'?'QUEEN MARY 2':profile==='okeanos'?'OKEANOS EXPLORER':profile==='mayeda'?'AL MAYEDA':profile==='spartacus'?'SPARTACUS':profile==='polarstern'?'POLARSTERN':'SEATRIUMPH',260,75);ctx.fillText('NO LIVE DATA',260,110);for(let n=0;n<5;n++)ctx.fillRect(270,145+n*17,50+n*20,5);
 const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;const material=display.material as T.MeshStandardMaterial;material.map=texture;material.emissive.set('#ffffff');material.emissiveMap=texture;material.emissiveIntensity=.35;

 for(let n=0;n<5;n++)box(x-.6+n*.3,4.73,-13.45,.09,.04,.09,n===4?'#df8e58':'#cee3d7',false);
 box(x,4.15,-12,.65,.15,.65,'#192e3a');box(x,4.55,-11.7,.65,.8,.1,'#192e3a',false);
 if (profile === 'berlin') addBerlinConsoleDetails(box, x);
 }
 // Exterior cargo context belongs only to this concept, never the fleet model.
 if(profile==='berlin'){
  addBerlinRoutePlanner(box);
  for(let row=0;row<3;row++)for(let col=-3;col<=3;col++)box(col*2.5,1.2,-24-row*5,2.4,2.4,4.8,['#a64c39','#3e7680','#c1a36a'][(row+col+6)%3],false);
  addBerlinEngineDetails(box);
  addEngineReturnSign(box);
 }
 if (profile === 'seatriumph') {
  addEngineStairDetails(box, '#a6bcba', '#d2b465');
  addEngineServiceAisle(box, '#d2b465');
  addEngineReturnSign(box);
 }
 if (profile === 'aurora') {
  addEngineStairDetails(box, '#a6b8b6', '#d9b866');
  addEngineServiceAisle(box, '#d9b866');
  addEngineReturnSign(box);
 }
 if (profile === 'stena') {
  addEngineStairDetails(box, '#a9bcbf', '#d9b967');
  addEngineServiceAisle(box, '#d9b967');
  addEngineReturnSign(box, true);
 }
 if (profile === 'queen') {
  addEngineStairDetails(box, '#bec4ba', '#d8b571');
  addEngineServiceAisle(box, '#d8b571');
  addEngineReturnSign(box, true);
 }
 if (profile === 'okeanos') {
  addEngineStairDetails(box, '#a9bac4', '#d4b970');
  addEngineServiceAisle(box, '#d4b970');
  addEngineReturnSign(box, true);
 }
 if (profile === 'polarstern') {
  addEngineStairDetails(box, '#aebec3', '#d8ba74');
  addEngineServiceAisle(box, '#d8ba74');
  addEngineReturnSign(box, true);
 }
 if (profile === 'spartacus') {
  addEngineStairDetails(box, '#a7bcb2', '#d8ba70');
  addEngineServiceAisle(box, '#d8ba70');
  addEngineReturnSign(box, true);
 }
 if (profile === 'mayeda') {
  addEngineStairDetails(box, '#a5bac7', '#cdb36e');
  addEngineServiceAisle(box, '#cdb36e');
  addEngineReturnSign(box, true);
 }
 box(0,-5,-5,160,.1,160,'#247d94',false);
 const disposeDeck=profile==='seatriumph'?buildTankerDeck(box):profile==='aurora'?buildAuroraInteriorDetails(box):profile==='stena'?buildStenaInterior(box):profile==='queen'?buildQueenInterior(box):profile==='okeanos'?buildOkeanosInterior(box):profile==='mayeda'?buildMayedaInterior(box):profile==='spartacus'?buildSpartacusInterior(box):profile==='polarstern'?buildPolarsternInterior(box):()=>{};const disposeEngine=buildBerlinEngineRoom(box,profile==='seatriumph'?7:6,profile==='berlin');let opened=false;
 return {
  dispose(){disposeEngine();disposeDeck();},
  toggle(){opened=!opened;door.position.x=opened?2.05:0;return opened;},
  get opened(){return opened;},
  floor(x:number,z:number):number|null{
   if((profile==='aurora'||profile==='stena'||profile==='queen'||profile==='okeanos'||profile==='polarstern'||profile==='spartacus'||profile==='mayeda')&&x< -7.5&&x> -19.5&&z> -5.5&&z<5.5)return 0;
   if(x>=2&&x<8&&z>2.85&&z<4.15)return -(x-2)*.6;
   if(x>=8&&x<19.5&&z> -5.5&&z<4.5)return -3.6;
   if(Math.abs(x)>9.3||z>11.3||z< -15.6)return null;
   if(z>=-2)return 0;
   if(z> -8&&Math.abs(x)<1.35)return(-z-2)*.6;
   if(z<=-8&&Math.abs(x)<7.6)return 3.6;
   if(z>=-4.6&&Math.abs(x)>2.4&&Math.abs(x)<7.6)return 0;
   return null;
  },
  blocked(x:number,z:number){return !opened&&Math.abs(x)<1.25&&Math.abs(z-5)<.42;},
  zone(z:number,y:number,x=0){if(profile==='mayeda'&&x< -8)return '화물 관제 / 장비 점검 · 데모';if(profile==='spartacus'&&x< -8)return '준설 관제 / 장비 점검 · 데모';if(profile==='polarstern'&&x< -8)return '극지 연구 / 시료 공간 · 데모';if(profile==='okeanos'&&x< -8)return '연구 / 관측실 · 데모';if(profile==='queen'&&x< -8)return '여객 살롱 · 독서 공간';if(profile==='stena'&&x< -8)return '여객 라운지 · 샘플 구역';if(profile==='aurora'&&x< -8)return '차량 갑판 · 샘플 구역';if(profile==='queen'&&y>1.6&&y<1.7&&Math.abs(x)>2&&z<5)return '객실 통로';return y< -1.8?'기관실':y<1.6?'기관실 계단':y>4.9?'선교':z< -2?'계단 / 생활 공간':z<5?'복도 / 생활 공간':'외부 갑판';}
 };
}
