import {boardingSupportFor} from './boarding-support';
import './research.css';
import {workbenchMarkup,mountWorkbench,retainWorkbenchInputs} from './maneuver-workbench';
import {ResearchWorkspace} from './research-workspace';
import type {ResearchBuild} from './research-session';
import{hydroEnvironmentPanel,forcingDraft,FORCING_FIELDS,hydroEnvironmentCsv,type ForcingDraft}from'./hydro-environment-panel';
import type{HydroEnvironmentInput,HydroEnvironmentStudy}from'./core/hydro-environment-study';
import{hydroActuatorPanel,actuatorDraft,ACTUATOR_FIELDS,hydroActuatorCsv,type HydroActuatorDraft}from'./hydro-actuator-panel';
import type{HydroActuatorInput}from'./core/actuator-response';
import type{HydroActuatorStudy}from'./core/hydro-actuator-study';
import {hydroCommandPanel,hydroPlanDraft,hydroCommandCsv,type HydroPlanDraft} from './hydro-command-panel';
import type {HydroPlanInput,HydroCommandStudy} from './core/hydro-command-plan';
import {hydroMotionPanel,hydroCsv} from './hydro-motion-panel';
import type {HydroInput,HydroStudy} from './core/four-quadrant-hydro';
import {weatherCumulativeAt} from './core/weather-cumulative';
import type {PlanarStudy,PlanarInput} from './core/planar-motion';
import {planarMotionPanel,planarCsv} from './planar-motion-panel';
import {surgeStudy} from './core/quadrant-surge';
import type {SurgeStudy} from './core/quadrant-surge';
import {quadrantSurgePanel,surgeCsv} from './quadrant-surge-panel';
import {weatherAtElapsed} from './core/weather-instant';
import {deriveThresholdWindows} from './core/weather-thresholds';
import {deriveWeatherWindows} from './core/weather-windows';
import {deriveWeatherPassage} from './core/weather-passage';
import {planWeatherRoute} from './core/weather-exposure';
import type {WeatherContext,WeatherThresholds} from './core/weather-exposure';
import {encodeWeatherPacket,finishWeatherEvidence,restoreWeatherEvidence,sameWeatherContext,rethresholdWeather,MAX_WEATHER_TOTAL_BYTES} from './weather-evidence';
import type {LoadedWeather,WeatherEvidence,WeatherPacket} from './weather-evidence';
import {weatherPanel,weatherCsv,weatherWaveKinematicsCsv} from './weather-panel';
import {deriveWeatherWaveKinematics} from './core/weather-wave-kinematics';
import {assertForecastContext} from './forecast-contract';
import {validateCandidates,compareCandidates,validateBaselineRoute,candidateCsv} from './route-candidates';
import type {Candidate,CandidateSet,AssetManifest} from './route-candidates';
import {routeComparisonPanel} from './route-comparison-panel';
import {validateCurrentPack,currentReport,environmentArchive,restoreEnvironment,evaluateCurrentKinematics} from './core/geostrophic';
import type {CurrentPack} from './core/geostrophic';
import {environmentPanel,currentCsv,currentKinematicsCsv} from './environment-panel';
import {lowSpeedHull} from './core/low-speed-hull';
import {lowSpeedPanel,HULL_PRESETS} from './low-speed-panel';
import './style.css';
import {maneuverPanel} from './maneuver-panel';
import type {MmgScenarioId} from './core/mmg-reference';
import {resolveMmgScenario} from './core/mmg-reference';
import type {MmgDiagnosticBenchmark as MmgBenchmark} from './core/mmg-diagnostics';
import type {MmgConditionStudy} from './core/mmg-condition-study';
import {resolveMmgControlId,MMG_CONTROL_PRESETS} from './core/mmg-controls';
import type {MmgControlId} from './core/mmg-controls';
import { Engine } from './core';
import { geodesicInverse, KNOT_MPS } from './core/geodesy';
import type { Mission, SimulationRecord } from './core/types';
import { createOceanScene } from './render';
import { BERLIN_REFERENCE } from './render/berlin-reference';
import {SPARTACUS_REFERENCE} from './render/spartacus-reference';
import {ASD2813_REFERENCE} from './render/asd2813-reference';
import type { VoyageMap } from './map';
import { getJSON, sampleForecast, utcFromLocal, escapeHTML as e, fmt, download } from './data';
import type { Ship, Port, Route, PointForecast, ForecastSample } from './data';
import { ROUTE_ID, toShipSpec, validateArchiveRecord } from './contracts';
import {
  CoupledVoyageEngine,
  deriveCoupledShipParameters,
  DEFAULT_COUPLED_FORCING,
  evaluateCoupledVoyageComparison,
  validateCoupledForcing,
  type CoupledForcingConfig,
  type CoupledSimulationRecord,
  type CoupledVoyageComparison,
} from './core/coupled-voyage';
import {
  coupledVoyageCsv,
  coupledVoyagePanel,
  currentStatusLabel,
  validateCoupledArchiveRecord,
} from './coupled-voyage-panel';
import { loadHarborPack } from './harbor';
import type { HarborPack } from './harbor';
import { loadHarborReferences, measureReferenceComparisons, referenceCapability } from './harbor-reference';
import { planHarborScaleReference, type HarborScalePlan } from './harbor-scale';
import type { HarborReferences, OfficialFact } from './harbor-reference';
import {loadHarborRegistration,measureRegistrationContext,registrationCapability} from './harbor-registration';
import type {HarborRegistration} from './harbor-registration';

const app=document.querySelector<HTMLDivElement>('#app')!;
const icon=(name:string)=> {
  const paths:Record<string,string>={wave:'M2 12c3-7 5 7 8 0s5 7 8 0 4 0 4 0M2 18c3-7 5 7 8 0s5 7 8 0',map:'m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2Zm6-2v16m6-14v16',ship:'M5 14V8h14v6M9 8V4h6v4M2 14l10-3 10 3-4 7H6Z',chart:'M4 3v18h18M8 16l4-6 4 3 5-8',data:'M4 6c0-5 16-5 16 0s-16 5-16 0Zm0 0v6c0 5 16 5 16 0V6M4 12v6c0 5 16 5 16 0v-6',save:'M4 3h14l3 3v15H3V3Zm3 0v7h10V3M7 21v-7h10v7',play:'m8 4 13 8-13 8Z',pause:'M8 4v16M16 4v16',arrow:'M4 12h16m-6-6 6 6-6 6',close:'m5 5 14 14M19 5 5 19',search:'M16 16l6 6M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0'};
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]?'<path d="'+paths[name]+'"/>':'')+'</svg>';
};
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const text=(id:string,value:string)=>{const el=$(id);if(el&&el.textContent!==value)el.textContent=value;};
app.innerHTML='<div class="startup"><span class="brand-mark">'+icon('wave')+'</span><h1>POSEIDON <em>V2</em></h1><p>선박·항구·항로의 출처를 불러오는 중입니다.</p><div class="loader"></div></div>';

let ships:Ship[], route:Route, ship:Ship, mission:Mission, engine:Engine;
let scene:ReturnType<typeof createOceanScene>|null=null, map:VoyageMap|null=null;
let mapLoading:Promise<VoyageMap|null>|null=null;
let pendingMapFocus:((value:VoyageMap)=>void)|null=null;
function applyMapFocus(){
  if(activeView!=='plan'||!map?.inspect().ready)return;
  const action=pendingMapFocus;pendingMapFocus=null;action?.(map);
}
function ensureMap():Promise<VoyageMap|null>{
  if(map)return Promise.resolve(map);
  if(mapLoading)return mapLoading;
  text('map-load-status','지도를 준비하고 있습니다.');
  mapLoading=import('./map').then(({VoyageMap})=>{
    if(activeView!=='plan')return null;
    // Read the latest mission here: route/port selection can change while the
    // module is loading. Only one map owns this container.
    map=new VoyageMap($('map'),route.waypoints,toast,applyMapFocus);
    const state=activeRunner().state;map.setPosition(state.lat,state.lon,state.headingDeg);
    if(candidateSet)map.showCandidates(candidateSet.candidates,selectedCandidateId);
    if(harborPack){map.showHarbor(harborPack);map.showOfficialReferences(harborReferences);map.showRegistration(harborRegistration);}
    requestAnimationFrame(()=>map?.resize());
    text('map-load-status','');return map;
  }).catch(()=>{text('map-load-status','지도를 불러오지 못했습니다. 화면을 다시 열거나 페이지를 새로고침해 주세요.');return null;})
    .finally(()=>{mapLoading=null;});
  return mapLoading;
}
function focusMap(action:(value:VoyageMap)=>void){pendingMapFocus=action;void ensureMap().then(applyMapFocus);}

let mmgScenarioId:MmgScenarioId='baseline',mmgCaseDeg=10;
let mmgForceAxis:0|1|2=2;
let workbench:ReturnType<typeof mountWorkbench>|null=null;
let researchWorkspace:ResearchWorkspace|null=null;
let forcingInputDraft=forcingDraft(),forcingResult:HydroEnvironmentStudy|null=null,forcingError:string|null=null,forcingWorker:Worker|null=null,forcingToken=0,forcingTimer:ReturnType<typeof setTimeout>|null=null;
function renderForcing(){ $('forcing-host').innerHTML=hydroEnvironmentPanel(forcingResult,forcingError,!!forcingWorker,forcingInputDraft,responseResult?.inputs??null)+(forcingResult?'<p><button type="button" id="open-research-record">결과 기록 · 재생 · 보고서 열기</button></p>':'');researchWorkspace?.setStudy(forcingResult); }
function stopForcing(){researchWorkspace?.cancel();forcingToken++;forcingWorker?.terminate();forcingWorker=null;if(forcingTimer!==null)clearTimeout(forcingTimer);forcingTimer=null;}
function readForcingDraft(form:HTMLFormElement):ForcingDraft{const f=new FormData(form);return Object.fromEntries(FORCING_FIELDS.map(k=>[k,String(f.get(k)??'')]))as ForcingDraft;}
function parseForcingDraft(d:ForcingDraft):HydroEnvironmentInput{if(!responseResult)throw Error('먼저기관·타기응답을실행해기준입력을확정하세요.');return{base:structuredClone(responseResult.inputs),environment:Object.fromEntries(FORCING_FIELDS.map(k=>{const v=d[k];if(!v.trim()||!Number.isFinite(Number(v)))throw Error('모든환경·면적/Cd·CP값을명시하세요. 빈값은0으로대체하지않습니다.');return[k,Number(v)];}))as HydroEnvironmentInput['environment']};}
function startForcing(input:HydroEnvironmentInput){stopForcing();const id=forcingToken;forcingError=null;try{const worker=new Worker(new URL('./hydro-environment.worker.ts',import.meta.url),{type:'module'});forcingWorker=worker;const current=()=>forcingWorker===worker&&forcingToken===id&&activeView==='maneuver',finish=(error:string|null,result?:HydroEnvironmentStudy)=>{if(!current())return;stopForcing();if(result)forcingResult=result;forcingError=error;renderForcing();};worker.onmessage=event=>{if(event.data?.id!==id)return;if(event.data.error)finish(String(event.data.error));else if(event.data.result?.schemaVersion==='poseidon-hydro-environment-study/1')finish(null,event.data.result);else finish('외력계산응답형식을확인하지못했습니다.');};worker.onerror=event=>{event.preventDefault();finish('외력계산실패: '+event.message);};forcingTimer=setTimeout(()=>finish('외력계산제한시간10초를초과했습니다.'),10000);worker.postMessage({id,input});}catch(e){stopForcing();forcingError=(e as Error).message;}renderForcing();}
let responseDraft=actuatorDraft(),responseResult:HydroActuatorStudy|null=null,responseError:string|null=null,responseWorker:Worker|null=null,responseToken=0,responseTimer:ReturnType<typeof setTimeout>|null=null;
function renderResponse(){ $('response-host').innerHTML=hydroActuatorPanel(responseResult,responseError,!!responseWorker,responseDraft);if(document.getElementById('forcing-host'))renderForcing(); }
function stopResponse(){researchWorkspace?.cancel();if(forcingWorker){stopForcing();forcingError='기준응답작업이변경되어외력계산을취소했습니다.';renderForcing();}responseToken++;responseWorker?.terminate();responseWorker=null;if(responseTimer!==null)clearTimeout(responseTimer);responseTimer=null;}
function readResponseDraft(form:HTMLFormElement):HydroActuatorDraft{const f=new FormData(form),value=(k:string)=>String(f.get(k)??'');return{...Object.fromEntries(ACTUATOR_FIELDS.map(k=>[k,value(k)])),commands:[...form.querySelectorAll('#response-inputs tbody tr')].map((_,i)=>({durationS:value('durationS-'+i),rpm:value('rpm-'+i),rudderDeg:value('rudderDeg-'+i)}))}as HydroActuatorDraft;}
function parseResponseDraft(d:HydroActuatorDraft):HydroActuatorInput{const n=(v:string)=>{if(!v.trim()||!Number.isFinite(Number(v)))throw Error('시간상수·변화율·N0를 포함한 모든 응답값을 명시하세요.');return Number(v);};return{...Object.fromEntries(ACTUATOR_FIELDS.map(k=>[k,n(d[k])])),commands:d.commands.map(c=>({durationS:n(c.durationS),rpm:n(c.rpm),rudderDeg:n(c.rudderDeg)}))}as HydroActuatorInput;}
function startResponse(input:HydroActuatorInput){stopResponse();const id=responseToken;responseError=null;try{const worker=new Worker(new URL('./hydro-actuator.worker.ts',import.meta.url),{type:'module'});responseWorker=worker;const current=()=>responseWorker===worker&&responseToken===id&&activeView==='maneuver',finish=(error:string|null,result?:HydroActuatorStudy)=>{if(!current())return;stopResponse();if(result)responseResult=result;responseError=error;renderResponse();};worker.onmessage=event=>{if(event.data?.id!==id)return;if(event.data.error)finish(String(event.data.error));else if(event.data.result?.schemaVersion==='poseidon-hydro-actuator-study/1')finish(null,event.data.result);else finish('기관 응답 계산 형식을 확인하지 못했습니다.');};worker.onerror=event=>{event.preventDefault();finish('기관 응답 계산 실패: '+event.message);};responseTimer=setTimeout(()=>finish('기관 응답 계산 제한시간10초를 초과했습니다.'),10000);worker.postMessage({id,input});}catch(e){stopResponse();responseError=(e as Error).message;}renderResponse();}
let commandDraft:HydroPlanDraft=hydroPlanDraft(),commandResult:HydroCommandStudy|null=null,commandError:string|null=null,commandWorker:Worker|null=null,commandToken=0,commandTimer:ReturnType<typeof setTimeout>|null=null;
function renderCommand(){ $('command-host').innerHTML=hydroCommandPanel(commandResult,commandError,!!commandWorker,commandDraft); }
function stopCommand(){commandToken++;commandWorker?.terminate();commandWorker=null;if(commandTimer!==null)clearTimeout(commandTimer);commandTimer=null;}
function readCommandDraft(form:HTMLFormElement):HydroPlanDraft{const f=new FormData(form),value=(key:string)=>String(f.get(key)??'');return{initialSpeedKmh:value('initialSpeedKmh'),densityKgM3:value('densityKgM3'),commands:[...form.querySelectorAll('#command-inputs tbody tr')].map((_,i)=>({durationS:value('durationS-'+i),rpm:value('rpm-'+i),rudderDeg:value('rudderDeg-'+i),propellerYawMomentNm:value('propellerYawMomentNm-'+i)}))};}
function parseCommandDraft(d:HydroPlanDraft):HydroPlanInput{const number=(value:string)=>{if(!value.trim()||!Number.isFinite(Number(value)))throw Error('명령별 N0를 포함한 모든 숫자를 명시하세요.');return Number(value);};return{initialSpeedKmh:number(d.initialSpeedKmh),densityKgM3:number(d.densityKgM3),commands:d.commands.map(c=>({durationS:number(c.durationS),rpm:number(c.rpm),rudderDeg:number(c.rudderDeg),propellerYawMomentNm:number(c.propellerYawMomentNm)}))};}
function startCommand(input:HydroPlanInput){
 stopCommand();const id=commandToken;commandError=null;
 try{const worker=new Worker(new URL('./hydro-command.worker.ts',import.meta.url),{type:'module'});commandWorker=worker;
 const current=()=>commandWorker===worker&&commandToken===id&&activeView==='maneuver';
 const finish=(error:string|null,result?:HydroCommandStudy)=>{if(!current())return;stopCommand();if(result)commandResult=result;commandError=error;renderCommand();};
 worker.onmessage=event=>{if(event.data?.id!==id)return;if(event.data.error)finish(String(event.data.error));else if(event.data.result?.schemaVersion==='poseidon-hydro-command-study/1')finish(null,event.data.result);else finish('명령 계산 응답 형식을 확인하지 못했습니다.');};
 worker.onerror=event=>{event.preventDefault();finish('명령 시간표 계산 실패: '+event.message);};commandTimer=setTimeout(()=>finish('명령 계산 제한시간10초를 초과했습니다.'),10000);worker.postMessage({id,input});
 }catch(error){stopCommand();commandError=(error as Error).message;}renderCommand();
}
let hydroPendingInput:HydroInput|null=null;
let hydroResult:HydroStudy|null=null,hydroError:string|null=null,hydroWorker:Worker|null=null,hydroToken=0,hydroTimer:ReturnType<typeof setTimeout>|null=null;
function renderHydro(){ $('hydro-host').innerHTML=hydroMotionPanel(hydroResult,hydroError,!!hydroWorker,hydroPendingInput); }
function stopHydro(){hydroPendingInput=null;hydroToken++;hydroWorker?.terminate();hydroWorker=null;if(hydroTimer!==null)clearTimeout(hydroTimer);hydroTimer=null;}
function startHydro(input:HydroInput){
 stopHydro();const id=hydroToken;hydroError=null;hydroPendingInput={...input};
 try{const worker=new Worker(new URL('./hydro-motion.worker.ts',import.meta.url),{type:'module'});hydroWorker=worker;
 const current=()=>hydroWorker===worker&&hydroToken===id&&activeView==='maneuver';
 const finish=(error:string|null,result?:HydroStudy)=>{if(!current())return;stopHydro();if(result)hydroResult=result;hydroError=error;renderHydro();};
 worker.onmessage=event=>{if(event.data?.id!==id)return;if(event.data.error)finish(String(event.data.error));else if(event.data.result?.schemaVersion==='poseidon-published-hydro-study/1')finish(null,event.data.result);else finish('계산 응답 형식을 확인하지 못했습니다.');};
 worker.onerror=event=>{event.preventDefault();finish('유체력 계산 실패: '+event.message);};hydroTimer=setTimeout(()=>finish('유체력 계산 제한시간10초를 초과했습니다. 조건을 줄여 다시 계산하세요.'),10000);worker.postMessage({id,input});
 }catch(error){stopHydro();hydroError=(error as Error).message;}renderHydro();
}
let planarPendingInput:PlanarInput|null=null;
let planarResult:PlanarStudy|null=null,planarError:string|null=null,planarWorker:Worker|null=null,planarToken=0,planarTimer:ReturnType<typeof setTimeout>|null=null;
function renderPlanar(){ $('planar-host').innerHTML=planarMotionPanel(planarResult,planarError,!!planarWorker,planarPendingInput); }
function stopPlanar(){planarPendingInput=null;planarToken++;planarWorker?.terminate();planarWorker=null;if(planarTimer!==null)clearTimeout(planarTimer);planarTimer=null;}
function startPlanar(input:PlanarInput){
 stopPlanar();const id=planarToken;planarError=null;planarPendingInput={...input};
 try{const worker=new Worker(new URL('./planar-motion.worker.ts',import.meta.url),{type:'module'});planarWorker=worker;
 const current=()=>planarWorker===worker&&planarToken===id&&activeView==='maneuver';
 const finish=(error:string|null,result?:PlanarStudy)=>{if(!current())return;stopPlanar();if(result)planarResult=result;planarError=error;renderPlanar();};
 worker.onmessage=event=>{if(event.data?.id!==id)return;if(event.data.error)finish(String(event.data.error));else if(event.data.result?.schemaVersion==='poseidon-planar-inertia-study/1')finish(null,event.data.result);else finish('계산 응답 형식을 확인하지 못했습니다.');};
 worker.onerror=event=>{event.preventDefault();finish('3자유도 계산 실패: '+event.message);};planarTimer=setTimeout(()=>finish('3자유도 계산 제한시간10초를 초과했습니다. 조건을 줄여 다시 계산하세요.'),10000);worker.postMessage({id,input});
 }catch(error){stopPlanar();planarError=(error as Error).message;}renderPlanar();
}
let surgeResult:SurgeStudy|null=null,surgeError:string|null=null;
function renderSurge(){ $('surge-host').innerHTML=quadrantSurgePanel(surgeResult,surgeError); }
let hullResult=lowSpeedHull('sr108',{uMps:0,vMps:0,yawRadS:.1}),hullError:string|null=null;
function renderHull(){ $('low-speed-host').innerHTML=lowSpeedPanel(hullResult,hullError); }
let mmgControlId:MmgControlId='reference',mmgStudy:MmgConditionStudy|null=null;
let mmgResult:MmgBenchmark|null=null,mmgWorker:Worker|null=null,mmgToken=0,mmgError:string|null=null;
let playing=false, scale=1, lastFrame=performance.now(), hudAt=0, activeView='helm';
let selectedDeparture='unlocode:KRPUS', selectedArrival='unlocode:SGSIN';
let ports:Port[]|null=null, portTarget:'departure'|'arrival'='departure';
let recording:SimulationRecord|null=null, coupledRecording:CoupledSimulationRecord|null=null, replaying=false, replayDuration=0;
let dynamicsMode:'nomoto-v1'|'coupled-v2'='nomoto-v1';
let coupledForcing:CoupledForcingConfig={...DEFAULT_COUPLED_FORCING};
let coupledEngine:CoupledVoyageEngine|null=null;
let preparedCoupledParameters:ReturnType<typeof deriveCoupledShipParameters>|null=null;
let cachedCoupledKey='',cachedCoupledComparison:CoupledVoyageComparison|null=null;
function activeRunner():Engine|CoupledVoyageEngine{return dynamicsMode==='coupled-v2'&&coupledEngine?coupledEngine:engine;}
let requestedCycle:string|null=null, analysis:Analysis|null=null, analyzeToken=0;
let sourceState:'loading'|'ready'|'stale'|'unavailable'='loading';
let toastTimeout:ReturnType<typeof setTimeout>;
let seekToken=0, importToken=0;
let buildManifest:Record<string,unknown>|null=null;
let harborPack:HarborPack|null=null, harborToken=0, harborAbort:AbortController|null=null;
let harborReferences:HarborReferences|null=null,harborReferenceError:string|null=null;
// Size-comparison vessel in the harbour view. Off by default; the harbour packs hold no berth data.
let harborScaleOn=false,harborScalePlan:HarborScalePlan|null=null;
function refreshHarborScale(){
  const button=document.getElementById('harbor-scale-ship') as HTMLButtonElement|null,note=document.getElementById('harbor-scale-ship-note');if(!button||!note)return;
  harborScalePlan=harborPack?planHarborScaleReference(harborPack,harborReferences?measureReferenceComparisons(harborReferences,harborPack):null,{lengthM:ship.lengthM,beamM:ship.beamM}):null;
  const available=!!harborPack&&!!harborScalePlan?.available;if(!available)harborScaleOn=false;
  button.disabled=!available;button.setAttribute('aria-pressed',String(harborScaleOn));
  const reference=harborScalePlan?.available?harborScalePlan.reference:null,shown=harborScaleOn&&!!reference&&activeView==='harbor';
  scene?.setHarborScaleReference(shown&&reference?{center:reference.center,headingDeg:reference.headingDeg,edge:reference.edge,clearanceLine:reference.clearanceLine}:null);
  note.classList.toggle('hidden',!harborPack||(available&&!harborScaleOn));
  note.textContent=!harborPack?'':!available?'선박 치수 비교 불가 · '+(harborScalePlan&&!harborScalePlan.available?harborScalePlan.reason:'항만 자료 없음')
    :reference?'치수 비교용 자체 배치 · 실제 위치·접안 아님 · '+ship.name+' '+fmt(reference.shipLengthM,0)+' × '+fmt(reference.shipBeamM,1)+' m · 기준 부두선 '+reference.edgeLabel.replace(/과 전체 부두 길이$/,'')+' '+fmt(reference.edgeLengthM,1)+' m'+(reference.officialLengthM!==null?' (공식 전체 '+fmt(reference.officialLengthM,0)+' m)':'')+' · 선박 길이 = 부두선의 '+fmt(reference.shipOverEdge*100,1)+' % · 부두선–선체 측면 '+fmt(reference.clearanceM,0)+' m · 선석·수심·접근 미검증':'';
}
let harborRegistration:HarborRegistration|null=null,harborRegistrationError:string|null=null;
let registrationContext:ReturnType<typeof measureRegistrationContext>=[];
const harborAssets={busan:'./data/harbor-busan.json',singapore:'./data/harbor-singapore-pasir-panjang.json'};
type Analysis={cycle:string;provider:string;retrievedAt:string;queriedAt:string;departureUtc:string;shipId:string;routeId:string;speedKn:number;sourceSha256:string;pointSnapshots:PointForecast[]; samples:Array<ForecastSample&{index:number;lat:number;lon:number;distanceNm:number}>};

