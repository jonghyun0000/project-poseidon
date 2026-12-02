/** Routes describe the existing concept interior, never surveyed vessel coordinates. */
export type InteriorDestination='bridge'|'engine'|'cabin'|'special'|'towing-deck'|'luggage-area'|'cargo-deck'|'exit';
export interface InteriorPosition {x:number;z:number;opened:boolean}
type Point={x:number;y:number;z:number};
export type InteriorRoutePlan={readonly ids:readonly string[];readonly doorBlocked:boolean};
type Navigation={route:string;arrived:boolean;next:Point|null;destinationLabel:string;plan?:InteriorRoutePlan};
type Node=Point&{id:string;label:string;stair?:'bridge'|'engine'};
const compactIds=new Set(['asd','fcs']);
const specialLabels:Record<string,string>={aurora:'차량 갑판',stena:'여객 라운지',queen:'여객 살롱·독서 공간',okeanos:'연구·관측실',polarstern:'극지 연구·시료 공간',spartacus:'준설 관제·장비 점검',mayeda:'LNG 화물 관제·장비 점검'};
const asdTowingDeck:Node={id:'towing-deck',x:0,y:0,z:8,label:'선미 예인 장비 관람 지점'};
const fcsLuggageArea:Node={id:'luggage-area',x:2.9,y:0,z:2.55,label:'수하물 고정 구역 앞'};
const seatCargoDeck:Node={id:'cargo-deck',x:0,y:0,z:8,label:'화물 갑판 관람 지점'};
export function interiorDestinations(shipId:string):{id:InteriorDestination;label:string}[]{
 const cabin=shipId==='queen'?'객실':shipId==='fcs'?'작업자 객실':'생활 공간';
 const destinations:{id:InteriorDestination;label:string}[]=[
  {id:'bridge',label:'선교'},{id:'engine',label:'기관실'},{id:'cabin',label:cabin},
 ];
 if(specialLabels[shipId])destinations.push({id:'special',label:specialLabels[shipId]+' 입구'});
 if(shipId==='asd')destinations.push({id:'towing-deck',label:asdTowingDeck.label});
 if(shipId==='fcs')destinations.push({id:'luggage-area',label:fcsLuggageArea.label});
 if(shipId==='seat')destinations.push({id:'cargo-deck',label:seatCargoDeck.label});
 destinations.push({id:'exit',label:'외부 출입문'});
 return destinations;
}
function layout(shipId:string){
 const compact=compactIds.has(shipId),scale=1,h=compact?2.4:3.6,cabinZ=compact?2:1;
 const cabinX=compact?-2.6*scale:-3.5;
 const nodes:Node[]=[
  {id:'outside',x:0,y:0,z:7,label:'외부 갑판'},
  {id:'door-out',x:0,y:0,z:5.6,label:'출입문 바깥쪽'},
  {id:'door-in',x:0,y:0,z:4.3,label:'출입문 안쪽'},
  {id:'corridor',x:0,y:0,z:cabinZ,label:'중앙 복도'},
  {id:'bridge-bottom',x:0,y:0,z:compact?-1:-2,label:'선교 계단 입구',stair:'bridge'},
  {id:'bridge-top',x:0,y:h,z:compact?-5:-8,label:'선교 계단 위쪽',stair:'bridge'},
  {id:'bridge',x:0,y:h,z:compact?-6:-9,label:'선교'},
  {id:'engine-turn',x:0,y:0,z:3.5,label:'기관실 계단 갈림길'},
  {id:'engine-start',x:compact?3*scale:2,y:0,z:3.5,label:'기관실 계단 위쪽',stair:'engine'},
  {id:'engine-end',x:compact?3*scale:8.8,y:-h,z:compact?10.7:3.5,label:'기관실 계단 아래쪽',stair:'engine'},
  {id:'engine',x:compact?0:9.2,y:-h,z:compact?10.7:3.5,label:'기관실'},
  {id:'cabin',x:cabinX,y:0,z:cabinZ,label:interiorDestinations(shipId).find(d=>d.id==='cabin')!.label},
 ];
 const edges:[string,string][]=[['outside','door-out'],['door-out','door-in'],['door-in','engine-turn'],['engine-turn','corridor'],['corridor','bridge-bottom'],['bridge-bottom','bridge-top'],['bridge-top','bridge'],['engine-turn','engine-start'],['corridor','cabin']];
 // The compact engine stair runs aft; a level landing precedes its slope.
 if(compact){nodes.push({id:'engine-lip',x:3*scale,y:0,z:4,label:'기관실 계단 시작',stair:'engine'});edges.push(['engine-start','engine-lip'],['engine-lip','engine-end']);}
 else edges.push(['engine-start','engine-end']);
 edges.push(['engine-end','engine']);
 if(specialLabels[shipId]){nodes.push({id:'special',x:-9.2,y:0,z:1,label:specialLabels[shipId]+' 입구'});edges.push(['cabin','special']);}
 if(shipId==='asd'){
  nodes.push(asdTowingDeck);
  edges.push(['outside',asdTowingDeck.id]);
 }
 if(shipId==='fcs'){
  nodes.push(fcsLuggageArea);
  edges.push(['corridor',fcsLuggageArea.id]);
 }
 if(shipId==='seat'){
  nodes.push(seatCargoDeck);
  edges.push(['outside',seatCargoDeck.id]);
 }
 return {nodes,edges,compact,scale,h};
}
const layouts=new Map<string,ReturnType<typeof layout>>();
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
function projection(p:Point,a:Point,b:Point){
 const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy+(p.z-a.z)*dz)/(dx*dx+dy*dy+dz*dz)));
 return {x:a.x+t*dx,y:a.y+t*dy,z:a.z+t*dz};
}
export function interiorNavigation(shipId:string,footY:number,target:InteriorDestination,position:InteriorPosition,includePlan=false):Navigation{
 const destination=interiorDestinations(shipId).find(d=>d.id===target);
 if(!destination)return {route:'현재 선박에서 지원하지 않는 목적지입니다.',arrived:false,next:null,destinationLabel:''};
 const p={x:position.x,y:footY,z:position.z};
 if(![p.x,p.y,p.z].every(Number.isFinite))return {route:'현재 위치를 확인할 수 없습니다.',arrived:false,next:null,destinationLabel:destination.label};
 let l=layouts.get(shipId);if(!l){l=layout(shipId);layouts.set(shipId,l);}
 const {nodes,edges,compact,scale,h}=l,map=new Map(nodes.map(n=>[n.id,n])),goal=target==='exit'?'outside':target;
 const onMain=Math.abs(footY)<.06;
 const arrived=target==='exit'?onMain&&p.z>=5.9&&Math.hypot(p.x,p.z-5)<2.5&&Math.abs(p.x)<1.25*scale:
  target==='bridge'?Math.abs(footY-h)<.06&&p.z<=(compact?-5.5:-8.5)&&p.z>(compact?-9.6:-15.6)&&Math.abs(p.x)<(compact?4.6*scale:7.6):
  target==='engine'?Math.abs(footY+h)<.06&&(compact?p.z>=10.5&&p.z<13.6&&Math.abs(p.x)<4.6*scale:p.x>=9&&p.x<19.5&&p.z> -5.5&&p.z<4.5):
  target==='towing-deck'?onMain&&Math.hypot(p.x-asdTowingDeck.x,p.z-asdTowingDeck.z)<=.4:
  target==='luggage-area'?onMain&&Math.hypot(p.x-fcsLuggageArea.x,p.z-fcsLuggageArea.z)<=.45:
  target==='cargo-deck'?onMain&&Math.hypot(p.x-seatCargoDeck.x,p.z-seatCargoDeck.z)<=.4:
  target==='special'?onMain&&p.x< -8.6&&p.x> -19.5&&Math.abs(p.z)<5.5:
  onMain&&(compact?p.x< -1.8*scale:p.x< -2.7&&p.x> -7.5)&&p.z<(compact?2.7:1.7)&&p.z> -4.6&&Math.abs(p.x)<(compact?4.6*scale:7.5);
 if(arrived)return {route:destination.label+'에 도착했습니다. 주변 통로에서 둘러보세요.',arrived:true,next:null,destinationLabel:destination.label};
 // Distances to the target on the existing connector graph; no player movement.
 const costs=new Map(nodes.map(n=>[n.id,n.id===goal?0:Infinity])),next=new Map<string,string>(),pending=new Set(nodes.map(n=>n.id));
 while(pending.size){let current='';for(const id of pending)if(!current||costs.get(id)!<costs.get(current)!)current=id;pending.delete(current);
  for(const [a,b]of edges){const other=a===current?b:b===current?a:null;if(!other||!pending.has(other))continue;const cost=costs.get(current)!+distance(map.get(current)!,map.get(other)!);if(cost<costs.get(other)!){costs.set(other,cost);next.set(other,current);}}
 }
 let nearest:[string,string]=edges[0],nearestPoint=projection(p,map.get(nearest[0])!,map.get(nearest[1])!),nearestDistance=Infinity;
 for(const edge of edges){const projected=projection(p,map.get(edge[0])!,map.get(edge[1])!),d=distance(p,projected);if(d<nearestDistance){nearestDistance=d;nearest=edge;nearestPoint=projected;}}
 let id=nearest.reduce((a,b)=>distance(nearestPoint,map.get(a)!)+costs.get(a)!<=distance(nearestPoint,map.get(b)!)+costs.get(b)!?a:b);
 const routeIds=[id];while(next.has(id)){id=next.get(id)!;routeIds.push(id);}
 while(routeIds.length>1&&distance(p,map.get(routeIds[0])!)<.45)routeIds.shift();
 const node=map.get(routeIds[0])!;
 const crossingDoor=routeIds.includes('door-in')&&p.z>5||routeIds.includes('door-out')&&p.z<5;
 if(crossingDoor&&!position.opened&&Math.hypot(p.x,p.z-5)<2.5)return {route:'출입문을 먼저 여세요. 문 근처에서 E 또는 출입문 열기를 누르세요.',arrived:false,next:{x:0,y:0,z:5},destinationLabel:destination.label,...(includePlan?{plan:{ids:routeIds,doorBlocked:true}}:{})};
 const rise=node.y-p.y,dx=node.x-p.x,dz=node.z-p.z;
 const direction=Math.abs(dx)>Math.abs(dz)?dx<0?'왼쪽':'오른쪽':dz<0?'앞쪽':'뒤쪽';
 const stair=node.stair&&Math.abs(rise)>.08?`${node.stair==='bridge'?'선교':'기관실'} 연결 계단을 ${rise>0?'올라가세요':'내려가세요'}. `:'';
 const route=stair||`${direction}으로 이동해 ${node.label}${node.label.endsWith('쪽')?'에':'까지'} 가세요. `;
 return {route:route+`다음 연결점까지 약 ${distance(p,node).toFixed(1)} m · 선내 모델 기준`,arrived:false,next:{x:node.x,y:node.y,z:node.z},destinationLabel:destination.label,...(includePlan?{plan:{ids:routeIds,doorBlocked:false}}:{})};
}

/** Detached read-only view of the same concept connector graph used by guidance. */
export function interiorConnectorGraph(shipId:string){
 const l=layout(shipId);
 return {height:l.h,nodes:l.nodes.map(n=>({...n})),edges:l.edges.map(([a,b])=>[a,b] as const)};
}
