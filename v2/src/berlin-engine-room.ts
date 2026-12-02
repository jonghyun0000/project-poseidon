import * as T from 'three';
type Box=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,solid?:boolean)=>T.Mesh;
export function addEngineStairDetails(box: Box, steel: string, edge: string) {
 const run = 6;
 const rise = 3.6;
 for (const z of [2.5, 4.5]) {
  const rail = box(5, -.69, z, Math.hypot(run, rise), .075, .075, steel, false);
  rail.rotation.z = -Math.atan2(rise, run);
  for (const [x, y, direction] of [[2, 0, -1], [8, -3.6, 1]] as const) {
   box(x + direction * .19, y + 1.11, z, .38, .075, .075, steel, false);
   box(x + direction * .36, y + .55, z, .06, 1.12, .06, steel, false);
  }
 }
 // Riser faces and bulkhead joins close the view below the stair.
 for (let step = 0; step < 18; step++) {
  box(2 + step / 3, -(step + .5) * .2, 3.5, .025, .2, 1.8, '#516a77', false);
 }
 box(1.96, -1.8, 3.5, .08, 3.6, 2.18, '#55717c', false);
 box(8.04, -1.8, 4.775, .08, 3.6, .45, '#55717c', false);
 box(7.97, -3.37, 2.55, .1, .46, .11, '#55717c', false);
 box(1.91, .006, 3.5, .15, .012, 1.3, edge, false);
 box(8.26, -3.594, 3.5, .14, .012, 1.55, edge, false);
 for (const z of [2.57, 4.43]) {
  box(7.83, -3.475, z, .38, .25, .18, '#55717c', false);
 }
}

export function addEngineServiceAisle(box: Box, edge: string) {
 for (const z of [-3.9, -2.7, -1.5, -.3, .9, 2.1]) {
  box(16.3, -3.594, z, .055, .012, .56, edge, false);
 }
}