let candidateSet:CandidateSet|null=null,candidateError:string|null=null,candidateLoadToken=0,selectedCandidateId=ROUTE_ID;
let baseRoute:Route;
let analysisRenderedSpeed:string|null=null;
let currentPack:CurrentPack|null=null,currentSelectedUtc='',environmentError:string|null=null;
let environmentAbort:AbortController|null=null,environmentToken=0;
let weatherLoaded:LoadedWeather|null=null,weatherAbort:AbortController|null=null,weatherToken=0,weatherError:string|null=null,weatherProgress=0,weatherTableRoute=0;
let weatherThresholds:WeatherThresholds={hsM:3,windMps:10};
let weatherInstantHours=0,weatherInstantError:string|null=null;
function applyWeatherInstant(form:HTMLFormElement){
 try{const raw=new FormData(form).get('elapsedHours');if(typeof raw!=='string'||!raw.trim()||!weatherLoaded)throw new Error('조회된 두 후보와 출항 후 시간을 확인하세요.');
  const hours=Number(raw);weatherAtElapsed(weatherLoaded.report,hours);weatherInstantHours=hours;weatherInstantError=null;
 }catch(err){weatherInstantError=(err as Error).message;}renderWeather();
}
function instantExport(){
 if(!weatherLoaded)return null;const result=weatherAtElapsed(weatherLoaded.report,weatherInstantHours);
 return {result,rawSources:result.routes.map((route,i)=>({routeId:route.routeId,metrics:Object.fromEntries((['hsM','windMps'] as const).map(key=>[key,route.metrics[key].sourceRows.map(index=>{const packetId=weatherLoaded!.evidence.routePacketIds[i][index],packet=weatherLoaded!.evidence.packets[packetId];return {index,packetId,rawSha256:packet.rawSha256,receivedAt:packet.receivedAt};})]))}))};
}
function weatherContext():WeatherContext{return {shipId:mission.shipId,draftM:mission.draftM,departureUtc:mission.departureUtc,speedKn:Number($<HTMLInputElement>('speed-plan').value),sea:{...mission.sea}};}
const localForecast = import.meta.env.VITE_LOCAL_FORECAST === '1' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const forecastAvailabilityNote = '공개 체험판은 선박 시뮬레이션과 보관 자료를 제공합니다. 실시간 예보는 로컬 서비스 연결이 필요합니다.';
function weatherAvailable(){const speed=Number($<HTMLInputElement>('speed-plan')?.value);return !!candidateSet&&routeSupported()&&Number.isFinite(speed)&&speed>=1&&speed<=ship.maxSpeedKn;}
function renderWeather(){if(!weatherLoaded){weatherInstantHours=0;weatherInstantError=null;}const host=$('weather-host');if(host)host.innerHTML=weatherPanel(weatherLoaded,weatherThresholds,!!weatherAbort,weatherError,weatherProgress,weatherTableRoute,weatherAvailable(),weatherInstantHours,weatherInstantError,ship?.lengthM??null);}
function cancelWeather(){weatherToken++;weatherAbort?.abort();weatherAbort=null;}
function invalidateWeather(){cancelWeather();weatherError=null;if(weatherLoaded&&(!routeSupported()||!sameWeatherContext(weatherLoaded.evidence.context,weatherContext())))weatherLoaded=null;}
async function queryWeather(){
 if(!localForecast){toast(forecastAvailabilityNote);return;}
 if(!weatherAvailable()||!candidateSet){toast('고정 후보 두 개와 선박 범위 내 계획 속력을 먼저 선택하세요.');return;}
 switchView('analysis');cancelWeather();weatherLoaded=null;weatherError=null;weatherProgress=0;
 const set=candidateSet,context=weatherContext(),thresholds={...weatherThresholds},plans=set.candidates.map(c=>planWeatherRoute(c,context));
 const token=weatherToken,missionId=mission.id,importRevision=importToken,controller=new AbortController();weatherAbort=controller;
 const current=()=>token===weatherToken&&mission.id===missionId&&importRevision===importToken&&activeView==='analysis';
 renderWeather();
 const queriedAt=new Date().toISOString();
 try{
  const status=await getJSON<{state?:string;cycle?:string}>('/bridge/status',AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]));
  if(status.state!=='ready'||!status.cycle||!/^\d{8}T(00|06|12|18)$/.test(status.cycle))throw new Error('사용할 수 있는 고정 예보 판본이 없습니다.');
  const cycle=status.cycle,packets:WeatherPacket[]=[],routePacketIds:number[][]=[],pointSnapshots:PointForecast[][]=[],reuse=new Map<string,number>(),decodedWeather:PointForecast[]=[];let totalBytes=0;
  for(const plan of plans){const ids:number[]=[],points:PointForecast[]=[];
   for(const point of plan.points){
    if(!current())return;const key=JSON.stringify([point.lat,point.lon]);let id=reuse.get(key);let raw:PointForecast;
    if(id===undefined){
     const response=await fetch('/bridge/point?'+new URLSearchParams({lat:String(point.lat),lon:String(point.lon),cycle}),{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
     if(!response.ok)throw new Error('기상 비교 원자료 응답 '+response.status);
     const rawText=await response.text(),receivedAt=new Date().toISOString();raw=JSON.parse(rawText);assertForecastContext(raw,point,cycle);
     const packet=await encodeWeatherPacket(rawText,receivedAt);totalBytes+=packet.rawBytes;if(totalBytes>MAX_WEATHER_TOTAL_BYTES)throw new Error('기상 원형의 총20 MB 한도를 초과했습니다.');
     id=packets.length;packets.push(packet);decodedWeather.push(raw);reuse.set(key,id);
    }else{raw=decodedWeather[id];}
    ids.push(id);points.push(raw!);weatherProgress++;if(current())text('weather-progress',weatherProgress+' / 66 지점 확인 · '+cycle+' 판본');
   }routePacketIds.push(ids);pointSnapshots.push(points);
  }
  if(!current())return;const evidence:WeatherEvidence={schemaVersion:'poseidon-weather-evidence/1',candidateSetSha256:set.sha256,context,cycle,thresholds,times:{queriedAt,finishedAt:new Date().toISOString()},packets,routePacketIds};
  const loaded=finishWeatherEvidence(evidence,set,pointSnapshots);if(!current())return;weatherLoaded=loaded;
 }catch(err){if(current()&&!controller.signal.aborted)weatherError='기상 비교 실패: '+(err as Error).message;}
 finally{if(token===weatherToken){weatherAbort=null;renderWeather();}}
}
function applyWeatherThresholds(form:HTMLFormElement){
 try{const values=new FormData(form),read=(key:string)=>{const value=values.get(key);if(typeof value!=='string'||!value.trim())throw new Error('비교기준을 모두 입력하세요.');return Number(value);};
  const thresholds={hsM:read('hsM'),windMps:read('windMps')};if(!Number.isFinite(thresholds.hsM)||thresholds.hsM<0||thresholds.hsM>20||!Number.isFinite(thresholds.windMps)||thresholds.windMps<0||thresholds.windMps>100)throw new Error('파고0~20 m, 풍속0~100 m/s 범위로 입력하세요.');
  importToken++;if(weatherLoaded&&candidateSet)weatherLoaded=rethresholdWeather(weatherLoaded,candidateSet,thresholds);weatherThresholds=thresholds;weatherError=null;
 }catch(err){weatherError=(err as Error).message;}renderWeather();
}
function exportWeather(mode:boolean|'json'|'csv'|'kinematics-csv'=false){
 if(!routeSupported()||!weatherLoaded||!sameWeatherContext(weatherLoaded.evidence.context,weatherContext())){toast('현재 항해 조건으로 두 후보 기상을 먼저 조회하세요.');return;}
 const waveKinematics=deriveWeatherWaveKinematics(weatherLoaded.report,ship.lengthM);
 if(mode==='kinematics-csv'){download('poseidon-weather-wave-kinematics.csv',weatherWaveKinematicsCsv(waveKinematics),'text/csv;charset=utf-8');return;}
 const csv=mode===true||mode==='csv';
 download(csv?'poseidon-weather-comparison.csv':'poseidon-weather-comparison.json',csv?weatherCsv(weatherLoaded):JSON.stringify({cumulative:weatherCumulativeAt(weatherLoaded.report,weatherInstantHours),instant:instantExport(),waveKinematics,report:weatherLoaded.report,passage:deriveWeatherPassage(weatherLoaded.report),windows:deriveWeatherWindows(deriveWeatherPassage(weatherLoaded.report)),thresholdWindows:deriveThresholdWindows(deriveWeatherPassage(weatherLoaded.report)),evidence:weatherLoaded.evidence,provenance:{build:buildManifest}},null,2),csv?'text/csv;charset=utf-8':'application/json');
}
function candidateFor(id:unknown):Candidate {
 const candidate=candidateSet?.candidates.find(c=>c.id===id);
 if(candidate)return candidate;
 if(id===ROUTE_ID)return {id:ROUTE_ID,label:'기본 거리 후보',file:'route.json',exclusionBbox:null,route:baseRoute};
 throw new Error('지원하는 고정 후보 항로가 아닙니다.');
}
function syncRouteChoice(){
 const select=$<HTMLSelectElement>('route-choice');if(!select)return;
 const choices=candidateSet?.candidates||[candidateFor(ROUTE_ID)];
 const options=choices.map(c=>'<option value="'+c.id+'">'+e(c.label)+'</option>').join('');
 if(select.innerHTML!==options)select.innerHTML=options;select.value=selectedCandidateId;
 text('route-distance',fmt(route.distance_nm,1)+' nm');
}
async function loadCandidates(){
 const token=++candidateLoadToken;candidateError=null;
 try{
  const texts=await Promise.all(['route-candidates.json','route.json','route-taiwan-exclusion.json'].map(async file=>{const response=await fetch('./data/'+file,{signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error('후보 자료 응답 '+response.status);return response.text();}));
  const next=await validateCandidates(texts[0],texts.slice(1),buildManifest as unknown as AssetManifest);
  if(token!==candidateLoadToken)return;candidateSet=next;syncRouteChoice();map?.showCandidates(next.candidates,selectedCandidateId);renderAnalysis();
 }catch(err){if(token!==candidateLoadToken)return;candidateError=(err as Error).message;renderAnalysis();}
}
function selectCandidate(id:string){
 try{
  const next=candidateFor(id);if(id===selectedCandidateId)return;
  const prior=route,priorId=selectedCandidateId;route=next.route;selectedCandidateId=id;
  if(!resetMission()){route=prior;selectedCandidateId=priorId;syncRouteChoice();return;}
  syncRouteChoice();map?.setRoute(route.waypoints);if(candidateSet)map?.showCandidates(candidateSet.candidates,selectedCandidateId);
  toast(next.label+'로 새 항해를 설정했습니다. 예보는 선택한 경로에서 다시 조회하세요.');
 }catch(err){toast((err as Error).message);syncRouteChoice();}
}
function exportCandidates(csv=false){
 try{if(!candidateSet)throw new Error('먼저 후보 자료를 확인하세요.');const r=compareCandidates(candidateSet,Number($<HTMLInputElement>('speed-plan').value),mission.departureUtc,ship.maxSpeedKn);
 const body=csv?candidateCsv(r):JSON.stringify({...r,selectedRouteId:selectedCandidateId,provenance:{build:buildManifest}},null,2);
 download(csv?'poseidon-candidates.csv':'poseidon-candidates.json',body,csv?'text/csv;charset=utf-8':'application/json');
 }catch(err){toast((err as Error).message);}
}
function environmentSha(){
 const assets=buildManifest?.assets as Array<{file:string;sha256:string}>|undefined;
 const sha=assets?.find(a=>a.file==='geostrophic-stage11.json')?.sha256;
 if(!sha)throw new Error('지형류 자료 판본이 빌드 목록에 없습니다.');return sha;
}
function environmentReport(){
 if(!currentPack)return null;
 const speed=Number($<HTMLInputElement>('speed-plan').value);
 if(!routeSupported()||!Number.isFinite(speed)||speed<1||speed>ship.maxSpeedKn)throw new Error('지원 항로와 선박 범위 내 계획 속력을 선택하세요.');
 return currentReport(currentPack,currentSelectedUtc,mission,speed,route.waypoints);
}
function renderEnvironment(){
 const host=$('environment-host');if(!host)return;
 if(selectedCandidateId!==ROUTE_ID){host.innerHTML='<h3>이 후보의 지형류 자료는 미수록입니다.</h3><p>기존 8점은 기본 거리 후보에 고정되어 있습니다. 다른 경로의 값으로 재사용하지 않습니다.</p>';return;}
 try{host.innerHTML=environmentPanel(currentPack,environmentReport(),!!environmentAbort,environmentError,route.waypoints);}
 catch(err){host.innerHTML=environmentPanel(null,null,!!environmentAbort,(err as Error).message,route?.waypoints);}
}
function cancelEnvironment(){environmentToken++;environmentAbort?.abort();environmentAbort=null;}
async function loadEnvironment(){
 if(selectedCandidateId!==ROUTE_ID)return;
 cancelEnvironment();const token=environmentToken,missionId=mission.id,imports=importToken;
 const controller=new AbortController();environmentAbort=controller;currentPack=null;environmentError=null;renderEnvironment();
 const current=()=>token===environmentToken&&mission.id===missionId&&imports===importToken&&activeView==='analysis';
 try{
  const response=await fetch('./data/geostrophic-stage11.json',{signal:controller.signal,cache:'no-store'});
  if(!response.ok)throw new Error('보관 자료 응답 '+response.status);
  const pack=await validateCurrentPack(await response.text(),environmentSha(),ROUTE_ID,route.waypoints);
  if(!current())return;currentPack=pack;currentSelectedUtc=pack.validEnd;
  if(dynamicsMode==='coupled-v2'&&coupledForcing.currentMode==='geostrophic_pack'&&!replaying&&coupledEngine&&coupledEngine.clockElapsedS===0){
   coupledEngine=new CoupledVoyageEngine(toShipSpec(ship),mission,route.waypoints,coupledForcing,currentPack);
   updateHud();
  }
 }catch(err){if(current()&&!controller.signal.aborted)environmentError='지형류 자료 읽기 실패: '+(err as Error).message;}
 finally{if(token===environmentToken){environmentAbort=null;renderEnvironment();if(activeView==='analysis')renderCoupledHost();}}
}
async function ensureGeostrophicForCoupled(){
 if(selectedCandidateId!==ROUTE_ID||currentPack||environmentAbort)return;
 const missionId=mission.id,imports=importToken;
 try{
  const response=await fetch('./data/geostrophic-stage11.json',{signal:AbortSignal.timeout(15000),cache:'no-store'});
  if(!response.ok)return;
  const pack=await validateCurrentPack(await response.text(),environmentSha(),ROUTE_ID,route.waypoints);
  if(mission.id!==missionId||imports!==importToken||selectedCandidateId!==ROUTE_ID)return;
  currentPack=pack;currentSelectedUtc=pack.validEnd;
  if(dynamicsMode==='coupled-v2'&&coupledForcing.currentMode==='geostrophic_pack'&&!replaying&&coupledEngine&&coupledEngine.clockElapsedS===0){
   coupledEngine=new CoupledVoyageEngine(toShipSpec(ship),mission,route.waypoints,coupledForcing,currentPack);
   updateHud();
  }
  if(activeView==='analysis'){renderEnvironment();renderCoupledHost();}
 }catch{/* Explicit fallback remains geostrophic_unavailable */}
}
function currentCoupledComparison():CoupledVoyageComparison{
 const key=JSON.stringify([ship.id,mission.draftM,mission.departureUtc,mission.routeId,mission.sea,coupledForcing,currentPack?.sha256??null]);
 if(cachedCoupledKey===key&&cachedCoupledComparison)return cachedCoupledComparison;
 cachedCoupledComparison=evaluateCoupledVoyageComparison({ship:toShipSpec(ship),mission,waypoints:route.waypoints,forcing:coupledForcing,currentPack,throttle:0.85,durationS:600,sampleIntervalS:20});
 cachedCoupledKey=key;
 return cachedCoupledComparison;
}
function renderCoupledHost(){
 const host=$('coupled-host');if(!host)return;
 try{
  const comp=currentCoupledComparison();
  setAnalysisHTML('coupled-host',coupledVoyagePanel(comp,dynamicsMode,dynamicsMode==='coupled-v2'&&coupledEngine?coupledEngine.telemetry:null));
 }catch(err){setAnalysisHTML('coupled-host','<p role="alert" class="notice">'+e((err as Error).message)+'</p>');}
}
function exportCoupled(csv=false){
 try{
  const comp=currentCoupledComparison();
  download(csv?'poseidon-coupled-voyage.csv':'poseidon-coupled-voyage.json',csv?coupledVoyageCsv(comp):JSON.stringify({...comp,activeDynamicsMode:dynamicsMode,liveTelemetry:dynamicsMode==='coupled-v2'&&coupledEngine?coupledEngine.telemetry:null,provenance:{build:buildManifest}},null,2),csv?'text/csv;charset=utf-8':'application/json');
 }catch(err){toast((err as Error).message);}
}
function exportEnvironment(mode:'json'|'csv'|'kinematics-csv'='json'){
 try{const report=environmentReport();if(!report||!currentPack)throw new Error('먼저 지형류 자료를 읽으세요.');
 const kinematics=evaluateCurrentKinematics(report,route.waypoints);
 const filename=mode==='csv'?'poseidon-current.csv':mode==='kinematics-csv'?'poseidon-current-kinematics.csv':'poseidon-current.json';
 const body=mode==='csv'?currentCsv(report):mode==='kinematics-csv'?currentKinematicsCsv(kinematics):JSON.stringify({report,kinematics,environment:environmentArchive(currentPack,report),provenance:{build:buildManifest}},null,2);
 download(filename,body,mode==='json'?'application/json':'text/csv;charset=utf-8');
 }catch(err){toast((err as Error).message);}
}

function toast(message:string) {
  text('toast',message);$('toast')?.classList.add('shown');clearTimeout(toastTimeout);
  toastTimeout=setTimeout(()=>$('toast')?.classList.remove('shown'),5500);
}
function utcLabel(value:string) {return new Date(value).toISOString().replace('T',' ').slice(0,16)+' UTC';}
function localValue(utc:string,offset:number){return new Date(Date.parse(utc)+offset*3600000).toISOString().slice(0,16);}
function routeSupported(){return selectedDeparture==='unlocode:KRPUS'&&selectedArrival==='unlocode:SGSIN';}
function createMission():Mission {
  return {schemaVersion:'poseidon-mission/1',id:crypto.randomUUID(),shipId:ship.id,routeId:selectedCandidateId,
    departureUtc:utcFromLocal($<HTMLInputElement>('departure-time').value,Number($<HTMLSelectElement>('timezone').value)),
    draftM:Number($<HTMLInputElement>('draft').value),
    sea:{hsM:Number($<HTMLInputElement>('sea-height').value),periodS:Number($<HTMLSelectElement>('sea-period').value),fromDeg:Number($<HTMLSelectElement>('sea-direction').value)}};
}
function syncShipSources(){
  const spartacus=ship.id==='spartacus',asd=ship.id==='asd',seat=ship.id==='seat',aurora=ship.id==='aurora',ref=SPARTACUS_REFERENCE;
  text('shape-reference',aurora?'Höegh Aurora · 선사 LOA199.90 m / 형폭37.8 m · 14개 갑판/9,100 CEU. 높은 일체형 외피·전방 선교·PV/벤트는 개별선 사진 참고입니다. 공급사 깊이14.53 m는 기준면 미명시이며 모델 하부갑판 해석, 차량 지붕 용골상41 m·램프/장비/수중선형 치수는 자체 가정입니다. 실선 응답·개별 GA는 미검증/미확보입니다.':seat?'SEATRIUMPH · 공식 길이333 m / 폭60 m, 2017년 현대중공업 건조. 선체·낮은 화물갑판 배관·후부 선교는 공식 사진 참고입니다. 깊이30 m·기준흘수18 m·배관/장비 치수는 자체 시각 가정이며 개별 GA·수중 선형·실선 응답은 미확보/미검증입니다.':ship.id==='berlin'?'용골–주갑판 33.2 m · 프로펠러 10.3 m / 6엽은 공개 제원. 선교·적재·수중 선형은 사진 참고 추정이며 정투영 도면 미확보.':ship.id==='mayeda'?'막형 평갑판·쌍축/쌍타는 공식 Q-Max 형식 참고. 상부배치·수중선형·흘수 기준은 사진 참고/자체추정이며 CAD·실선 응답은 미검증.':spartacus?'커터 흡입식 준설선(CSD) · 깊이10m는 공개 제원, 쌍스크루·노즐·터널추진기 각2개는 공급 계약 근거입니다. 타 배치 미확보로 보이는 타는 작성하지 않았습니다. 선체147.6m·장비 포함164m는 자체 정규화이며, 올린 래더·스퍼드는 정적 표현입니다. CAD·준설/실선 물리는 미검증입니다.':asd?'ASD Tug 2813 시리즈 · 쌍방위각 추진기와 지름3m는 공식 제원, 5엽은 배치도 도식 참고입니다. 선체·방현재·갑판과 축 높이는 자체 작성이며 특정 실선 CAD가 아닙니다. 공통 조향 입력만 시각 연결하며 실제 360° 독립 조향·차등 추력·예인력·실선 응답은 미검증입니다.':'형상 상세는 선종별 참조 표현이며 실측 단면과 구분됩니다.');
  const draft=Number($<HTMLInputElement>('draft').value),outside=draft<ref.published.minimumDraftM||draft>ref.published.maximumDraftM;
  $<HTMLInputElement>('draft').step=asd||aurora?'0.01':'0.1';
  text('draft-note',aurora?'설계사 Draught9.35 m · 공급사 설계흘수 표기 / 입력 '+fmt(draft,2)+' m는 시나리오이며 운항 허용 범위가 아닙니다.':ship.id==='berlin'?'선사 브로슈어 참고 흘수 '+BERLIN_REFERENCE.published.referenceDraftM+' m · 입력값은 시나리오':spartacus?'공식 흘수 6.4–7 m · 입력 '+fmt(draft,1)+' m'+(outside?'는 공개 범위 밖 시나리오':'는 시나리오'):asd?'공식 선미 흘수 6.15 m(옵션 제외) · 입력 '+fmt(draft,2)+' m는 시나리오이며 운항 허용 범위가 아닙니다.':ship.designDraftM===null?'공식 흘수 미확보 · 현재 값은 시나리오 입력':'공개 기준 흘수 '+ship.designDraftM+' m · 실제 적재 상태와 별개');
  const link=$<HTMLAnchorElement>('ship-source');link.href=ship.id==='berlin'?BERLIN_REFERENCE.sources.brochure:spartacus?ref.sources.builderSpecification:asd?ASD2813_REFERENCE.sources.productPage:ship.sourceUrl;text('ship-source',ship.id==='berlin'?'선사 공식 브로슈어 · 제원과 설명 그림':spartacus?'Royal IHC · 개별 공식 제원표':asd?'Damen · 시리즈 공개 제원':ship.sourceTitle||'공식 선박 제원');
  const visual=$<HTMLAnchorElement>('ship-visual-source');visual.classList.toggle('hidden',ship.id!=='mayeda'&&!spartacus&&!asd&&!seat&&!aurora);visual.href=aurora?'https://www.tge-marine.com/fileadmin/_processed_/f/7/csm_RELEASE-4107A-H_FGS_NH3_H%C3%B6egh_China_Merchants_9100CEU_Car_Carrier-3b-provided-Stian_Thorvaldsen-Playroom-small_52b51968c3.webp':seat?'https://www.thenamaris.com/wp-content/uploads/2023/08/seatriumph_retouched-540x359.jpg':spartacus?ref.sources.ownerBrochure:asd?ASD2813_REFERENCE.sources.productSheet:'https://nakilat.com/photos/';text('ship-visual-source',aurora?'TGE Marine · Höegh Aurora 실선 사진 · 카메라/흘수 미보정':seat?'Thenamaris · SEATRIUMPH 공식 사진(시점·흘수 미보정)':spartacus?'DEME · 공식 브로슈어 · 실선 사진·설명도':asd?'Damen · 시리즈 제원표·배치도(2p)':'Nakilat · Al Mayeda 공식 사진');
  $('ship-source-conflicts').classList.toggle('hidden',!spartacus&&!asd&&!seat&&!aurora);text('ship-source-conflicts',aurora?'공식 판본 차이: 선사 형폭37.8 m / 설계사 Beam37.6 m(0.20 m), DWT25,200/25,563 t, GT83,687/84,074. 이유 미확정이며 기존37.8 m를 유지합니다. 설계흘수9.35 m는 사진 당시/최대 흘수가 아닙니다. PV1500㎡는 클래스 설계 근거이며 실제 셀 개수·발전량/램프 치수는 미확보입니다.':seat?'공식 DWT 차이: 웹299,227 t / 2026-10 PDF299,271 t(44 t). 원인 미확정이며 배수량·물리 계수로 사용하지 않습니다. 사진 당시 흘수·배관/크레인 개수·추진기 치수는 미확보입니다.':spartacus?'공식 판본 차이: 최소 흘수6.3/6.4m, 래더2,450/2,550t, 스퍼드72/73m. 원인은 미확정이며 질량·설치출력을 운동/연료 계수로 사용하지 않습니다.':asd?'선미 흘수6.15m와 측면 깊이5.20m의 기준을 구분합니다. 선체 바닥–추진기 최하단2m·수평 자세는 자체 가정이며 공식 흘수·트림 측정값이 아닙니다. 배치도와 사진의 옵션·개별선 도장은 구분합니다.':'');
  $('ship-propulsion-wrap').classList.toggle('hidden',!spartacus&&!asd&&!seat&&!aurora);const propulsion=$<HTMLAnchorElement>('ship-propulsion-source');propulsion.href=aurora?'https://deltamarin.com/app/uploads/pregenerate_pdf/hoegh-aurora.pdf':seat?'https://www.thenamaris.com/wp-content/uploads/2023/08/Thenamaris-Tankers-List-2026-10.pdf':asd?ASD2813_REFERENCE.sources.launchArticle:ref.sources.propulsionContract;text('ship-propulsion-source',aurora?'Deltamarin · 개별선 제원/흘수 · 추진기 실측 미확보':seat?'Thenamaris · 현행 선대 PDF · 기관 식별/제원 충돌':asd?'Damen · 실선 진수 사진·쌍방위추진기':'Wärtsilä · 개별 추진기 공급 계약');
  text('steering-control-label',asd?'공통 조향':'조타');$('steering-note').classList.toggle('hidden',!asd);text('steering-note',asd?'두 추진기 공통 표시 · 실선 응답 미보정':'');
}
function readCoupledFromDom():{mode:'nomoto-v1'|'coupled-v2';forcing:CoupledForcingConfig}{
  const mode=$<HTMLSelectElement>('dynamics-mode')?.value==='coupled-v2'?'coupled-v2':'nomoto-v1';
  const forcing=validateCoupledForcing({
    waveMode:($<HTMLSelectElement>('coupled-wave-mode')?.value??coupledForcing.waveMode) as CoupledForcingConfig['waveMode'],
    currentMode:($<HTMLSelectElement>('coupled-current-mode')?.value??coupledForcing.currentMode) as CoupledForcingConfig['currentMode'],
    currentSpeedMps:Number($<HTMLInputElement>('coupled-current-speed')?.value??coupledForcing.currentSpeedMps),
    currentTowardsDeg:Number($<HTMLInputElement>('coupled-current-towards')?.value??coupledForcing.currentTowardsDeg),
    windMode:($<HTMLSelectElement>('coupled-wind-mode')?.value??coupledForcing.windMode) as CoupledForcingConfig['windMode'],
    windSpeedMps:Number($<HTMLInputElement>('coupled-wind-speed')?.value??coupledForcing.windSpeedMps),
    windFromDeg:Number($<HTMLInputElement>('coupled-wind-from')?.value??coupledForcing.windFromDeg),
    guidanceMode:($<HTMLSelectElement>('coupled-guidance-mode')?.value??coupledForcing.guidanceMode) as CoupledForcingConfig['guidanceMode'],
  });
  return {mode,forcing};
}
function syncCoupledVisibility(){
  $('coupled-forcing-box')?.classList.toggle('hidden',dynamicsMode!=='coupled-v2');
  $('coupled-uniform-current-row')?.classList.toggle('hidden',coupledForcing.currentMode!=='uniform');
  $('coupled-uniform-wind-row')?.classList.toggle('hidden',coupledForcing.windMode!=='uniform');
}
function resetMission() {
  importToken++;
  try {
    const candidate=createMission();const nextCoupledCfg=readCoupledFromDom();
    const spec=toShipSpec(ship);
    const next=new Engine(spec,candidate,route.waypoints);
    cancelEnvironment();currentPack=null;environmentError=null;currentSelectedUtc='';
    // In Nomoto mode only the public parameter snapshot is needed.
    // A real coupled runner is still prepared synchronously before selecting it.
    const nextCoupled=nextCoupledCfg.mode==='coupled-v2'?new CoupledVoyageEngine(spec,candidate,route.waypoints,nextCoupledCfg.forcing,null):null;
    const nextParameters=nextCoupled?.params??deriveCoupledShipParameters(spec,candidate.draftM);
    setBridgeBoardingHint(false);
    mission=candidate;engine=next;coupledEngine=nextCoupled;preparedCoupledParameters=nextParameters;coupledRecording=null;
    dynamicsMode=nextCoupledCfg.mode;coupledForcing=nextCoupledCfg.forcing;syncCoupledVisibility();
    invalidateWeather();playing=false;replaying=false;analysis=null;analyzeToken++;seekToken++;
    const s=activeRunner().state;
    scene?.setShip(ship,mission.draftM);scene?.setMissionOrigin(s.lat,s.lon,mission.departureUtc);
    syncBoardingReference();
    scene?.update({...s,hsM:mission.sea.hsM,periodS:mission.sea.periodS,fromDeg:mission.sea.fromDeg});
    text('ship-heading',ship.name);text('ship-subtitle',ship.type+' · '+fmt(ship.lengthM,0)+' × '+fmt(ship.beamM,1)+' m');
    text('dimensions',fmt(ship.lengthM,0)+' m / '+fmt(ship.beamM,1)+' m');
    syncShipSources();
    text('utc-value',utcLabel(mission.departureUtc));
    $('unsupported').classList.toggle('hidden',routeSupported());
    $<HTMLButtonElement>('run').disabled=!routeSupported();
    $<HTMLButtonElement>('analyze').disabled=!routeSupported();
    $('replay-bar').classList.add('hidden');
    if(dynamicsMode==='coupled-v2'&&coupledForcing.currentMode==='geostrophic_pack'&&selectedCandidateId===ROUTE_ID)void ensureGeostrophicForCoupled();
    syncRouteChoice();renderAnalysis();updateHud();return true;
  } catch(err){
    playing=false;ship=ships.find(s=>s.id===engine.ship.id)!;restoreInputs();
    toast('설정 거부: '+(err as Error).message+' 이전 설정을 유지합니다.');return false;
  }
}
function restoreInputs() {
  $<HTMLSelectElement>('ship-select').value=ship.id;$<HTMLInputElement>('draft').value=String(mission.draftM);
  $<HTMLInputElement>('speed-plan').max=String(ship.maxSpeedKn);
  $<HTMLInputElement>('speed-plan').value=String(Math.min(Number($<HTMLInputElement>('speed-plan').value)||16,ship.maxSpeedKn));
  $<HTMLInputElement>('departure-time').value=localValue(mission.departureUtc,Number($<HTMLSelectElement>('timezone').value));
  $<HTMLInputElement>('sea-height').value=String(mission.sea.hsM);text('hs-input',fmt(mission.sea.hsM));
  $<HTMLSelectElement>('sea-period').value=String(mission.sea.periodS);$<HTMLSelectElement>('sea-direction').value=String(mission.sea.fromDeg);
  if($('dynamics-mode')){
    $<HTMLSelectElement>('dynamics-mode').value=dynamicsMode;
    $<HTMLSelectElement>('coupled-wave-mode').value=coupledForcing.waveMode;
    $<HTMLSelectElement>('coupled-current-mode').value=coupledForcing.currentMode;
    $<HTMLInputElement>('coupled-current-speed').value=String(coupledForcing.currentSpeedMps);
    $<HTMLInputElement>('coupled-current-towards').value=String(coupledForcing.currentTowardsDeg);
    $<HTMLSelectElement>('coupled-wind-mode').value=coupledForcing.windMode;
    $<HTMLInputElement>('coupled-wind-speed').value=String(coupledForcing.windSpeedMps);
    $<HTMLInputElement>('coupled-wind-from').value=String(coupledForcing.windFromDeg);
    $<HTMLSelectElement>('coupled-guidance-mode').value=coupledForcing.guidanceMode;
    syncCoupledVisibility();
  }
  text('dimensions',fmt(ship.lengthM,0)+' m / '+fmt(ship.beamM,1)+' m');
    syncShipSources();
  text('utc-value',utcLabel(mission.departureUtc));
}

function shell() {
  app.innerHTML=`
  <header class="topbar">
    <a class="brand" href="#" aria-label="Poseidon 처음 화면"><span class="brand-mark">${icon('wave')}</span><strong>POSEIDON</strong><span class="version">V2</span></a>
    <div class="workspace-name">OCEAN OPERATIONS <span>/</span> 항해 연구실</div>
    <div class="top-status"><span class="status-dot"></span>선박 체험 <span class="top-divider"></span><span id="source-top">자료 확인 중</span></div>
    <button class="icon-button" id="save-top" title="항해 기록 저장">${icon('save')}<span>기록 저장</span></button>
  </header>
  <nav class="nav">
    <button data-view="plan">${icon('map')} 항해 계획</button>
    <button class="active" data-view="helm">${icon('ship')} 3D 조종</button>
    <button data-view="harbor">${icon('map')} 항만 3D</button>
    <button data-view="analysis">${icon('chart')} 분석·기록</button>
    <button data-view="maneuver">${icon('chart')} 조종성 비교</button>
    <button data-view="evidence">${icon('data')} 자료·검증</button>
    <span class="nav-note">첫 항로 검증 중 <span class="dot-separator">·</span> 운항 인증 없음</span>
  </nav>
  <div class="workspace">
    <aside class="sidebar">
      <div class="section-head"><span class="eyebrow">VOYAGE 001</span><span class="tiny-badge">연구 항해</span></div>
      <h1>항해를 설계하세요<span>실제 항구에서 시작하는 시뮬레이션</span></h1>
      <div class="route-inputs">
        <div class="route-rail"><i></i><span></span><i></i></div>
        <button class="port-select" id="departure-port"><small>출발 항구</small><strong id="departure-name">부산 <span>Busan</span></strong><b id="departure-code">KR PUS</b></button>
        <button class="port-select" id="arrival-port"><small>도착 항구</small><strong id="arrival-name">싱가포르 <span>Singapore</span></strong><b id="arrival-code">SG SIN</b></button>
      </div>
      <label class="field-label" for="route-choice">고정 항로 후보 <span>변경 시 새 항해</span></label><select id="route-choice"></select><p class="route-note">선택한 외해 후보 <span id="route-distance"></span></p><p class="micro muted">지도: 선택 후보 청록 / 다른 후보 주황 점선<br/>대만 해협 제외는 사용자 가정 · 안전 판정 없음</p>
      <div class="separator"></div>
      <label class="field-label" for="ship-select">선박 <span>12종 참조 선대</span></label>
      <select id="ship-select">${ships.map(s=>'<option value="'+s.id+'">'+e(s.name)+' · '+e(s.type)+'</option>').join('')}</select>
      <div class="ship-facts"><span>전장 / 선폭</span><strong id="dimensions">399 m / 61.0 m</strong></div>
      <div class="field-row"><label for="draft">시나리오 흘수 <span>m</span><input id="draft" type="number" min="0.2" max="30" step="0.1" value="14"/></label><label for="speed-plan">분석 기준 속력 <span>kn</span><input id="speed-plan" type="number" min="1" max="22" step="1" value="16"/></label></div>
      <p class="muted micro" id="draft-note">공식 흘수 미확보 · 시나리오 입력</p>
      <label class="field-label" for="departure-time">외해 구간 출발 시각</label>
      <input id="departure-time" type="datetime-local" value="${localValue(new Date().toISOString(),9)}"/>
      <div class="time-meta"><select id="timezone" aria-label="입력 시간대"><option value="9">부산 · UTC+09:00</option><option value="8">싱가포르 · UTC+08:00</option><option value="0">UTC</option></select><span id="utc-value"></span></div>
      <div class="separator"></div>
      <label class="field-label" for="scene-lighting">외부 장면 조명</label>
      <select id="scene-lighting" aria-describedby="lighting-note"><option value="studio">형상 검토용 주광</option><option value="voyage">항해 시각에 맞춤</option></select>
      <p class="micro" id="lighting-reading" hidden></p>
      <p class="micro muted" id="lighting-note">선박 간 비교에 같은 빛을 사용합니다.</p>
      <div class="field-label">시각 해상 상태 <span class="amber">사용자 시나리오</span></div>
      <div class="range-label"><label for="sea-height">유의파고 Hs</label><strong><span id="hs-input">1.5</span> m</strong></div>
      <input id="sea-height" type="range" min="0" max="6" step=".1" value="1.5"/>
      <div class="field-row"><label for="sea-period">주기 <select id="sea-period"><option value="8">8 s</option><option value="10" selected>10 s</option><option value="14">14 s</option></select></label><label for="sea-direction">파향 · 오는 방향<select id="sea-direction"><option value="0">북 · 000°</option><option value="90">동 · 090°</option><option value="180">남 · 180°</option><option value="270" selected>서 · 270°</option></select></label></div>
      <p class="micro muted">시각 파랑은 실제 예보와 구분됩니다.<br/>조종 계수와 파랑 중 운동은 실선 미검증입니다.</p>
      <div class="separator"></div>
      <label class="field-label" for="dynamics-mode">항해 동역학 모델 <span class="amber">v1 / v2</span></label>
      <select id="dynamics-mode"><option value="nomoto-v1" selected>기본 1차 시연 (Nomoto v1 · 외력 미결합)</option><option value="coupled-v2">결합 3자유도·해양외력 (Coupled v2)</option></select>
      <div id="coupled-forcing-box" class="hidden">
        <div class="field-row"><label for="coupled-guidance-mode">자동 조타<select id="coupled-guidance-mode"><option value="los_crab" selected>LOS + 게걸음 보정</option><option value="heading_pd">선수방위 PD</option></select></label><label for="coupled-wave-mode">파랑 부가저항<select id="coupled-wave-mode"><option value="mission_sea" selected>시나리오 파랑 (STAWAVE-1)</option><option value="off">미결합</option></select></label></div>
        <label class="field-label" for="coupled-current-mode">해류 이류 결합 <span>갈릴레이 합성</span></label>
        <select id="coupled-current-mode"><option value="uniform" selected>사용자 균일 해류 벡터</option><option value="geostrophic_pack">보관 지형류 8점 팩 (결측 보간 거부)</option><option value="off">해류 미결합</option></select>
        <div class="field-row" id="coupled-uniform-current-row"><label for="coupled-current-speed">해류 속력 <span>m/s</span><input id="coupled-current-speed" type="number" min="0" max="5" step="0.05" value="0.6"/></label><label for="coupled-current-towards">흐르는 방향 <span>°</span><input id="coupled-current-towards" type="number" min="0" max="359" step="1" value="215"/></label></div>
        <label class="field-label" for="coupled-wind-mode">바람 외력 결합 <span>겉보기 풍압</span></label>
        <select id="coupled-wind-mode"><option value="uniform" selected>사용자 균일 바람 벡터</option><option value="off">바람 미결합</option></select>
        <div class="field-row" id="coupled-uniform-wind-row"><label for="coupled-wind-speed">풍속 <span>m/s</span><input id="coupled-wind-speed" type="number" min="0" max="50" step="0.5" value="10"/></label><label for="coupled-wind-from">풍향(불어오는 쪽) <span>°</span><input id="coupled-wind-from" type="number" min="0" max="359" step="1" value="45"/></label></div>
        <p class="micro muted">선종 경험식(Clarke·Blendermann·STAWAVE-1) 참조 · 실선 시운전 미보정</p>
      </div>
      <button class="primary wide" id="analyze">${icon('chart')} 통과 시각별 예보 분석</button>
      <button class="secondary wide" id="reset-mission">항해 처음으로</button>
      <details class="source-detail"><summary>선박 제원과 모델 범위</summary><p>공개 제원 기반 자체 절차형 형상. 상세 CAD·실선 시운전 계수는 확보하지 못했습니다. 최대 속력과 응답은 시연용 가정입니다.</p><p id="shape-reference"></p><p id="ship-source-conflicts" class="micro muted hidden"></p><a id="ship-source" target="_blank" rel="noreferrer">공식 선박 제원</a><br/><a id="ship-visual-source" class="hidden" target="_blank" rel="noreferrer">Nakilat · Al Mayeda 공식 사진</a><span id="ship-propulsion-wrap" class="hidden"><br/><a id="ship-propulsion-source" target="_blank" rel="noreferrer">Wärtsilä · 개별 추진기 공급 계약</a></span></details>
      <a class="project-link" href="https://github.com/jonghyun0000/project-poseidon" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
      <div class="sidebar-foot"><span class="status-dot amber-dot"></span> 수심·조위·동적 UKC 미평가</div>
    </aside>
    <main class="main">
      <div class="view-heading"><div><div class="eyebrow" id="view-eyebrow">LIVE SIMULATION</div><h2 id="view-title">부산 <span>→</span> 싱가포르</h2></div><div class="view-meta"><span class="tiny-badge">WGS84</span><span class="tiny-badge" id="forecast-cycle">예보 미조회</span></div></div>
      <div id="harbor-toolbar" class="harbor-toolbar hidden"><div role="group" aria-label="항만 자료 선택"><button id="harbor3d-busan">부산 · 감만·신선대</button><button id="harbor3d-singapore">싱가포르 · Pasir Panjang</button><button id="harbor3d-overview">전체 시설</button><button id="harbor-scale-ship" aria-pressed="false">선박 치수 비교</button><button id="harbor-exit">항해로 돌아가기</button></div><p>항해 일시정지 · 위치·시각 유지 · 항만 자료 열람</p><p id="harbor-scale-ship-note" class="harbor-scale-note hidden" role="status" aria-live="polite"></p></div>
      <section class="viewport" id="viewport">
        <div id="ocean"><div id="boarding-reference-marker" class="boarding-reference-marker" hidden><span class="boarding-reference-label">선교 상부구조 · 승선 참고 구역</span><span class="boarding-reference-pin"></span><span data-boarding-bow class="boarding-reference-bow">➜</span></div></div><div id="map" class="hidden"></div>
        <div class="scene-label" id="scene-label"><span class="live-tag"><i></i> 3D VOYAGE</span><h3 id="ship-heading">Berlin Express</h3><p id="ship-subtitle">컨테이너선 · 399 × 61 m</p></div>
        <div class="scene-options"><select id="quality" aria-label="렌더링 품질"><option value="standard">일반 품질</option><option value="high">고품질</option></select><span id="fps">측정 준비</span></div>
        <div class="compass" id="compass"><span>N</span><div class="compass-ring"><i id="compass-needle"></i></div><strong id="compass-deg">000°</strong></div>
        <div class="scene-bottom"><div class="scene-proof"><span>REFERENCE MODEL</span><p id="scene-note">공개 제원 참조 · 추정 형상</p></div><div class="camera-switch" role="group" aria-label="카메라 시점"><button data-camera="follow" class="active">추적</button><button data-camera="orbit">궤도</button><button data-camera="bridge">선교</button><button data-camera="overview">전체</button><button id="boarding-reference-toggle" class="hidden" aria-pressed="false" aria-controls="boarding-reference-note">승선 기준</button><button id="board-ship">내부 탑승</button></div></div>
        <div id="boarding-reference-note" class="boarding-reference-note hidden">
          <p>화살표는 선수 방향입니다. 외부와 내부 출입문 위치는 미정합입니다.</p>
          <button id="find-boarding-reference" type="button">참고 구역 보기</button>
        </div>
        <div class="map-actions hidden" id="map-actions"><button id="map-fit">전체 항로</button><button id="harbor-busan">부산 시설</button><button id="harbor-singapore">싱가포르 시설</button><span>시설 일부 · 수심·접근수로 미검증</span><span id="map-reference-note"></span><span id="map-load-status" role="status"></span></div>
        <div id="unsupported" class="unsupported hidden"><strong>선택한 항구 쌍의 검증된 후보가 없습니다.</strong><p>첫 구현은 부산 → 싱가포르 외해 구간을 제공합니다.<br/>세계 항구는 검색·위치 확인이 가능하며, 직선으로 대체하지 않습니다.</p><button id="restore-route" class="primary">부산 → 싱가포르로 복원</button></div>
        <div id="scene-error" class="unsupported hidden"></div><div id="scene-preparation" class="scene-preparation" role="status" aria-live="polite">3D 장면을 준비하고 있습니다.</div>
        <div id="harbor-guide" class="harbor-guide hidden"><span id="harbor-north">↑</span><b>N</b><div id="harbor-scale-bar"></div><small id="harbor-scale"></small><small>화면 중심 · 축척 근사</small></div><div id="harbor-status" class="harbor-status hidden" role="status" aria-live="polite"></div>
      </section>
      <section id="harbor-info" class="harbor-info hidden" aria-label="항만 자료 범위"></section>
      <section id="harbor-reference-panel" class="harbor-reference-panel hidden" aria-label="공식 항만 자료와 형상 대조"></section>
      <section id="harbor-registration-panel" class="harbor-reference-panel hidden" aria-label="공식 위치와 높이 기준면 정합"></section>
      <section id="maneuver-panel" class="content-panel hidden"></section>
      <section id="analysis-panel" class="content-panel hidden"><section id="candidate-host"></section><section id="coupled-host" class="environment-panel"></section><section id="weather-host"></section><div id="wave-analysis"></div><section id="environment-host" class="environment-panel"></section></section>
      <section id="evidence-panel" class="content-panel hidden"></section>
      <p id="bridge-boarding-hint" class="micro muted" role="status"></p>
      <div class="telemetry" id="telemetry"><div><span id="speed-caption">대수 속력 <small>해류 미적용</small></span><strong id="speed-value">0.0 <em>kn</em></strong></div><div><span id="heading-caption">선수 방향 HDG</span><strong id="heading-value">000.0 <em>°</em></strong></div><div><span id="wave-caption">시나리오 Hs</span><strong id="wave-value">1.5 <em>m</em></strong></div><div><span id="distance-caption">항해 거리</span><strong id="distance-value">0.00 <em>nm</em></strong></div><div class="clock-metric"><span>시뮬레이션 UTC</span><strong id="clock-value"></strong><small id="position-value"></small></div></div>
      <div class="controls" id="controls">
        <div class="play-controls"><button id="run" class="play-button" aria-label="항해 시작">${icon('play')}</button><select id="time-scale" aria-label="시뮬레이션 배속"><option value="1">1× 실시간</option><option value="10">10×</option><option value="60">60×</option><option value="240">240×</option></select></div>
        <div class="control-field throttle"><div><label for="throttle">추진</label><strong id="throttle-label">정지 · 0%</strong></div><input id="throttle" type="range" min="-100" max="100" step="5" value="0"/><div class="range-endpoints"><span>후진</span><span>전진</span></div></div>
        <div class="control-field rudder"><div><label id="steering-control-label" for="rudder">조타</label><strong id="rudder-label">0°</strong></div><input id="rudder" type="range" min="-35" max="35" step="1" value="0"/><div class="range-endpoints"><span>좌현 35°</span><span>우현 35°</span></div><small id="steering-note" class="micro muted hidden"></small></div>
        <div class="autopilot-control"><button id="autopilot" aria-pressed="false">항로 추종 <span>OFF</span></button><button id="stop-engine">추진 중립</button></div>
      </div>
      <div id="replay-bar" class="replay-bar hidden"><span>저장된 조작 재생</span><input id="replay-seek" aria-label="기록 재생 위치" type="range" min="0" max="100" value="0"/><strong id="replay-time"></strong><button id="exit-replay">재생 종료</button></div>
      <footer class="bottom-bar"><span><i class="status-dot"></i> <span id="engine-status">고정 간격 20 Hz · 준비</span></span><span id="physics-scope-note">파랑·바람·해류의 조종 영향 미검증</span><button id="save-bottom">항해 저장</button><button id="replay-last">저장 기록 재생</button><button id="import-record">JSON 불러오기</button><input type="file" id="record-file" accept=".json,application/json" hidden/></footer>
    </main>
  </div>
  <dialog id="port-dialog"><div class="dialog-heading"><div><span class="eyebrow">WORLD PORT CATALOG</span><h2 id="port-dialog-title">출발 항구 선택</h2></div><button id="close-dialog" class="icon-button" aria-label="닫기">${icon('close')}</button></div><div class="search-field">${icon('search')}<input id="port-search" type="search" placeholder="항구명, 국가 코드 또는 UN/LOCODE 검색" aria-label="세계 항구 검색"/></div><p class="micro muted">18,582개 항구·시설 참조점 · 좌표 없음 4,525개 · 항구 전체 구현을 뜻하지 않습니다.</p><div id="port-results" class="port-results"></div></dialog>
  <div id="toast" role="status" aria-live="polite"></div>`;
}

let boardingReferenceEnabled = false;
function syncBoardingReference() {
  const entry = Boolean(boardingSupportFor(ship.id)?.entry);
  const board = $<HTMLButtonElement>('board-ship');
  board.disabled = !entry;
  board.textContent = entry ? '내부 탑승' : '외형 관람 전용';
  board.title = entry ? '' : '이 선박은 공개판에서 외형을 관람할 수 있습니다.';
  const available = Boolean(scene) && activeView === 'helm' && Boolean(boardingSupportFor(ship.id)?.referenceMesh);
  const toggle = $('boarding-reference-toggle');
  toggle.classList.toggle('hidden', !available);
  const visible = available && boardingReferenceEnabled;
  toggle.setAttribute('aria-pressed', String(visible));
  $('boarding-reference-note').classList.toggle('hidden', !visible);
  scene?.setBoardingReference(visible ? $('boarding-reference-marker') : undefined);
}

function setBridgeBoardingHint(visible:boolean) {
  const hint=$('bridge-boarding-hint');
  text('bridge-boarding-hint',visible?'내부 탑승을 선택하면 외부 갑판에서 다시 시작합니다.':'');
  const button=$('board-ship');
  if(visible)button.setAttribute('aria-describedby',hint.id);
  else button.removeAttribute('aria-describedby');
}

function switchView(view:string,loadDefault=true) {
  if(view!=='helm')setBridgeBoardingHint(false);
  if(view!=='plan'){pendingMapFocus=null;text('map-load-status','');}
  const restoreDrafts=view!==activeView&&workbench?retainWorkbenchInputs($('maneuver-panel')):null;
  if(view!==activeView)researchWorkspace?.cancel();
  if(view!==activeView&&weatherAbort)cancelWeather();
  if(view!==activeView&&environmentAbort)cancelEnvironment();
  if(view!==activeView&&mmgWorker)cancelMmg();
  if(view!==activeView&&commandWorker){stopCommand();renderCommand();}
  if(view!==activeView&&forcingWorker){stopForcing();renderForcing();}
  if(view!==activeView&&responseWorker){stopResponse();renderResponse();}
  if(view!==activeView&&hydroWorker){stopHydro();renderHydro();}
  if(view!==activeView&&planarWorker){stopPlanar();renderPlanar();}
  restoreDrafts?.();
  if(view!==activeView&&harborAbort){harborToken++;harborAbort.abort();harborAbort=null;}
  if(activeView==='harbor'&&view!=='harbor'){scene?.setHarborView(false);harborScaleOn=false;}
  activeView=view;scene?.setActive(view==='helm'||view==='harbor');document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.getAttribute('data-view')===view));
  syncBoardingReference();
  $('viewport').classList.toggle('hidden',view==='analysis'||view==='evidence'||view==='maneuver');
  $('maneuver-panel').classList.toggle('hidden',view!=='maneuver');
  $('analysis-panel').classList.toggle('hidden',view!=='analysis');$('evidence-panel').classList.toggle('hidden',view!=='evidence');
  $('ocean').classList.toggle('hidden',view==='plan');$('map').classList.toggle('hidden',view!=='plan');
  $('scene-label').classList.toggle('hidden',view==='plan'||view==='harbor');$('compass').classList.toggle('hidden',view==='plan'||view==='harbor');
  $('harbor-toolbar').classList.toggle('hidden',view!=='harbor');$('harbor-info').classList.toggle('hidden',view!=='harbor');
  $('harbor-reference-panel').classList.toggle('hidden',view!=='harbor');
  $('harbor-registration-panel').classList.toggle('hidden',view!=='harbor');
  $('harbor-status').classList.toggle('hidden',view!=='harbor');$('harbor-guide').classList.toggle('hidden',view!=='harbor');
  document.querySelectorAll<HTMLElement>('.camera-switch button[data-camera=follow],.camera-switch button[data-camera=bridge]').forEach(b=>b.classList.toggle('hidden',view==='harbor'));
  $('controls').classList.toggle('hidden',view==='harbor'||view==='maneuver');
  $('telemetry').classList.toggle('hidden',view==='maneuver');
  $('replay-bar').classList.toggle('hidden',view==='harbor'||view==='maneuver'||!replaying);
  $('map-actions').classList.toggle('hidden',view!=='plan');document.querySelector('.camera-switch')?.classList.toggle('hidden',view==='plan');
  text('view-eyebrow',({helm:'LIVE SIMULATION',harbor:'HARBOR REFERENCE',plan:'VOYAGE PLANNING',analysis:'VOYAGE ANALYSIS',evidence:'DATA & EVIDENCE',maneuver:'MANOEUVRING REFERENCE'} as Record<string,string>)[view]);
  document.querySelector('.view-meta')?.classList.toggle('hidden',view==='maneuver');
  text('view-title',view==='maneuver'?'공개 모형의 조종성 비교':view==='harbor'?'실제 항만 시설 · 일부 구역':'부산 → 싱가포르');
  if(view==='plan'){
    text('map-reference-note',mapReferenceNote());
    void ensureMap();
    requestAnimationFrame(()=>map?.resize());
  }
  if(view==='helm'||view==='harbor')requestAnimationFrame(()=>scene?.resize());
  if(view==='harbor'){
    playing=false;seekToken++;importToken++;updateHud();
    if(harborPack){scene?.setHarborView(true);renderHarborInfo();text('harbor-status','');}
    else if(loadDefault)void selectHarbor('busan');
  }
  refreshHarborScale();
  if(view==='maneuver'){playing=false;seekToken++;importToken++;updateHud();renderMmg();}
  if(view==='analysis')renderAnalysis();
  if(view==='evidence')void renderEvidence();
}

