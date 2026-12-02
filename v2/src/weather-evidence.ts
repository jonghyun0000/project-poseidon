import {sha256Text} from './core/geostrophic';
import {computeWeatherStudy,WEATHER_SAMPLE_COUNT} from './core/weather-exposure';
import type {WeatherContext,WeatherThresholds,WeatherStudy} from './core/weather-exposure';
import type {CandidateSet} from './route-candidates';
import type {Mission} from './core/types';
import type {PointForecast} from './data';
export const MAX_WEATHER_PACKETS=66,MAX_WEATHER_POINT_BYTES=2_000_000,MAX_WEATHER_TOTAL_BYTES=20_000_000;
export type WeatherPacket={encoding:'gzip-base64';rawSha256:string;rawBytes:number;data:string;receivedAt:string};
export type WeatherEvidence={schemaVersion:'poseidon-weather-evidence/1';candidateSetSha256:string;context:WeatherContext;cycle:string;thresholds:WeatherThresholds;times:{queriedAt:string;finishedAt:string};packets:WeatherPacket[];routePacketIds:number[][]};
export type LoadedWeather={evidence:WeatherEvidence;report:WeatherStudy;pointSnapshots:PointForecast[][]};
const fail=(message='기상 비교 원형·판본·조건을 확인하지 못했습니다.'):never=>{throw new Error(message);};
const checkCurrent=(current:()=>boolean)=>{if(!current())throw new DOMException('취소된 기상 비교입니다.','AbortError');};
function receiptUtcMillis(value:unknown,label:string):number{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|\+00:00)$/.test(value))return fail('기상 비교 '+label+' 시각은 유효한 UTC 문자열이어야 합니다.');
 const time=Date.parse(value);
 if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,19)!==value.slice(0,19))return fail('기상 비교 '+label+' 시각의 실제 달력을 확인할 수 없습니다.');
 return time;
}
async function boundedBytes(stream:ReadableStream<Uint8Array>,limit:number){
 const reader=stream.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();return fail('기상 원형의 압축해제 크기 한도를 초과했습니다.');}chunks.push(value);}}finally{reader.releaseLock();}
 const result=new Uint8Array(size);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}return result;
}
export async function encodeWeatherPacket(rawText:string,receivedAt:string):Promise<WeatherPacket>{
 receiptUtcMillis(receivedAt,'수신');
 const bytes=new TextEncoder().encode(rawText);if(bytes.length>MAX_WEATHER_POINT_BYTES)return fail('기상 점 원형은 2 MB 이하만 지원합니다.');
 const compressed=await boundedBytes(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip')),MAX_WEATHER_POINT_BYTES);
 let binary='';for(let i=0;i<compressed.length;i+=8192)binary+=String.fromCharCode(...compressed.subarray(i,i+8192));
 return {encoding:'gzip-base64',rawSha256:await sha256Text(rawText),rawBytes:bytes.length,data:btoa(binary),receivedAt};
}
export function sameWeatherContext(a:WeatherContext,b:WeatherContext){return a.shipId===b.shipId&&a.draftM===b.draftM&&a.departureUtc===b.departureUtc&&a.speedKn===b.speedKn&&a.sea.hsM===b.sea.hsM&&a.sea.periodS===b.sea.periodS&&a.sea.fromDeg===b.sea.fromDeg;}
export async function decodeWeatherPacket(packet:WeatherPacket){
 if(!packet||packet.encoding!=='gzip-base64'||!Number.isInteger(packet.rawBytes)||packet.rawBytes<1||packet.rawBytes>MAX_WEATHER_POINT_BYTES||typeof packet.data!=='string'||packet.data.length>Math.ceil(MAX_WEATHER_POINT_BYTES/3)*4||! /^[a-f0-9]{64}$/.test(packet.rawSha256))return fail();
 receiptUtcMillis(packet.receivedAt,'수신');
 const binary=atob(packet.data),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
 const raw=await boundedBytes(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),MAX_WEATHER_POINT_BYTES);
 if(raw.length!==packet.rawBytes)return fail('기상 원형 바이트 수가 다릅니다.');
 const text=new TextDecoder('utf-8',{fatal:true}).decode(raw);if(await sha256Text(text)!==packet.rawSha256)return fail('기상 원형 SHA가 다릅니다.');
 return JSON.parse(text) as PointForecast;
}
export function finishWeatherEvidence(evidence:WeatherEvidence,set:CandidateSet,pointSnapshots:PointForecast[][]):LoadedWeather{
 const report=computeWeatherStudy(set,evidence.context,evidence.cycle,pointSnapshots,evidence.thresholds,evidence.times);
 return {evidence,report,pointSnapshots};
}
export function rethresholdWeather(loaded:LoadedWeather,set:CandidateSet,thresholds:WeatherThresholds){return finishWeatherEvidence({...loaded.evidence,thresholds:{...thresholds}},set,loaded.pointSnapshots);}
export async function restoreWeatherEvidence(value:unknown,set:CandidateSet,mission:Mission,maxSpeedKn:number,current=()=>true):Promise<LoadedWeather>{
 checkCurrent(current);if(!value||typeof value!=='object')return fail();const v=value as WeatherEvidence;
 const c=v.context;
 if(v.schemaVersion!=='poseidon-weather-evidence/1'||v.candidateSetSha256!==set.sha256||!c||!c.sea||c.shipId!==mission.shipId||c.draftM!==mission.draftM||c.departureUtc!==mission.departureUtc||!Number.isFinite(c.speedKn)||c.speedKn<1||c.speedKn>maxSpeedKn||c.sea.hsM!==mission.sea.hsM||c.sea.periodS!==mission.sea.periodS||c.sea.fromDeg!==mission.sea.fromDeg||!Array.isArray(v.packets)||v.packets.length<1||v.packets.length>MAX_WEATHER_PACKETS||!Array.isArray(v.routePacketIds)||v.routePacketIds.length!==2||!v.times)return fail();
 const queriedAt=receiptUtcMillis(v.times.queriedAt,'조회 시작'),finishedAt=receiptUtcMillis(v.times.finishedAt,'조회 종료');
 if(finishedAt<queriedAt)return fail('기상 비교 조회 시각의 순서가 올바르지 않습니다.');
 // Validate every local receipt before decompressing any packet. This checks
 // internal chronology only; self-reported dates do not authenticate collection.
 for(const packet of v.packets){
  if(!packet||typeof packet!=='object')return fail();
  const receivedAt=receiptUtcMillis(packet.receivedAt,'수신');
  if(receivedAt<queriedAt||receivedAt>finishedAt)return fail('기상 비교 수신 시각이 조회 기간 밖입니다.');
 }
 const used=new Set<number>();for(const ids of v.routePacketIds){if(!Array.isArray(ids)||ids.length!==WEATHER_SAMPLE_COUNT)return fail();for(const id of ids){if(!Number.isInteger(id)||id<0||id>=v.packets.length)return fail();used.add(id);}}
 if(used.size!==v.packets.length||v.packets.reduce((sum,p)=>sum+p.rawBytes,0)>MAX_WEATHER_TOTAL_BYTES)return fail();
 const decoded:PointForecast[]=[];for(const packet of v.packets){checkCurrent(current);decoded.push(await decodeWeatherPacket(packet));}checkCurrent(current);
 return finishWeatherEvidence(v,set,v.routePacketIds.map(ids=>ids.map(id=>decoded[id])));
}
