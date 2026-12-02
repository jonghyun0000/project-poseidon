import {boardingSupportFor} from './boarding-support';
import {interiorConnectorGraph,interiorDestinations,type InteriorDestination,type InteriorRoutePlan} from './interior-destinations';
type Point={x:number;y:number;z:number};
export type EquipmentSearchTarget='radar'|'planner'|'main-engine'|'generator'|'valve'|'manifold'|'cargo-valve'|'vehicle-walkway'|'vehicle-lashing'|'window-seat'|'cafe-counter'|'bookshelf'|'reading-seat'|'rov-console'|'rov-navigation'|'sample-bench'|'sample-fridge'|'cutter-console'|'slurry-display'|'lng-transfer'|'tank-monitor'|'watch-board'|'watch-console'|'tow-winch'|'tow-guide'|'crew-seat'|'luggage-restraint';
export type DestinationAction='선택'|'복귀'|'복원';
type Pose={x:number;z:number;footY:number;yaw:number;opened:boolean;target:InteriorDestination;floor:string;next:Point|null;arrived:boolean;canCancelReturn:boolean;destinationAction?:DestinationAction;equipmentTarget?:EquipmentSearchTarget;plan?:InteriorRoutePlan;boardingBearing?:string;boardingEntryText?:string};
/** Three floor columns are a connector diagram, never a vessel plan or geographic map. */
export function interiorMapPoint(point:Point,height:number){
 if(![point.x,point.y,point.z,height].every(Number.isFinite)||height<=0)return null;
 return {x:60+Math.max(0,Math.min(2,point.y/height+1))*120+point.x*2.6,y:36+(point.z+10)*4};
}
const doorZ=5;
type DoorCrossing='in'|'out';
/** This changes the cue only; route selection and door collision belong to the interior model. */
export function interiorDoorCrossing(p:Pick<Pose,'x'|'z'|'footY'|'target'|'opened'|'arrived'|'plan'>):DoorCrossing|undefined{
 if(!p.opened||p.arrived||!p.plan||p.plan.doorBlocked||!(Math.abs(p.footY)<.06&&Math.hypot(p.x,p.z-doorZ)<2.5))return;
 if(p.target==='exit'||p.target==='towing-deck'||p.target==='cargo-deck')return p.z<=doorZ&&p.plan.ids.includes('door-out')?'out':undefined;
 return p.z>=doorZ&&p.plan.ids.includes('door-in')?'in':undefined;
}
type ConnectorGraph=ReturnType<typeof interiorConnectorGraph>;
type Connector=ConnectorGraph['nodes'][number];
type Flight={from:Connector;to:Connector};
type StairCue={phase:'entry'|'moving'|'landing';flight:Flight};
export function interiorStairFlights({nodes,edges}:ConnectorGraph):Flight[]{
 const byId=new Map(nodes.map(n=>[n.id,n]));
 return edges.flatMap(([a,b])=>{
  const from=byId.get(a)!,to=byId.get(b)!;
  return from.stair&&from.stair===to.stair&&from.y!==to.y?[{from,to},{from:to,to:from}]:[];
 });
}
const floorAt=(y:number)=>y>0?'선교층':y<0?'기관실층':'주갑판';
/** Only announce a landing after tracking this flight; a nearby flat route is not a floor change. */
export function interiorStairCue(p:Pick<Pose,'x'|'z'|'footY'|'arrived'|'plan'>,flights:readonly Flight[],previous?:StairCue):StairCue|undefined{
 if(p.arrived||!p.plan||p.plan.doorBlocked||![p.x,p.z,p.footY].every(Number.isFinite))return;
 const [first,second]=p.plan.ids;
 const near=(n:Connector)=>Math.hypot(p.x-n.x,p.z-n.z)<1;
 const at=(n:Connector)=>Math.abs(p.footY-n.y)<.06;
 for(const flight of flights){
  const {from,to}=flight;
  if(first===from.id&&second===to.id&&at(from))return {phase:'entry',flight};
  if(first!==to.id)continue;
  const dx=to.x-from.x,dz=to.z-from.z;
  const t=Math.max(0,Math.min(1,((p.x-from.x)*dx+(p.z-from.z)*dz)/(dx*dx+dz*dz)));
  if(Math.hypot(p.x-from.x-t*dx,p.z-from.z-t*dz)>=1)continue;
  if(at(from)&&near(from))return {phase:'entry',flight};
  if(p.footY>Math.min(from.y,to.y)&&p.footY<Math.max(from.y,to.y)&&!at(to))return {phase:'moving',flight};
 }
 if(previous&&previous.phase!=='entry'&&near(previous.flight.to)){
  if(at(previous.flight.to))return {phase:'landing',flight:previous.flight};
  if(previous.phase==='moving'&&!at(previous.flight.from))return previous;
 }
}
/** The route omits connectors already reached, including the start of a flight in progress. */
export function interiorRemainingFloors(plan:InteriorRoutePlan,flights:readonly Flight[],active?:Flight):string[]{
 const ids=plan.ids,floors:string[]=[];
 if(active&&!(ids[0]===active.from.id&&ids[1]===active.to.id))floors.push(floorAt(active.to.y));
 for(let i=1;i<ids.length;i++){
  const flight=flights.find(f=>f.from.id===ids[i-1]&&f.to.id===ids[i]);
  if(flight)floors.push(floorAt(flight.to.y));
 }
 return floors;
}
export const INTERIOR_WALK_SPEED=2.4;
function measureInteriorRoute(position:Point,plan:InteriorRoutePlan|undefined,nodes:ReadonlyMap<string,Point>,arrived:boolean,includeConnectors=false){
 if(![position.x,position.y,position.z].every(Number.isFinite))return null;
 const cumulative:number[]=[];
 if(arrived)return {distance:0,horizontal:0,cumulative};
 if(!plan?.ids.length)return null;
 let distance=0,horizontal=0,previous=position;
 function addSegment(next:Point){
  const dx=next.x-previous.x,dy=next.y-previous.y,dz=next.z-previous.z;
  distance+=Math.hypot(dx,dy,dz);
  horizontal+=Math.hypot(dx,0,dz);
  previous=next;
 }
 for(const [index,id] of plan.ids.entries()){
  const node=nodes.get(id);
  if(!node)return null;
  if(index===0&&((id==='door-in'&&position.z>doorZ)||(id==='door-out'&&position.z<doorZ))){
   addSegment({x:0,y:0,z:doorZ});
  }
  addSegment(node);
  if(includeConnectors)cumulative.push(distance);
 }
 return Number.isFinite(distance)&&Number.isFinite(horizontal)?{distance,horizontal,cumulative}:null;
}
/** Estimate along the same connectors shown on the map, including vertical travel. */
export function interiorRouteDistance(position:Point,plan:InteriorRoutePlan|undefined,nodes:ReadonlyMap<string,Point>,arrived:boolean,horizontal=false):number|null{
 const measurement=measureInteriorRoute(position,plan,nodes,arrived);
 return measurement?(horizontal?measurement.horizontal:measurement.distance):null;
}
const cueDirections=['정면','왼쪽 앞','왼쪽','왼쪽 뒤','뒤','오른쪽 뒤','오른쪽','오른쪽 앞'] as const;
/** Direction is relative to the current camera yaw, not vessel heading or a compass. */
export function interiorNextCue(p:Pick<Pose,'x'|'footY'|'z'|'yaw'|'arrived'|'next'>,doorBlocked:boolean,stair:boolean,crossing?:DoorCrossing,stairCue?:StairCue,arrival?:{label:string;floor:string}){
 const unavailable={kind:'unavailable',direction:null,distance:null,text:'다음 연결점을 확인할 수 없습니다.'} as const;
 if(![p.x,p.footY,p.z,p.yaw].every(Number.isFinite))return unavailable;
 if(p.arrived)return {kind:'arrived',direction:null,distance:null,text:arrival?`${arrival.label} 도착 · ${arrival.floor}`:'도착 · 남은 연결점 없음'} as const;
 if(!p.next)return unavailable;
 const dx=p.next.x-p.x,dy=p.next.y-p.footY,dz=p.next.z-p.z,distance=Math.hypot(dx,dy,dz);
 if(!Number.isFinite(distance))return unavailable;
 const angle=Math.atan2(-dx,-dz)-p.yaw;
 const sector=Math.round(Math.atan2(Math.sin(angle),Math.cos(angle))/(Math.PI/4));
 const direction=Math.hypot(dx,dz)>.05?cueDirections[(sector+8)%8]:null;
 const kind=doorBlocked?'door':crossing?'door-crossing':stairCue?stairCue.phase==='entry'?'stairs-entry':stairCue.phase==='landing'?'stairs-landing':stairCue.flight.to.y>stairCue.flight.from.y?'stairs-up':'stairs-down':stair&&Math.abs(dy)>.08?dy>0?'stairs-up':'stairs-down':'connector';
 const stairName=stairCue?.flight.from.stair==='bridge'?'선교 계단':'기관실 계단';
 const floor=stairCue?floorAt(stairCue.flight.to.y):'';
 const action={door:'출입문 열기','door-crossing':crossing==='in'?'출입문 통과 · 선내로':'출입문 통과 · 갑판으로', 'stairs-entry':`${stairName} 입구 · ${floor} 방향`, 'stairs-landing':`${floor} 도달 · 다음 연결점`, 'stairs-up':stairCue?`${floor}까지 계단 오르기`:'계단 오르기', 'stairs-down':stairCue?`${floor}까지 계단 내려가기`:'계단 내려가기',connector:'다음 연결점'}[kind];
 return {kind,direction,distance,text:`${action} · ${direction?direction+' · ':''}${kind==='door-crossing'?'다음 연결점 ':''}약 ${distance.toFixed(1)} m (모델)`};
}
export function boardingEntryGuideText(p:Pick<Pose,'x'|'z'|'footY'|'yaw'|'arrived'|'target'|'opened'>) {
 if (p.target === 'exit' || p.target === 'towing-deck' || p.target === 'cargo-deck' || p.z <= doorZ || Math.abs(p.footY) >= .06) return '';
 const entrance = interiorNextCue({...p, next:{x:0,y:0,z:doorZ}}, false, false);
 if (entrance.distance === null) return '';
 const action = entrance.distance < 2.5 ? p.opened ? '선내로 통과' : '문 열기' : '';
 return `선내 출입문 · ${entrance.direction ? entrance.direction + ' · ' : ''}약 ${entrance.distance.toFixed(1)} m (모델)${action ? ' · ' + action : ''}`;
}
const compactPreferenceKey='poseidon.interior.compact-guide.v1';
let compactPreference=false;
try{
 compactPreference=window.sessionStorage.getItem(compactPreferenceKey)==='compact';
}catch{
 // Keep the in-memory preference when browser storage is unavailable.
}
export function mountInteriorMap(header:HTMLElement,footer:HTMLElement,guide:HTMLElement,shipId:string,clearInput:()=>void,selectDestination:(id:InteriorDestination,beginReturn?:boolean,action?:DestinationAction,equipmentTarget?:EquipmentSearchTarget)=>void,closeInterior:()=>void,cancelReturn:()=>void,openDoor:()=>void,canReturn:()=>boolean=()=>true){
 const graph=interiorConnectorGraph(shipId),destinations=interiorDestinations(shipId),ns='http://www.w3.org/2000/svg';
 const flights=interiorStairFlights(graph);
 const toggle=document.createElement('button');toggle.type='button';toggle.dataset.mapToggle='';toggle.textContent='경로 지도';toggle.setAttribute('aria-expanded','false');
 const panel=document.createElement('section');panel.id='interior-route-map';panel.className='interior-route-map';panel.hidden=true;panel.dataset.interiorMap='';toggle.setAttribute('aria-controls',panel.id);
 const title=document.createElement('strong');title.textContent='선내 모델 연결도 · 전방이 위';const note=document.createElement('p');note.textContent='실제 GA·갑판 평면도가 아닙니다. 점은 통로 연결점이며 점선은 층을 잇는 계단입니다.';
 const bearingLine = document.createElement('p');
 bearingLine.dataset.mapBoardingBearing = '';
 bearingLine.hidden = true;
 const entryGuide = document.createElement('div');
 entryGuide.dataset.boardingEntryGuide = '';
 entryGuide.hidden = true;
 const showBoardingEntry = boardingSupportFor(shipId)?.entry;
 if (showBoardingEntry) guide.append(entryGuide);
 const mapEntryGuide = document.createElement('p');
 mapEntryGuide.dataset.mapBoardingEntryGuide = '';
 mapEntryGuide.hidden = true;
 const cue=document.createElement('p');cue.dataset.mapNextCue='';cue.textContent='다음 연결점을 확인할 수 없습니다.';
 const pin=document.createElement('button');pin.type='button';pin.dataset.mapCuePin='';pin.textContent='보행 화면에 안내 고정';pin.setAttribute('aria-pressed','false');
 const pinnedGroup=document.createElement('div');pinnedGroup.dataset.pinnedCueGroup='';pinnedGroup.hidden=true;
 const pinnedDetails=document.createElement('div');
 const pinnedTarget=document.createElement('label');pinnedTarget.dataset.pinnedCueTarget='';
 pinnedTarget.append('목적지');
 const pinnedDestination=document.createElement('select');
 pinnedDestination.dataset.pinnedDestination='';
 pinnedDestination.setAttribute('aria-label','고정 안내 목적지');
 for(const {id,label} of destinations)pinnedDestination.add(new Option(label,id));
 pinnedDestination.selectedIndex=-1;
 pinnedTarget.append(pinnedDestination);
 const pinnedCue=document.createElement('div');pinnedCue.dataset.pinnedNextCue='';
 const pinnedConnector=document.createElement('div');
 pinnedConnector.dataset.pinnedNextConnector='';
 pinnedConnector.hidden=true;
 const pinnedFloors=document.createElement('div');
 pinnedFloors.dataset.pinnedFloorSummary='';
 pinnedFloors.hidden=true;
 const pinnedDistance=document.createElement('div');
 pinnedDistance.dataset.pinnedRouteDistance='';
 pinnedDistance.hidden=true;
 const extraDetails=document.createElement('div');
 extraDetails.id='pinned-interior-extra-details';
 extraDetails.dataset.pinnedExtraDetails='';
 extraDetails.append(pinnedFloors,pinnedDistance);
 const compactButton=document.createElement('button');
 compactButton.type='button';
 compactButton.dataset.pinnedCompact='';
 compactButton.setAttribute('aria-controls',extraDetails.id);
 const dismiss=document.createElement('button');dismiss.type='button';dismiss.dataset.pinnedCueDismiss='';dismiss.textContent='×';dismiss.setAttribute('aria-label','보행 화면의 안내 고정 해제');
 const returnButton=document.createElement('button');
 returnButton.type='button';
 returnButton.dataset.pinnedCueReturn='';
 returnButton.textContent='출입문으로 돌아가기';
 returnButton.hidden=true;
 const exitButton=document.createElement('button');
 exitButton.type='button';
 exitButton.dataset.pinnedCueExit='';
 exitButton.textContent='탑승 종료';
 exitButton.hidden=true;
 const cancelReturnButton=document.createElement('button');
 cancelReturnButton.type='button';
 cancelReturnButton.dataset.pinnedCueCancelReturn='';
 cancelReturnButton.textContent='이전 목적지로 돌아가기';
 cancelReturnButton.hidden=true;
 const doorButton=document.createElement('button');
 doorButton.type='button';
 doorButton.dataset.pinnedCueDoor='';
 doorButton.textContent='출입문 열기';
 doorButton.hidden=true;
 const undoDestination=document.createElement('button');
 undoDestination.type='button';
 undoDestination.dataset.pinnedDestinationUndo='';
 undoDestination.hidden=true;
 const actions=document.createElement('div');
 actions.dataset.pinnedCueActions='';
 actions.append(returnButton,exitButton,doorButton,cancelReturnButton,undoDestination);
 const destinationStatus=document.createElement('div');
 destinationStatus.dataset.pinnedRestoreStatus='';
 destinationStatus.setAttribute('role','status');
 pinnedDetails.append(pinnedTarget,pinnedCue,pinnedConnector,extraDetails,destinationStatus);
 const guideTools=document.createElement('div');
 guideTools.dataset.pinnedGuideTools='';
 guideTools.append(compactButton,dismiss);
 pinnedGroup.append(pinnedDetails,guideTools,actions);
 guide.append(pinnedGroup);
 let pinned=false,doorPointerDown=false,undoPointerDown=false,returnPointerDown=false;
 let compactPointerDown=false;
 function setCompact(value:boolean){
  extraDetails.hidden=value;
  compactButton.setAttribute('aria-expanded',String(!value));
  compactButton.textContent=value?'＋':'−';
  const action=value?'안내 자세히 보기':'안내 간단히 보기';
  compactButton.setAttribute('aria-label',action);
  compactButton.title=action;
 }
 setCompact(compactPreference);
 compactButton.onfocus=clearInput;
 compactButton.onpointerdown=event=>{
  compactPointerDown=event.button===0;
  clearInput();
 };
 compactButton.onpointercancel=()=>{compactPointerDown=false;};
 compactButton.onclick=event=>{
  const activated=event.detail===0||compactPointerDown;
  compactPointerDown=false;
  if(!activated||disposed||!pinned)return;
  clearInput();
  compactPreference=!extraDetails.hidden;
  setCompact(compactPreference);
  try{
   window.sessionStorage.setItem(compactPreferenceKey,compactPreference?'compact':'expanded');
  }catch{
   // The selection still applies to subsequent boardings on this page.
  }
 };
 let lastEquipmentTarget:EquipmentSearchTarget|undefined;
 let destinationChange:{previous:InteriorDestination;selected:InteriorDestination;equipmentTarget?:EquipmentSearchTarget}|undefined;
 let destinationStatusTimer:number|undefined;
 function clearDestinationStatus(){
  window.clearTimeout(destinationStatusTimer);
  destinationStatusTimer=undefined;
  destinationStatus.textContent='';
 }
 function announceDestination(label:string,action:DestinationAction){
  clearDestinationStatus();
  destinationStatus.textContent='목적지 '+action+' · '+label;
  destinationStatusTimer=window.setTimeout(clearDestinationStatus,4000);
 }
 function clearDestinationUndo(){
  destinationChange=undefined;
  undoPointerDown=false;
  if(document.activeElement===undoDestination)toggle.focus();
  undoDestination.hidden=true;
  undoDestination.textContent='';
 }
 function showPinnedTarget(target:InteriorDestination|undefined){
  if(pinnedTarget.dataset.target===target)return;
  if(target)pinnedDestination.value=target;
  else pinnedDestination.selectedIndex=-1;
  if(target)pinnedTarget.dataset.target=target;else delete pinnedTarget.dataset.target;
 }
 function setPinned(value:boolean){
  clearInput();pinned=value;pin.setAttribute('aria-pressed',String(pinned));pinnedGroup.hidden=!pinned;
  if(pinned){showPinnedTarget(lastTarget);pinnedCue.textContent=cue.textContent;set(pinnedCue,'data-kind',cue.dataset.kind??'unavailable');}
  else {compactPointerDown=false;clearDestinationStatus();clearDestinationUndo();doorPointerDown=false;showFloorText(pinnedFloors,'');showFloorText(pinnedDistance,'');showFloorText(pinnedConnector,'');delete pinnedConnector.dataset.connector;showPinnedTarget(undefined);pinnedCue.textContent='';pinnedCue.removeAttribute('data-kind');returnButton.hidden=true;exitButton.hidden=true;cancelReturnButton.hidden=true;doorButton.hidden=true;}
 }
 pinnedDestination.onfocus=pinnedDestination.onpointerdown=clearInput;
 pinnedDestination.onchange=()=>{
  if(disposed||!pinned)return;
  const target=destinations.find(item=>item.id===pinnedDestination.value);
  const previous=destinations.find(item=>item.id===pinnedTarget.dataset.target);
  if(!target||!previous){
   pinnedDestination.value=pinnedTarget.dataset.target??'';
   return;
  }
  if(previous.id===target.id)return;
  destinationChange={previous:previous.id,selected:target.id,equipmentTarget:lastEquipmentTarget};
  undoDestination.textContent='변경 취소 · '+previous.label;
  undoDestination.hidden=false;
  selectDestination(target.id);
 };
 undoDestination.onfocus=clearInput;
 undoDestination.onpointerdown=event=>{
  undoPointerDown=event.button===0;
  clearInput();
 };
 undoDestination.onpointercancel=()=>{undoPointerDown=false;};
 undoDestination.onclick=event=>{
  const activated=event.detail===0||undoPointerDown;
  undoPointerDown=false;
  if(!activated||disposed||!pinned||undoDestination.hidden||!destinationChange)return;
  const {previous,equipmentTarget}=destinationChange;
  clearDestinationUndo();
  selectDestination(previous,false,'복원',equipmentTarget);
  pinnedDestination.focus();
 };
 pin.onfocus=pin.onpointerdown=dismiss.onfocus=dismiss.onpointerdown=clearInput;
 pin.onclick=()=>{if(!disposed&&!panel.hidden)setPinned(!pinned);};
 dismiss.onclick=()=>{if(!disposed&&pinned){setPinned(false);toggle.focus();}};
 returnButton.onfocus=clearInput;
 returnButton.onpointerdown=event=>{returnPointerDown=event.button===0;clearInput();};
 returnButton.onpointercancel=()=>{returnPointerDown=false;};
 returnButton.onclick=event=>{
  const activated=event.detail===0||returnPointerDown;
  returnPointerDown=false;
  if(!activated||disposed||!pinned||returnButton.hidden)return;
  clearDestinationUndo();
  selectDestination('exit',true);
  toggle.focus();
 };
 exitButton.onfocus=exitButton.onpointerdown=clearInput;
 exitButton.onclick=()=>{
  if(disposed||!pinned||exitButton.hidden)return;
  closeInterior();
 };
 cancelReturnButton.onfocus=cancelReturnButton.onpointerdown=clearInput;
 cancelReturnButton.onclick=()=>{
  if(disposed||!pinned||cancelReturnButton.hidden)return;
  cancelReturn();
  toggle.focus();
 };
 doorButton.onfocus=clearInput;
 doorButton.onpointerdown=event=>{doorPointerDown=event.button===0;clearInput();};
 doorButton.onpointercancel=()=>{doorPointerDown=false;};
 doorButton.onclick=event=>{
  // On short screens the guide can grow while a touch movement is held.
  // A click retargeted from the direction pad must not open the newly shown door.
  const activated=event.detail===0||doorPointerDown;
  doorPointerDown=false;
  if(activated&&!disposed&&pinned&&!doorButton.hidden)openDoor();
 };
 const picker=document.createElement('div');picker.dataset.mapDestinations='';picker.setAttribute('role','group');picker.setAttribute('aria-label','지도에서 목적지 선택');
 const searchInput=document.createElement('input');
 const normalize=(value:string)=>value.normalize('NFC').toLowerCase().replace(/\s+/g,'');
 const searchableEquipment:{id:InteriorDestination;target:EquipmentSearchTarget;label:string;aliases:string[]}[]=shipId==='berlin'?[
  {id:'bridge',target:'radar',label:'중앙 콘솔',aliases:['레이더','레이더 화면','중앙 콘솔','radar']},
  {id:'bridge',target:'planner',label:'항로 계획 화면',aliases:['항로 계획','항로 계획 화면','route planner']},
  {id:'engine',target:'main-engine',label:'주기관',aliases:['주기관','주 기관','main engine']},
  {id:'engine',target:'generator',label:'보조 발전기',aliases:['발전기','보조 발전기','generator']},
  {id:'engine',target:'valve',label:'냉각 배관과 밸브',aliases:['밸브','냉각 밸브','valve','cooling valve']},
 ]:shipId==='seat'?[
  {id:'cargo-deck',target:'manifold',label:'우현 매니폴드',aliases:['매니폴드','우현 매니폴드','manifold']},
  {id:'cargo-deck',target:'cargo-valve',label:'우현 밸브',aliases:['밸브','우현 밸브','valve']},
 ]:shipId==='aurora'?[
  {id:'special',target:'vehicle-walkway',label:'보행 통로',aliases:['보행 통로','walkway']},
  {id:'special',target:'vehicle-lashing',label:'차량 고정점',aliases:['고정점','차량 고정점','결속','lashing point']},
 ]:shipId==='stena'?[
  {id:'special',target:'window-seat',label:'창가 좌석',aliases:['창가','창가 좌석','window seat']},
  {id:'special',target:'cafe-counter',label:'안내·카페 카운터',aliases:['카페','카운터','카페 카운터','cafe counter']},
 ]:shipId==='queen'?[
  {id:'special',target:'bookshelf',label:'책장',aliases:['책장','책꽂이','bookshelf']},
  {id:'special',target:'reading-seat',label:'독서 좌석',aliases:['독서 좌석','독서 의자','reading seat']},
 ]:shipId==='okeanos'?[
  {id:'special',target:'rov-console',label:'원격 탐사 조작대',aliases:['원격 탐사 조작대','조작대','ROV console']},
  {id:'special',target:'rov-navigation',label:'항법 화면',aliases:['항법 화면','항법','navigation display']},
 ]:shipId==='polarstern'?[
  {id:'special',target:'sample-bench',label:'시료 준비 작업대',aliases:['시료 준비 작업대','작업대','sample bench']},
  {id:'special',target:'sample-fridge',label:'냉장 보관함',aliases:['냉장 보관함','시료 냉장고','sample fridge']},
 ]:shipId==='spartacus'?[
  {id:'special',target:'cutter-console',label:'커터 조작대',aliases:['커터 조작대','cutter console']},
  {id:'special',target:'slurry-display',label:'슬러리 이송 화면',aliases:['슬러리','슬러리 이송 화면','slurry display']},
 ]:shipId==='mayeda'?[
  {id:'special',target:'lng-transfer',label:'LNG 이송 화면',aliases:['LNG 이송','LNG 이송 화면','LNG transfer']},
  {id:'special',target:'tank-monitor',label:'탱크 감시 화면',aliases:['탱크 감시','탱크 감시 화면','tank monitor']},
 ]:shipId==='asd'?[
  {id:'towing-deck',target:'tow-winch',label:'선미 윈치',aliases:['윈치','선미 윈치','winch']},
  {id:'towing-deck',target:'tow-guide',label:'로프 유도부',aliases:['로프 유도부','rope guide']},
 ]:shipId==='fcs'?[
  {id:'luggage-area',target:'crew-seat',label:'작업자 좌석',aliases:['작업자 좌석','crew seat']},
  {id:'luggage-area',target:'luggage-restraint',label:'수하물 고정 구역',aliases:['수하물 고정','수하물 고정 구역','luggage restraint']},
 ]:[];
 const equipmentMatches=(query:string)=>{
  if((shipId==='spartacus'&&query==='커터')||(shipId==='mayeda'&&(query==='탱크'||query==='lng')))return [];
  if(shipId==='fcs'&&query==='수하물')return [];
  if(query.length<2||(shipId==='queen'&&query==='독서')||(shipId==='okeanos'&&query==='rov')||(shipId==='polarstern'&&(query==='냉장'||query==='시료')))return [];
  const exact=searchableEquipment.filter(equipment=>equipment.aliases.some(alias=>normalize(alias)===query));
  if(exact.length)return exact;
  return searchableEquipment.filter(equipment=>equipment.aliases.some(alias=>normalize(alias).includes(query)));
 };
 const equipmentFor=(query:string,id:InteriorDestination)=>{
  const matches=equipmentMatches(query);
  return matches.length===1&&matches[0].id===id?matches[0]:undefined;
 };
 const buttons=destinations.map(({id,label})=>{
  const button=document.createElement('button');button.type='button';button.dataset.mapDestination=id;button.textContent=label;button.setAttribute('aria-pressed','false');
  button.onfocus=button.onpointerdown=clearInput;
  button.onclick=()=>{
   if(disposed||panel.hidden)return;
   const equipment=equipmentFor(normalize(searchInput.value),id);
   selectDestination(id,false,'선택',equipment?.target);
  };
  picker.append(button);return button;
 });
 const search=document.createElement('div');
 {
  search.dataset.mapSearch='';
  const input=searchInput;
  input.type='search';
  input.placeholder='선교, 기관실, 출입문';
  input.setAttribute('aria-controls','interior-map-destinations');
  picker.id='interior-map-destinations';
  const status=document.createElement('span');
  status.setAttribute('role','status');
  const label=document.createElement('label');
  label.textContent='공간 또는 설비 이름';
  label.append(input);
  search.append(label,status);
  input.onfocus=input.onpointerdown=clearInput;
  const aliases:Partial<Record<InteriorDestination,string>>={
   bridge:'브리지 조종 조타 레이더 항로계획 콘솔',
   engine:shipId==='berlin'?'엔진 배관 발전기 펌프 밸브':'엔진 배관 발전기 펌프',
   cabin:shipId==='queen'?'생활실 거주 침실 침대 선실':'생활실 거주 침실 침대 객실 선실',
   exit:'외부 갑판 승선 하선 출입문',
   'cargo-deck':'매니폴드 밸브 화물배관',
   'towing-deck':'예인 윈치 로프',
   'luggage-area':'수하물 짐 적재',
   special:{aurora:'차량 램프 적재 주차',stena:'여객 휴게 라운지',queen:'여객 살롱 독서 도서',okeanos:'관측 연구 ROV 센서',polarstern:'시료 극지 냉장 작업대',spartacus:'준설 커터 슬러리 이송 토출',mayeda:'LNG 화물 탱크 감시 이송'}[shipId]??'',
  };
  input.oninput=()=>{
   const query=normalize(input.value);
   let matches=0;
   const equipmentResults=equipmentMatches(query);
   for(const [index,button] of buttons.entries()){
    const {id,label}=destinations[index];
    const keywords=[label,...(aliases[id]??'').split(' ')];
    button.hidden=!keywords.some(keyword=>normalize(keyword).includes(query))&&!equipmentResults.some(item=>item.id===id);
    const equipment=equipmentResults.length===1&&equipmentResults[0].id===id?equipmentResults[0]:undefined;
    button.textContent=equipment?`${label} · 도착 후 ${equipment.label}`:label;
    if(!button.hidden)matches++;
   }
   status.textContent=query?(matches?matches+'개 공간':'검색 결과가 없습니다.'):'';
  };
 }
 const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 360 148');svg.setAttribute('role','img');svg.setAttribute('aria-label','기관실층·주갑판·선교층의 통로 연결도');
 function shape<K extends keyof SVGElementTagNameMap>(name:K,attrs:Record<string,string>,text?:string){const node=document.createElementNS(ns,name);for(const [k,v]of Object.entries(attrs))node.setAttribute(k,v);if(text)node.textContent=text;svg.append(node);return node;}
 for(const [i,label]of ['기관실층','주갑판','선교층'].entries()){shape('rect',{x:String(i*120+1),y:'1',width:'118',height:'146',rx:'6',fill:i===1?'#203b49':'#192e3c'});shape('text',{x:String(i*120+60),y:'17','text-anchor':'middle',fill:'#d1e8ef','font-size':'12'},label);}
 const nodes=new Map(graph.nodes.map(n=>[n.id,n]));
 for(const [a,b]of graph.edges){const from=nodes.get(a)!,to=nodes.get(b)!,p=interiorMapPoint(from,graph.height)!,q=interiorMapPoint(to,graph.height)!;shape('line',{x1:String(p.x),y1:String(p.y),x2:String(q.x),y2:String(q.y),stroke:from.y===to.y?'#a1bac4':'#e3b970','stroke-width':'2',...(from.y!==to.y?{'stroke-dasharray':'4 3'}:{})});}
 const routeLine={deck:shape('path',{fill:'none',stroke:'#70efd3','stroke-width':'4','stroke-linecap':'round','data-map-route-deck':''}),stairs:shape('path',{fill:'none',stroke:'#70efd3','stroke-width':'4','stroke-dasharray':'5 4','data-map-route-stairs':''})};
 for(const n of graph.nodes){const p=interiorMapPoint(n,graph.height)!;const circle=shape('circle',{cx:String(p.x),cy:String(p.y),r:'2.5',fill:'#acc7d3'});const t=document.createElementNS(ns,'title');t.textContent=n.label;circle.append(t);}
 const doorPoint=interiorMapPoint({x:0,y:0,z:doorZ},graph.height)!,door=shape('line',{x1:String(doorPoint.x-6),x2:String(doorPoint.x+6),y1:String(doorPoint.y),y2:String(doorPoint.y),stroke:'#f3b17a','stroke-width':'3'});
 const routeNumbers=shape('g',{'data-map-route-numbers':''});
 const goal=shape('circle',{r:'6',fill:'none',stroke:'#f4d979','stroke-width':'2','data-map-goal':''}),next=shape('rect',{x:'-4',y:'-4',width:'8',height:'8',fill:'none',stroke:'#f2f5f6','stroke-width':'2','data-map-next':''});
 const player=shape('path',{d:'M 0 -8 L 5 5 L 0 2 L -5 5 Z',fill:'#70efd3',stroke:'#0a1c24','stroke-width':'1','data-map-player':''});
 const status=document.createElement('p');status.dataset.mapStatus='';status.textContent='현재 위치 확인 중';
 const sequence=document.createElement('section');sequence.className='interior-route-sequence';sequence.setAttribute('aria-label','남은 연결 경로');
 const routeStatus=document.createElement('p');routeStatus.dataset.mapRouteStatus='';
 const floorSummary=document.createElement('p');
 floorSummary.dataset.mapFloorSummary='';
 const steps=document.createElement('ol');steps.dataset.mapRouteSteps='';
 const distanceSummary=document.createElement('p');
 distanceSummary.dataset.mapRouteDistance='';
 sequence.append(routeStatus,floorSummary,distanceSummary,steps);
 const legend=document.createElement('p');legend.textContent='▲ 현재 위치'+' · ○ 목적지 · □ 다음 연결점 · 주황색 문 · 민트색 남은 연결 경로';panel.append(title,note,bearingLine,mapEntryGuide,cue,pin,picker,svg,status,legend,sequence);panel.insertBefore(search,picker);footer.append(panel);header.insertBefore(toggle,header.querySelector('[data-exit]'));
 let disposed=false;const set=(node:Element,key:string,value:string)=>{if(node.getAttribute(key)!==value)node.setAttribute(key,value);};
 let stairHistory:StairCue|undefined,stairTarget:InteriorDestination|undefined;
 let lastFloorKey='',remainingFloors:string[]=[];
 let connectorDistances:HTMLElement[]=[];
 let lastPlanKey='';let lastTarget:InteriorDestination|undefined;
 function showPlan(plan:InteriorRoutePlan|undefined,arrived:boolean){
  const key=JSON.stringify([arrived,plan?.doorBlocked,plan?.ids]);if(lastPlanKey===key)return;
  lastPlanKey=key;const lines={deck:[],stairs:[]} as Record<keyof typeof routeLine,string[]>;
  const ids=plan?.ids??[],items:HTMLLIElement[]=[];
  connectorDistances=[];
  function addStep(label:string,id:string,showDistance=false){
   const item=document.createElement('li');
   item.textContent=label;
   item.dataset.connector=id;
   if(showDistance){
    const distance=document.createElement('span');
    distance.dataset.connectorDistance='';
    connectorDistances.push(distance);
    item.append(distance);
   }
   items.push(item);
  }
  if(plan?.doorBlocked){
   addStep('출입문 열기','open-door');
   items[0].style.listStyleType='none';
  }
  routeNumbers.replaceChildren();
  const numbered=ids.map((id,index)=>{
   const node=nodes.get(id)!;
   return {node,index,point:interiorMapPoint(node,graph.height)!};
  });
  for(const floor of [-1,0,1]){
   const floorNodes=numbered.filter(item=>Math.sign(item.node.y)===floor).sort((a,b)=>a.point.y-b.point.y);
   for(const [slot,item] of floorNodes.entries()){
    const x=(floor+1)*120+101,y=30+slot*(floorNodes.length===1?0:100/(floorNodes.length-1));
    const line=shape('line',{x1:String(item.point.x),y1:String(item.point.y),x2:String(x-10),y2:String(y),stroke:'#70efd3','stroke-width':'.7'});
    const box=shape('rect',{x:String(x-9),y:String(y-7),width:'18',height:'14',rx:'3',fill:item.index===0?'#f4d979':'#203b49',stroke:'#70efd3','stroke-width':'.7','data-route-number-box':item.node.id});
    const label=shape('text',{x:String(x),y:String(y+4),'text-anchor':'middle','font-size':'12',fill:item.index===0?'#102330':'#effffa','data-route-number':item.node.id},String(item.index+1));
    const title=document.createElementNS(ns,'title');
    title.textContent=`${item.index+1} · ${item.node.label}`;
    label.append(title);
    routeNumbers.append(line,box,label);
   }
  }
  for(let i=0;i<ids.length;i++){
   const to=nodes.get(ids[i])!;const from=nodes.get(ids[i-1]);
   const stair=from!==undefined&&from.y!==to.y;
   addStep(stair?`${to.label} · 계단 ${to.y>from!.y?'오르기':'내려가기'}`:to.label,to.id,true);
   const item=items[items.length-1];
   item.value=i+1;
   if(i===0)item.setAttribute('aria-current','step');
   if(!from)continue;
   const a=interiorMapPoint(from,graph.height)!,b=interiorMapPoint(to,graph.height)!;
   lines[stair?'stairs':'deck'].push(`M ${a.x} ${a.y} L ${b.x} ${b.y}`);
  }
  for(const type of ['deck','stairs']as const)set(routeLine[type],'d',lines[type].join(' '));
  set(routeLine.deck,'stroke-dasharray',plan?.doorBlocked?'5 4':'none');
  steps.replaceChildren(...items);steps.hidden=!items.length;
  routeStatus.textContent=arrived?'도착 · 남은 연결점 없음':plan?.doorBlocked?'문을 열어야 이어지는 예정 경로':plan?'남은 연결점 · 이동 순서':'남은 연결 경로를 확인할 수 없습니다.';
 }
 function showFloorText(node:HTMLElement,text:string){
  if(node.hidden!==!text)node.hidden=!text;
  if(node.textContent!==text)node.textContent=text;
 }
 function showFloorSummary(plan:InteriorRoutePlan|undefined,arrived:boolean,active?:Flight){
  const key=JSON.stringify([plan?.ids,active?.from.id,active?.to.id]);
  if(key!==lastFloorKey){
   lastFloorKey=key;
   remainingFloors=plan?interiorRemainingFloors(plan,flights,active):[];
  }
  const count=remainingFloors.length,nextFloor=remainingFloors[0],blocked=!!plan?.doorBlocked;
  if(pinned)showFloorText(pinnedFloors,!arrived&&!plan?'':count
   ?`층 이동 ${count}회 · 다음 ${nextFloor}${blocked?' (예정)':''}`:'층 이동 0회');
  if(!panel.hidden)showFloorText(floorSummary,arrived?'목적지 도착 · 남은 층 이동 없음':!plan?'':count
   ?`남은 층 이동 ${count}회 · ${remainingFloors.join(' → ')}${blocked?' (문을 연 뒤 예정)':''}`
   :'남은 층 이동 없음');
 }
 function update(p:Pose){
  lastEquipmentTarget=p.equipmentTarget;if(disposed)return;
  if (showBoardingEntry) {
   showFloorText(entryGuide, p.boardingEntryText ?? '');
   if (!panel.hidden) showFloorText(mapEntryGuide, p.boardingEntryText ?? '');
  }
  if(panel.hidden&&!pinned){stairHistory=undefined;return;}
  if (!panel.hidden) showFloorText(bearingLine, p.boardingBearing ?? '');
  if(stairTarget!==p.target){stairTarget=p.target;stairHistory=undefined;}
  const crossing=interiorDoorCrossing(p),step=p.plan?.ids[0];
  stairHistory=crossing?undefined:interiorStairCue(p,flights,stairHistory);
  const arrival=p.arrived?{label:destinations.find(d=>d.id===p.target)?.label??'목적지',floor:p.floor}:undefined;
  const nextCue=interiorNextCue(p,!!p.plan?.doorBlocked,!!(step&&nodes.get(step)?.stair),crossing,stairHistory,arrival);
  const first=nodes.get(step??'');
  const active=stairHistory&&stairHistory.phase!=='landing'?stairHistory.flight:first&&flights.find(({from,to})=>
   Math.abs(p.footY-from.y)>.06&&Math.abs(p.footY-to.y)>.06&&p.footY>Math.min(from.y,to.y)&&p.footY<Math.max(from.y,to.y)&&
   Math.hypot(p.x-to.x,p.z-to.z)<1&&first.y===to.y&&graph.edges.some(([a,b])=>a===to.id&&b===first.id||b===to.id&&a===first.id));
  showFloorSummary(p.arrived||nextCue.kind==='unavailable'?undefined:p.plan,nextCue.kind==='arrived',active);
  const routePosition={x:p.x,y:p.footY,z:p.z};
  const measurement=Number.isFinite(p.yaw)?measureInteriorRoute(routePosition,p.plan,nodes,p.arrived,!panel.hidden):null;
  const distance=measurement?.distance??null;
  const horizontalDistance=measurement?.horizontal??null;
  const distanceText=distance===null||horizontalDistance===null?'남은 경로 거리 확인 불가':
   p.arrived?'남은 경로 0 m · 보행 0초 · 도착':
   `남은 경로 약 ${distance.toFixed(1)} m · 보행 약 ${Math.max(1,Math.ceil(horizontalDistance/INTERIOR_WALK_SPEED))}초 · 모델 기준${p.plan?.doorBlocked?' · 문을 연 뒤 예정':''}`;
  if(pinned){
   showFloorText(pinnedDistance,distanceText);
   const connector=nextCue.kind!=='arrived'&&nextCue.kind!=='unavailable'?first:undefined;
   const connectorText=connector
    ?`${p.plan?.doorBlocked?'문 연 뒤':'다음'} 1번 · ${connector.label}`
    :'';
   showFloorText(pinnedConnector,connectorText);
   if(connector)pinnedConnector.dataset.connector=connector.id;
   else delete pinnedConnector.dataset.connector;
   if(p.destinationAction){
    const label=destinations.find(item=>item.id===p.target)?.label;
    if(label)announceDestination(label,p.destinationAction);
   }
   if(destinationChange&&destinationChange.selected!==p.target)clearDestinationUndo();
   showPinnedTarget(p.target);
   set(pinnedCue,'data-kind',nextCue.kind);
   if(pinnedCue.textContent!==nextCue.text)pinnedCue.textContent=nextCue.text;
   const returnLabel=p.target==='engine'&&['stena','queen','okeanos','polarstern','spartacus','mayeda','asd','fcs'].includes(shipId)
    ?'계단으로 갑판 복귀':'출입문으로 돌아가기';
   if(returnButton.textContent!==returnLabel)returnButton.textContent=returnLabel;
   const hideReturn=nextCue.kind!=='arrived'||p.target==='exit'||!canReturn();
   if(returnButton.hidden!==hideReturn){
    if(hideReturn){returnPointerDown=false;if(document.activeElement===returnButton)toggle.focus();}
    returnButton.hidden=hideReturn;
   }
   const hideExit=nextCue.kind!=='arrived'||p.target!=='exit';
   if(exitButton.hidden!==hideExit){
    if(hideExit&&document.activeElement===exitButton)toggle.focus();
    exitButton.hidden=hideExit;
   }
   const hideDoor=nextCue.kind!=='door';
   if(doorButton.hidden!==hideDoor){
    if(hideDoor&&document.activeElement===doorButton)toggle.focus();
    doorButton.hidden=hideDoor;if(hideDoor)doorPointerDown=false;
   }
   const hideCancel=!p.canCancelReturn||nextCue.kind==='arrived'||nextCue.kind==='unavailable';
   if(cancelReturnButton.hidden!==hideCancel){
    if(hideCancel&&document.activeElement===cancelReturnButton)toggle.focus();
    cancelReturnButton.hidden=hideCancel;
   }
  }
  if(panel.hidden)return;
  set(cue,'data-kind',nextCue.kind);
  if(cue.textContent!==nextCue.text)cue.textContent=nextCue.text;
  const position=interiorMapPoint({x:p.x,y:p.footY,z:p.z},graph.height);if(!position||!Number.isFinite(p.yaw)){player.style.display='none';next.style.display='none';goal.style.display='none';status.textContent='현재 위치를 확인할 수 없습니다.';showPlan(undefined,false);showFloorSummary(undefined,false);showFloorText(distanceSummary,'남은 경로 거리 확인 불가');return;}
  if(p.target!==lastTarget){lastTarget=p.target;for(const button of buttons)set(button,'aria-pressed',String(button.dataset.mapDestination===p.target));}
  showPlan(p.arrived?undefined:p.plan,p.arrived);
  showFloorText(distanceSummary,distanceText);
  for(const [index,node] of connectorDistances.entries()){
   const cumulative=measurement?.cumulative[index];
   showFloorText(node,cumulative===undefined?'':` · 누적 약 ${cumulative.toFixed(1)} m`);
  }
  player.style.display='';set(player,'transform',`translate(${position.x.toFixed(1)} ${position.y.toFixed(1)}) rotate(${(-p.yaw*180/Math.PI).toFixed(1)})`);
  const target=nodes.get(p.target==='exit'?'outside':p.target),g=target&&interiorMapPoint(target,graph.height);goal.style.display=g?'':'none';if(g){set(goal,'cx',String(g.x));set(goal,'cy',String(g.y));}
  const n=p.next&&interiorMapPoint(p.next,graph.height);next.style.display=n?'':'none';if(n)set(next,'transform',`translate(${n.x.toFixed(1)} ${n.y.toFixed(1)})`);
  set(door,'stroke',p.opened?'#70efd3':'#f3b17a');const text=`현재 ${p.floor} · 목적지 ${destinations.find(d=>d.id===p.target)?.label??'미지원'}${p.arrived?' · 도착':''} · 출입문 ${p.opened?'열림':'닫힘'}`;if(status.textContent!==text)status.textContent=text;
  for(const [key,value]of Object.entries({x:p.x,z:p.z,footY:p.footY,yaw:p.yaw,target:p.target,opened:p.opened})){const text=String(value);if(panel.dataset[key]!==text)panel.dataset[key]=text;}
 }
 function setMapOpen(open:boolean){
  clearInput();
  panel.hidden=!open;
  toggle.setAttribute('aria-expanded',String(open));
  footer.scrollTop=open?panel.offsetTop-footer.offsetTop:0;
 }
 toggle.onpointerdown=clearInput;toggle.onkeydown=clearInput;toggle.onclick=()=>setMapOpen(panel.hidden);
 function focusSearch(){
  setMapOpen(true);
  searchInput.focus();
  searchInput.scrollIntoView({block:'nearest'});
 }
 return {update,setPinned,focusSearch,isPinned:()=>pinned,needsPlan:()=>!disposed&&(!panel.hidden||pinned),dispose(){if(disposed)return;disposed=true;clearDestinationStatus();toggle.onclick=toggle.onpointerdown=toggle.onkeydown=null;pin.onclick=pin.onfocus=pin.onpointerdown=dismiss.onclick=dismiss.onfocus=dismiss.onpointerdown=null;returnButton.onclick=returnButton.onfocus=returnButton.onpointerdown=returnButton.onpointercancel=null;exitButton.onclick=exitButton.onfocus=exitButton.onpointerdown=null;cancelReturnButton.onclick=cancelReturnButton.onfocus=cancelReturnButton.onpointerdown=null;doorButton.onclick=doorButton.onfocus=doorButton.onpointerdown=doorButton.onpointercancel=null;pinnedDestination.onchange=pinnedDestination.onfocus=pinnedDestination.onpointerdown=null;undoDestination.onclick=undoDestination.onfocus=undoDestination.onpointerdown=undoDestination.onpointercancel=null;compactButton.onclick=compactButton.onfocus=compactButton.onpointerdown=compactButton.onpointercancel=null;pinnedGroup.remove();for(const button of buttons)button.onclick=button.onfocus=button.onpointerdown=null;toggle.remove();panel.remove();}};
}