function renderMmg(){
 if(!workbench){
  $('maneuver-panel').innerHTML=workbenchMarkup();
  researchWorkspace=new ResearchWorkspace({
   build:()=>buildManifest as ResearchBuild|null,
   active:()=>activeView==='maneuver'&&workbench?.active==='research',
   onImportStart:()=>{stopForcing();stopResponse();renderResponse();},
   onRestore:result=>{
    forcingResult=result.study;responseResult=result.basis;forcingError=null;responseError=null;
    responseDraft={...Object.fromEntries(ACTUATOR_FIELDS.map(k=>[k,String(result.basis.inputs[k])])),commands:result.basis.inputs.commands.map(c=>({durationS:String(c.durationS),rpm:String(c.rpm),rudderDeg:String(c.rudderDeg)}))}as HydroActuatorDraft;
    forcingInputDraft=Object.fromEntries(FORCING_FIELDS.map(k=>[k,String(result.study.inputs.environment[k])]))as ForcingDraft;
    renderResponse();
   },
  });
  researchWorkspace.mount($('research-host'));
  workbench=mountWorkbench($('maneuver-panel'),()=>{
   const restoreDrafts=retainWorkbenchInputs($('maneuver-panel'));
   researchWorkspace?.cancel();
   if(mmgWorker)cancelMmg();
   if(commandWorker){stopCommand();renderCommand();}
   if(forcingWorker){stopForcing();renderForcing();}
   if(responseWorker){stopResponse();renderResponse();}
   if(hydroWorker){stopHydro();renderHydro();}
   if(planarWorker){stopPlanar();renderPlanar();}
   restoreDrafts();
  });
  renderHull();renderSurge();renderPlanar();renderHydro();renderCommand();renderResponse();
 }
 $('mmg-host').innerHTML=maneuverPanel(mmgResult,!!mmgWorker,mmgError,mmgScenarioId,mmgCaseDeg,mmgForceAxis,mmgControlId,mmgStudy?.comparison);
}
function cancelMmg(){mmgToken++;mmgWorker?.terminate();mmgWorker=null;mmgError=null;renderMmg();}
function startMmg(){
  cancelMmg();const token=++mmgToken;
  try{
    const worker=new Worker(new URL('./mmg.worker.ts',import.meta.url),{type:'module'});mmgWorker=worker;
    worker.onmessage=event=>{
      if(token!==mmgToken||activeView!=='maneuver')return;
      worker.terminate();mmgWorker=null;
      if(event.data.error)mmgError=String(event.data.error);else {
        const candidate=event.data.study as MmgConditionStudy|undefined;
        const ids=Array.isArray(candidate?.benchmarks)?candidate.benchmarks.map(b=>b?.controls?.id):undefined;
        if(candidate?.schemaVersion!=='poseidon-mmg-condition-study/1'||candidate.scenario?.id!==mmgScenarioId||!Array.isArray(ids)||ids.length!==4||new Set(ids).size!==4||ids.some(id=>!Object.hasOwn(MMG_CONTROL_PRESETS,id))||candidate.comparison?.scenarioId!==mmgScenarioId||candidate.comparison?.schemaVersion!=='poseidon-mmg-control-comparison/1'||candidate.comparison.trials?.length!==4||candidate.comparison.effects?.length!==8||candidate.benchmarks.some(b=>b.schemaVersion!=='poseidon-mmg-benchmark/3'||b.scenario?.id!==mmgScenarioId||b.turns?.length!==2||b.zigzags?.length!==4||b.diagnostics?.scenarioId!==mmgScenarioId)){
          mmgError='제어조건 비교 응답이 요청한 네 조건과 일치하지 않습니다.';
        }else{mmgStudy=candidate;mmgResult=candidate.benchmarks.find(b=>b.controls.id===mmgControlId)!;}
      }
      renderMmg();
    };
    worker.onerror=event=>{event.preventDefault();if(token!==mmgToken)return;worker.terminate();mmgWorker=null;mmgError=event.message||'비교 계산을 완료하지 못했습니다.';renderMmg();};
    renderMmg();worker.postMessage({scenarioId:mmgScenarioId});
  }catch(error){mmgWorker?.terminate();mmgWorker=null;mmgError=(error as Error).message;renderMmg();}
}
function renderHarborInfo(){
  if(!harborPack)return;
  const p=harborPack;
  const view=scene?.inspect().harbor;
  $('harbor-info').innerHTML='<div><strong>'+e(p.portName)+' · '+e(p.coverage.name||'시설 일부')+'</strong><p>점선은 자료 추출 범위입니다. 전체 항계·항해 가능 해역을 뜻하지 않습니다.</p><p>빈 영역은 미수록 구간입니다. 실제 육지·시설 유무를 판단할 수 없습니다. 수심·접근수로·선석 연결·지표 기준면은 미검증입니다.</p><p>항만 열람의 수면은 평탄한 표시 기준면입니다. 실제 조위·수심을 나타내지 않습니다.</p></div><div><p>WGS84 · 북방향·원 좌표 유지</p><p>높이: OSM 기재값 / 미확보는 평면 표시 · 측량고도 아님</p><p>팩 시각 '+e(p.updatedAt||'시각 미확보')+' · '+p.features.length+'개 형상'+(view?' · 표시 '+view.renderedFeatureCount+'개':'')+'</p><p>'+p.sources.filter(s=>s.id!=='official_extent_review').map(s=>'<a href="'+e(String(s.url||''))+'" target="_blank" rel="noreferrer">'+e(({osm:'OSM 시설 형상','official-location-reference':'MPA 위치 자료','official-terminal-guide':'PSA 터미널 안내'} as Record<string,string>)[String(s.id)]||'원자료')+'</a>').join(' · ')+(p.portId==='unlocode:KRPUS'?' · <a href="https://www.busanpa.com/eng/index.bpa?menuCd=DOM_000000202002002000" target="_blank" rel="noreferrer">현재 북항 공식 안내</a>':'')+' · © OpenStreetMap contributors / ODbL</p>'+(view?'<p>높이 기재 '+view.heightGrades['source-declared-osm']+' / 결측 '+view.heightGrades.missing+' / 입체 표시 불가 '+view.heightGrades.invalid+'</p>':'')+'</div>';
  renderHarborReferencePanel();
  renderHarborRegistrationPanel();
  text('scene-note','항만 일부 · 높이 미확보는 평면 · 수심·접근수로 미검증');
}

