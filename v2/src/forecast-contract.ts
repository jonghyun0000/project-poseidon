import type {PointForecast} from './data';
import type {Waypoint} from './core/types';
// Same coordinate tolerance used by archive import before stage12. Allows only
// longitude normalization roundoff; it is far below the 0.25-degree model grid.
export const FORECAST_COORDINATE_TOLERANCE_DEG=1e-8;
export function assertForecastContext(point:PointForecast,requested:Waypoint,cycle:string){
 if(!point||point.cycle!==cycle||!Number.isFinite(point.lat)||!Number.isFinite(point.lon)||
  Math.abs(point.lat-requested.lat)>FORECAST_COORDINATE_TOLERANCE_DEG||
  Math.abs(point.lon-requested.lon)>FORECAST_COORDINATE_TOLERANCE_DEG)
  throw new Error('요청과 응답의 예보 판본 또는 좌표가 다릅니다.');
 if(!Array.isArray(point.items)||point.items.length>1000||point.items.some((item,i)=>!item.values||!Number.isFinite(Date.parse(item.valid_time))||(i>0&&Date.parse(item.valid_time)<=Date.parse(point.items[i-1].valid_time))))
  throw new Error('예보의 값 또는 시각 축이 올바르지 않습니다.');
}
