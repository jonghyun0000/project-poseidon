import type { ShipSpec, Waypoint } from './core/types';
export interface Port { id: string; name: string; country_code: string; lat: number | null; lon: number | null; unlocode: string | null; aliases: string[]; coordinate_source: string; coordinate_status: string }
export interface Route {
  departure: {port: Port; gap_nm: number; scope: string};
  arrival: {port: Port; gap_nm: number; scope: string};
  distance_nm: number; waypoints: Waypoint[]; scope: string; limitations: string[];
  created_at_utc: string; screening: unknown; network: {license:string}; [key: string]: unknown;
}
export type Ship = ShipSpec & {sourceTitle?: string; facts?: unknown; handlingStatus?: string};
export async function getJSON<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {signal: signal ?? AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error(response.status === 503 ? '자료 서비스에 연결할 수 없습니다.' : '자료 요청 실패 (' + response.status + ')');
  return response.json() as Promise<T>;
}
export interface ForecastItem {
  valid_time: string; status: string;
  values: {hs:number|null; primary_period:number|null; primary_direction:number|null};
  wind?: {speed_ms:number|null};
}
export interface PointForecast {
  cycle: string; lat:number; lon:number; provider:string; retrieved_at:string;
  corrected:boolean; items:ForecastItem[];
  engine: {resolution_deg:number; time_interval_h:number; definitions:unknown};
}
export interface ForecastSample {
  whenUtc:string; hsM:number|null; periodS:number|null; directionDeg:number|null;
  windMps:number|null; status:'ok'|'missing'|'outside_horizon'; bracketUtc:string[];
}
// Never extrapolate or interpolate across an unavailable/land/missing bracket.
// Primary period is PERPW, not peak period Tp or Tm02.
export function sampleForecast(point: PointForecast, whenUtc: string): ForecastSample {
  const t=Date.parse(whenUtc);
  const empty:ForecastSample={whenUtc,hsM:null,periodS:null,directionDeg:null,windMps:null,status:'outside_horizon',bracketUtc:[]};
  if (!Number.isFinite(t) || !point.items.length) return empty;
  const list=point.items;
  const hi=list.findIndex(x=>Date.parse(x.valid_time)>=t);
  if (hi<0 || t<Date.parse(list[0].valid_time)) return empty;
  const b=list[hi], a=Date.parse(b.valid_time)===t?b:list[Math.max(0,hi-1)];
  const span=Date.parse(b.valid_time)-Date.parse(a.valid_time);
  const f=span===0?0:(t-Date.parse(a.valid_time))/span;
  const blend=(x:number|null|undefined,y:number|null|undefined)=>typeof x==='number'&&typeof y==='number'&&Number.isFinite(x)&&Number.isFinite(y)?x+(y-x)*f:null;
  if (a.status!=='ok'||b.status!=='ok') return {...empty,status:'missing',bracketUtc:[a.valid_time,b.valid_time]};
  const hsM=blend(a.values.hs,b.values.hs);
  const da=a.values.primary_direction, db=b.values.primary_direction;
  let directionDeg:number|null=null;
  if (typeof da==='number'&&typeof db==='number'&&Number.isFinite(da)&&Number.isFinite(db)) {
    const x=(1-f)*Math.cos(da*Math.PI/180)+f*Math.cos(db*Math.PI/180);
    const y=(1-f)*Math.sin(da*Math.PI/180)+f*Math.sin(db*Math.PI/180);
    if(Math.hypot(x,y)>1e-9) directionDeg=(Math.atan2(y,x)*180/Math.PI+360)%360;
  }
  return {whenUtc,hsM,periodS:blend(a.values.primary_period,b.values.primary_period),directionDeg,
    windMps:blend(a.wind?.speed_ms,b.wind?.speed_ms),status:hsM===null?'missing':'ok',bracketUtc:[a.valid_time,b.valid_time]};
}
export function utcFromLocal(value:string, offsetHours:number) {
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error('출항 시각을 입력하세요.');
  const parsed=Date.parse(value+':00Z');
  if(!Number.isFinite(parsed)||new Date(parsed).toISOString().slice(0,16)!==value) throw new Error('유효한 출항 시각이 아닙니다.');
  return new Date(parsed-offsetHours*3600000).toISOString();
}
export const escapeHTML=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const numberFormats=new Map<number,Intl.NumberFormat>();
export function fmt(n:number,d=1){
  // Bound retained formatters to the precisions used by the UI. Other inputs
  // retain native coercion/error behavior instead of growing a global cache.
  if(!Number.isInteger(d)||d<0||d>20)return n.toLocaleString('ko-KR',{maximumFractionDigits:d,minimumFractionDigits:d});
  let formatter=numberFormats.get(d);
  if(!formatter){formatter=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:d,minimumFractionDigits:d});numberFormats.set(d,formatter);}
  return formatter.format(n);
}
export function download(name:string, content:string, type='application/json') {
  const url=URL.createObjectURL(new Blob([content],{type})); const a=document.createElement('a');
  a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