const quantityLabels:Record<string,string>={'front-depth':'전면수심','berth-depth':'접안면 수심','approach-depth':'접근수심','wharf-deck-height':'안벽 상단 높이','quay-length':'부두 길이'};
function mapReferenceNote(){
  const port=harborRegistration?.port||harborReferences?.port;
  if(port==='singapore')return '주황점: MPA 대표 위치 · 선석/항로점 미검증 · 0.1분 단위';
  if(port==='busan')return (harborReferences?'주황선: 감만 원형 남변 · 전체 길이 참고':'')+(harborRegistration?' · 보라점: 높이 기준점(선석 아님)':'');
  return '';
}
function renderHarborRegistrationPanel(){
  const panel=$('harbor-registration-panel'),r=harborRegistration;
  if(!r){panel.innerHTML='<h3>공식 위치·높이 기준면 정합</h3><p>정합 비교 자료를 연결하지 못했습니다. 기존 시설 형상과 항해 상태를 유지합니다. 위의 항만 버튼을 다시 눌러 재시도하세요.</p><p>'+e(harborRegistrationError||'미조회')+'</p>';return;}
  const roles={'tidal-benchmark':'높이 기준점','tidal-station':'조위 관측 위치','terminal-reference':'터미널 대표 위치'};
  const controls=r.controls.map(p=>{const context=registrationContext.find(c=>c.controlId===p.id);return '<tr><td>'+e(p.label)+'<small>'+roles[p.role]+' · 선석 통제점 아님</small></td><td>'+p.lat.toFixed(7)+'° N<br>'+p.lon.toFixed(7)+'° E<small>WGS84 · 원 표기 '+(p.resolutionArcSeconds===null?'해상도 미기재':fmt(p.resolutionArcSeconds,3)+'초')+' · 측량 정확도 아님</small></td><td>'+p.elevations.map(h=>h.valueM===null?'미기재':fmt(h.valueM,3)+' m · '+e(h.datum)+(h.unitEvidence==='source-form-inference'?' (단위는 공식 서식·값 대조로 해석)':'')).join('<br>')+(p.elevations.length?'':'미기재')+'<small>'+e(p.surveyedAt?'최종 조사 '+p.surveyedAt:'조사일 미기재')+'</small></td><td>'+(context?((context.insideQueryBbox?'조회창 안':'조회창 밖')+'<small>최근접 원형 정점 '+(context.nearestSourceVertex?fmt(context.nearestSourceVertex.distanceM,0)+' m':'없음')+' · 정합 오차 아님</small>'):'미조회')+'</td></tr>';}).join('');
  const relations=r.datumRelations.map(d=>'<article><strong>'+e(d.fromDatum)+' → '+e(d.toDatum)+'</strong><p>'+(d.offsetM===null?'변환값 미확보 · '+e(d.missingReason||''):('도착 기준 표고 = 출발 기준 표고 '+(d.offsetM<0?'− ':'+ ')+fmt(Math.abs(d.offsetM),4)+' m'))+'</p><p>'+e(d.scope)+'</p>'+d.notes.map(n=>'<small>'+e(n)+'</small>').join('')+'</article>').join('');
  const plans=(r.unresolvedPlans||[]).map(p=>'<article><strong>'+e(p.label)+' · 지도 미등록</strong><p>'+p.readings.map(e).join(' / ')+'</p><p>좌표계·단위·현행 승인 미확인</p>'+p.notes.map(n=>'<small>'+e(n)+'</small>').join('')+'</article>').join('');
  panel.innerHTML='<h3>공식 위치·높이 기준면 정합 <span class="reference-grade">선석 정합 미확정</span></h3><p>기준점·대표점의 위치와 기준면 관계를 확인합니다. 현재 시설/안벽까지의 측량 연결은 확보하지 못했습니다.</p><div class="table-wrap"><table><thead><tr><th>공식 자료의 점</th><th>원 위치</th><th>표고·시점</th><th>현재 형상과의 위치 관계</th></tr></thead><tbody>'+controls+'</tbody></table></div><div class="registration-relations">'+relations+plans+'</div><p class="reference-warning">'+e(r.berthAlignment.missing.join(' · '))+' · 건물 높이·수심면·UKC에 적용하지 않습니다.</p><details><summary>원문·조사 범위와 남는 자료</summary>'+r.limitations.map(n=>'<p>'+e(n)+'</p>').join('')+r.controls.flatMap(p=>p.notes).map(n=>'<small>'+e(n)+'</small>').join('')+r.sources.map(s=>'<p><a href="'+e(s.url)+'" target="_blank" rel="noreferrer">'+e(s.title)+'</a> · '+e(s.edition)+'</p>').join('')+'</details><p><button id="registration-compare-map">기준점·시설 위치 대조</button> <a href="./data/harbor-registration-'+r.port+'.json" target="_blank" rel="noreferrer">정합 비교 자료 JSON</a></p>';
  $('registration-compare-map').onclick=()=>{switchView('plan');focusMap(value=>value.focusRegistration());};
}
function officialValue(f:OfficialFact|undefined){
  if(!f||!f.rangeM)return '미기재'+(f?.missingReason?'<small>'+e(f.missingReason)+'</small>':'');
  const range=f.rangeM.min===f.rangeM.max?fmt(f.rangeM.min,1):fmt(f.rangeM.min,1)+'–'+fmt(f.rangeM.max,1);
  return range+' m'+(f.quantity==='quay-length'?'':f.verticalDatum?'<small>해도 기준면 '+(f.datumRelation==='above'?'위':'아래')+' · '+e(f.verticalDatum)+'</small>':'<small>수직 기준면 미기재</small>');
}
function renderHarborReferencePanel(){
  const panel=$('harbor-reference-panel');
  if(!harborReferences||!harborPack){panel.innerHTML='<h3>공식 자료와 현재 형상</h3><p>공식 비교 자료를 연결하지 못했습니다. 시설 형상은 원 팩으로 표시하며 수심·높이 값을 생성하지 않습니다.</p><p>'+e(harborReferenceError||'미조회')+'</p>';return;}
  const r=harborReferences;
  let table='';
  if(r.port==='singapore'){
    const scopes=[...new Set(r.facts.map(f=>f.scopeLabel))];
    table='<table><thead><tr><th>선석 범위</th><th>접안면 수심</th><th>접근수심</th><th>안벽 상단 높이</th><th>접안면 조사연도</th></tr></thead><tbody>'+scopes.map(scope=>{
      const group=r.facts.filter(f=>f.scopeLabel===scope),depth=group.find(f=>f.quantity==='berth-depth');
      return '<tr><td>'+e(scope)+'</td><td>'+officialValue(depth)+'</td><td>'+officialValue(group.find(f=>f.quantity==='approach-depth'))+'</td><td>'+officialValue(group.find(f=>f.quantity==='wharf-deck-height'))+'</td><td>'+e(depth?.surveyYears?.join(', ')||'미기재')+(depth?.notes?.some(n=>n.includes('유지관리'))?'<small>일부 유지관리 수심 · 조사연도 누락</small>':'')+'</td></tr>';
    }).join('')+'</tbody></table>';
  }else table='<table><thead><tr><th>공식 적용 범위</th><th>항목</th><th>공식 값</th><th>현재 형상과의 대응</th></tr></thead><tbody>'+r.facts.map(f=>'<tr><td>'+e(f.scopeLabel)+'</td><td>'+e(quantityLabels[f.quantity])+'</td><td>'+officialValue(f)+'</td><td>'+(f.association==='terminal-only'?'전체 터미널 규모 참고':'개별 선석/높이 미연결')+'</td></tr>').join('')+'</tbody></table>';
  const comparisons=measureReferenceComparisons(r,harborPack);
  const dimensions=comparisons.map(c=>'<p><strong>'+e(c.label)+'</strong> · 원형 '+fmt(c.lengthM,1)+' m / 공식 '+fmt(c.officialRangeM?.min??0,0)+' m'+(c.scopeComparable?' · 참고 차이 '+fmt(c.deltaFromPublishedM??0,1)+' m':' · 적용 범위가 달라 오차 점수 미제공')+'<small>'+e(c.explanation)+'</small></p>').join('');
  const conflicts=r.conflicts?.length?'<details class="official-conflicts"><summary>출처·범위 차이 '+r.conflicts.length+'건</summary>'+r.conflicts.map(c=>'<article><strong>'+e(c.label)+'</strong>'+c.claims.map(claim=>'<p>'+e(claim)+'</p>').join('')+'<p>'+c.sourceIds.map(id=>{const source=r.sources.find(s=>s.id===id)!;return '<a href="'+e(source.url)+'" target="_blank" rel="noreferrer">'+e(source.title)+'</a>';}).join(' · ')+'</p></article>').join('')+'</details>':'';
  panel.innerHTML='<div class="official-heading"><h3>공식 자료와 현재 형상</h3><span class="tiny-badge amber">참고 대조 · 계산 미연결</span></div><p>'+(r.port==='singapore'?'MPA SPI2026 · 2026-10-09판 · 인쇄91쪽. 41선석/43구간을 9묶음으로 표시합니다. 표의 min–max는 해당 기재값의 범위이며 면적 수심이 아닙니다.':'BPA2026-06 지도/시설표와 2025-01-01 총괄. 감만 전체와 3·4B 부분의 범위를 구분합니다.')+'</p><div class="table-wrap">'+table+'</div>'+dimensions+'<p class="notice">안벽 상단 고도는 건물 높이가 아닙니다. 선석 XY·표시 수면과 해도 기준면·조위가 연결되지 않아 시설 높이·해저면·UKC/안전 입항 계산에 적용하지 않습니다.</p>'+conflicts+'<details><summary>출처·판본과 대조 한계</summary>'+r.sources.map(source=>'<p><a href="'+e(source.url)+'" target="_blank" rel="noreferrer">'+e(source.title)+'</a><small>'+e(source.edition)+'</small></p>').join('')+'<ul>'+r.limitations.map(limit=>'<li>'+e(limit)+'</li>').join('')+'</ul></details><div class="report-actions"><button id="harbor-compare-map">지도에서 대조</button><a href="./data/harbor-references-'+r.port+'.json" download>공식 비교 자료 JSON</a></div>';
  $('harbor-compare-map').onclick=()=>{switchView('plan');if(map&&harborPack){map.showHarbor(harborPack);map.showOfficialReferences(harborReferences);}};
}

