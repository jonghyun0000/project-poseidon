import {boardingSupportFor} from './boarding-support';
import * as T from 'three';
import {mountInteriorEvidence} from './interior-evidence';
import {InteriorResources,interiorLifetime} from './interior-resources';
import {interiorGuidance,type InteriorDestination} from './interior-guidance';
import {interiorDestinations} from './interior-destinations';
import {mountInteriorTouch} from './interior-touch';
import {mountInteriorMap,boardingEntryGuideText,interiorNextCue,INTERIOR_WALK_SPEED,type EquipmentSearchTarget,type DestinationAction} from './interior-map';
import {buildFcsInterior} from './fcs-interior';
import {buildAsdInterior} from './asd-interior';
import {berlinDemoWaypoints,berlinRoutePlannerAnchor,buildBerlinInterior,createBerlinRoutePlannerDisplay,drawBerlinRoutePlannerDisplay} from './berlin-interior';

type BoardingState = Readonly<{
 utc:string;
 replay:boolean;
 mode:string;
 headingDeg:number;
 stwKn:number;
 routeSummary?:Readonly<{
  departure:string;
  arrival:string;
  waypointCount:number;
  label:string;
  distanceNm:number;
  referenceGaps?:Readonly<{departureNm:number;arrivalNm:number}>;
  nextPointIndex:number|null;
  nextPoint:Readonly<{lat:number;lon:number}>|null;
 }>;
}>;

type DeckEquipmentConfig = {
 targetKey: string;
 directionKey: string;
 guideKey: string;
 title: string;
 note: string;
 targets: readonly { name: string; anchor: T.Vector3; description: string }[];
};
const deckEquipmentConfigs = new Map<string,DeckEquipmentConfig>([
 ['seat',{targetKey:'tankerTarget',directionKey:'tankerDeckDirection',guideKey:'tankerDeckGuide',
  title:'갑판 배관 안내',
  note:'선내 콘셉트 기준 · 실선 설비 배치 미검증',
  targets:[
  {name:'우현 매니폴드',anchor:new T.Vector3(3.95,1.18,9),description:'화물 이송 배관을 연결하는 설비를 표현합니다.'},
  {name:'우현 밸브',anchor:new T.Vector3(4.7,1.605,7),description:'배관 흐름을 열고 닫는 장비를 표현합니다.'},
  ],
 }],
 ['aurora',{targetKey:'vehicleDeckTarget',directionKey:'vehicleDeckDirection',guideKey:'vehicleDeckGuide',
  title:'차량 갑판 안내',
  note:'선주 공개 자료는 결속 방식을 설명합니다. 통로와 고정점의 배치는 모델 예시입니다.',
  targets:[
  {name:'보행 통로',anchor:new T.Vector3(-14,.025,0),description:'노란 선 사이가 차량 갑판을 둘러보는 모델 통로입니다.'},
  {name:'차량 고정점',anchor:new T.Vector3(-14,.045,1.2),description:'차량의 움직임을 줄이도록 결속 스트랩을 연결하는 지점입니다.'},
  ],
 }],
 ['stena',{targetKey:'loungeTarget',directionKey:'loungeDirection',guideKey:'loungeGuide',
  title:'여객 라운지 안내',
  note:'선사 공개 자료는 라운지와 카페를 확인해 줍니다. 이 좌석과 카운터의 배치는 모델 예시입니다.',
  targets:[
  {name:'창가 좌석',anchor:new T.Vector3(-11,1.01,-2.49),description:'큰 창 옆에서 쉬며 바다 쪽을 바라보는 여객 좌석입니다.'},
  {name:'안내·카페 카운터',anchor:new T.Vector3(-18.06,1.43,2),description:'승객이 안내를 받거나 음료를 이용하는 카운터를 표현합니다.'},
  ],
 }],
 ['queen',{targetKey:'readingTarget',directionKey:'readingDirection',guideKey:'readingGuide',
  title:'독서 공간 안내',
  note:'Cunard 공개 자료는 선내 도서관을 확인해 줍니다. 이 살롱의 책장과 좌석 배치는 모델 예시입니다.',
  targets:[
  {name:'책장',anchor:new T.Vector3(-17.91,1.55,-3),description:'살롱에서 읽을 책을 고르는 공간입니다.'},
  {name:'독서 좌석',anchor:new T.Vector3(-16,1.02,-2.42),description:'창 가까이 앉아 책을 읽거나 쉴 수 있는 좌석입니다.'},
  ],
 }],
 ['okeanos',{targetKey:'researchTarget',directionKey:'researchDirection',guideKey:'researchGuide',
  title:'연구·관측실 안내',
  note:'NOAA가 공개한 원격 탐사 운영을 참고했습니다. 장비 배치와 화면 데이터는 모델 예시입니다.',
  targets:[
  {name:'원격 탐사 조작대',anchor:new T.Vector3(-10.73,1.29,-1.56),description:'카메라로 탐사 현장을 보며 원격 탐사체를 움직이는 조작대를 표현합니다.'},
  {name:'항법 화면',anchor:new T.Vector3(-16,1.45,-1.84),description:'원격 탐사체의 위치와 이동 경로를 살피는 화면을 표현합니다.'},
  ],
 }],
 ['polarstern',{targetKey:'sampleTarget',directionKey:'sampleDirection',guideKey:'sampleGuide',
  title:'시료 연구 공간 안내',
  note:'AWI가 공개한 연구실을 참고했습니다. 장비 위치와 시료 표시는 모델 예시입니다.',
  targets:[
  {name:'시료 준비 작업대',anchor:new T.Vector3(-11,1.43,-1.75),description:'채취한 시료를 나누고 용기에 표시하는 작업대를 표현합니다.'},
  {name:'냉장 보관함',anchor:new T.Vector3(-18.01,1.69,-2.3),description:'처리한 시료를 보관하는 장비를 표현합니다.'},
  ],
 }],
 ['spartacus',{targetKey:'dredgeTarget',directionKey:'dredgeDirection',guideKey:'dredgeGuide',
  title:'준설 관제 안내',
  note:'DEME가 공개한 커터 흡입식 준설을 참고했습니다. 장비 위치와 화면 데이터는 모델 예시입니다.',
  targets:[
   {name:'커터 조작대',anchor:new T.Vector3(-11,1.61,-1.89),description:'회전 커터로 바닥 재료를 절삭하는 작업을 살피는 조작대입니다.'},
   {name:'슬러리 이송 화면',anchor:new T.Vector3(-16,1.61,-1.89),description:'절삭 재료가 물과 섞여 토출 배관으로 이동하는 경로를 표현합니다.'},
  ],
 }],
 ['mayeda',{targetKey:'lngTarget',directionKey:'lngDirection',guideKey:'lngGuide',
  title:'LNG 화물 관제 안내',
  note:'Nakilat 공개 자료에서 LNG 운반선임을 확인했습니다. 장비 위치와 화면 데이터는 모델 예시입니다.',
  targets:[
   {name:'LNG 이송 화면',anchor:new T.Vector3(-11,1.65,-1.89),description:'화물이 배관을 통해 이동하는 경로를 개략적으로 표현합니다.'},
   {name:'탱크 감시 화면',anchor:new T.Vector3(-16,1.65,-1.89),description:'탱크 상태를 살피는 화면을 예시 막대로 표현합니다.'},
  ],
 }],
 ['asd',{targetKey:'towingTarget',directionKey:'towingDirection',guideKey:'towingGuide',
  title:'예인 장비 안내',
  note:'Damen은 선미 윈치를 선택 사양으로 안내합니다. 이 갑판의 장비 위치와 치수는 모델 예시입니다.',
  targets:[
   {name:'선미 윈치',anchor:new T.Vector3(-3.5,1.9,7.5),description:'예인 로프를 드럼에 감거나 풀어 길이를 조절하는 장비입니다.'},
   {name:'로프 유도부',anchor:new T.Vector3(-3.5,1.83,8.04),description:'로프가 드럼에 고르게 감기도록 진행 위치를 잡아 주는 장비입니다.'},
  ],
 }],
 ['fcs',{targetKey:'crewCabinTarget',directionKey:'crewCabinDirection',guideKey:'crewCabinGuide',
  title:'작업자 객실 안내',
  note:'Damen은 여러 좌석 구성을 공개합니다. 이 객실의 좌석과 수하물 구역 배치는 모델 예시입니다.',
  targets:[
   {name:'작업자 좌석',anchor:new T.Vector3(2.5,1.54,-.9),description:'해상 작업장으로 이동하는 작업자가 착석하는 공간입니다.'},
   {name:'수하물 고정 구역',anchor:new T.Vector3(3.5,1.25,1.69),description:'이동 중 짐이 움직이지 않도록 선반에 고정하는 구역입니다.'},
  ],
 }],
]);