/** Illustrative machinery and access, not the vessel's surveyed machinery arrangement. */
export function buildBerlinEngineRoom(box:Box,cylinders=6,berlinDetail=false){
 const curved:T.BufferGeometry[]=[];
 function pipe(x:number,y:number,z:number,r:number,length:number,color:string,axis:'x'|'y'|'z'='y'){
  const mesh=box(x,y,z,r*2,length,r*2,color,false);const g=new T.CylinderGeometry(r,r,length,16);curved.push(g);mesh.geometry=g;
  if(axis==='x')mesh.rotation.z=Math.PI/2;if(axis==='z')mesh.rotation.x=Math.PI/2;return mesh;
 }
 const floor=-3.6;
 // Open stairwell in the ground deck: eighteen treads and guards.
 for(let i=0;i<18;i++){const x=2+(i+.5)/3,y=-(i+1)*.2;box(x,y-.08,3.5,1/3,.16,1.8,'#7b929b',false);box(x+.15,y+.02,3.5,.03,.04,1.8,'#e2bb56',false);for(const z of [2.5,4.5])pipe(x,y+.55,z,.035,1.1,'#d4dedd');}
 for(const z of [2.45,4.55])box(5,-1.8,z,6,3.6,.1,'#55717c',false);
 box(14,floor-.15,-.5,12,.3,11,'#425760',false);box(14,.15,-.5,12,.3,11,'#c8d5d4',false);
 for(const z of [-6,5])box(14,-1.8,z,12,3.6,.18,'#adbfbe');box(20,-1.8,-.5,.18,3.6,11,'#adbfbe');
 // Left wall has an opening aligned with the stair landing.
 box(8,-1.8,-1.8,.18,3.6,8.4,'#adbfbe');
 // Main engine foundation, cylinder heads, service covers and inspection fasteners.
 box(14,floor+.2,-1,3.2,.4,6.8,'#273f49');box(14,floor+1,-1,2.6,1.6,6.3,'#397c72');
 for(let i=0;i<cylinders;i++){const z=-3.5+i*(cylinders===7?.9:1);
  pipe(14,floor+2,z,.46,.65,'#72878a');pipe(14,floor+2.4,z,.22,.18,'#acb6ad');
  box(12.65,floor+.9,z,.12,.8,.7,'#b4c0b8',false);
  for(const y of [floor+.6,floor+1.2])for(const dz of [-.23,.23])pipe(12.56,y,z+dz,.04,.06,'#354c58','x');
  pipe(15.5,floor+2.25,z,.08,1.3,'#d1b557','x');
 }
 pipe(15.8,floor+2.25,-1,.16,6.6,'#bf9b42','z');pipe(14,-.6,-1,.3,6.8,'#9ba6a6','z');
 // Two auxiliary generator sets; clear service aisle between machines.
 for(const z of [-3,0]){box(18,floor+.2,z,2,.4,2.2,'#293d49');box(18,floor+.8,z,1.4,1.2,1.8,'#458578');pipe(18,floor+1.05,z+.9,.45,.7,'#617c8a','z');}
 // Cooling manifold and valve wheels, separated from the main walking path.
 for(const [x,color]of [[9.1,'#397cb1'],[9.5,'#b66b42']]as const){pipe(x,-.65,-.8,.12,7.4,color,'z');for(const z of [-3,0]){pipe(x,-1.6,z,.09,1.9,color);const wheel=box(x,-1.7,z+.15,.4,.4,.06,'#c94339',false);const g=new T.TorusGeometry(.22,.035,8,20);curved.push(g);wheel.geometry=g;}}
 // Electrical cabinets with door splits, meters, status lights and handles.
 for(const x of [10,11.2,12.4]){box(x,-2.3,-5.4,1,2.6,.5,'#d2d6c9');box(x,-1.65,-5.12,.6,.4,.03,'#163d46',false);for(let n=0;n<3;n++)pipe(x-.2+n*.2,-2.1,-5.1,.04,.04,n===2?'#d6a148':'#5aaa78','z');box(x+.32,-2.7,-5.1,.04,.25,.06,'#4c6168',false);}
 for (const x of [10.5, 16.5]) for (const z of [-3, 2]) {
  const fixture = box(x, -.08, z, 1.3, .08, .3, '#fff2cb', false);
  if (berlinDetail) {
   const diffuser = fixture.material as T.MeshStandardMaterial;
   diffuser.emissive.set('#fff2dd');
   diffuser.emissiveIntensity = .72;
   diffuser.metalness = 0;

   // Aim from the existing diffuser into the compartment. The bounded cone
   // reaches the inspection aisle without illuminating the deck above it.
   const light = new T.SpotLight('#fff1dd', 18, 6, Math.PI * .39, .65, 2);
   light.position.y = -.045;
   light.target.position.y = -1;
   light.add(light.target);
   fixture.add(light);
  }
 }
 // Service walkway paint and a fire extinguisher near the stair exit.
 for(let z=-5;z<4;z++)box(11,floor+.015,z,.08,.03,.65,'#e6bd54',false);
 pipe(8.7,-2.8,4.6,.16,.7,'#bc4036');box(8.7,-2.35,4.6,.3,.12,.15,'#263c46',false);
 if (berlinDetail) {
  const cover = '#a0b9ad', edge = '#2d514d', fastener = '#d5ded8';
  for (let i=0;i<cylinders;i++) {
   const z=-3.5+i;
   box(12.583,floor+.9,z,.025,.64,.56,cover,false);
   box(12.563,floor+.9,z,.015,.43,.38,edge,false);
   for (const side of [-1,1]) {
    pipe(12.546,floor+.9,z+side*.23,.055,.033,fastener,'x');
   }
   box(12.544,floor+1.1,z,.018,.08,.18,'#d6b55d',false);
  }
  // Flanged joints and saddles make the existing runs legible from the aisle.
  for (const z of [-3.3,-.8,1.7]) {
   pipe(14,-.6,z,.35,.11,'#617983','z');
   box(14,-.29,z,.14,.46,.15,'#6a8289',false);
   pipe(9.1,-.65,z,.155,.08,'#b8cbd0','z');
   pipe(9.5,-.65,z,.155,.08,'#b8cbd0','z');
  }
  for (const z of [-3,0]) {
   box(17.286,floor+.78,z,.028,.57,.95,'#284e49',false);
   for (let slot=0;slot<5;slot++) {
    box(17.264,floor+.56+slot*.095,z,.017,.035,.79,'#708b81',false);
   }
   box(17.29,floor+1.11,z,.024,.15,.41,'#d6b55d',false);
  }
 }
 return ()=>curved.forEach(g=>g.dispose());
}