async function selectHarbor(port:'busan'|'singapore',view:'harbor'|'plan'='harbor'){
  if(view==='harbor'&&activeView!=='harbor')switchView('harbor',false);
  const token=++harborToken;harborAbort?.abort();const controller=new AbortController();harborAbort=controller;
  playing=false;seekToken++;importToken++;updateHud();
  text('harbor-status','시설 원 좌표를 불러오는 중…');
  try{
    const pack=await loadHarborPack(harborAssets[port],{signal:controller.signal});
    if(token!==harborToken||controller.signal.aborted)return;
    const [refResult,registrationResult]=await Promise.allSettled([
      loadHarborReferences('./data/harbor-references-'+port+'.json',pack,controller.signal),
      loadHarborRegistration('./data/harbor-registration-'+port+'.json',pack,controller.signal)
    ]);
    const references=refResult.status==='fulfilled'?refResult.value:null,error=refResult.status==='rejected'?String(refResult.reason?.message||refResult.reason):null;
    const registration=registrationResult.status==='fulfilled'?registrationResult.value:null,registrationError=registrationResult.status==='rejected'?String(registrationResult.reason?.message||registrationResult.reason):null;
    if(token!==harborToken||controller.signal.aborted)return;
    scene?.setHarbor(pack);harborPack=pack;harborReferences=references;harborReferenceError=error;
    harborRegistration=registration;harborRegistrationError=registrationError;registrationContext=registration?measureRegistrationContext(registration,pack):[];
    if($('toast').textContent?.startsWith('항만 자료 없음:')){clearTimeout(toastTimeout);$('toast').classList.remove('shown');}
    ['busan','singapore'].forEach(p=>$('harbor3d-'+p).setAttribute('aria-pressed',String(p===port)));
    if(view==='harbor'){scene?.setHarborView(true);renderHarborInfo();text('harbor-status',scene?'':'3D 연결 없음 · 지도에서 시설을 확인할 수 있습니다.');}
    harborScaleOn=false;refreshHarborScale();
    if(map){map.showHarbor(pack);map.showOfficialReferences(references);map.showRegistration(registration);text('map-reference-note',mapReferenceNote());}
  }catch(err){if(token===harborToken&&!controller.signal.aborted){text('harbor-status','항만 자료를 불러오지 못했습니다. 항만을 다시 선택해 재시도하세요.');toast('항만 자료 없음: '+(err as Error).message);}}
  finally{if(token===harborToken)harborAbort=null;}
}

let sceneRestoreNotice=false,scenePreparationFailure=false;
const speedCaptionMemo=new WeakMap<HTMLElement,string>();
function speedCaptionHtml(value:string){const el=$('speed-caption'),cached=speedCaptionMemo.get(el);if(cached===value)return;if(cached!==undefined||el.innerHTML!==value)el.innerHTML=value;speedCaptionMemo.set(el,value);}

function updateHud() {
  if(!engine)return;const runner=activeRunner(),s=runner.state;
  const preparation=scene?.stats().programPreparation;
  if(preparation){
    const pending=['scheduled','compiling','draw-pending'].includes(preparation.phase);$('scene-preparation').classList.toggle('hidden',!pending);
    if(preparation.phase==='failed'){scenePreparationFailure=true;playing=false;$('scene-error').classList.remove('hidden');$('scene-error').innerHTML='<strong>3D 장면을 준비하지 못했습니다.</strong><p>'+e(preparation.error||'그래픽 준비 실패')+'</p><p>페이지를 다시 불러와 주세요. 지도와 분석은 사용할 수 있습니다.</p>';}
    if(preparation.phase==='ready'&&scenePreparationFailure){scenePreparationFailure=false;$('scene-error').classList.add('hidden');}
    if(preparation.phase==='ready'&&sceneRestoreNotice){sceneRestoreNotice=false;$('scene-error').classList.add('hidden');toast('그래픽 연결을 복구했습니다. 항해를 다시 시작할 수 있습니다.');}
  }

  if(dynamicsMode==='coupled-v2'&&coupledEngine){
    const tel=coupledEngine.telemetry;
    speedCaptionHtml('STW / SOG <small>결합 v2</small>');
    text('speed-value',fmt(tel.stwKn,1)+' / '+fmt(tel.sogKn,1)+' kn');
    text('heading-caption','HDG · Crab');
    text('heading-value',fmt(s.headingDeg,1)+'° ('+(tel.crabAngleDeg>0?'+':'')+fmt(tel.crabAngleDeg,1)+'°)');
    text('wave-caption','파랑 R_aw · XTE');
    text('wave-value',fmt(tel.waveAddedResistanceN*1e-3,0)+' kN · '+(tel.crossTrackErrorM>0?'+':'')+fmt(tel.crossTrackErrorM,0)+' m');
    text('distance-caption','대수 / 대지 거리');
    text('distance-value',fmt(s.distanceM/1852,2)+' / '+fmt(tel.groundDistanceM/1852,2)+' nm');
    text('physics-scope-note','결합 3자유도·해양외력 (경험식 참조 · 실선 미보정) · '+currentStatusLabel(tel.currentStatus));
  }else{
    speedCaptionHtml('대수 속력 <small>해류 미적용</small>');
    text('speed-value',fmt(s.speedMps/KNOT_MPS)+' kn');
    text('heading-caption','선수 방향 HDG');
    text('heading-value',fmt(s.headingDeg)+'°');
    text('wave-caption','시나리오 Hs');
    text('wave-value',fmt(mission.sea.hsM)+' m');
    text('distance-caption','항해 거리');
    text('distance-value',fmt(s.distanceM/1852,2)+' nm');
    text('physics-scope-note','파랑·바람·해류의 조종 영향 미검증');
  }
  text('compass-deg',Math.round(s.headingDeg).toString().padStart(3,'0')+'°');
  $('compass-needle').style.transform='rotate('+s.headingDeg+'deg)';
  text('clock-value',new Date(Date.parse(mission.departureUtc)+s.elapsedS*1000).toISOString().replace('T',' ').slice(5,19));
  text('position-value',s.lat.toFixed(5)+'° N / '+s.lon.toFixed(5)+'° E');
  text('throttle-label',(s.controls.throttle>0?'전진':s.controls.throttle<0?'후진':'정지')+' · '+Math.abs(Math.round(s.controls.throttle*100))+'%');
  text('rudder-label',(s.rudderDeg<0?'좌현 ':s.rudderDeg>0?'우현 ':'')+fmt(Math.abs(s.rudderDeg),0)+'°');
  $<HTMLInputElement>('throttle').value=String(s.controls.throttle*100);$<HTMLInputElement>('rudder').value=String(s.controls.rudderDeg);
  const autopilot=$('autopilot'),pressed=String(s.controls.autopilot);
  if(autopilot.getAttribute('aria-pressed')!==pressed){autopilot.setAttribute('aria-pressed',pressed);autopilot.innerHTML='항로 추종 <span>'+(s.controls.autopilot?'ON':'OFF')+'</span>';}
  const run=$('run'),runLabel=playing?'항해 일시정지':'항해 시작';
  if(run.getAttribute('aria-label')!==runLabel){run.innerHTML=icon(playing?'pause':'play');run.setAttribute('aria-label',runLabel);}
  const modeTag=dynamicsMode==='coupled-v2'?'결합 3자유도 20 Hz':'고정 간격 20 Hz';
  text('engine-status',replaying?'저장 기록 · 조작 재생 ('+(dynamicsMode==='coupled-v2'?'Coupled v2':'Nomoto v1')+')':s.complete?'외해 후보 끝점 도달 · 접안 아님':modeTag+' · '+(playing?'진행 중':'일시정지'));
  map?.setPosition(s.lat,s.lon,s.headingDeg);
  if(replaying){$<HTMLInputElement>('replay-seek').value=String(s.elapsedS);text('replay-time',fmt(s.elapsedS,1)+' / '+fmt(replayDuration,1)+' s');}
}