/** Concept interior: independent of navigation physics and surveyed vessel geometry. */
export function openShipInterior(ship:{id:string;name:string;beamM:number},onClose:(toHelm?:boolean)=>void,onError:(error:unknown)=>void=error=>console.error(error),bowHeadingDeg?:number,boardingState?:BoardingState){
 if (!boardingSupportFor(ship.id)) { onClose(); return; }
 let toHelm=false;
 const lifetime=interiorLifetime(()=>onClose(toHelm));
 try{
 const berlin=ship.id==='berlin'||ship.id==='seat'||ship.id==='aurora'||ship.id==='stena'||ship.id==='queen'||ship.id==='okeanos'||ship.id==='polarstern'||ship.id==='spartacus'||ship.id==='mayeda'||ship.id==='asd'||ship.id==='fcs';let connected:ReturnType<typeof buildBerlinInterior|typeof buildAsdInterior|typeof buildFcsInterior>|undefined;
 const dialog=document.createElement('dialog');dialog.className='ship-interior-dialog';dialog.style.cssText='width:96vw;max-width:1600px;height:90vh;padding:0;display:flex;flex-direction:column;background:#101b27;color:white;border:1px solid #527182;border-radius:14px';
 dialog.innerHTML='<header style="padding:16px;display:flex;gap:16px;align-items:center;flex-wrap:wrap"><strong></strong><span>설계 콘셉트 · 실제 내부 도면 미검증</span><button data-room="bridge">선교</button><button data-room="cabin">생활 공간</button><button data-room="engine">기관실</button><button data-exit>탑승 종료</button></header><div data-stage style="flex:1;min-height:180px;position:relative"></div><footer style="padding:12px;flex-shrink:0;max-height:32vh;overflow:auto">WASD / 방향키 이동 · 화면을 드래그해 둘러보기 · Esc 종료<br>가구·벽 충돌 적용 · 구역 버튼으로 이동 · 실제 운항 조작과 독립된 공간</footer>';
 if(berlin){dialog.querySelectorAll('[data-room]').forEach(b=>b.remove());dialog.querySelector('footer')!.innerHTML='WASD / 방향키 이동 · 드래그 시선 회전 · E 출입문 개폐 · Esc 종료<br>현재: <span data-zone>외부 갑판</span><br>외부 갑판 → 출입문 → 복도 → 직진 계단 → 선교 · 복도 좌우는 생활 공간 · 입구 직후 오른쪽 계단은 기관실';}
 if(ship.id==='aurora')dialog.querySelector('footer')!.append(' · 왼쪽 생활실 통로 끝: 차량 갑판');
 if(ship.id==='stena')dialog.querySelector('footer')!.append(' · 왼쪽 생활실 통로 끝: 여객 라운지');
 if(ship.id==='queen')dialog.querySelector('footer')!.append(' · 생활 공간은 객실 콘셉트 · 왼쪽 객실 통로 끝: 여객 살롱·독서 공간');
 if(ship.id==='okeanos')dialog.querySelector('footer')!.append(' · 왼쪽 생활실 통로 끝: 연구·관측실');
 if(ship.id==='polarstern')dialog.querySelector('footer')!.append(' · 왼쪽 생활실 통로 끝: 극지 연구·시료 공간');
 if(ship.id==='spartacus')dialog.querySelector('footer')!.append(' · 왼쪽 생활실 통로 끝: 준설 관제·장비 점검 공간');
 if(ship.id==='mayeda')dialog.querySelector('footer')!.append(' · 왼쪽 생활실 통로 끝: LNG 화물 관제·장비 점검 공간');
 if(ship.id==='asd')dialog.querySelector('footer')!.innerHTML='WASD / 방향키 이동 · 드래그 시선 회전 · E 출입문 개폐 · Esc 종료<br>현재: <span data-zone>작업 갑판</span><br>문 안 직진 계단: 선교 · 왼쪽: 생활 공간 · 문 안 오른쪽으로 이동 후 뒤쪽 하행 계단: 기관실 · 실측 배치 미검증';
 if(ship.id==='fcs')dialog.querySelector('footer')!.innerHTML='WASD / 방향키 이동 · 드래그 시선 회전 · E 출입문 개폐 · Esc 종료<br>현재: <span data-zone>승선 갑판</span><br>문 안 직진 계단: 선교 · 좌우: 작업자 객실·수하물 · 오른쪽 뒤 하행 계단: 기관실 · 실제 정원·배치 미검증';
 lifetime.defer(()=>dialog.remove());
 dialog.querySelector('strong')!.textContent=ship.name+' · 내부 탑승';document.body.append(dialog);dialog.showModal();
 const host=dialog.querySelector<HTMLElement>('[data-stage]')!;
 let destination:InteriorDestination='bridge';
 const guide=document.createElement('aside');guide.style.cssText='position:absolute;top:10px;left:10px;right:10px;z-index:1;pointer-events:none;background:#102330e8;padding:8px 12px;border-radius:8px;font-size:13px';
 guide.innerHTML='<span data-floor></span> · 시선: <span data-heading></span><br><small>선내 모델 기준 · 실제 층수/지리 방위 아님</small>';
 const bearing = (degrees: number) => String((Math.round(degrees) % 360 + 360) % 360).padStart(3, '0') + '°';
 let boardingViewBearing: HTMLElement | undefined;
 if (bowHeadingDeg !== undefined && Number.isFinite(bowHeadingDeg)) {
  const line = guide.querySelector('small')!;
  line.dataset.boardingBearing = '';
  line.replaceChildren('시뮬레이션 · 승선 시 선수 ', bearing(bowHeadingDeg), ' · 시선 ');
  boardingViewBearing = document.createElement('span');
  boardingViewBearing.dataset.boardingViewBearing = '';
  line.append(boardingViewBearing);
 }
 const bridgeState = boardingState ? document.createElement('div') : undefined;
 if (bridgeState && boardingState) {
  bridgeState.dataset.bridgeBoardingState = '';
  bridgeState.hidden = true;
  const caption = document.createElement('div');
  caption.textContent = `${boardingState.mode} · 승선 당시 · 항해 일시정지`;
  const readings = document.createElement('dl');
  for (const [label, value] of [
   ['시뮬레이션 UTC', boardingState.utc.slice(0,19).replace('T',' ')],
   ['선수 방위', boardingState.headingDeg.toFixed(1)+'°'],
   ['대수 속력', boardingState.stwKn.toFixed(1)+' kn'],
  ]) {
   const term = document.createElement('dt');
   const reading = document.createElement('dd');
   term.textContent = label;
   reading.textContent = value;
   readings.append(term, reading);
  }
  bridgeState.append(caption, readings);
  guide.append(bridgeState);
 }
 host.append(guide);
 const nav=document.createElement('div');nav.dataset.interiorNav='';nav.style.cssText='margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap';
 nav.innerHTML='<label>이동 안내 <select data-destination aria-label="내부 목적지"></select></label><button data-door-action disabled>출입문에 가까이 이동</button><span style="font-size:12px">탑승 중 항해 일시정지 · 종료 시 이전 상태 복원</span><p data-route style="width:100%;margin:0;font-size:14px;line-height:1.4"></p>';
 const footer=dialog.querySelector('footer')!;
 footer.prepend(nav);
 const helmButton=berlin?document.createElement('button'):undefined;
 if(helmButton){
  helmButton.type='button';
  helmButton.dataset.bridgeHelm='';
  helmButton.hidden=true;
  helmButton.textContent=boardingState?.replay?'항해 재생 화면으로':'항해 조종 화면으로';
  helmButton.onclick=()=>{
   if(helmButton.hidden)return;
   toHelm=true;
   close();
  };
  nav.insertBefore(helmButton,nav.querySelector('[data-route]'));
  lifetime.defer(()=>{helmButton.onclick=null;});
 }
 const bridgeEquipment=ship.id==='berlin'?document.createElement('details'):undefined;
 if (bridgeEquipment) {
  bridgeEquipment.dataset.bridgeEquipment = '';
  bridgeEquipment.hidden = true;
  bridgeEquipment.innerHTML = `<summary>선교 장비 안내</summary>
   <dl>
    <dt><button type="button" data-bridge-target="0" aria-pressed="true">중앙 콘솔</button> <span data-bridge-console-direction></span></dt><dd>레이더형 화면은 항해와 주변 상황을 확인하는 장비를 표현합니다. 3D 화면은 예시입니다.</dd>
    <dt>콘솔 조작 버튼과 좌석</dt><dd>장비 설정과 감시를 하는 위치를 표현합니다. 시뮬레이션 조종은 항해 화면에서 합니다.</dd>
    <dt><button type="button" data-bridge-target="1" aria-pressed="false">항로 계획 화면</button></dt><dd>중앙 통로 오른쪽 콘솔의 낮은 화면입니다. 선주 사진의 화면 자세를 참고했으며 표시된 경로와 배치 좌표는 모델 예시입니다.</dd>
    <dd data-bridge-planner-view hidden></dd><dd><button type="button" data-bridge-planner-enlarge hidden>항로 계획 화면 확대</button>
    <button type="button" data-bridge-planner-helm hidden>${boardingState?.replay?'항해 재생 화면으로':'항해 조종 화면으로'}</button></dd>
    <dt>승선 당시 항해 상태</dt><dd>상단 UTC·선수 방위·대수 속력은 승선 직전 시뮬레이션에서 읽은 값입니다.</dd>
   </dl>`;
  nav.after(bridgeEquipment);
 }
 const cabinGuide=ship.id==='berlin'?document.createElement('section'):undefined;
 const cabinViewpoints=[
  {name:'침대',point:{x:-5.9,y:0,z:.65},description:'앞쪽 침대'},
  {name:'책상',point:{x:-4.05,y:0,z:-2.55},description:'앞쪽 책상'},
 ];
 const cabinGuideRows=cabinGuide?cabinViewpoints.map(({name})=>{
  const row=document.createElement('li');
  const label=document.createElement('strong');
  label.textContent=name;
  const cue=document.createElement('span');
  cue.dataset.cabinViewCue=name;
  row.append(label,cue);
  return row;
 }):[];
 if(cabinGuide){
  cabinGuide.dataset.cabinViewGuide='';
  cabinGuide.hidden=true;
  cabinGuide.setAttribute('aria-label','생활 공간 관람 위치');
  const list=document.createElement('ul');
  list.append(...cabinGuideRows);
  const note=document.createElement('small');
  note.textContent='선내 모델 기준';
  cabinGuide.append(list,note);
  const landscape=window.matchMedia('(max-height:500px) and (orientation:landscape) and (any-pointer:coarse)');
  const placeCabinGuide=()=>{
   if(landscape.matches)host.append(cabinGuide);
   else nav.after(cabinGuide);
  };
  placeCabinGuide();
  landscape.addEventListener('change',placeCabinGuide);
  lifetime.defer(()=>landscape.removeEventListener('change',placeCabinGuide));
 }
 const engineEquipment=ship.id==='berlin'?document.createElement('details'):undefined;
 const engineTargets=engineEquipment?[
  {name:'주기관',anchor:new T.Vector3(12.51,-2.7,-1.5),view:{x:10.8,y:-3.6,z:-2},description:'추진에 동력을 공급하는 장비입니다.'},
  {name:'보조 발전기',anchor:new T.Vector3(17.24,-2.62,0),view:{x:16,y:-3.6,z:3.5},description:'선내 설비에 전력을 공급하는 장비입니다.'},
  {name:'냉각 배관과 밸브',anchor:new T.Vector3(9.5,-1.7,.15),view:{x:10.8,y:-3.6,z:-.05},description:'냉각 배관과 유량을 제어하는 밸브를 표현합니다.'},
 ]:[];
 let selectedEngineTarget=0;
 const engineView=engineEquipment?document.createElement('p'):undefined;
 const engineVisibility=engineEquipment?document.createElement('p'):undefined;
 const engineDirections=engineTargets.map(({name,description},index)=>{
  const term=document.createElement('dt');
  const button=document.createElement('button');
  button.type='button';
  button.textContent=name;
  button.dataset.engineTarget=String(index);
  button.setAttribute('aria-pressed',String(index===selectedEngineTarget));
  button.onclick=()=>{
   clearInput();
   selectedEngineTarget=index;
   lastEngineGuideYaw=NaN;
   for(const [target,item] of engineDirections.entries()) item.button.setAttribute('aria-pressed',String(target===index));
  };
  lifetime.defer(()=>{button.onclick=null;});
  term.append(button);
  const direction=document.createElement('dd');
  direction.dataset.engineDirection=name;
  const detail=document.createElement('dd');
  detail.textContent=description;
  return {button,term,direction,detail};
 });
 if (engineEquipment && engineView && engineVisibility) {
  engineView.dataset.engineView='';
  engineVisibility.dataset.engineVisibility='';
  engineEquipment.dataset.engineEquipment='';
  engineEquipment.hidden=true;
  const summary=document.createElement('summary');
  summary.textContent='기관실 장비 안내';
  const note=document.createElement('p');
  note.textContent='현재 선내 콘셉트 기준 · 실선 배치 미검증';
  const list=document.createElement('dl');
  for(const item of engineDirections)list.append(item.term,item.direction,item.detail);
  engineEquipment.append(summary,note,list,engineView,engineVisibility);
  nav.after(engineEquipment);
 }
 const isTanker=ship.id==='seat';
 const isVehicleCarrier=ship.id==='aurora';
 const isPassengerFerry=ship.id==='stena';
 const isOceanLiner=ship.id==='queen';
 const isResearchVessel=ship.id==='okeanos';
 const deckConfig=deckEquipmentConfigs.get(ship.id);
 const deckEquipment=deckConfig?document.createElement('details'):undefined;
 const deckTargets=deckConfig?.targets??[];
 let selectedDeckTarget=0;
 function selectDeckTarget(index:number){
  const previous=deckDirections[selectedDeckTarget];
  const next=deckDirections[index];
  previous.button.setAttribute('aria-pressed','false');
  if(!isTanker){
   previous.direction.hidden=true;
   previous.detail.hidden=true;
   next.direction.hidden=false;
   next.detail.hidden=false;
  }
  selectedDeckTarget=index;
  next.button.setAttribute('aria-pressed','true');
 }
 const deckDirections=deckTargets.map(({name,description},index)=>{
  const term=document.createElement('dt');
  const direction=document.createElement('dd');
  const detail=document.createElement('dd');
  const button=document.createElement('button');
  button.type='button';
  button.textContent=name;
  button.dataset[deckConfig!.targetKey]=String(index);
  button.setAttribute('aria-pressed',String(index===0));
  button.onclick=()=>{
   clearInput();
   selectDeckTarget(index);
  };
  lifetime.defer(()=>{button.onclick=null;});
  term.append(button);
  direction.dataset[deckConfig!.directionKey]=name;
  detail.textContent=description;
  if (!isTanker && index!==0) direction.hidden=detail.hidden=true;
  return {button,term,direction,detail};
 });
 if (deckEquipment && deckConfig) {
  deckEquipment.dataset[deckConfig.guideKey]='';
  deckEquipment.hidden=true;
  const summary=document.createElement('summary');
  summary.textContent=deckConfig.title;
  const note=document.createElement('p');
  note.textContent=deckConfig.note;
  const list=document.createElement('dl');
  for(const {term,direction,detail} of deckDirections)list.append(term,direction,detail);
  deckEquipment.append(summary,note,list);
  nav.after(deckEquipment);
 }
 const cargoGuide=isTanker?document.createElement('details'):undefined;
 const cargoTarget=cargoGuide?{name:'화물 관제 콘솔',anchor:new T.Vector3(3.2,1.65,-1.155)}:undefined;
 let cargoDirection:HTMLElement|undefined;
 if (cargoGuide) {
  cargoGuide.dataset.cargoGuide='';
  cargoGuide.hidden=true;
  cargoGuide.innerHTML='<summary>화물 관제 콘솔 안내</summary><p data-cargo-direction></p><p>탱크 상태를 살피는 화면과 조작부를 표현합니다. 표시값은 예시이며 실선 설비 배치는 미검증입니다.</p>';
  cargoDirection=cargoGuide.querySelector<HTMLElement>('[data-cargo-direction]')!;
  nav.after(cargoGuide);
 }
 const lastDeckGuidePosition=deckEquipment?new T.Vector3():undefined;
 let lastDeckGuideYaw=NaN;
 const consoleDirection=bridgeEquipment?.querySelector<HTMLElement>('[data-bridge-console-direction]');
 const plannerViewText=bridgeEquipment?.querySelector<HTMLElement>('[data-bridge-planner-view]');
 const plannerEnlarge=bridgeEquipment?.querySelector<HTMLButtonElement>('[data-bridge-planner-enlarge]');
 const plannerHelm=bridgeEquipment?.querySelector<HTMLButtonElement>('[data-bridge-planner-helm]');
 if(plannerHelm){
  plannerHelm.onclick=()=>{if(!plannerHelm.hidden)helmButton?.click();};
  lifetime.defer(()=>{plannerHelm.onclick=null;});
 }
 let plannerDialog:HTMLDialogElement|undefined;
 function setPlannerControlsVisible(visible:boolean){
  if(!plannerEnlarge||!plannerHelm)return;
  if(!visible&&(document.activeElement===plannerEnlarge||document.activeElement===plannerHelm)){
   helmButton?.focus({preventScroll:true});
  }
  if(plannerEnlarge.hidden===visible)plannerEnlarge.hidden=!visible;
  if(plannerHelm.hidden===visible)plannerHelm.hidden=!visible;
 }
 if(plannerEnlarge){
  plannerEnlarge.onclick=()=>{
   if(plannerEnlarge.hidden||evidence.isOpen())return;
   clearInput();
   if(!plannerDialog){
    plannerDialog=document.createElement('dialog');
    plannerDialog.dataset.bridgePlannerDialog='';
    plannerDialog.setAttribute('aria-label','항로 계획 화면 확대');
    plannerDialog.innerHTML='<h2>항로 계획 화면</h2><p>예시 항로 · 웨이포인트 1–5 · 실시간 항해 데이터 없음</p><button type="button" data-bridge-planner-close>확대 닫기</button>';
    const display=createBerlinRoutePlannerDisplay();
    display.setAttribute('role','img');
    display.setAttribute('aria-label','예시 항로와 웨이포인트 1번부터 5번, 웨이포인트·경로·축척 조작부');
    plannerDialog.insertBefore(display,plannerDialog.lastElementChild);
    if(bridgeState){
     const snapshot=bridgeState.cloneNode(true) as HTMLElement;
     delete snapshot.dataset.bridgeBoardingState;
     snapshot.dataset.bridgePlannerSnapshot='';
     snapshot.hidden=false;
     plannerDialog.insertBefore(snapshot,display);
    }
    const waypointGroup=document.createElement('div');
    waypointGroup.dataset.bridgePlannerWaypoints='';
    waypointGroup.setAttribute('role','group');
    waypointGroup.setAttribute('aria-label','예시 웨이포인트 선택');
    const waypointStatus=document.createElement('p');
    waypointStatus.dataset.bridgePlannerWaypointStatus='';
    waypointStatus.setAttribute('role','status');
    const legStatus=document.createElement('p');
    legStatus.dataset.bridgePlannerLeg='';
    legStatus.setAttribute('role','status');
    const positions=['출발점','첫 번째 경유점','두 번째 경유점','세 번째 경유점','도착점'];
    const previousWaypoint=document.createElement('button');
    previousWaypoint.type='button';
    previousWaypoint.textContent='이전 지점';
    const nextWaypoint=document.createElement('button');
    nextWaypoint.type='button';
    nextWaypoint.textContent='다음 지점';
    const remaining=document.createElement('p');
    remaining.dataset.bridgePlannerRemaining='';
    let selectedWaypoint=0;
    const waypointButtons=berlinDemoWaypoints.map((_,index)=>{
     const button=document.createElement('button');
     button.type='button';
     button.textContent=String(index+1);
     button.setAttribute('aria-label',`웨이포인트 ${index+1}`);
     waypointGroup.append(button);
     return button;
    });
    function selectWaypoint(index:number){
     selectedWaypoint=index;
     drawBerlinRoutePlannerDisplay(display,index);
     previousWaypoint.disabled=index===0;
     nextWaypoint.disabled=index===berlinDemoWaypoints.length-1;
     const remainingPoints=berlinDemoWaypoints.slice(index);
     const distance=remainingPoints.slice(1).reduce((total,[x,y],point)=>
      total+Math.hypot(x-remainingPoints[point][0],y-remainingPoints[point][1]),0);
     remaining.textContent=`남은 구간 ${remainingPoints.length-1}개 · 데모 화면 좌표 약 ${Math.round(distance)}px`;
     if(document.activeElement===previousWaypoint&&previousWaypoint.disabled)nextWaypoint.focus();
     if(document.activeElement===nextWaypoint&&nextWaypoint.disabled)previousWaypoint.focus();
     display.dataset.waypoint=String(index+1);
     waypointButtons.forEach((button,current)=>button.setAttribute('aria-pressed',String(current===index)));
     waypointStatus.textContent=`웨이포인트 ${index+1} / ${waypointButtons.length} · ${positions[index]}`;
     const from=berlinDemoWaypoints[index],next=berlinDemoWaypoints[index+1];
     if(next){
      const dx=next[0]-from[0],dy=next[1]-from[1];
      const direction=dy<0&&dx>0?'오른쪽 위':dx>0?'오른쪽':'왼쪽';
      legStatus.dataset.leg=`${index+1}-${index+2}`;
      legStatus.textContent=`다음 구간 ${index+1} → ${index+2} · ${direction} · 데모 화면 좌표 ${Math.round(Math.hypot(dx,dy))}px`;
     }else{
      legStatus.dataset.leg='complete';
      legStatus.textContent='마지막 웨이포인트 · 예시 항로 끝';
     }
    }
    waypointButtons.forEach((button,index)=>{button.onclick=()=>selectWaypoint(index);});
    previousWaypoint.onclick=()=>selectWaypoint(selectedWaypoint-1);
    nextWaypoint.onclick=()=>selectWaypoint(selectedWaypoint+1);
    waypointGroup.append(previousWaypoint,nextWaypoint);
    selectWaypoint(0);
    plannerDialog.insertBefore(waypointGroup,plannerDialog.lastElementChild);
    plannerDialog.insertBefore(waypointStatus,plannerDialog.lastElementChild);
    plannerDialog.insertBefore(legStatus,plannerDialog.lastElementChild);
    plannerDialog.insertBefore(remaining,plannerDialog.lastElementChild);
    if(boardingState?.routeSummary){
     const routeInfo=document.createElement('details');
     routeInfo.dataset.bridgePlannerRouteSummary='';
     const summary=document.createElement('summary');
     summary.textContent='승선 당시 시뮬레이션 항로';
     const overview=document.createElement('p');
     const route=boardingState.routeSummary;
     overview.textContent=`${route.label} · ${route.departure} → ${route.arrival} · 연결점 ${route.waypointCount}개 · 명목 ${route.distanceNm.toFixed(1)} NM`;
     const progress=document.createElement('p');
     progress.dataset.bridgePlannerRouteProgress='';
     const next=route.nextPointIndex;
     progress.textContent=next===null?'승선 당시 항로 도착':
      `승선 당시 구간 ${next} → ${next+1} · 다음 연결점 ${next+1} / ${route.waypointCount}`;
     routeInfo.append(summary,overview,progress);
     if(route.referenceGaps){
      const scope=document.createElement('p');
      scope.dataset.bridgePlannerRouteScope='';
      const {departureNm,arrivalNm}=route.referenceGaps;
      scope.textContent=`명목 거리는 항로망 구간 기준입니다. 항만 대표점에서 항로망까지의 접속 거리(출발 ${departureNm.toFixed(2)} NM, 도착 ${arrivalNm.toFixed(2)} NM)는 제외됩니다.`;
      routeInfo.append(scope);
     }
     if(route.nextPoint){
      const {lat,lon}=route.nextPoint;
      const coordinate=document.createElement('p');
      coordinate.dataset.bridgePlannerNextCoordinates='';
      coordinate.textContent=`다음 연결점 · 위도 ${Math.abs(lat).toFixed(4)}° ${lat<0?'S':'N'} · 경도 ${Math.abs(lon).toFixed(4)}° ${lon<0?'W':'E'}`;
      routeInfo.append(coordinate);
     }
     plannerDialog.append(routeInfo);
    }
    const dismiss=plannerDialog.querySelector<HTMLButtonElement>('[data-bridge-planner-close]')!;
    dismiss.onclick=()=>plannerDialog?.close();
    plannerDialog.onclose=()=>{
     clearInput();
     plannerEnlarge.focus({preventScroll:true});
    };
    dialog.append(plannerDialog);
   }
   if(!plannerDialog.open)plannerDialog.showModal();
  };
  lifetime.defer(()=>{
   plannerEnlarge.onclick=null;
   if(plannerDialog){plannerDialog.onclose=null;plannerDialog.remove();}
  });
 }

 const plannerViewingPoint={x:2.8,y:3.6,z:-10.7};
 const consoleMarker=bridgeEquipment?document.createElement('span'):undefined;
 // Front face of the existing central console screen, in the interior scene.
 const bridgeTargets=[
  {name:'중앙 콘솔',anchor:new T.Vector3(0,4.9,-13.919)},
  {name:'항로 계획 화면',anchor:new T.Vector3(berlinRoutePlannerAnchor.x,berlinRoutePlannerAnchor.y,berlinRoutePlannerAnchor.z)},
 ];
 let selectedBridgeTarget=0;
 let pendingEquipmentTarget:EquipmentSearchTarget|undefined;
 const bridgeTargetButtons=bridgeEquipment?.querySelectorAll<HTMLButtonElement>('[data-bridge-target]');
 bridgeTargetButtons?.forEach((button,index)=>{
  button.onclick=()=>{
   clearInput();
   selectedBridgeTarget=index;
   bridgeTargetButtons.forEach((item,target)=>item.setAttribute('aria-pressed',String(target===index)));
   updateGuide();
  };
  lifetime.defer(()=>{button.onclick=null;});
 });
 const tankerMarker=isTanker?document.createElement('span'):undefined;
 if (tankerMarker) {
  tankerMarker.dataset.tankerDeckMarker='';
  tankerMarker.hidden=true;
  tankerMarker.setAttribute('aria-hidden','true');
  host.append(tankerMarker);
 }
 const roomMarker=deckConfig && !isTanker?document.createElement('span'):undefined;
 if (roomMarker) {
  if (isVehicleCarrier) roomMarker.dataset.vehicleDeckMarker='';
  else if (isPassengerFerry) roomMarker.dataset.loungeMarker='';
  else if (isOceanLiner) roomMarker.dataset.readingMarker='';
  else if (isResearchVessel) roomMarker.dataset.researchMarker='';
  else if (ship.id==='polarstern') roomMarker.dataset.sampleMarker='';
  else if (ship.id==='spartacus') roomMarker.dataset.dredgeMarker='';
  else if (ship.id==='mayeda') roomMarker.dataset.lngMarker='';
  else if (ship.id==='asd') roomMarker.dataset.towingMarker='';
  else if (ship.id==='fcs') roomMarker.dataset.crewCabinMarker='';
  roomMarker.hidden=true;
  roomMarker.setAttribute('aria-hidden','true');
  host.append(roomMarker);
 }
 const equipmentMarkerEnabled=Boolean(consoleMarker||tankerMarker||roomMarker);
 const consoleProjection=equipmentMarkerEnabled?new T.Vector3():undefined;
 const consoleDirectionVector=equipmentMarkerEnabled?new T.Vector3():undefined;
 const consoleRay=equipmentMarkerEnabled?new T.Raycaster():undefined;
 const consoleHits:T.Intersection[]=[];
 const engineMarker=engineEquipment?document.createElement('span'):undefined;
 if (engineMarker) {
  engineMarker.dataset.engineMarker='';
  engineMarker.hidden=true;
  engineMarker.setAttribute('aria-hidden','true');
  host.append(engineMarker);
 }
 const lastConsoleRayOrigin=consoleRay?new T.Vector3(Infinity,Infinity,Infinity):undefined;
 let consoleOccluded=false;
 let lastMarkerAnchor:T.Vector3|undefined;
 const lastEngineGuidePosition=engineEquipment?new T.Vector3():undefined;
 let lastEngineGuideYaw=NaN;
 const lastProjectionPosition=equipmentMarkerEnabled?new T.Vector3():undefined;
 let lastProjectionAnchor:T.Vector3|undefined;
 let lastProjectionYaw=NaN,lastProjectionPitch=NaN,lastProjectionWidth=0,lastProjectionHeight=0;
 let markerLayoutDirty=true;
 let touchBounds: {left:number;top:number;right:number;bottom:number}|undefined;

 if (consoleMarker) {
  consoleMarker.dataset.bridgeConsoleMarker='';
  consoleMarker.hidden=true;
  consoleMarker.textContent='중앙 콘솔';
  consoleMarker.setAttribute('aria-hidden','true');
  host.append(consoleMarker);
 }

 const floorText=guide.querySelector('[data-floor]')!,headingText=guide.querySelector('[data-heading]')!,routeText=nav.querySelector<HTMLElement>('[data-route]')!,doorButton=nav.querySelector<HTMLButtonElement>('[data-door-action]')!;
 const destinationSelect=nav.querySelector<HTMLSelectElement>('[data-destination]')!;
 const destinations=interiorDestinations(ship.id);
 const showBoardingEntry=boardingSupportFor(ship.id)?.entry;
 for(const item of destinations)destinationSelect.add(new Option(item.label,item.id));
 let returnOrigin:InteriorDestination|null=null;
 let returnEquipmentTarget:EquipmentSearchTarget|undefined;
 function selectDestination(value:string,beginReturn=false,action:DestinationAction='선택',equipmentTarget?:EquipmentSearchTarget){
  clearInput();
  const selected=destinations.find(item=>item.id===value);
  const changed=selected!==undefined&&destination!==selected.id;
  if(selected){
   returnEquipmentTarget=beginReturn&&selected.id==='exit'&&destination!=='exit'?pendingEquipmentTarget:undefined;
   pendingEquipmentTarget=equipmentTarget;
   const expectedTourTarget=tourStep==='return'?'exit':tourDestination;
   if(!tourPaused&&tourStep&&tourStep!=='complete'&&selected.id!==expectedTourTarget){
    if(tourStep==='equipment'&&selected.id==='exit'&&tourReviewed)tourStep='return';
    else if(tourStep==='return'&&action==='복원'&&selected.id===tourDestination)tourStep='approach';
    else{
     tourStep=undefined;
     tourReviewed=false;
     tourPaused=false;
     mapView?.setPinned(tourPreviouslyPinned);
    }
   }
   returnOrigin=beginReturn&&selected.id==='exit'&&destination!=='exit'?destination:null;
   destination=selected.id;
  }
  destinationSelect.value=destination;
  updateGuide(changed?(beginReturn?'복귀':action):undefined);
 }
 function cancelReturn(){if(returnOrigin!==null)selectDestination(returnOrigin,false,'복원',returnEquipmentTarget);}
 destinationSelect.onchange=()=>selectDestination(destinationSelect.value);
 destinationSelect.onkeydown=event=>{if(event.altKey||event.ctrlKey||event.metaKey||!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;event.preventDefault();clearInput();const current=destinationSelect.selectedIndex,last=destinations.length-1;destinationSelect.selectedIndex=event.key==='Home'?0:event.key==='End'?last:Math.max(0,Math.min(last,current+(event.key==='ArrowDown'?1:-1)));destinationSelect.dispatchEvent(new Event('change',{bubbles:true}));};
 lifetime.defer(()=>{destinationSelect.onchange=destinationSelect.onfocus=destinationSelect.onkeydown=destinationSelect.onpointerdown=null;doorButton.onclick=null;dialog.querySelectorAll<HTMLButtonElement>('button[data-room]').forEach(button=>button.onclick=null);});
 let mapView:ReturnType<typeof mountInteriorMap>|undefined;
 const boardingSearch=berlin?document.createElement('button'):undefined;
 if(boardingSearch){
  boardingSearch.type='button';
  boardingSearch.dataset.boardingSearch='';
  boardingSearch.textContent='목적지 검색';
  boardingSearch.onclick=()=>mapView?.focusSearch();
  dialog.querySelector('header')!.insertBefore(boardingSearch,dialog.querySelector('[data-exit]'));
  lifetime.defer(()=>{boardingSearch.onclick=null;});
 }
 type TourStep='approach'|'equipment'|'return'|'complete';
 let tourStep:TourStep|undefined;
 let tourReviewed=false,tourPaused=false;
 let pauseSnapshot:{target:InteriorDestination;returnOrigin:InteriorDestination|null;returnEquipmentTarget?:EquipmentSearchTarget;equipmentTarget?:EquipmentSearchTarget;pinned:boolean}|undefined;
 let tourPrevious:InteriorDestination='bridge',tourPreviouslyPinned=false;
 let tourPreviousEquipmentTarget:EquipmentSearchTarget|undefined;
 const tourConfig={
  berlin:{destination:'bridge',equipment:bridgeEquipment,approach:'선교까지 걸어가세요.',review:'선교 장비 안내에서 콘솔을 둘러보세요.'},
  seat:{destination:'cargo-deck',equipment:deckEquipment,approach:'화물 갑판 관람 지점까지 걸어가세요.',review:'갑판 배관 안내에서 매니폴드를 둘러보세요.'},
  aurora:{destination:'special',equipment:deckEquipment,approach:'차량 갑판 입구까지 걸어가세요.',review:'차량 갑판 안내에서 보행 통로와 차량 고정점을 둘러보세요.'},
  stena:{destination:'special',equipment:deckEquipment,approach:'여객 라운지 입구까지 걸어가세요.',review:'여객 라운지 안내에서 창가 좌석과 안내·카페 카운터를 둘러보세요.'},
  queen:{destination:'special',equipment:deckEquipment,approach:'여객 살롱·독서 공간 입구까지 걸어가세요.',review:'여객 살롱 안내에서 책장과 독서 좌석을 둘러보세요.'},
  okeanos:{destination:'special',equipment:deckEquipment,approach:'연구·관측실 입구까지 걸어가세요.',review:'연구·관측실 안내에서 원격 탐사 조작대와 항법 화면을 둘러보세요.'},
  polarstern:{destination:'special',equipment:deckEquipment,approach:'극지 연구·시료 공간 입구까지 걸어가세요.',review:'시료 연구 공간 안내에서 시료 준비 작업대와 냉장 보관함을 둘러보세요.'},
  spartacus:{destination:'special',equipment:deckEquipment,approach:'준설 관제·장비 점검 입구까지 걸어가세요.',review:'준설 관제 안내에서 커터 조작대와 슬러리 이송 화면을 둘러보세요.'},
  mayeda:{destination:'special',equipment:deckEquipment,approach:'LNG 화물 관제·장비 점검 입구까지 걸어가세요.',review:'LNG 화물 관제 안내에서 LNG 이송 화면과 탱크 감시 화면을 둘러보세요.'},
  asd:{destination:'towing-deck',equipment:deckEquipment,approach:'선미 예인 장비 관람 지점까지 걸어가세요.',review:'예인 장비 안내에서 선미 윈치와 로프 유도부를 둘러보세요.'},
  fcs:{destination:'luggage-area',equipment:deckEquipment,approach:'수하물 고정 구역 앞까지 걸어가세요.',review:'작업자 객실 안내에서 수하물 고정 구역을 둘러보세요.'},
 }[ship.id] as {destination:InteriorDestination;equipment:HTMLDetailsElement|undefined;approach:string;review:string}|undefined;
 const tourDestination=tourConfig?.destination??'bridge';
 const tourEquipment=tourConfig?.equipment;
 let tourEvidence:HTMLButtonElement|undefined;
 let tourVisibility:HTMLElement|undefined;
 const tourStart=tourConfig?document.createElement('button'):undefined;
 const tourStatus=tourStart?document.createElement('p'):undefined;
 const tourTime=ship.id==='berlin'?document.createElement('output'):undefined;
 const tourProgress=tourTime?document.createElement('p'):undefined;
 const visitedBridgeTargets=new Set<string>();
 let tourElapsedMs=0,tourStartedAt:number|undefined;
 if(tourTime&&tourProgress){
  tourProgress.dataset.firstTourProgress='';
  tourProgress.hidden=true;
  tourTime.dataset.firstTourTime='';
  tourTime.hidden=true;
  tourTime.setAttribute('aria-live','off');
  nav.after(tourTime,tourProgress);
 }

 const tourOpenEquipment=tourStart?document.createElement('button'):undefined;
 const tourExplore=tourStart?document.createElement('button'):undefined;
 const tourPause=tourStart?document.createElement('button'):undefined;
 let tourEquipmentPointerDown=false;
 if(tourStart&&tourStatus&&tourConfig){
  tourStart.dataset.firstTour='';
  tourStart.textContent='첫 승선 안내';
  tourStart.type='button';
  dialog.querySelector('header')!.insertBefore(tourStart,dialog.querySelector('[data-exit]'));
  tourStatus.dataset.firstTourStatus='';
  tourStatus.setAttribute('role','status');
  tourStatus.hidden=true;
  dialog.querySelector('header')!.append(tourStatus);
  tourStart.onclick=()=>{
   if(tourStep&&tourStep!=='complete'){
    tourStep=undefined;
    tourReviewed=false;
    tourPaused=false;
    pauseSnapshot=undefined;
    mapView?.setPinned(tourPreviouslyPinned);
    selectDestination(tourPrevious,false,'복원',tourPreviousEquipmentTarget);
   }else{
    tourPrevious=destination;
    tourPreviousEquipmentTarget=pendingEquipmentTarget;
    tourPreviouslyPinned=mapView?.isPinned()??false;
    tourStep='approach';
    tourElapsedMs=0;
    tourStartedAt=undefined;
    visitedBridgeTargets.clear();
    tourReviewed=false;
    tourPaused=false;
    mapView?.setPinned(true);
    selectDestination(tourDestination);
   }
  };
  if(tourOpenEquipment){
   tourOpenEquipment.type='button';
   tourOpenEquipment.textContent='장비 안내 열기';
   tourOpenEquipment.dataset.firstTourEquipment='';
   tourOpenEquipment.hidden=true;
   tourStatus.after(tourOpenEquipment);
   tourOpenEquipment.onpointerdown=event=>{
    tourEquipmentPointerDown=event.button===0;
    clearInput();
   };
   tourOpenEquipment.onpointercancel=()=>{tourEquipmentPointerDown=false;};
   tourOpenEquipment.onclick=event=>{
    const activated=event.detail===0||tourEquipmentPointerDown;
    tourEquipmentPointerDown=false;
    if(!activated||tourStep!=='equipment'||!tourEquipment||tourEquipment.hidden||tourOpenEquipment.hidden)return;
    clearInput();
    tourEquipment.open=true;
    tourEquipment.querySelector('summary')?.focus();
    updateGuide();
   };
  }
  if(tourPause){
   tourPause.type='button';
   tourPause.hidden=true;
   tourPause.dataset.firstTourPause='';
   tourStatus.after(tourPause);
   tourPause.onclick=()=>{
    if(!tourStep||tourStep==='complete')return;
    if(!tourPaused){
     pauseSnapshot={target:destination,returnOrigin,returnEquipmentTarget,equipmentTarget:pendingEquipmentTarget,pinned:mapView?.isPinned()??false};
     tourPaused=true;
     mapView?.setPinned(false);
     updateGuide();
     return;
    }
    if(!pauseSnapshot)return;
    const saved=pauseSnapshot;
    pauseSnapshot=undefined;
    tourPaused=false;
    destination=saved.target;
    destinationSelect.value=destination;
    returnOrigin=saved.returnOrigin;
    returnEquipmentTarget=saved.returnEquipmentTarget;
    pendingEquipmentTarget=saved.equipmentTarget;
    mapView?.setPinned(saved.pinned);
    updateGuide('복원');
   };
  }
  if(tourExplore){
   tourExplore.type='button';
   tourExplore.textContent='자유 탐색 계속';
   tourExplore.dataset.firstTourExplore='';
   tourExplore.hidden=true;
   tourStatus.after(tourExplore);
   tourExplore.onclick=()=>{
    if(tourStep!=='complete')return;
    tourStep=undefined;
    tourReviewed=false;
    tourPaused=false;
    pauseSnapshot=undefined;
    mapView?.setPinned(tourPreviouslyPinned);
    selectDestination(tourPrevious,false,'복원',tourPreviousEquipmentTarget);
    tourStart.focus({preventScroll:true});
   };
  }
  tourEvidence=tourEquipment&&document.createElement('button');
  if(tourEquipment&&tourEvidence){
   tourEvidence.type='button';
   tourEvidence.dataset.firstTourEvidence='';
   tourEvidence.textContent='장비 모델 근거 보기';
   tourEvidence.hidden=true;
   tourVisibility=document.createElement('p');
   tourVisibility.dataset.firstTourVisibility='';
   tourVisibility.hidden=true;
   tourEquipment.append(tourVisibility,tourEvidence);
   const evidenceButton=tourEvidence;
   evidenceButton.onclick=()=>evidence.open(evidenceButton);
  }
  const returnEquipmentFocus=()=>{
   if(tourPaused||tourStep!=='equipment'||tourEquipment?.hidden||tourEquipment?.open||!tourOpenEquipment)return;
   if(!tourEquipment?.contains(document.activeElement))return;
   updateGuide();
   tourOpenEquipment.focus({preventScroll:true});
  };
  tourEquipment?.addEventListener('toggle',returnEquipmentFocus);
  lifetime.defer(()=>{
   tourStart.onclick=null;
   if(tourPause)tourPause.onclick=null;
   if(tourEvidence)tourEvidence.onclick=null;
   if(tourExplore)tourExplore.onclick=null;
   tourEquipment?.removeEventListener('toggle',returnEquipmentFocus);
   if(tourOpenEquipment)tourOpenEquipment.onclick=tourOpenEquipment.onpointerdown=tourOpenEquipment.onpointercancel=null;
  });
 }

 function updateGuide(destinationAction?:DestinationAction){
  if(!connected)return;
  const value=interiorGuidance(ship.id,camera.position.y-1.65,yaw,destination,{x:camera.position.x,z:camera.position.z,opened:connected.opened},mapView?.needsPlan());
  if (bridgeState) {
   const hidden = value.level !== 'bridge';
   if (bridgeState.hidden !== hidden) bridgeState.hidden = hidden;
  }
  if (helmButton) {
   const hidden=value.level!=='bridge';
   if(helmButton.hidden!==hidden){
    if(hidden&&document.activeElement===helmButton)dialog.querySelector<HTMLButtonElement>('[data-map-toggle]')?.focus();
    helmButton.hidden=hidden;
   }
  }
  if (bridgeEquipment && bridgeEquipment.hidden !== (value.level !== 'bridge')) {
   bridgeEquipment.hidden = value.level !== 'bridge';
   if (bridgeEquipment.hidden) {
    if (bridgeEquipment.contains(document.activeElement)) dialog.querySelector<HTMLButtonElement>('[data-map-toggle]')?.focus();
    bridgeEquipment.open = false;
   }
  }
  if(pendingEquipmentTarget&&bridgeEquipment&&destination==='bridge'&&value.arrived){
   selectedBridgeTarget=pendingEquipmentTarget==='planner'?1:0;
   pendingEquipmentTarget=undefined;
   bridgeTargetButtons?.forEach((button,index)=>button.setAttribute('aria-pressed',String(index===selectedBridgeTarget)));
   bridgeEquipment.open=true;
  }
  if (bridgeEquipment?.open && consoleDirection && value.level === 'bridge') {
   const target=bridgeTargets[selectedBridgeTarget];
   const cue = interiorNextCue({
    x:camera.position.x, footY:camera.position.y-1.65, z:camera.position.z, yaw,
    arrived:false, next:target.anchor,
   }, false, false);
   const direction = cue.direction ? ' · '+target.name+' '+cue.direction : '';
   if (consoleDirection.textContent !== direction) consoleDirection.textContent = direction;
   if(plannerViewText&&selectedBridgeTarget===1){
    const sight=interiorNextCue({
     x:camera.position.x,footY:camera.position.y-1.65,z:camera.position.z,yaw,
     arrived:false,next:plannerViewingPoint,
    },false,false);
    const close=(sight.distance??Infinity)<.55;
    const text=close?'관람 위치 도착 · 콘솔 위의 기울어진 화면을 살펴보세요.':
     '가까이 보기 · '+(sight.direction??'정면')+'으로 약 '+sight.distance?.toFixed(1)+' m · 화면 앞 통로';
    if(plannerViewText.textContent!==text)plannerViewText.textContent=text;
    if(plannerViewText.dataset.arrived!==String(close))plannerViewText.dataset.arrived=String(close);
    plannerViewText.hidden=false;
    setPlannerControlsVisible(close);
   }else{
    if(plannerViewText&&!plannerViewText.hidden)plannerViewText.hidden=true;
    setPlannerControlsVisible(false);
   }
  }
  if(cabinGuide){
   const {x,z}=camera.position;
   const visible=value.level==='main'&&x< -2.7&&x> -7.5&&z<1.7&&z> -4.6;
   if(cabinGuide.hidden===visible)cabinGuide.hidden=!visible;
   if(visible){
    for(const [index,{point,description}] of cabinViewpoints.entries()){
     const cue=interiorNextCue({x,footY:0,z,yaw,arrived:false,next:point},false,false);
     const arrived=(cue.distance??Infinity)<.45;
     const line=cabinGuideRows[index].lastElementChild!;
     const message=arrived?`도착 · ${description} 쪽을 살펴보세요.`
      : `${cue.direction??'정면'} · 약 ${cue.distance?.toFixed(1)} m`;
     if(line.textContent!==message)line.textContent=message;
    }
   }
  }
  if (engineEquipment) {
   if(pendingEquipmentTarget&&destination==='engine'&&value.arrived){
    selectedEngineTarget=pendingEquipmentTarget==='main-engine'?0:pendingEquipmentTarget==='valve'?2:1;
    pendingEquipmentTarget=undefined;
    lastEngineGuideYaw=NaN;
    engineDirections.forEach((item,index)=>item.button.setAttribute('aria-pressed',String(index===selectedEngineTarget)));
    engineEquipment.open=true;
   }
   const hidden=value.level!=='engine';
   if (engineEquipment.hidden!==hidden) {
    engineEquipment.hidden=hidden;
    if (hidden) {
     if (engineEquipment.contains(document.activeElement)) dialog.querySelector<HTMLButtonElement>('[data-map-toggle]')?.focus();
     engineEquipment.open=false;
    }
   }
   if (!engineEquipment.open) lastEngineGuideYaw=NaN;
   if (engineEquipment.open && lastEngineGuidePosition &&
       (lastEngineGuideYaw!==yaw || !lastEngineGuidePosition.equals(camera.position))) {
    lastEngineGuideYaw=yaw;
    lastEngineGuidePosition.copy(camera.position);
    const pose={x:camera.position.x,footY:camera.position.y-1.65,z:camera.position.z,yaw,arrived:false};
    let equipmentDirection:ReturnType<typeof interiorNextCue>['direction']=null;
    for (const [index,{anchor}] of engineTargets.entries()) {
     const line=engineDirections[index].direction;
     const {direction}=interiorNextCue({...pose,next:anchor},false,false);
     const label=direction?'시선 기준 '+direction:'바로 근처';
     if (line.textContent!==label) line.textContent=label;
     if (index===selectedEngineTarget) equipmentDirection=direction;
    }
    if(engineView){
     const {name,view}=engineTargets[selectedEngineTarget];
     const cue=interiorNextCue({...pose,next:view},false,false);
     const arrived=(cue.distance??Infinity)<.55;
     const message=arrived
      ?`관람 위치 도착 · ${name} · ${equipmentDirection??'바로 근처'}`
      :`가까이 보기 위치 · ${cue.direction??'정면'}으로 약 ${cue.distance?.toFixed(1)} m · 장비 사이 통로를 이용하세요.`;
     if(engineView.textContent!==message)engineView.textContent=message;
     if(engineView.dataset.arrived!==String(arrived))engineView.dataset.arrived=String(arrived);
    }
   }
  }
  if (deckEquipment && lastDeckGuidePosition) {
   if(isTanker&&destination==='cargo-deck'&&value.arrived&&(pendingEquipmentTarget==='manifold'||pendingEquipmentTarget==='cargo-valve')){
    selectedDeckTarget=pendingEquipmentTarget==='cargo-valve'?1:0;
    pendingEquipmentTarget=undefined;
    deckDirections.forEach((item,index)=>item.button.setAttribute('aria-pressed',String(index===selectedDeckTarget)));
    deckEquipment.open=true;
   }
   const specialEquipmentIndex=pendingEquipmentTarget==='vehicle-walkway'||pendingEquipmentTarget==='window-seat'||pendingEquipmentTarget==='bookshelf'||pendingEquipmentTarget==='rov-console'||pendingEquipmentTarget==='sample-bench'||pendingEquipmentTarget==='cutter-console'||pendingEquipmentTarget==='lng-transfer'?0:
    pendingEquipmentTarget==='vehicle-lashing'||pendingEquipmentTarget==='cafe-counter'||pendingEquipmentTarget==='reading-seat'||pendingEquipmentTarget==='rov-navigation'||pendingEquipmentTarget==='sample-fridge'||pendingEquipmentTarget==='slurry-display'||pendingEquipmentTarget==='tank-monitor'?1:undefined;
   if(destination==='special'&&value.arrived&&specialEquipmentIndex!==undefined){
    pendingEquipmentTarget=undefined;
    selectDeckTarget(specialEquipmentIndex);
    deckEquipment.open=true;
   }
   const compactEquipmentIndex=pendingEquipmentTarget==='tow-winch'||pendingEquipmentTarget==='crew-seat'?0:
    pendingEquipmentTarget==='tow-guide'||pendingEquipmentTarget==='luggage-restraint'?1:undefined;
   if(value.arrived&&compactEquipmentIndex!==undefined){
    pendingEquipmentTarget=undefined;
    selectDeckTarget(compactEquipmentIndex);
    deckEquipment.open=true;
   }
   const isAftDeck=isTanker || ship.id==='asd';
   const {x,z}=camera.position;
   const inEquipmentArea=ship.id==='fcs'?x>1.15&&z<3&&z>-4:
    isAftDeck?z>5:x< -8;
   const hidden=value.level!=='main' || !inEquipmentArea;
   if (deckEquipment.hidden!==hidden) {
    deckEquipment.hidden=hidden;
    if (hidden) {
     if (deckEquipment.contains(document.activeElement)) dialog.querySelector<HTMLButtonElement>('[data-map-toggle]')?.focus();
     deckEquipment.open=false;
    }
   }
   if (!deckEquipment.open) lastDeckGuideYaw=NaN;
   if (deckEquipment.open &&
       (lastDeckGuideYaw!==yaw || !lastDeckGuidePosition.equals(camera.position))) {
    lastDeckGuideYaw=yaw;
    lastDeckGuidePosition.copy(camera.position);
    for (const [index,{anchor}] of deckTargets.entries()) {
     const line=deckDirections[index].direction;
     const cue=interiorNextCue({x:camera.position.x,footY:camera.position.y-1.65,z:camera.position.z,yaw,arrived:false,next:anchor},false,false);
     const direction=cue.direction?'시선 기준 '+cue.direction:'바로 근처';
     if (line.textContent!==direction) line.textContent=direction;
    }
   }
  }
  if (cargoGuide && cargoTarget && cargoDirection) {
   const {x,y,z}=camera.position;
   const hidden=value.level!=='main' || x<2.3 || x>6 || z<-.4 || z>2;
   if (cargoGuide.hidden!==hidden) {
    cargoGuide.hidden=hidden;
    if (hidden) {
     if (cargoGuide.contains(document.activeElement)) dialog.querySelector<HTMLButtonElement>('[data-map-toggle]')?.focus();
     cargoGuide.open=false;
    }
   }
   if (cargoGuide.open) {
    const cue=interiorNextCue({x,footY:y-1.65,z,yaw,arrived:false,next:cargoTarget.anchor},false,false);
    const direction=cue.direction?'시선 기준 '+cue.direction:'바로 근처';
    if (cargoDirection.textContent!==direction) cargoDirection.textContent=direction;
   }
  }
  if(tourStart&&tourStatus&&tourConfig){
   if(!tourPaused&&tourStep==='approach'&&destination===tourDestination&&value.arrived)tourStep='equipment';
   if(!tourPaused&&tourStep==='return'&&destination==='exit'&&value.arrived)tourStep='complete';
   if(!tourPaused&&tourStep==='equipment'&&tourEquipment?.hidden)tourStep='approach';
   if(!tourPaused&&tourStep==='equipment'&&tourEquipment?.open)tourReviewed=true;
   const label=tourPaused?'첫 승선 안내 일시정지':tourStep&&{
    approach:'1/3 · '+tourConfig.approach,
    equipment:tourReviewed
     ?'2/3 · 장비 안내 확인 · 출입문으로 돌아가기를 누르세요.'
     :'2/3 · '+tourConfig.review,
    return:'3/3 · 외부 출입문을 지나 갑판으로 돌아가세요.',
    complete:'첫 승선 안내 완료. 갑판에 도착했습니다.',
   }[tourStep];
   if(tourStep){
    if(tourStatus.dataset.step!==tourStep)tourStatus.dataset.step=tourStep;
   }
   else if(tourStatus.dataset.step)delete tourStatus.dataset.step;
   const startLabel=tourStep&&tourStep!=='complete'?'첫 승선 안내 중단':'첫 승선 안내';
   if(tourStart.textContent!==startLabel)tourStart.textContent=startLabel;
   if(tourStatus.textContent!==(label??''))tourStatus.textContent=label??'';
   if(tourStatus.hidden===Boolean(label))tourStatus.hidden=!label;
   if(tourProgress){
    const action=tourStep&&(
     tourPaused?'안내 일시정지':
     tourStep==='approach'?'선교로 이동':
     tourStep==='equipment'?'장비 관람':
     tourStep==='return'?'갑판으로 복귀':'안내 완료'
    );
    const visited=[...visitedBridgeTargets];
    const message=action?(visited.length?`${action} · 확인한 장비 ${visited.join(', ')}`:action):'';
    if(tourProgress.textContent!==message)tourProgress.textContent=message;
    if(tourProgress.hidden===Boolean(action))tourProgress.hidden=!action;
   }
   if(tourTime){
    const now=performance.now();
    if(tourStep&&tourStep!=='complete'&&!tourPaused)tourStartedAt??=now;
    else if(tourStartedAt!==undefined){
     tourElapsedMs+=now-tourStartedAt;
     tourStartedAt=undefined;
    }
    const seconds=Math.floor((tourElapsedMs+(tourStartedAt===undefined?0:now-tourStartedAt))/1000);
    const message=`안내 경과 ${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
    if(tourTime.textContent!==message)tourTime.textContent=message;
    if(tourTime.hidden===Boolean(tourStep))tourTime.hidden=!tourStep;
   }
   if(tourPause){
    const showPause=Boolean(tourStep&&tourStep!=='complete');
    if(tourPause.hidden===showPause)tourPause.hidden=!showPause;
    const pauseLabel=tourPaused?'안내 이어가기':'안내 잠시 멈춤';
    if(tourPause.textContent!==pauseLabel)tourPause.textContent=pauseLabel;
   }
   if(tourExplore&&tourExplore.hidden===(tourStep==='complete'))tourExplore.hidden=tourStep!=='complete';
   const showEvidence=!tourPaused&&tourStep==='equipment';
   const showVisibility=showEvidence&&tourEquipment?.open===true;
   if(bridgeState&&bridgeEquipment){
    const stateHost=showVisibility?footer:guide;
    if(bridgeState.parentElement!==stateHost){
     const pinnedControls=(showVisibility?guide:footer).querySelector('[data-pinned-cue-group]');
     host.toggleAttribute('data-console-tour',showVisibility);
     if(showVisibility){
      bridgeEquipment.after(bridgeState);
      if(pinnedControls)footer.prepend(pinnedControls);
     }else{
      guide.append(bridgeState);
      if(pinnedControls)guide.append(pinnedControls);
     }
     markerLayoutDirty=true;
    }
   }
   if(tourVisibility&&tourVisibility.hidden===showVisibility){
    tourVisibility.hidden=!showVisibility;
    markerLayoutDirty=true;
   }
   if(tourEvidence&&tourEvidence.hidden===showEvidence)tourEvidence.hidden=!showEvidence;
   const canOpen=!tourPaused&&tourStep==='equipment'&&tourEquipment!==undefined&&!tourEquipment.open&&!tourEquipment.hidden;
   if(tourOpenEquipment&&tourOpenEquipment.hidden===canOpen){
    tourOpenEquipment.hidden=!canOpen;
    if(!canOpen)tourEquipmentPointerDown=false;
   }
  }
  if(!tourPaused&&destination==='exit'&&value.arrived)returnOrigin=null;
  if(floorText.textContent!==value.floor)floorText.textContent=value.floor;
  if(headingText.textContent!==value.heading)headingText.textContent=value.heading;
  if (boardingViewBearing && bowHeadingDeg !== undefined) {
   const current = bearing(bowHeadingDeg - yaw * 180 / Math.PI);
   if (boardingViewBearing.textContent !== current) boardingViewBearing.textContent = current;
  }
  const pose={x:camera.position.x,z:camera.position.z,footY:camera.position.y-1.65,yaw,opened:connected.opened,target:destination,floor:value.floor,next:value.next,arrived:value.arrived,canCancelReturn:returnOrigin!==null,equipmentTarget:pendingEquipmentTarget,destinationAction,plan:value.plan,boardingBearing:boardingViewBearing?.parentElement?.textContent ?? undefined};
  const boardingEntryText=showBoardingEntry?boardingEntryGuideText(pose):undefined;
  const doorDistance=Math.hypot(camera.position.x,camera.position.z-5);
  const near=doorDistance<2.5;
  const occupied=connected.opened&&Math.abs(camera.position.x)<1.3&&Math.abs(camera.position.z-5)<.6;
  const berlinEntry=ship.id==='berlin'&&value.level==='main'&&Math.abs(camera.position.x)<1.3&&near;
  const passage=berlinEntry
   ? occupied?'문턱을 통과한 뒤 비켜서면 문을 닫을 수 있습니다.'
    : connected.opened?camera.position.z>5?'문이 열렸습니다 · 복도로 통과하세요.':'문이 열렸습니다 · 갑판으로 통과할 수 있습니다.'
    : '문이 닫혀 있습니다 · 출입문 열기를 선택하세요.'
   : '';
  const route=passage||boardingEntryText||value.route;
  if(routeText.textContent!==route)routeText.textContent=route;
  mapView?.update(Object.assign(pose,{boardingEntryText}));
  const arrived=String(value.arrived===true);if(routeText.dataset.arrived!==arrived)routeText.dataset.arrived=arrived;
  const label=!near?'출입문에 가까이 이동':occupied?'문에서 비켜서 닫기':connected.opened?'출입문 닫기 (E)':'출입문 열기 (E)';
  doorButton.disabled=!near||occupied;if(doorButton.textContent!==label)doorButton.textContent=label;
 }

 const renderer=new T.WebGLRenderer({antialias:true});
 lifetime.defer(()=>{try{renderer.dispose();}finally{renderer.forceContextLoss();}});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=T.SRGBColorSpace;host.append(renderer.domElement);renderer.domElement.style.cssText='width:100%;height:100%;touch-action:none';
 const scene=new T.Scene();scene.background=new T.Color('#7faabd');const camera=new T.PerspectiveCamera(65,1,.08,150);camera.rotation.order='YXZ';
 scene.add(new T.HemisphereLight('#d8efff','#38414a',2.5));const sun=new T.DirectionalLight('#fff1cd',2);sun.position.set(5,9,4);scene.add(sun);
 let room=new T.Group();scene.add(room);const obstacles:T.Box3[]=[];let half=8,depth=12,yaw=0,pitch=0;const keys=new Set<string>();let touch:ReturnType<typeof mountInteriorTouch>|undefined;let lookPointer:number|null=null;
 function clearInput(){keys.clear();touch?.clear();const id=lookPointer;lookPointer=null;if(id!==null&&renderer.domElement.hasPointerCapture(id))renderer.domElement.releasePointerCapture(id);}
 const resources=new InteriorResources();
 lifetime.defer(()=>{resources.dispose(room);room.clear();keys.clear();});
 function box(x:number,y:number,z:number,w:number,h:number,d:number,color:string,solid=true){const g=resources.box(w,h,d),m=resources.material(color);const mesh=new T.Mesh(g,m);mesh.position.set(x,y,z);room.add(mesh);if(solid)obstacles.push(new T.Box3(new T.Vector3(x-w/2-.3,y-h/2,z-d/2-.3),new T.Vector3(x+w/2+.3,y+h/2+1.5,z+d/2+.3)));return mesh;}
 function clear(){resources.dispose(room);obstacles.length=0;scene.remove(room);room=new T.Group();scene.add(room);}
 function build(kind:string){clear();half=T.MathUtils.clamp(ship.beamM*.28,4,10);depth=kind==='engine'?18:12;
 box(0,-.12,0,half*2,.24,depth,kind==='cabin'?'#746252':'#344954',false);box(0,3.4,0,half*2,.16,depth,'#dce2df',false);
 box(-half,1.7,0,.18,3.4,depth,'#bac8cb');box(half,1.7,0,.18,3.4,depth,'#bac8cb');box(0,1.7,depth/2,half*2,3.4,.18,'#bac8cb');
 if(kind==='bridge'){
 box(0,.6,-depth/2,half*2,1.2,.18,'#bac8cb');for(let x=-half;x<=half;x+=2)box(x,2.3,-depth/2,.09,2.2,.12,'#213743',false);
 box(0,3.15,-depth/2,half*2,.45,.15,'#b7c5c7',false);
 for(let x=-half+1.5;x<half-1;x+=2){box(x,.55,-3,1.5,1.1,.8,'#17333d');box(x,1.2,-3.1,.95,.5,.12,'#10202a',false);box(x,1.2,-3,.78,.35,.02,'#48c6bc',false);box(x,.65,-1.6,.65,.14,.65,'#243846');box(x,1.05,-1.3,.65,.8,.12,'#243846',false);}
 box(0,-.5,-40,100,.1,70,'#1f7388',false);
 }else{box(0,1.7,-depth/2,half*2,3.4,.18,'#bac8cb');
 if(kind==='cabin'){for(const side of [-1,1]){box(side*(half-1.2),.4,-2,1.8,.8,3,'#344d64');box(side*(half-1.2),.86,-2,1.75,.12,2.8,'#d5ddd9',false);box(side*(half-1.2),1,-3,1.4,.15,.6,'#ecece2',false);box(side*(half-1),1.2,2.5,1.5,2.4,1.2,'#a3947d');}box(0,.75,-4,2,1.5,.8,'#8b7962');}
 else{for(const side of [-1,1]){box(side*(half-1.6),.9,0,2.2,1.8,9,'#357e70');for(let z=-3.5;z<=3.5;z+=1){box(side*(half-1.6),2,z,1.5,.4,.6,'#556b70',false);box(side*(half-.4),2.8,z,.22,.22,1.1,'#c59548',false);}}box(0,1.1,-7,2,2.2,.7,'#c1c9c8');}
 }
 camera.position.set(0,1.65,depth/2-2);yaw=pitch=0;camera.rotation.set(0,0,0);host.dataset.room=kind;keys.clear();dialog.querySelectorAll<HTMLButtonElement>('button[data-room]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.room===kind)));
 }
 if(berlin){connected=ship.id==='fcs'?buildFcsInterior(box):ship.id==='asd'?buildAsdInterior(box):ship.id==='seat'?buildBerlinInterior(box,'seatriumph'):ship.id==='aurora'?buildBerlinInterior(box,'aurora'):ship.id==='stena'?buildBerlinInterior(box,'stena'):ship.id==='queen'?buildBerlinInterior(box,'queen'):ship.id==='okeanos'?buildBerlinInterior(box,'okeanos'):ship.id==='mayeda'?buildBerlinInterior(box,'mayeda'):ship.id==='spartacus'?buildBerlinInterior(box,'spartacus'):ship.id==='polarstern'?buildBerlinInterior(box,'polarstern'):buildBerlinInterior(box);camera.position.set(0,1.65,9);host.dataset.room='connected';host.dataset.vessel=ship.id;}else build('bridge');resources.consolidate(room);dialog.querySelectorAll<HTMLButtonElement>('button[data-room]').forEach(b=>b.onclick=()=>build(b.dataset.room!));
 lifetime.defer(()=>{clearInput();renderer.domElement.onpointerdown=renderer.domElement.onpointerup=renderer.domElement.onpointercancel=renderer.domElement.onpointermove=renderer.domElement.onlostpointercapture=null;});
 let lastX=0,lastY=0;renderer.domElement.onpointerdown=e=>{if(evidence.isOpen()||lookPointer!==null)return;lookPointer=e.pointerId;lastX=e.clientX;lastY=e.clientY;renderer.domElement.setPointerCapture(e.pointerId);};
 const releaseLook=(e:PointerEvent)=>{if(e.pointerId!==lookPointer)return;lookPointer=null;if(renderer.domElement.hasPointerCapture(e.pointerId))renderer.domElement.releasePointerCapture(e.pointerId);};
 renderer.domElement.onpointerup=renderer.domElement.onpointercancel=renderer.domElement.onlostpointercapture=releaseLook;
 renderer.domElement.onpointermove=e=>{if(evidence.isOpen()||e.pointerId!==lookPointer)return;yaw-=(e.clientX-lastX)*.004;pitch=T.MathUtils.clamp(pitch-(e.clientY-lastY)*.004,-1.3,1.3);lastX=e.clientX;lastY=e.clientY;};
 function toggleDoor(){if(evidence.isOpen())return;if(connected&&Math.hypot(camera.position.x,camera.position.z-5)<2.5&&!(connected.opened&&Math.abs(camera.position.x)<1.3&&Math.abs(camera.position.z-5)<.6)){connected.toggle();host.dataset.door=String(connected.opened);}updateGuide();}
 doorButton.onclick=toggleDoor;destinationSelect.onfocus=destinationSelect.onpointerdown=clearInput;
 mapView=mountInteriorMap(dialog.querySelector('header')!,dialog.querySelector('footer')!,guide,ship.id,clearInput,selectDestination,close,cancelReturn,()=>{if(connected&&!connected.opened)toggleDoor();},()=>tourStep!=='equipment'||tourReviewed);lifetime.defer(mapView.dispose);
 const evidence=mountInteriorEvidence(dialog,host,ship.id,clearInput);lifetime.defer(evidence.dispose);touch=mountInteriorTouch(host,()=>!evidence.isOpen()&&!document.hidden);lifetime.defer(touch.dispose);
 const movement=['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'];const down=(e:KeyboardEvent)=>{if(evidence.isOpen()||plannerDialog?.open)return;if(e.target instanceof HTMLElement&&e.target.matches('select,input,textarea,[data-map-destination],[data-map-cue-pin],[data-pinned-cue-dismiss],[data-pinned-cue-return],[data-pinned-cue-exit],[data-pinned-cue-cancel-return],[data-pinned-cue-door],[data-pinned-destination-undo],[data-pinned-compact]'))return;if(e.key.toLowerCase()==='e'&&!e.repeat)toggleDoor();if(movement.includes(e.key.toLowerCase())){e.preventDefault();keys.add(e.key.toLowerCase());}};const up=(e:KeyboardEvent)=>keys.delete(e.key.toLowerCase());const blur=clearInput,visibility=()=>{if(document.hidden)clearInput();};lifetime.defer(()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',visibility);});window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur);document.addEventListener('visibilitychange',visibility);
 function placeEquipmentMarker() {
  if (!consoleProjection || !consoleRay || !consoleDirectionVector || !lastConsoleRayOrigin || !lastProjectionPosition) return;
  const showEngine=engineEquipment?.open && !engineEquipment.hidden;
  const showBridge=bridgeEquipment?.open && !bridgeEquipment.hidden;
  const showDeck=deckEquipment?.open && !deckEquipment.hidden;
  const showCargo=cargoGuide?.open && !cargoGuide.hidden;
  const selected=showEngine?engineTargets[selectedEngineTarget]:showDeck?deckTargets[selectedDeckTarget]:showCargo?cargoTarget:showBridge?bridgeTargets[selectedBridgeTarget]:undefined;
  const marker=showEngine?engineMarker:showDeck?(roomMarker??tankerMarker):showCargo?tankerMarker:showBridge?consoleMarker:undefined;
  const anchor=selected?.anchor;
  if (consoleMarker && consoleMarker!==marker && !consoleMarker.hidden) consoleMarker.hidden=true;
  if (engineMarker && engineMarker!==marker && !engineMarker.hidden) engineMarker.hidden=true;
  if (tankerMarker && tankerMarker!==marker && !tankerMarker.hidden) tankerMarker.hidden=true;
  if (roomMarker && roomMarker!==marker && !roomMarker.hidden) roomMarker.hidden=true;
  if (!marker || !anchor) {
   lastMarkerAnchor=undefined;
   lastProjectionAnchor=undefined;
   return;
  }
  if (!markerLayoutDirty && lastProjectionAnchor===anchor &&
      lastProjectionYaw===yaw && lastProjectionPitch===pitch &&
      lastProjectionPosition.equals(camera.position)) return;
  lastProjectionAnchor=anchor;
  lastProjectionYaw=yaw;
  lastProjectionPitch=pitch;
  lastProjectionPosition.copy(camera.position);
  if (markerLayoutDirty) {
   lastProjectionWidth=host.clientWidth;
   lastProjectionHeight=host.clientHeight;
   if (roomMarker || engineMarker) {
    const controls=host.querySelector<HTMLElement>('[data-touch-controls]');
    touchBounds=controls?.offsetWidth?{
     left:controls.offsetLeft,top:controls.offsetTop,
     right:controls.offsetLeft+controls.offsetWidth,bottom:controls.offsetTop+controls.offsetHeight,
    }:undefined;
   }
   markerLayoutDirty=false;
  }
  const point=consoleProjection.copy(anchor).project(camera);
  let visible=false;
  const inView=Math.abs(point.x)<.83 && Math.abs(point.y)<.85 && Math.abs(point.z)<1;
  if (inView) {
   // Projection follows rotation. The occlusion ray depends on position and target.
   if (lastMarkerAnchor!==anchor || !lastConsoleRayOrigin.equals(camera.position)) {
    lastMarkerAnchor=anchor;
    lastConsoleRayOrigin.copy(camera.position);
    consoleRay.set(camera.position,consoleDirectionVector.subVectors(anchor,camera.position).normalize());
    consoleRay.far=Math.max(0,camera.position.distanceTo(anchor)-.03);
    consoleHits.length=0;
    consoleRay.intersectObject(room,true,consoleHits);
    consoleOccluded=consoleHits.length>0;
   }
   if (!consoleOccluded) {
    const x=Math.round((point.x+1)*lastProjectionWidth/2), y=Math.round((1-point.y)*lastProjectionHeight/2);
    const guideBottom=guide.offsetTop+guide.offsetHeight;
    const engineSideClear=marker===engineMarker&&(x+66<guide.offsetLeft||x-66>guide.offsetLeft+guide.offsetWidth);
    const labelBelow=marker===engineMarker&&!engineSideClear&&y>guideBottom+5&&y<=guideBottom+30;
    visible=engineSideClear||labelBelow||y>guideBottom+(marker===engineMarker?30:18);
    if(marker===engineMarker){
     const belowFits= !labelBelow||y+34<lastProjectionHeight;
     visible=visible&&belowFits;
     const placement=labelBelow?'below':'above';
     if(marker.dataset.placement!==placement)marker.dataset.placement=placement;
    }
    if(marker===engineMarker&&touchBounds){
     const top=y-(labelBelow?5:30),bottom=y+(labelBelow?32:5);
     visible=visible&&(x+66<touchBounds.left||x-66>touchBounds.right||bottom<touchBounds.top||top>touchBounds.bottom);
    }
    if (marker===roomMarker && touchBounds) {
     // The label is 96px wide and sits above the projected point.
     visible=visible && (x+52<touchBounds.left || x-52>touchBounds.right ||
      y+5<touchBounds.top || y-34>touchBounds.bottom);
    }
    const transform=`translate(${x}px,${y}px)`;
    if (visible && marker.style.transform!==transform) marker.style.transform=transform;
   }
  }
  if(tourVisibility&&!tourVisibility.hidden&&((tourEquipment===bridgeEquipment&&marker===consoleMarker)||(tourEquipment===deckEquipment&&showDeck))){
   const state=!inView?'outside':consoleOccluded?'occluded':visible?'visible':'overlay';
   const name=selected?.name??'전면 콘솔';
   const detail={
    outside:'시야 밖 · 방향 안내를 따라 시선을 돌리세요.',
    occluded:'가려짐 · 통로에서 시점을 바꿔보세요.',
    visible:'화면에 위치 표시 중',
    overlay:'안내 영역과 겹침 · 각도를 조금 바꿔보세요.',
   }[state];
   const text=name+' · '+detail;
   if(tourVisibility.dataset.visibility!==state)tourVisibility.dataset.visibility=state;
   if(tourVisibility.textContent!==text)tourVisibility.textContent=text;
  }
  if(showEngine&&selected&&engineVisibility){
   const status=!inView?'시야 밖 · 시선 방향 안내를 따라 돌아보세요.':
    consoleOccluded?'장비가 가려짐 · 통로에서 보는 각도를 바꿔 보세요.':
    visible?'장비에 화면 표식 표시 중':'고정 안내와 겹침 · 시선을 조금 위로 돌리거나 안내를 간단히 보기로 접어 보세요.';
   const message=selected.name+' · '+status;
   if(engineVisibility.textContent!==message)engineVisibility.textContent=message;
  }
  if(visible&&selected&&marker===consoleMarker&&tourProgress&&tourStep==='equipment'&&!tourPaused){
   visitedBridgeTargets.add(selected.name);
  }
  if (selected && marker.dataset.label!==selected.name) marker.dataset.label=selected.name;
  if (marker.hidden===visible) marker.hidden=!visible;
 }
 function resizeRenderer(){const w=host.clientWidth,h=host.clientHeight;if(w&&h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}}
 const resize=new ResizeObserver(entries=>{
  markerLayoutDirty=true;
  if (entries.some(entry=>entry.target===host)) resizeRenderer();
 });
 lifetime.defer(()=>resize.disconnect());
 resize.observe(host);
 if (equipmentMarkerEnabled) resize.observe(guide);
 if (roomMarker) {
  const controls=host.querySelector('[data-touch-controls]');
  if (controls) resize.observe(controls);
 }
 let raf=0,previous=performance.now();const point=new T.Vector3();lifetime.defer(()=>cancelAnimationFrame(raf));
 function tick(now:number){const dt=Math.min(.05,(now-previous)/1000);previous=now;camera.rotation.set(pitch,yaw,0);const axis=touch!.axes();let x=Math.sign(Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'))+axis.x),z=Math.sign(Number(keys.has('s')||keys.has('arrowdown'))-Number(keys.has('w')||keys.has('arrowup'))+axis.z);const n=Math.hypot(x,z)||1;x=x/n*dt*INTERIOR_WALK_SPEED;z=z/n*dt*INTERIOR_WALK_SPEED;const dx=x*Math.cos(yaw)+z*Math.sin(yaw),dz=-x*Math.sin(yaw)+z*Math.cos(yaw);for(const [axis,delta]of [['x',dx],['z',dz]]as const){point.copy(camera.position);point[axis]+=delta;if(connected){const floor=connected.floor(point.x,point.z);if(floor!==null&&Math.abs(floor+1.65-camera.position.y)<.25){point.y=floor+1.65;if(!connected.blocked(point.x,point.z)&&!obstacles.some(b=>b.containsPoint(point)))camera.position.copy(point);}}else if(Math.abs(point.x)<half-.4&&Math.abs(point.z)<depth/2-.4&&!obstacles.some(b=>b.containsPoint(point)))camera.position.copy(point);}if(connected)dialog.querySelector('[data-zone]')!.textContent=connected.zone(camera.position.z,camera.position.y,camera.position.x);updateGuide();renderer.render(scene,camera);if(equipmentMarkerEnabled)placeEquipmentMarker();host.dataset.position=camera.position.toArray().map(v=>v.toFixed(2)).join(',');raf=requestAnimationFrame(draw);}
 raf=requestAnimationFrame(draw);
 function draw(now:number){try{tick(now);}catch(error){try{lifetime.close();}finally{onError(error);}}}
 function close(){lifetime.close();}
 const exit=dialog.querySelector<HTMLButtonElement>('[data-exit]')!,cancel=(event:Event)=>{event.preventDefault();if(!evidence.close())close();};
 lifetime.defer(()=>{exit.onclick=null;dialog.removeEventListener('cancel',cancel);dialog.removeEventListener('close',close);});
 exit.onclick=close;dialog.addEventListener('cancel',cancel);dialog.addEventListener('close',close);
 }catch(error){try{lifetime.close();}catch(cleanupError){throw new AggregateError([error,cleanupError],'Interior initialization and cleanup failed');}throw error;}
}