function animate(now:number) {
  requestAnimationFrame(animate);
  const realDt=Math.max(0,(now-lastFrame)/1000);lastFrame=now;
  if(realDt>2&&playing){playing=false;toast('2초 이상 화면이 멈춰 항해를 일시정지했습니다. 재생 버튼으로 계속하세요.');}
  const runner=activeRunner();
  try {if(playing&&!document.hidden) {
    if(replaying&&(recording||coupledRecording)){
      const target=Math.min(runner.clockElapsedS+realDt*scale,replayDuration);runner.seek(target);
      if(target>=replayDuration)playing=false;
    }else runner.advance(realDt,scale);
  }}catch(err){playing=false;toast('항해 계산을 일시정지했습니다: '+(err as Error).message);}
  const s=activeRunner().state;
  scene?.update({...s,hsM:mission.sea.hsM,periodS:mission.sea.periodS,fromDeg:mission.sea.fromDeg});
  if(now-hudAt>150){updateHud();hudAt=now;}
  if(Math.floor(now/1000)!==Math.floor((now-realDt*1000)/1000)&&scene){
    const stats=scene.stats();text('fps',fmt(stats.fps,0)+' FPS');
    const viewStatus=scene.getViewStatus();showSolarReading(viewStatus.solarReading);const cameraMode=viewStatus.cameraMode;document.querySelectorAll<HTMLElement>('.camera-switch button').forEach(b=>b.classList.toggle('active',b.dataset.camera===cameraMode));
    if(activeView==='harbor'){const guide=viewStatus.harborGuide;if(guide){$('harbor-north').style.transform='rotate('+guide.northAngleDeg+'deg)';$('harbor-scale-bar').style.width=guide.scalePixels+'px';text('harbor-scale',guide.scaleLengthM>=1000?fmt(guide.scaleLengthM/1000,1)+' km':guide.scaleLengthM+' m');}}
  }
}

function showSolarReading(reading:{utc:string;azimuthDeg:number;elevationDeg:number}|null){
  const output=$('lighting-reading');
  output.hidden=!reading;
  if(reading)text('lighting-reading',utcLabel(reading.utc)+' · 진북 방위 '+fmt(reading.azimuthDeg,1)+'° · 태양 고도 '+fmt(reading.elevationDeg,1)+'°');
}

async function openPorts(target:'departure'|'arrival') {
  portTarget=target;text('port-dialog-title',target==='departure'?'출발 항구 선택':'도착 항구 선택');
  $<HTMLDialogElement>('port-dialog').showModal();text('port-results','세계 항구 목록을 불러오는 중입니다…');
  $<HTMLInputElement>('port-search').value='';
  try{if(!ports)ports=(await getJSON<{ports:Port[]}>('./data/ports.json')).ports;renderPorts();}
  catch(err){text('port-results',(err as Error).message+' 닫고 다시 열어 재시도하세요.');}
}
function renderPorts() {
  if(!ports)return;const term=$<HTMLInputElement>('port-search').value.trim().toLocaleLowerCase();
  const preferred=['unlocode:KRPUS','unlocode:SGSIN','unlocode:NLRTM','unlocode:CNSHA','unlocode:JPOSA'];
  const found=(term?ports.filter(p=>[p.name,p.unlocode,p.country_code,...p.aliases].join(' ').toLocaleLowerCase().includes(term)):ports.filter(p=>preferred.includes(p.id))).slice(0,60);
  $('port-results').innerHTML=found.length?found.map(p=>'<button class="port-result" data-port-id="'+e(p.id)+'" '+(p.lat===null||p.lon===null?'disabled':'')+'><span><strong>'+e(p.name)+'</strong><small>'+e(p.country_code)+' · '+e(p.unlocode||p.id)+'</small></span><span>'+(p.lat===null?'좌표 없음':p.lat.toFixed(3)+'° / '+p.lon!.toFixed(3)+'°')+'</span></button>').join(''):'<p>검색 결과가 없습니다.</p>';
}
function selectPort(port:Port) {
  if(portTarget==='departure')selectedDeparture=port.id;else selectedArrival=port.id;
  text(portTarget+'-name',port.name);text(portTarget+'-code',port.unlocode||port.country_code);
  $('view-title').textContent=(selectedDeparture===route.departure.port.id?'부산':ports?.find(p=>p.id===selectedDeparture)?.name||'출발')+' → '+(selectedArrival===route.arrival.port.id?'싱가포르':ports?.find(p=>p.id===selectedArrival)?.name||'도착');
  $<HTMLDialogElement>('port-dialog').close();resetMission();switchView('plan');
  if(port.lat!==null&&port.lon!==null)setTimeout(()=>{if(activeView==='plan')focusMap(value=>value.focus(port.lat!,port.lon!,7));else map?.focus(port.lat!,port.lon!,7);},200);
}

async function checkSources() {
  if (!localForecast) {
    sourceState='unavailable';requestedCycle=null;
    text('source-top','보관 자료');text('forecast-cycle','실시간 예보 미연결');
    return;
  }
  try{
    const status=await getJSON<{cycle?:string;updated_at?:string;state?:string}>('/bridge/status');
    if(status.state!=='ready'||!status.cycle||!/^\d{8}T\d{2}$/.test(status.cycle))throw new Error('준비된 예보 판본 없음');
    requestedCycle=status.cycle;const cycleTime=Date.parse(status.cycle.slice(0,4)+'-'+status.cycle.slice(4,6)+'-'+status.cycle.slice(6,8)+'T'+status.cycle.slice(9)+':00:00Z');
    sourceState=(Date.now()-cycleTime)>18*3600000?'stale':'ready';
    text('source-top',sourceState==='stale'?'보관 예보 · 갱신 지연':'원자료 연결됨');
    text('forecast-cycle','NOAA '+requestedCycle+' · '+(sourceState==='stale'?'오래된 판본':'조회 가능'));
  }catch {sourceState='unavailable';requestedCycle=null;text('source-top','예보 자료 연결 안 됨');text('forecast-cycle','예보 없음');}
}

async function analyzeRoute() {
  if (!localForecast) { switchView('analysis'); toast(forecastAvailabilityNote); return; }
  if(!routeSupported()){toast('이 항구 쌍의 후보 항로가 없습니다.');return;}
  const token=++analyzeToken;const currentMission=structuredClone(mission);const speedKn=Number($<HTMLInputElement>('speed-plan').value);
  if(!Number.isFinite(speedKn)||speedKn<1||speedKn>ship.maxSpeedKn){toast('분석 속력을 1~'+ship.maxSpeedKn+' kn 범위로 입력하세요.');return;}
  analysis=null;
  switchView('analysis');$('wave-analysis').innerHTML='<div class="empty-state"><div class="loader"></div><h3>통과 시각의 예보를 읽고 있습니다.</h3><p id="analysis-progress">예보 판본 고정 · 원본 캐시 조회</p></div>';
  await checkSources();
  if(token!==analyzeToken||mission.id!==currentMission.id)return;
  if(!requestedCycle){$('wave-analysis').innerHTML='<div class="empty-state"><h3>실제 예보 자료를 연결하지 못했습니다.</h3><p>기존 로컬 서비스(8811)와 보관 자료가 필요합니다. 생성값이나 시나리오 파고를 예보로 표시하지 않습니다.</p><button id="retry-analysis" class="primary">다시 조회</button></div>';return;}
  const cycle=requestedCycle;const cumulative=[0];
  for(let i=1;i<route.waypoints.length;i++)cumulative.push(cumulative[i-1]+geodesicInverse(route.waypoints[i-1],route.waypoints[i]).distanceM);
  const indices=[...new Set(Array.from({length:8},(_,i)=>Math.round(i*(route.waypoints.length-1)/7)))];
  const samples:Analysis['samples']=[];const raw:PointForecast[]=[];let provider='',retrievedAt='';
  try{
    for(const index of indices) {
      if(token!==analyzeToken)return;
      const p=route.waypoints[index];const response=await getJSON<PointForecast>('/bridge/point?'+new URLSearchParams({lat:String(p.lat),lon:String(p.lon),cycle}));
      if(token!==analyzeToken||mission.id!==currentMission.id)return;
      assertForecastContext(response,p,cycle);
      raw.push(response);provider=response.provider;retrievedAt=response.retrieved_at;
      const whenUtc=new Date(Date.parse(currentMission.departureUtc)+cumulative[index]/(speedKn*KNOT_MPS)*1000).toISOString();
      samples.push({...sampleForecast(response,whenUtc),index,...p,distanceNm:cumulative[index]/1852});
      text('analysis-progress',samples.length+' / '+indices.length+' 지점 확인 · '+cycle+' 판본');
    }
    if(token!==analyzeToken)return;
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(raw)));
    if(token!==analyzeToken||mission.id!==currentMission.id)return;
    analysis={cycle,provider,retrievedAt,queriedAt:new Date().toISOString(),departureUtc:currentMission.departureUtc,shipId:currentMission.shipId,routeId:currentMission.routeId,speedKn,sourceSha256:Array.from(new Uint8Array(hash)).map(b=>b.toString(16).padStart(2,'0')).join(''),pointSnapshots:raw,samples};
    renderAnalysis();toast('8개 대표 지점을 각 통과 시각의 예보와 연결했습니다.');
  }catch(err){if(token===analyzeToken)$('wave-analysis').innerHTML='<div class="empty-state"><h3>예보 분석을 완료하지 못했습니다.</h3><p>'+e((err as Error).message)+'</p><button id="retry-analysis" class="primary">다시 조회</button></div>';}
}

const analysisMarkup=new WeakMap<HTMLElement,{markup:string;serialized:string}>();
function setAnalysisHTML(id:string,markup:string){
  const host=$(id),previous=analysisMarkup.get(host);
  // Loading/error states and user-modified details must still be replaced.
  if(previous?.markup===markup&&host.innerHTML===previous.serialized)return;
  host.innerHTML=markup;analysisMarkup.set(host,{markup,serialized:host.innerHTML});
}
function renderAnalysis() {
  analysisRenderedSpeed=$<HTMLInputElement>('speed-plan')?.value;
  if(activeView!=='analysis')return;
  const speed=Number($<HTMLInputElement>('speed-plan')?.value)||16;
  const comparison=[12,16,20].filter(v=>v<=ship.maxSpeedKn).map(v=>'<div class="comparison '+(v===speed?'selected':'')+'"><span>동일 후보 · '+v+' kn 가정</span><strong>'+fmt(route.distance_nm/v,1)+' <small>h</small></strong><p>정속 외해 통과시간<br/>가감속·기상 속력손실 제외</p></div>').join('');
  const forecast=analysis?'<div class="analysis-title"><div><span class="eyebrow">FORECAST ALONG PASSAGE</span><h3>통과 시각별 파랑</h3></div><span class="tiny-badge">8개 대표 검사점</span></div><div class="wave-chart">'+analysis.samples.map((s,i)=>'<div class="wave-bar"><strong>'+(s.hsM===null?'—':fmt(s.hsM,2))+'</strong><div style="height:'+Math.max(3,Math.min(130,(s.hsM||0)*45))+'px" class="'+(s.hsM===null?'missing':'')+'"></div><span>P'+String(i+1).padStart(2,'0')+'</span></div>').join('')+'</div><p class="micro muted">Hs [m] · '+e(analysis.provider)+' · '+e(analysis.cycle)+' · 0.25° / 6시간<br/>발행 시각 필드 미제공 · 사이클 시각과 수신 시각을 구분 · 수신 '+e(utcLabel(analysis.retrievedAt))+'</p><div class="table-wrap"><table><thead><tr><th>지점 / 누적 거리</th><th>예상 통과 UTC</th><th>Hs</th><th>주파랑 평균주기</th><th>상태</th></tr></thead><tbody>'+analysis.samples.map((s,i)=>'<tr><td>P'+(i+1)+' · '+fmt(s.distanceNm,0)+' nm</td><td>'+e(utcLabel(s.whenUtc))+'</td><td>'+(s.hsM===null?'—':fmt(s.hsM,2)+' m')+'</td><td>'+(s.periodS===null?'—':fmt(s.periodS,1)+' s')+'</td><td>'+(s.status==='ok'?'조회됨':s.status==='outside_horizon'?'예보 지평 밖':'결측 / 육지')+'</td></tr>').join('')+'</tbody></table></div><p class="micro muted">주파랑 평균주기(PERPW)는 첨두주기 Tp가 아닙니다. 예보 사이를 선형 보간하며 결측을 건너뛰거나 외삽하지 않습니다. 8개 지점만 검사했으므로 전체 항로의 해상 상태나 안전을 보증하지 않습니다.</p>':'<div class="analysis-empty"><h3>이 항로의 실제 예보를 확인하세요.</h3><p>왼쪽의 ‘통과 시각별 예보 분석’을 누르면 고정된 NOAA 판본에서 8개 대표 지점을 각각의 예상 통과 시각에 조회합니다.</p><p class="micro muted">외부 예보 · 자체 지역 예측 · 사용자 시각 시나리오는 서로 다른 자료입니다.</p></div>';
  setAnalysisHTML('wave-analysis','<div class="analysis-title"><div><span class="eyebrow">ROUTE ASSESSMENT</span><h3>하나의 후보, 다른 속력 가정</h3></div><span class="tiny-badge amber">안전·최적 판정 없음</span></div><div class="comparison-grid">'+comparison+'</div><div class="notice">항만 접속 간격 부산 '+fmt(route.departure.gap_nm,2)+' nm / 싱가포르 '+fmt(route.arrival.gap_nm,2)+' nm는 항행·거리·ETA에서 제외됩니다. 실시간 통항 제약·수심·교통분리대 미검증.</div>'+forecast+'<div class="report-actions"><button class="secondary" id="export-analysis">분석 JSON 내보내기</button><button class="secondary" id="export-csv">검사점 CSV</button><button class="secondary" id="print-report">보고서 인쇄 / PDF</button><span>연료·CO₂: 실선 성능 곡선 미확보</span></div>');
  setAnalysisHTML('candidate-host',routeComparisonPanel(candidateSet,selectedCandidateId,Number($<HTMLInputElement>('speed-plan').value),mission.departureUtc,ship.maxSpeedKn,candidateError));
  renderCoupledHost();renderEnvironment();renderWeather();
}

async function renderEvidence() {
  $('evidence-panel').innerHTML='<div class="empty-state"><div class="loader"></div><p>출처와 검증 범위를 확인 중입니다.</p></div>';
  const results=await Promise.allSettled([getJSON<Record<string,unknown>>('./data/audit.json'),localForecast ? getJSON<Record<string,any>>('/bridge/learning') : Promise.resolve(null),getJSON<Record<string,unknown>>('./data/sources/osm-pasir-panjang-receipt.json')]);
  if(activeView!=='evidence')return;
  const audit=results[0].status==='fulfilled'?results[0].value:null;
  const learning=results[1].status==='fulfilled'?results[1].value:null;
  const counts=learning?.queue?.counts_at_last_attempt;
  const stats=scene?.stats();
  $('evidence-panel').innerHTML='<div class="analysis-title"><div><span class="eyebrow">COVERAGE, NOT CLAIMS</span><h3>지원 범위와 검증 수준</h3></div><span class="tiny-badge">초기 구현</span></div><div class="evidence-grid"><article><small>세계 항구·시설 목록</small><strong>18,582</strong><p>234개 국가·지역<br/>좌표 보유 14,057 / 좌표 없음 4,525</p></article><article><small>보존한 선박 유형</small><strong>12 <em>종</em></strong><p>공개 제원 + 자체 절차형 형상<br/>CAD·실선 조종성 미검증</p></article><article><small>대표 항로</small><strong>1 <em>개</em></strong><p>40지점 외해 후보<br/>공식 접근수로·안전 입항 미평가</p></article></div><table><thead><tr><th>자료·기능</th><th>현재 범위</th><th>아직 필요한 증거</th></tr></thead><tbody><tr><td>항구 위치</td><td>UN/LOCODE 2025-1 + NGA WPI 확보본</td><td>현행 판본 갱신, 개별 중복·터미널 검토</td></tr><tr><td>항만 시설</td><td>부산 42 / Pasir Panjang 32 · 원 좌표 2D·3D 표시</td><td>전 항구·공식 도면 대조, 높이·해안 정합</td></tr><tr><td>수심·조위·UKC</td><td>미연결 / 안전 판정 미제공</td><td>해도 기준면·시점·동적 여유</td></tr><tr><td>해양 예보</td><td>NOAA GFS-Wave 캐시, Hs·주파랑·바람</td><td>해류·조위 미제공, 전지구 독립 정확도</td></tr><tr><td>선박 운동</td><td>항해: 고정 0.05 s 미보정 응답 · 별도 KVLCC2 L7 선회 비교</td><td>실선 계수·정지·선회·파랑 시험</td></tr><tr><td>시각 품질</td><td>PBR·곡면 선체·수면·항적·4시점</td><td>동일시점 사진·CAD 대조, 전문가 평가</td></tr></tbody></table><div class="analysis-title spaced"><div><span class="eyebrow">LEARNING OPERATIONS</span><h3>보정 모델과 승급 조건</h3></div><span class="tiny-badge amber">'+(learning?.active_model?.artifact_valid?'모델 파일 검증됨 · 적용 범위 별도':'보정 미적용')+'</span></div>'+
    (learning?'<div class="learning-summary"><div><small>최근 학습 시도</small><strong>'+e(learning.queue?.updated_at?utcLabel(learning.queue.updated_at):'기록 없음')+'</strong></div><div><small>당시 적격 표본</small><strong>'+e(counts?.eligible?.toLocaleString('ko-KR')??'—')+' / '+e(counts?.queried?.toLocaleString('ko-KR')??'—')+'</strong></div><div><small>신규 평가 후보 블록</small><strong>'+e(learning.new_period?.candidate_blocks??'—')+' / 4 × 72h</strong></div></div><p>현재 대기: '+e(learning.queue?.status)+' · 시간·관측소 분리 평가에 필요한 새 자료가 부족합니다.</p><p class="micro muted">조회 '+e(utcLabel(learning.checked_at))+' · 지역 L1 Hs 전용. 후보 블록 수집량은 품질 통과나 독립 미래 성적이 아닙니다.</p><details><summary>미승급 이유와 실제 상태 원문</summary><pre>'+e(JSON.stringify({reasons:learning.queue?.reasons,last_evaluation:learning.last_evaluation,new_period:learning.new_period,active_model:learning.active_model,policy:learning.policy},null,2))+'</pre></details>':'<div class="notice">학습 관제 서비스 연결 실패. 마지막 상태를 현재 성과로 대체하지 않습니다.</div>')+
    '<div class="analysis-title spaced"><div><span class="eyebrow">RENDERING MEASUREMENT</span><h3>현재 장면의 실제 성능</h3></div></div><p>'+(stats?e(JSON.stringify(stats)):'WebGL 측정 불가')+'</p><p class="micro muted">브라우저 장면 계측이며 1080p 대표 장비 수용시험과 별도입니다. 백그라운드·지도·다른 탭 전환 시 계측 조건이 달라집니다.</p><details><summary>원본 자산 판본·SHA·사용권</summary><pre>'+e(JSON.stringify(audit,null,2))+'</pre></details><p class="micro muted">원본의 과거 시험 기록 1,027 / 과학 91은 V2 재실행 성적이 아닙니다. 독립 미래 검증·실선 시험·산업 인증·공개 서비스는 미완료입니다.</p><details><summary>새 실제 터미널 OSM 수입 영수증</summary><pre>'+e(JSON.stringify(results[2].status==='fulfilled'?results[2].value:{status:'unavailable'},null,2))+'</pre></details><a href="./data/audit.json" download>원 수입 출처</a> · <a href="./data/build.json" download>현재 소스·전체 자산 판본</a>';
}

async function saveRecord() {
  if(!routeSupported()){toast('지원되는 항로를 먼저 선택하세요.');return;}
  if(weatherAbort){toast('기상 비교 조회를 마친 후 저장하거나 취소하세요.');return;}
  if(weatherLoaded&&!sameWeatherContext(weatherLoaded.evidence.context,weatherContext())){toast('현재 조건으로 기상 비교를 다시 조회하세요.');return;}
  let environment=null;
  try{const report=environmentReport();if(report&&currentPack)environment=environmentArchive(currentPack,report);}catch(err){toast((err as Error).message);return;}
  if(environmentAbort){toast('지형류 자료를 읽은 후 저장하거나 읽기를 취소하세요.');return;}
  recording=engine.exportRecord();
  const isCoupled=dynamicsMode==='coupled-v2'&&!!coupledEngine;
  coupledRecording=isCoupled?coupledEngine!.exportRecord():null;
  const archive={
    schemaVersion:'poseidon-archive/1',
    savedAt:new Date().toISOString(),
    record:recording,
    ...(coupledRecording?{coupledRecord:coupledRecording}:{}),
    analysis,
    environment,
    weatherStudy:weatherLoaded?.evidence||null,
    provenance:{build:buildManifest,candidateSetSha256:candidateSet?.sha256||null,mode:import.meta.env.DEV?'development':'built'},
    rendering:scene?.stats(),
    limits:isCoupled?['parametric_coupled_3dof_not_sea_trial','scenario_wind_wave_direction','network_segment_only','no_ukc_assessment']:['uncalibrated_manoeuvring','visual_sea_scenario','network_segment_only','no_ukc_assessment']
  };
  const json=JSON.stringify(archive,null,2);
  try{localStorage.setItem('poseidon-v2:last-record',json);toast('브라우저에 저장하고 JSON 파일로 내보냈습니다.');}catch {toast('브라우저 저장 공간 부족 · JSON 파일은 내보냅니다.');}
  download('poseidon-voyage-'+new Date().toISOString().slice(0,10)+'.json',json);
}
function startReplay(record:SimulationRecord, storedAnalysis:Analysis|null=null,storedEnvironment:Awaited<ReturnType<typeof restoreEnvironment>>|null=null,storedWeather:LoadedWeather|null=null,storedCoupled:CoupledSimulationRecord|null=null) {
  const candidate=candidateFor(record.mission.routeId);
  const checked=validateArchiveRecord(record,ships,candidate.route.waypoints,candidate.id);
  const restored=Engine.replay(checked,{atStart:true});
  const checkedCoupled=storedCoupled?validateCoupledArchiveRecord(storedCoupled,ships,candidate.route.waypoints,candidate.id):null;
  const restoredCoupled=checkedCoupled?CoupledVoyageEngine.replay(checkedCoupled,{atStart:true,currentPack:storedEnvironment?.pack||null}):null;
  cancelWeather();weatherLoaded=storedWeather;weatherInstantHours=0;weatherInstantError=null;weatherError=null;if(storedWeather)weatherThresholds={...storedWeather.report.thresholds};
  cancelEnvironment();currentPack=storedEnvironment?.pack||null;currentSelectedUtc=storedEnvironment?.report.selectedUtc||'';environmentError=null;
  route=candidate.route;selectedCandidateId=candidate.id;syncRouteChoice();map?.setRoute(route.waypoints);if(candidateSet)map?.showCandidates(candidateSet.candidates,selectedCandidateId);
  importToken++;recording=checked;engine=restored;
  coupledRecording=checkedCoupled;
  if(checkedCoupled&&restoredCoupled){
    dynamicsMode='coupled-v2';coupledForcing={...checkedCoupled.forcing};coupledEngine=restoredCoupled;
    replayDuration=checkedCoupled.cursor.tick*.05+checkedCoupled.cursor.remainderS;
  }else{
    dynamicsMode='nomoto-v1';coupledEngine=new CoupledVoyageEngine(toShipSpec(ships.find(s=>s.id===checked.ship.id)!),checked.mission,candidate.route.waypoints,coupledForcing,currentPack);
    replayDuration=checked.cursor.tick*.05+checked.cursor.remainderS;
  }
  mission=checked.mission;ship=ships.find(s=>s.id===checked.ship.id)!;
  replaying=true;playing=false;analysis=storedAnalysis;analyzeToken++;seekToken++;
  selectedDeparture='unlocode:KRPUS';selectedArrival='unlocode:SGSIN';
  text('departure-name','부산 · Busan');text('arrival-name','싱가포르 · Singapore');
  text('departure-code','KR PUS');text('arrival-code','SG SIN');text('view-title','부산 → 싱가포르');
  $('unsupported').classList.add('hidden');$<HTMLButtonElement>('run').disabled=false;$<HTMLButtonElement>('analyze').disabled=false;
  const startState=activeRunner().state;
  scene?.setShip(ship,mission.draftM);scene?.setMissionOrigin(startState.lat,startState.lon,mission.departureUtc);
  syncBoardingReference();
  $<HTMLSelectElement>('ship-select').value=ship.id;$<HTMLInputElement>('draft').value=String(mission.draftM);
  $<HTMLInputElement>('departure-time').value=localValue(mission.departureUtc,Number($<HTMLSelectElement>('timezone').value));
  $<HTMLInputElement>('sea-height').value=String(mission.sea.hsM);text('hs-input',fmt(mission.sea.hsM));
  $<HTMLSelectElement>('sea-period').value=String(mission.sea.periodS);$<HTMLSelectElement>('sea-direction').value=String(mission.sea.fromDeg);
  text('ship-heading',ship.name);text('ship-subtitle',ship.type+' · 저장된 제원');
  text('utc-value',utcLabel(mission.departureUtc));
  restoreInputs();
  if(storedAnalysis){
    $<HTMLInputElement>('speed-plan').value=String(storedAnalysis.speedKn);
    text('forecast-cycle','저장된 NOAA '+storedAnalysis.cycle+' 판본');
  }else text('forecast-cycle','저장 기록 · 예보 없음');
  if(storedEnvironment)$<HTMLInputElement>('speed-plan').value=String(storedEnvironment.report.speedKn);
  if(storedWeather)$<HTMLInputElement>('speed-plan').value=String(storedWeather.report.context.speedKn);
  $('replay-bar').classList.remove('hidden');$<HTMLInputElement>('replay-seek').max=String(replayDuration);
  $<HTMLInputElement>('replay-seek').step='.05';
  switchView('helm');updateHud();toast('기록을 검증했습니다. 재생 버튼으로 저장된 조작을 재현합니다.');
}
async function seekReplay(target:number) {
  playing=false;const token=++seekToken;const runner=activeRunner();
  if(target<runner.clockElapsedS)runner.seek(0);
  while(runner.clockElapsedS<target){
    if(token!==seekToken||!replaying)return;
    runner.seek(Math.min(target,runner.clockElapsedS+100));updateHud();
    await new Promise(resolve=>setTimeout(resolve,0));
  }
}
async function loadArchive(value:any, token=++importToken) {
  if(weatherAbort){cancelWeather();renderWeather();}
  if(token!==importToken)return;
  if(value?.schemaVersion!=='poseidon-archive/1')throw new Error('지원하지 않는 항해 파일 형식입니다.');
  if(value.provenance?.build?.sourceTreeSha256&&buildManifest?.sourceTreeSha256&&value.provenance.build.sourceTreeSha256!==buildManifest.sourceTreeSha256)
    throw new Error('기록의 코드 판본이 다릅니다. 해당 V2 백업 판본에서 재생하세요.');
  const restoredRoute=candidateFor(value.record?.mission?.routeId);
  if((restoredRoute.id!==ROUTE_ID||value.provenance?.candidateSetSha256)&&value.provenance?.candidateSetSha256!==candidateSet?.sha256)throw new Error('저장 후보 목록의 판본이 다릅니다.');
  const record=validateArchiveRecord(value.record,ships,restoredRoute.route.waypoints,restoredRoute.id);
  let checked:Analysis|null=null;
  if(value.analysis){
    const a=value.analysis;
    if(a.shipId!==record.ship.id||a.routeId!==record.mission.routeId||a.departureUtc!==record.mission.departureUtc||
      !/^\d{8}T(00|06|12|18)$/.test(a.cycle)||!Number.isFinite(a.speedKn)||a.speedKn<1||a.speedKn>record.ship.maxSpeedKn||
      !Array.isArray(a.pointSnapshots)||a.pointSnapshots.length!==8||!Array.isArray(a.samples)||a.samples.length!==8||
      typeof a.provider!=='string'||a.provider.length>300||!Number.isFinite(Date.parse(a.retrievedAt))||!Number.isFinite(Date.parse(a.queriedAt)))
      throw new Error('저장된 예보와 항해 설정의 판본이 일치하지 않습니다.');
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(a.pointSnapshots)));
    if(token!==importToken)return;
    const digest=Array.from(new Uint8Array(hash)).map(b=>b.toString(16).padStart(2,'0')).join('');
    if(digest!==a.sourceSha256)throw new Error('저장 예보의 SHA가 일치하지 않습니다.');
    let distance=0;const cumulative=[0];for(let i=1;i<restoredRoute.route.waypoints.length;i++){distance+=geodesicInverse(restoredRoute.route.waypoints[i-1],restoredRoute.route.waypoints[i]).distanceM;cumulative.push(distance);}
    const samples=a.pointSnapshots.map((point:PointForecast,i:number)=>{
      const index=Math.round(i*(restoredRoute.route.waypoints.length-1)/7),p=restoredRoute.route.waypoints[index];
      assertForecastContext(point,p,a.cycle);
      if(!Array.isArray(point.items)||point.items.length>1000||point.items.some((x,j)=>!x.values||!Number.isFinite(Date.parse(x.valid_time))||(j>0&&Date.parse(x.valid_time)<=Date.parse(point.items[j-1].valid_time))))
        throw new Error('저장 예보 좌표·시각 축이 올바르지 않습니다.');
      const whenUtc=new Date(Date.parse(a.departureUtc)+cumulative[index]/(a.speedKn*KNOT_MPS)*1000).toISOString();
      return {...sampleForecast(point,whenUtc),index,...p,distanceNm:cumulative[index]/1852};
    });
    checked={cycle:a.cycle,provider:a.provider,retrievedAt:a.retrievedAt,queriedAt:a.queriedAt,departureUtc:a.departureUtc,shipId:a.shipId,routeId:a.routeId,speedKn:a.speedKn,sourceSha256:digest,pointSnapshots:a.pointSnapshots,samples};
  }
  // Saved external data remains a dated snapshot; a matching self-contained SHA is
  // integrity checking, not proof that an arbitrary imported file came from NOAA.
  const environment=value.environment==null?null:await restoreEnvironment(value.environment,environmentSha(),record.mission,record.ship.maxSpeedKn,restoredRoute.route.waypoints);
  if(environment&&checked&&environment.report.speedKn!==checked.speedKn)throw new Error('파랑과 지형류의 계획 속력이 다릅니다.');
  if(value.weatherStudy&&!candidateSet)throw new Error('고정 후보 목록을 먼저 확인하세요.');
  const weather=value.weatherStudy==null?null:await restoreWeatherEvidence(value.weatherStudy,candidateSet!,record.mission,record.ship.maxSpeedKn,()=>token===importToken);
  if(weather&&(checked&&weather.report.context.speedKn!==checked.speedKn||environment&&weather.report.context.speedKn!==environment.report.speedKn))throw new Error('저장된 분석의 계획 속력이 다릅니다.');
  let coupledChecked:CoupledSimulationRecord|null=null;
  if(value.coupledRecord!=null){
    coupledChecked=validateCoupledArchiveRecord(value.coupledRecord,ships,restoredRoute.route.waypoints,restoredRoute.id);
    if(coupledChecked.ship.id!==record.ship.id||coupledChecked.mission.id!==record.mission.id||coupledChecked.mission.departureUtc!==record.mission.departureUtc)
      throw new Error('저장된 결합 동역학 기록의 임무 설정이 기본 기록과 일치하지 않습니다.');
    if(coupledChecked.forcing.currentMode==='geostrophic_pack'&&coupledChecked.currentPackSha256!==null&&(!environment||environment.pack.sha256!==coupledChecked.currentPackSha256))
      throw new Error('지형류 결합 기록을 재생하려면 동일한 SHA-256의 지형류 보관 자료가 함께 저장되어야 합니다.');
  }
  if(token===importToken)startReplay(record,checked,environment,weather,coupledChecked);
}
function exportAnalysis(csv=false) {
  if(!analysis){toast('먼저 실제 예보 분석을 실행하세요.');return;}
  if(csv){download('poseidon-passage.csv','\uFEFFindex,lat,lon,passage_utc,distance_nm,hs_m,primary_period_s,status,cycle\n'+analysis.samples.map(s=>[s.index,s.lat,s.lon,s.whenUtc,s.distanceNm,s.hsM??'',s.periodS??'',s.status,analysis!.cycle].join(',')).join('\n'),'text/csv;charset=utf-8');}
  else download('poseidon-analysis.json',JSON.stringify({schemaVersion:'poseidon-analysis/1',mission,analysis,routeScope:route.scope,limitations:route.limitations},null,2));
}

function bindEvents() {
  document.querySelectorAll<HTMLElement>('[data-view]').forEach(b=>b.onclick=()=>switchView(b.dataset.view!));
  document.querySelectorAll<HTMLElement>('[data-camera]').forEach(b=>b.onclick=()=>{scene?.setCamera(b.dataset.camera as 'follow');document.querySelectorAll('[data-camera]').forEach(x=>x.classList.toggle('active',x===b));});
  $('route-choice').onchange=()=>selectCandidate($<HTMLSelectElement>('route-choice').value);
  $('weather-host').onsubmit=event=>{const id=(event.target as HTMLElement).id;if(id==='weather-instant-form'){event.preventDefault();applyWeatherInstant(event.target as HTMLFormElement);return;}if(id!=='weather-threshold-form')return;event.preventDefault();applyWeatherThresholds(event.target as HTMLFormElement);};
  $('weather-host').onchange=event=>{const input=event.target as HTMLSelectElement;if(input.id==='weather-table-route'){weatherTableRoute=Number(input.value);renderWeather();$('weather-points').setAttribute('open','');}};
  $('weather-host').onclick=event=>{const id=(event.target as HTMLElement).closest('button')?.id;if(id==='weather-run')void queryWeather();if(id==='weather-cancel'){cancelWeather();weatherError='기상 비교 조회를 취소했습니다.';renderWeather();}if(id==='weather-json')exportWeather();if(id==='weather-csv')exportWeather(true);if(id==='weather-kinematics-csv')exportWeather('kinematics-csv');};
  $('candidate-host').onclick=event=>{const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button');if(button?.dataset.candidateId)selectCandidate(button.dataset.candidateId);if(button?.id==='candidate-retry')void loadCandidates();if(button?.id==='candidate-map'){switchView('plan');focusMap(value=>value.fitCandidates());}if(button?.id==='candidate-json')exportCandidates();if(button?.id==='candidate-csv')exportCandidates(true);};
  $('scene-lighting').onchange=()=>{
    const voyage=$<HTMLSelectElement>('scene-lighting').value==='voyage';
    scene?.setLightingMode(voyage?'voyage':'studio');
    showSolarReading(scene?.getViewStatus().solarReading??null);
    text('lighting-note',voyage?'관람 위치와 항해 UTC 기준 맑은 하늘입니다. 야간 등화는 일반 동력 항행을 가정한 모형 배치입니다.':'선박 간 비교에 같은 빛을 사용합니다.');
  };
  $('quality').onchange=()=>scene?.setQuality($<HTMLSelectElement>('quality').value as 'standard'|'high');
  $('ship-select').onchange=()=>{ship=ships.find(s=>s.id===$<HTMLSelectElement>('ship-select').value)!;$<HTMLInputElement>('draft').value=String(ship.designDraftM??Number(Math.min(14,Math.max(1.8,ship.lengthM*.035)).toFixed(1)));$<HTMLInputElement>('speed-plan').max=String(ship.maxSpeedKn);$<HTMLInputElement>('speed-plan').value=String(Math.min(16,ship.maxSpeedKn));resetMission();refreshHarborScale();};
  ['draft','departure-time','sea-period','sea-direction','dynamics-mode','coupled-guidance-mode','coupled-wave-mode','coupled-current-mode','coupled-current-speed','coupled-current-towards','coupled-wind-mode','coupled-wind-speed','coupled-wind-from'].forEach(id=>$(id).onchange=resetMission);
  $('timezone').onchange=()=>{$<HTMLInputElement>('departure-time').value=localValue(mission.departureUtc,Number($<HTMLSelectElement>('timezone').value));text('utc-value',utcLabel(mission.departureUtc));};
  $('sea-height').oninput=()=>text('hs-input',$<HTMLInputElement>('sea-height').value);$('sea-height').onchange=resetMission;
  const speedChanged=()=>{if(analysisRenderedSpeed===$<HTMLInputElement>('speed-plan').value)return;importToken++;analysis=null;analyzeToken++;invalidateWeather();renderAnalysis();};
  $('speed-plan').oninput=speedChanged;$('speed-plan').onchange=speedChanged;
  $('reset-mission').onclick=resetMission;
  $('run').onclick=()=>{const r=activeRunner();playing=!playing;if(playing&&!replaying&&r.state.controls.throttle===0)r.control({throttle:.65});lastFrame=performance.now();updateHud();};
  $('time-scale').onchange=()=>{scale=Number($<HTMLSelectElement>('time-scale').value);};
  $('throttle').oninput=()=>{if(replaying)return toast('저장 기록 재생 중입니다. 재생을 종료하면 조종할 수 있습니다.');activeRunner().control({throttle:Number($<HTMLInputElement>('throttle').value)/100});updateHud();};
  $('rudder').oninput=()=>{if(replaying)return;activeRunner().control({rudderDeg:Number($<HTMLInputElement>('rudder').value),autopilot:false});updateHud();};
  $('autopilot').onclick=()=>{if(replaying)return;const r=activeRunner();r.control({autopilot:!r.state.controls.autopilot});updateHud();};
  $('stop-engine').onclick=()=>{if(replaying)return;activeRunner().control({throttle:0});updateHud();};
  $('analyze').onclick=()=>void analyzeRoute();
  $('departure-port').onclick=()=>void openPorts('departure');$('arrival-port').onclick=()=>void openPorts('arrival');
  $('close-dialog').onclick=()=>$<HTMLDialogElement>('port-dialog').close();
  $('port-search').oninput=renderPorts;
  $('port-results').onclick=event=>{const target=(event.target as HTMLElement).closest<HTMLButtonElement>('[data-port-id]');if(target&&!target.disabled){const p=ports?.find(p=>p.id===target.dataset.portId);if(p)selectPort(p);}};
  $('restore-route').onclick=()=>{selectedDeparture='unlocode:KRPUS';selectedArrival='unlocode:SGSIN';text('departure-name','부산 · Busan');text('arrival-name','싱가포르 · Singapore');text('departure-code','KR PUS');text('arrival-code','SG SIN');text('view-title','부산 → 싱가포르');resetMission();map?.fit();};
  $('map-fit').onclick=()=>focusMap(value=>value.fit());
  ['busan','singapore'].forEach(port=>{
    $('harbor-'+port).onclick=()=>void selectHarbor(port as 'busan','plan');
    $('harbor3d-'+port).onclick=()=>void selectHarbor(port as 'busan');
  });
  $('harbor3d-overview').onclick=()=>scene?.setHarborView(true);
  $('harbor-scale-ship').onclick=()=>{harborScaleOn=!harborScaleOn;refreshHarborScale();};
  $('boarding-reference-toggle').onclick = () => {
    boardingReferenceEnabled = !boardingReferenceEnabled;
    if (boardingReferenceEnabled && scene?.getViewStatus().cameraMode === 'bridge') {
      document.querySelector<HTMLButtonElement>('[data-camera="orbit"]')?.click();
    }
    syncBoardingReference();
  };
  $('find-boarding-reference').onclick = () => {
    document.querySelector<HTMLButtonElement>('[data-camera="overview"]')?.click();
  };
  $('board-ship').onclick = async () => {
    if (!boardingSupportFor(ship.id)?.entry) return;
    const button = $<HTMLButtonElement>('board-ship');
    setBridgeBoardingHint(false);
    button.disabled = true;
    const boardingShip = ship;
    const runner = activeRunner();
    const state = runner.state;
    const bowHeadingDeg = boardingSupportFor(boardingShip.id)?.bearing ? state.headingDeg : undefined;
    const nextRoutePoint=boardingShip.id==='berlin'&&!state.complete?route.waypoints[state.routeIndex]:undefined;
    const boardingState = {
      utc: runner.elapsedUtc,
      replay: replaying,
      mode: dynamicsMode === 'coupled-v2' ? 'Coupled v2' : 'Nomoto v1',
      headingDeg: state.headingDeg,
      routeSummary:boardingShip.id==='berlin'?{
        label:candidateSet?.candidates.find(candidate=>candidate.id===selectedCandidateId)?.label ?? '기본 거리 후보',
        distanceNm:route.distance_nm,
        referenceGaps:route.scope==='network_segment_only'&&route.departure.scope==='reference_gap_not_navigated'&&route.arrival.scope==='reference_gap_not_navigated'
          ? {departureNm:route.departure.gap_nm,arrivalNm:route.arrival.gap_nm}
          : undefined,
        departure:route.departure.port.name,
        arrival:route.arrival.port.name,
        waypointCount:route.waypoints.length,
        nextPointIndex:nextRoutePoint?state.routeIndex:null,
        nextPoint:nextRoutePoint?{lat:nextRoutePoint.lat,lon:nextRoutePoint.lon}:null,
      }:undefined,
      stwKn: dynamicsMode === 'coupled-v2' && coupledEngine ? coupledEngine.telemetry.stwKn : state.speedMps / KNOT_MPS,
    };
    const wasPlaying = playing;
    playing = false;
    scene?.setActive(false);
    updateHud();
    const restore = (toHelm = false) => {
      playing = wasPlaying;
      if (toHelm) {
        switchView('helm');
        document.querySelector<HTMLButtonElement>('[data-camera="bridge"]')?.click();
      }
      scene?.setActive(activeView === 'helm' || activeView === 'harbor');
      button.disabled = false;
      updateHud();
      if (toHelm) {
        $(replaying?'replay-seek':'rudder').focus();
        setBridgeBoardingHint(true);
      } else button.focus();
    };
    const showError = () => toast('내부 공간을 열지 못했습니다. 다시 시도해 주세요.');
    try {
      const {openShipInterior} = await import('./ship-interior');
      openShipInterior(boardingShip, restore, showError, bowHeadingDeg, boardingState);
    } catch {
      restore();
      showError();
    }
  };
  $('harbor-exit').onclick=()=>{switchView('helm');text('scene-note','공개 제원 참조 · 추정 형상');updateHud();};
  ['save-top','save-bottom'].forEach(id=>$(id).onclick=()=>void saveRecord());
  $('replay-last').onclick=async()=>{try{const saved=localStorage.getItem('poseidon-v2:last-record');if(!saved)throw new Error('저장된 항해가 없습니다. 먼저 항해 기록을 저장하세요.');await loadArchive(JSON.parse(saved));}catch(err){toast((err as Error).message);}};
  $('import-record').onclick=()=>$<HTMLInputElement>('record-file').click();
  $('record-file').onchange=async()=>{const file=$<HTMLInputElement>('record-file').files?.[0];if(!file)return;const token=++importToken;if(weatherAbort){cancelWeather();renderWeather();}try{if(file.size>5_000_000)throw new Error('항해 파일은 5 MB 이하만 지원합니다.');const contents=await file.text();if(token!==importToken)return;await loadArchive(JSON.parse(contents),token);}catch(err){if(token===importToken)toast('기록 거부: '+(err as Error).message);}finally{if($<HTMLInputElement>('record-file').files?.[0]===file)$<HTMLInputElement>('record-file').value='';}};
  $('replay-seek').oninput=()=>{void seekReplay(Number($<HTMLInputElement>('replay-seek').value));};
  $('exit-replay').onclick=()=>{resetMission();toast('새 항해로 돌아왔습니다.');};
  $('maneuver-panel').oninput=event=>{if((event.target as HTMLElement).closest('#command-form'))commandDraft=readCommandDraft($('command-form') as HTMLFormElement);if((event.target as HTMLElement).closest('#forcing-form'))forcingInputDraft=readForcingDraft($('forcing-form') as HTMLFormElement);if((event.target as HTMLElement).closest('#response-form'))responseDraft=readResponseDraft($('response-form') as HTMLFormElement);};
  $('maneuver-panel').onsubmit=event=>{if((event.target as HTMLElement).id==='forcing-form'){event.preventDefault();stopForcing();forcingInputDraft=readForcingDraft(event.target as HTMLFormElement);try{startForcing(parseForcingDraft(forcingInputDraft));}catch(e){forcingError=(e as Error).message;}renderForcing();return;}if((event.target as HTMLElement).id==='response-form'){event.preventDefault();stopResponse();responseDraft=readResponseDraft(event.target as HTMLFormElement);try{startResponse(parseResponseDraft(responseDraft));}catch(e){responseError=(e as Error).message;}renderResponse();return;}if((event.target as HTMLElement).id==='command-form'){event.preventDefault();stopCommand();commandDraft=readCommandDraft(event.target as HTMLFormElement);try{startCommand(parseCommandDraft(commandDraft));}catch(e){commandError=(e as Error).message;}renderCommand();return;}if((event.target as HTMLElement).id==='hydro-form'){event.preventDefault();stopHydro();try{const f=new FormData(event.target as HTMLFormElement),value=(key:string)=>{const x=f.get(key);if(typeof x!=='string'||!x.trim())throw Error('N0를 포함한 모든 유체력 입력을 명시하세요.');return Number(x);};const keys=['initialSpeedKmh','rpm','rudderDeg','densityKgM3','durationS','propellerYawMomentNm'] as const;startHydro(Object.fromEntries(keys.map(k=>[k,value(k)])) as HydroInput);}catch(e){hydroError=(e as Error).message;}renderHydro();return;}if((event.target as HTMLElement).id==='planar-form'){event.preventDefault();stopPlanar();try{const f=new FormData(event.target as HTMLFormElement),value=(key:string)=>{const x=f.get(key);if(typeof x!=='string'||!x.trim())throw Error('모든 관성·힘 입력을 채워 주세요.');return Number(x);};const keys=['massKg','xCgM','yawRadiusM','densityKgM3','uMps','vMps','yawDegS','xN','yN','originMomentNm','durationS'] as const;startPlanar(Object.fromEntries(keys.map(k=>[k,value(k)])) as PlanarInput);}catch(e){planarError=(e as Error).message;}renderPlanar();return;}if((event.target as HTMLElement).id==='surge-form'){event.preventDefault();try{const f=new FormData(event.target as HTMLFormElement),read=(k:string)=>{const v=f.get(k);if(typeof v!=='string'||!v.trim())throw Error('모든 구속 종운동 입력을 채워 주세요.');return Number(v);};const next=surgeStudy({speedKmh:read('speedKmh'),reverseRpm:read('reverseRpm'),densityKgM3:read('densityKgM3'),durationS:read('durationS')});surgeResult=next;surgeError=null;}catch(error){surgeError=(error as Error).message;}renderSurge();return;}if((event.target as HTMLElement).id!=='hull-form')return;event.preventDefault();try{const form=new FormData(event.target as HTMLFormElement);const number=(key:string)=>{const value=form.get(key);if(typeof value!=='string'||!value.trim())throw new Error('모든 속도 입력을 채워 주세요.');return Number(value);};const next=lowSpeedHull(form.get('model'),{uMps:number('uMps'),vMps:number('vMps'),yawRadS:number('yawRadS')});hullResult=next;hullError=null;}catch(err){hullError=(err as Error).message;}renderHull();};
  $('maneuver-panel').onchange=event=>{const input=event.target as HTMLSelectElement;if(input.id==='hull-preset'&&Object.hasOwn(HULL_PRESETS,input.value)){const {uMps,vMps,yawRadS}=HULL_PRESETS[input.value as keyof typeof HULL_PRESETS];hullResult=lowSpeedHull(hullResult.model.id,{uMps,vMps,yawRadS});hullError=null;renderHull();}if(input.id==='hull-model'){hullResult=lowSpeedHull(input.value,hullResult.input);hullError=null;renderHull();}if(input.id==='mmg-scenario'){cancelMmg();mmgScenarioId=resolveMmgScenario(input.value).id;mmgResult=null;mmgStudy=null;renderMmg();}if(input.id==='mmg-zigzag-case'){mmgCaseDeg=Number(input.value);renderMmg();}if(input.id==='mmg-control-preset'){mmgControlId=resolveMmgControlId(input.value);mmgResult=mmgStudy?.benchmarks.find(b=>b.controls.id===mmgControlId)||null;renderMmg();}if(input.id==='mmg-force-axis'&&['0','1','2'].includes(input.value)){mmgForceAxis=Number(input.value) as 0|1|2;renderMmg();}};
  $('maneuver-panel').onclick=event=>{const id=(event.target as HTMLElement).closest('button')?.id;const action=(event.target as HTMLElement).closest<HTMLButtonElement>('button');if(id==='open-research-record'){workbench?.select('research',true);return;}if(id==='forcing-cancel'){stopForcing();forcingError='외력계산을취소했습니다.';renderForcing();}if(id==='forcing-json'&&forcingResult){if(typeof buildManifest?.sourceTreeSha256==='string')download('poseidon-hydro-environment.json',JSON.stringify({...forcingResult,provenance:{build:buildManifest}},null,2));else toast('코드판본을불러온뒤내보내세요.');}if(id==='forcing-csv'&&forcingResult){const fingerprint=buildManifest?.sourceTreeSha256;if(typeof fingerprint==='string')download('poseidon-hydro-environment.csv',hydroEnvironmentCsv(forcingResult,fingerprint),'text/csv;charset=utf-8');else toast('코드판본을불러온뒤내보내세요.');}if(id==='response-add'||action?.dataset.responseRemove!==undefined){stopResponse();responseDraft=readResponseDraft($('response-form') as HTMLFormElement);if(id==='response-add'&&responseDraft.commands.length<12)responseDraft.commands.push({durationS:'30',rpm:'0',rudderDeg:'0'});else if(action?.dataset.responseRemove!==undefined&&responseDraft.commands.length>1)responseDraft.commands.splice(Number(action.dataset.responseRemove),1);responseError=null;renderResponse();return;}if(id==='response-cancel'){stopResponse();responseError='기관 응답 계산을 취소했습니다.';renderResponse();}if(id==='response-json'&&responseResult){if(typeof buildManifest?.sourceTreeSha256==='string')download('poseidon-hydro-actuator-study.json',JSON.stringify({...responseResult,provenance:{build:buildManifest}},null,2));else toast('코드판본을 불러온 뒤 내보내세요.');}if(id==='response-csv'&&responseResult){const fingerprint=buildManifest?.sourceTreeSha256;if(typeof fingerprint==='string')download('poseidon-hydro-actuator-study.csv',hydroActuatorCsv(responseResult,fingerprint),'text/csv;charset=utf-8');else toast('코드판본을 불러온 뒤 내보내세요.');}if(id==='command-add'||action?.dataset.commandRemove!==undefined){stopCommand();commandDraft=readCommandDraft($('command-form') as HTMLFormElement);if(id==='command-add'&&commandDraft.commands.length<12)commandDraft.commands.push({durationS:'30',rpm:'0',rudderDeg:'0',propellerYawMomentNm:''});else if(action?.dataset.commandRemove!==undefined&&commandDraft.commands.length>1)commandDraft.commands.splice(Number(action.dataset.commandRemove),1);commandError=null;renderCommand();return;}if(id==='command-cancel'){stopCommand();commandError='명령 시간표 계산을 취소했습니다.';renderCommand();}if(id==='command-json'&&commandResult){if(typeof buildManifest?.sourceTreeSha256==='string')download('poseidon-hydro-command-plan.json',JSON.stringify({...commandResult,provenance:{build:buildManifest}},null,2));else toast('코드판본을 불러온 뒤 내보내세요.');}if(id==='command-csv'&&commandResult){const fingerprint=buildManifest?.sourceTreeSha256;if(typeof fingerprint==='string')download('poseidon-hydro-command-plan.csv',hydroCommandCsv(commandResult,fingerprint),'text/csv;charset=utf-8');else toast('코드판본을 불러온 뒤 내보내세요.');}if(id==='hydro-cancel'){stopHydro();hydroError='유체력 계산을 취소했습니다.';renderHydro();}if(id==='hydro-json'&&hydroResult)download('poseidon-published-hydro.json',JSON.stringify({...hydroResult,provenance:{build:buildManifest}},null,2));if(id==='hydro-csv'&&hydroResult){const fingerprint=buildManifest?.sourceTreeSha256;if(typeof fingerprint==='string')download('poseidon-published-hydro.csv',hydroCsv(hydroResult,fingerprint),'text/csv;charset=utf-8');else toast('코드판본을 불러온 뒤 내보내세요.');}if(id==='planar-cancel'){stopPlanar();planarError='3자유도 계산을 취소했습니다.';renderPlanar();}if(id==='planar-json'&&planarResult)download('poseidon-planar-motion.json',JSON.stringify({...planarResult,provenance:{build:buildManifest}},null,2));if(id==='planar-csv'&&planarResult){const fingerprint=buildManifest?.sourceTreeSha256;if(typeof fingerprint==='string')download('poseidon-planar-motion.csv',planarCsv(planarResult,fingerprint),'text/csv;charset=utf-8');else toast('코드판본을 불러온 뒤 내보내세요.');}if(id==='surge-export-json'&&surgeResult)download('poseidon-constrained-surge.json',JSON.stringify({...surgeResult,provenance:{build:buildManifest}},null,2));if(id==='surge-export-csv'&&surgeResult){const fingerprint=buildManifest?.sourceTreeSha256;if(typeof fingerprint!=='string')toast('코드 판본을 확인한 뒤 CSV를 내보내세요.');else download('poseidon-constrained-surge.csv',surgeCsv(surgeResult,fingerprint));}if(id==='hull-export')download('poseidon-low-speed-hull.json',JSON.stringify({...hullResult,provenance:{build:buildManifest}},null,2));if(id==='mmg-run')startMmg();if(id==='mmg-cancel')cancelMmg();if(id==='mmg-export'&&mmgResult)download('poseidon-mmg-benchmark.json',JSON.stringify({...mmgResult,controlComparison:mmgStudy?.comparison,provenance:{build:buildManifest,candidateSetSha256:candidateSet?.sha256||null,mode:import.meta.env.DEV?'development':'built'}},null,2));};
  $('coupled-host').onclick=event=>{const id=(event.target as HTMLElement).closest('button')?.id;if(id==='coupled-json')exportCoupled(false);if(id==='coupled-csv')exportCoupled(true);};
  $('environment-host').onchange=event=>{const select=event.target as HTMLSelectElement;if(select.id==='environment-date'){currentSelectedUtc=select.value;renderEnvironment();}};
  $('environment-host').onclick=event=>{const id=(event.target as HTMLElement).closest('button')?.id;if(id==='environment-load')void loadEnvironment();if(id==='environment-cancel'){cancelEnvironment();renderEnvironment();}if(id==='environment-json')exportEnvironment('json');if(id==='environment-csv')exportEnvironment('csv');if(id==='environment-kinematics-csv')exportEnvironment('kinematics-csv');};
  $('analysis-panel').onclick=event=>{const id=(event.target as HTMLElement).closest('button')?.id;if(id==='retry-analysis')void analyzeRoute();if(id==='export-analysis')exportAnalysis();if(id==='export-csv')exportAnalysis(true);if(id==='print-report')window.print();};
  document.addEventListener('visibilitychange',()=>{lastFrame=performance.now();if(document.hidden&&playing){playing=false;updateHud();toast('화면이 숨겨져 항해를 일시정지했습니다.');}});
  window.addEventListener('resize',()=>{scene?.resize();map?.resize();});
  // Read-only QA telemetry: no hidden mutation/test bypass.
  Object.defineProperty(window,'__POSEIDON__',{get:()=>({harborScale:{on:harborScaleOn,plan:harborScalePlan?structuredClone(harborScalePlan):null},state:activeRunner().state,dynamicsMode,coupledForcing:structuredClone(coupledForcing),coupledTelemetry:dynamicsMode==='coupled-v2'&&coupledEngine?coupledEngine.telemetry:null,coupledParameters:coupledEngine?.params??preparedCoupledParameters,coupledComparison:cachedCoupledComparison?structuredClone(cachedCoupledComparison):null,mission:structuredClone(mission),render:scene?.stats(),inspection:scene?.inspect(),map:map?.inspect()||null,officialHarbor:harborReferences?{geometryPackId:harborReferences.geometryPackId,port:harborReferences.port,capability:referenceCapability(harborReferences)}:null,harborReferenceError,registration:harborRegistration?{geometryPackId:harborRegistration.geometryPackId,port:harborRegistration.port,capability:registrationCapability(harborRegistration),context:structuredClone(registrationContext)}:null,harborRegistrationError,harbor:harborPack?{packId:harborPack.packId,portName:harborPack.portName}:null,analysis:analysis?structuredClone(analysis):null,view:activeView,replaying,sourceState,weather:{cumulative:weatherLoaded?weatherCumulativeAt(weatherLoaded.report,weatherInstantHours):null,instant:weatherLoaded?weatherAtElapsed(weatherLoaded.report,weatherInstantHours):null,waveKinematics:weatherLoaded?deriveWeatherWaveKinematics(weatherLoaded.report,ship.lengthM):null,instantError:weatherInstantError,busy:!!weatherAbort,error:weatherError,progress:weatherProgress,report:weatherLoaded?structuredClone(weatherLoaded.report):null,passage:weatherLoaded?deriveWeatherPassage(weatherLoaded.report):null,windows:weatherLoaded?deriveWeatherWindows(deriveWeatherPassage(weatherLoaded.report)):null,thresholdWindows:weatherLoaded?deriveThresholdWindows(deriveWeatherPassage(weatherLoaded.report)):null,packetCount:weatherLoaded?.evidence.packets.length||0},candidates:{ready:!!candidateSet,error:candidateError,selectedId:selectedCandidateId,sha256:candidateSet?.sha256||null,items:candidateSet?.candidates.map(c=>({id:c.id,label:c.label,distanceNm:c.route.distance_nm,waypointCount:c.route.waypoints.length}))||[]},environment:(()=>{let rep=null;try{rep=environmentReport();}catch{rep=null;}return {busy:!!environmentAbort,error:environmentError,report:rep,kinematics:rep?evaluateCurrentKinematics(rep,route.waypoints):null};})(),research:researchWorkspace?.snapshot()??null,researchTab:workbench?.active??null,forcing:{busy:!!forcingWorker,error:forcingError,baseReady:!!responseResult},hydroEnvironmentStudy:forcingResult?structuredClone(forcingResult):null,actuator:{busy:!!responseWorker,error:responseError},actuatorStudy:responseResult?structuredClone(responseResult):null,commandPlan:{busy:!!commandWorker,error:commandError},hydroCommandStudy:commandResult?structuredClone(commandResult):null,hydro:{busy:!!hydroWorker,error:hydroError},hydroStudy:hydroResult?structuredClone(hydroResult):null,planar:{busy:!!planarWorker,error:planarError},planarStudy:planarResult?structuredClone(planarResult):null,surgeStudy:surgeResult?structuredClone(surgeResult):null,lowSpeedHull:structuredClone(hullResult),maneuver:{scenarioId:mmgScenarioId,caseDeg:mmgCaseDeg,forceAxis:mmgForceAxis,controlId:mmgControlId,studyComputedAt:mmgStudy?.computedAt||null,controlComparison:mmgStudy?structuredClone(mmgStudy.comparison):null,busy:!!mmgWorker,error:mmgError,result:mmgResult?structuredClone(mmgResult):null}})});
}

async function boot() {
  try{
    const [initialShips,routeText,manifest]=await Promise.all([getJSON<Ship[]>('./data/ships.json'),fetch('./data/route.json',{signal:AbortSignal.timeout(15000)}).then(async response=>{if(!response.ok)throw new Error('기본 항로 응답 '+response.status);return response.text();}),getJSON<Record<string,unknown>>('./data/build.json')]);
    ships=initialShips;buildManifest=manifest;route=await validateBaselineRoute(routeText,manifest as unknown as AssetManifest);
    baseRoute=route;ship=ships[0];shell();mission=createMission();engine=new Engine(toShipSpec(ship),mission,route.waypoints);coupledEngine=new CoupledVoyageEngine(toShipSpec(ship),mission,route.waypoints,coupledForcing,null);
    try{
      scene=createOceanScene($('ocean'),ship,mission.draftM,{preparePrograms:true});scene.setActive(activeView==='helm'||activeView==='harbor');scene.setCamera('follow');
      const canvas=$('ocean').querySelector('canvas')!;
      canvas.addEventListener('webglcontextlost',()=>{playing=false;sceneRestoreNotice=false;$('scene-preparation').classList.add('hidden');$('scene-error').classList.remove('hidden');$('scene-error').innerHTML='<strong>그래픽 연결을 잃어 항해를 일시정지했습니다.</strong><p>복구되면 같은 항해를 이어갈 수 있습니다. 지도와 분석도 사용할 수 있습니다.</p>';});
      canvas.addEventListener('webglcontextrestored',()=>{if(scene?.stats().contextLost){$('scene-error').classList.remove('hidden');$('scene-error').innerHTML='<strong>그래픽 자원을 복구하지 못했습니다.</strong><p>페이지를 다시 불러와 주세요. 지도와 분석은 사용할 수 있습니다.</p>';return;}sceneRestoreNotice=true;$('scene-error').classList.add('hidden');$('scene-preparation').classList.remove('hidden');});
    }catch(err){$('scene-preparation').classList.add('hidden');$('scene-error').classList.remove('hidden');$('scene-error').innerHTML='<strong>3D 장면을 시작할 수 없습니다.</strong><p>'+e((err as Error).message)+'</p><p>WebGL 지원 브라우저에서 다시 열어주세요. 지도와 분석은 사용할 수 있습니다.</p>';}
    bindEvents();resetMission();void loadCandidates();void checkSources();requestAnimationFrame(animate);
  }catch(err){app.innerHTML='<div class="startup"><h1>자료를 불러오지 못했습니다.</h1><p>'+e((err as Error).message)+'</p><button onclick="location.reload()">다시 시도</button></div>';}
}
void boot();
