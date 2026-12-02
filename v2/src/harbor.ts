import {assertCoordinate, geodesicDirect, localOffsetM} from './core/geodesy';

export interface HarborOrigin {lat:number;lon:number}
/** Scene convention: east is +x; north is +z, as in the existing vessel/wake. */
export interface HarborLocalPoint {x:number;z:number}
export type HarborPosition=[number,number];
export type HarborBBox=[number,number,number,number];
export type HarborLineGeometry={type:'LineString';coordinates:HarborPosition[]};
export type HarborGeometry={type:'Polygon';coordinates:HarborPosition[][]}|{type:'MultiPolygon';coordinates:HarborPosition[][][]}|HarborLineGeometry;
export interface LocalHarborPolygon {outer:HarborLocalPoint[];holes:HarborLocalPoint[][]}
export interface HarborVertical {
  heightM:number|null;minHeightM:number|null;
  /** 'invalid' means unusable as an extrusion, not proven source error. A
   * zero-height building outline can coexist with separately mapped parts. */
  status:'source-declared-osm'|'missing'|'invalid';
  datum:'ground-unverified';reason:string|null;
}
export interface HarborFeature {
  id:string;kind:string;name:string;sourceUrl:string|null;
  geometry:HarborGeometry;vertical:HarborVertical;properties:Record<string,unknown>;
}
export interface HarborCoverage {
  bbox:HarborBBox;name:string;scope:string;definition:string;status:string;entirePort:boolean;
}
export interface HarborPack {
  schemaVersion:'port-data-pack-1';packId:string;portId:string;portName:string;crs:'EPSG:4326';updatedAt:string|null;
  origin:HarborOrigin;coverage:HarborCoverage;
  /** Extent of accepted source geometry, including whole ways outside coverage. */
  geometryExtent:HarborBBox|null;
  features:HarborFeature[];rejectedFeatures:{index:number;id:string;reason:string}[];
  sources:Record<string,unknown>[];missing:string[];capabilities:Record<string,boolean>;
  stats:{inputFeatureCount:number;acceptedFeatureCount:number;rejectedFeatureCount:number;outsideCoverageFeatureCount:number;declaredHeightCount:number;missingHeightCount:number;invalidHeightCount:number};
}

const MAX_FEATURES=50_000,MAX_RING_POINTS=10_000,MAX_TOTAL_POSITIONS=1_000_000,MAX_BYTES=32*1024*1024;
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const string=(v:unknown,fallback='')=>typeof v==='string'?v:fallback;
const wrapLon=(lon:number)=>((lon+180)%360+360)%360-180;

/** Ellipsoidal azimuthal-equidistant local projection about one fixed anchor.
 * Radial distance/bearing are WGS84; arbitrary local distances have projection
 * distortion. This does not imply terrain/sea-datum or survey accuracy. */
export function toHarborLocal(origin:HarborOrigin,point:HarborOrigin):HarborLocalPoint {
  const {eastM,northM}=localOffsetM(origin,point);return {x:eastM,z:northM};
}
export function fromHarborLocal(origin:HarborOrigin,point:HarborLocalPoint):HarborOrigin {
  assertCoordinate(origin);
  if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.z))throw new Error('항만 로컬 좌표는 유한한 미터 값이어야 합니다.');
  const distance=Math.hypot(point.x,point.z);
  if(distance===0)return {...origin};
  return geodesicDirect(origin,Math.atan2(point.x,point.z)*180/Math.PI,distance);
}
export function projectHarborGeometry(geometry:HarborGeometry,origin:HarborOrigin):LocalHarborPolygon[] {
  assertCoordinate(origin);
  if(geometry.type==='LineString')throw new Error('LineString은 projectHarborLine으로 투영하며 육지 폴리곤으로 채우지 않습니다.');
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates;
  return polygons.map(rings=>{const projected=rings.map(ring=>ring.map(([lon,lat])=>toHarborLocal(origin,{lat,lon})));return {outer:projected[0],holes:projected.slice(1)};});
}
export function projectHarborLine(geometry:HarborLineGeometry,origin:HarborOrigin):HarborLocalPoint[] {
  assertCoordinate(origin);return geometry.coordinates.map(([lon,lat])=>toHarborLocal(origin,{lat,lon}));
}

type LengthResult={valueM:number|null;reason:string|null};
/** OSM default unit is metres. Explicit units are restricted to m and ft;
 * malformed suffixes/ranges/levels are never accepted through parseFloat.
 * Reference: https://wiki.openstreetmap.org/wiki/Key:height (Units/Examples).
 * Feet-and-inches strings are currently unsupported and reported as invalid. */
export function parseHarborLength(value:unknown):LengthResult {
  if(value===undefined||value===null)return {valueM:null,reason:null};
  let metres:number;
  if(typeof value==='number')metres=value;
  else if(typeof value==='string'){
    const match=/^(\d+(?:\.\d+)?)(?:\s+(m|ft))?$/.exec(value.trim());
    if(!match)return {valueM:null,reason:'unsupported-height-format-or-unit'};
    metres=Number(match[1])*(match[2]==='ft'?.3048:1);
  }else return {valueM:null,reason:'height-not-number-or-string'};
  if(!Number.isFinite(metres)||metres<0||metres>10_000)return {valueM:null,reason:'height-outside-supported-0-to-10000m'};
  return {valueM:metres,reason:null};
}

/** Source-declared height above local ground, not a surveyed sea elevation.
 * https://wiki.openstreetmap.org/wiki/Key:min_height defines the bottom above
 * ground; height is the overall top, so render thickness is height-min_height.
 * Missing min_height remains null; a renderer's base=0 is a display assumption. */
export function parseHarborHeight(properties:unknown):HarborVertical {
  const result:HarborVertical={heightM:null,minHeightM:null,status:'missing',datum:'ground-unverified',reason:'height-tag-missing'};
  if(!object(properties)||!object(properties.vertical))return result;
  const vertical=properties.vertical;
  if(vertical.schema!==undefined&&vertical.schema!=='osm-height-tags/1')return {...result,status:'invalid',reason:'unsupported-vertical-schema'};
  if(!object(vertical.tags))return result;
  const height=parseHarborLength(vertical.tags.height),minimum=parseHarborLength(vertical.tags.min_height);
  const reason=height.reason||minimum.reason||(height.valueM===0?'height-not-positive':null)||
    (height.valueM!==null&&minimum.valueM!==null&&minimum.valueM>=height.valueM?'min-height-not-below-height':null);
  if(reason)return {...result,status:'invalid',reason};
  if(height.valueM===null)return {...result,minHeightM:minimum.valueM};
  return {heightM:height.valueM,minHeightM:minimum.valueM,status:'source-declared-osm',datum:'ground-unverified',reason:null};
}

function parseBBox(value:unknown):HarborBBox {
  if(!Array.isArray(value)||value.length!==4||!value.every(v=>typeof v==='number'&&Number.isFinite(v)))throw new Error('항만 coverage.bbox는 [서경계,남경계,동경계,북경계] 숫자 4개가 필요합니다.');
  const [west,south,east,north]=value;
  assertCoordinate({lon:west,lat:south});assertCoordinate({lon:east,lat:north});
  if(south>=north||(west<=east?east-west:east+360-west)===0)throw new Error('항만 coverage.bbox의 넓이가 0이거나 남북 순서가 잘못되었습니다.');
  return [west,south,east,north];
}
export function harborCoverageContains(coverage:HarborBBox,point:HarborOrigin):boolean {
  assertCoordinate(point);const [west,south,east,north]=coverage;
  return point.lat>=south&&point.lat<=north&&(west<=east?point.lon>=west&&point.lon<=east:point.lon>=west||point.lon<=east);
}
function bboxOrigin([west,south,east,north]:HarborBBox):HarborOrigin {
  const width=west<=east?east-west:east+360-west;
  return {lat:(south+north)/2,lon:wrapLon(west+width/2)};
}
function extent(positions:HarborPosition[]):HarborBBox|null {
  if(!positions.length)return null;
  let south=90,north=-90;const lons:number[]=[];
  for(const [lon,lat]of positions){south=Math.min(south,lat);north=Math.max(north,lat);lons.push(lon);}
  lons.sort((a,b)=>a-b);let largestGap=-1,gapIndex=0;
  for(let i=0;i<lons.length;i++){const next=i+1<lons.length?lons[i+1]:lons[0]+360,gap=next-lons[i];if(gap>largestGap){largestGap=gap;gapIndex=i;}}
  return [lons[(gapIndex+1)%lons.length],south,lons[gapIndex],north];
}

const same=(a:HarborPosition,b:HarborPosition)=>a[0]===b[0]&&a[1]===b[1];
const cross=(a:HarborPosition,b:HarborPosition,c:HarborPosition)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const EPS=1e-14;
function onSegment(a:HarborPosition,b:HarborPosition,p:HarborPosition):boolean {
  return Math.abs(cross(a,b,p))<=EPS&&p[0]>=Math.min(a[0],b[0])-EPS&&p[0]<=Math.max(a[0],b[0])+EPS&&p[1]>=Math.min(a[1],b[1])-EPS&&p[1]<=Math.max(a[1],b[1])+EPS;
}
function intersects(a:HarborPosition,b:HarborPosition,c:HarborPosition,d:HarborPosition):boolean {
  if(Math.max(a[0],b[0])<Math.min(c[0],d[0])||Math.max(c[0],d[0])<Math.min(a[0],b[0])||Math.max(a[1],b[1])<Math.min(c[1],d[1])||Math.max(c[1],d[1])<Math.min(a[1],b[1]))return false;
  const abC=cross(a,b,c),abD=cross(a,b,d),cdA=cross(c,d,a),cdB=cross(c,d,b);
  return (abC*abD<0&&cdA*cdB<0)||onSegment(a,b,c)||onSegment(a,b,d)||onSegment(c,d,a)||onSegment(c,d,b);
}
function planar(ring:HarborPosition[],referenceLon:number):HarborPosition[] {
  return ring.map(([lon,lat])=>[wrapLon(lon-referenceLon),lat]);
}
function ringCrosses(a:HarborPosition[],b:HarborPosition[]):boolean {
  for(let i=0;i<a.length-1;i++)for(let j=0;j<b.length-1;j++)if(intersects(a[i],a[i+1],b[j],b[j+1]))return true;
  return false;
}
function inside(point:HarborPosition,ring:HarborPosition[]):boolean {
  let contained=false;
  for(let i=0,j=ring.length-2;i<ring.length-1;j=i++){
    const a=ring[i],b=ring[j];if(onSegment(a,b,point))return false;
    if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])contained=!contained;
  }return contained;
}
function parseRing(value:unknown):HarborPosition[] {
  if(!Array.isArray(value)||value.length<4)throw new Error('ring-needs-at-least-four-positions');
  if(value.length>MAX_RING_POINTS)throw new Error('ring-exceeds-supported-10000-positions');
  const ring=value.map(raw=>{
    if(!Array.isArray(raw)||raw.length!==2||typeof raw[0]!=='number'||typeof raw[1]!=='number')throw new Error('position-must-have-two-numeric-lon-lat-values');
    try{assertCoordinate({lon:raw[0],lat:raw[1]});}catch{throw new Error('position-outside-finite-wgs84-range');}
    return [raw[0],raw[1]] as HarborPosition;
  });
  if(!same(ring[0],ring.at(-1)!))throw new Error('ring-not-closed');
  for(let i=0;i<ring.length-1;i++)if(same(ring[i],ring[i+1]))throw new Error('ring-has-zero-length-edge');
  const p=planar(ring,ring[0][0]),origin=p[0];let area=0;
  for(let i=1;i<p.length-1;i++)area+=cross(origin,p[i],p[i+1]);
  if(Math.abs(area)<=EPS)throw new Error('ring-has-zero-area');
  for(let i=0;i<p.length-1;i++)for(let j=i+1;j<p.length-1;j++){
    if(j===i+1||(i===0&&j===p.length-2))continue;
    if(intersects(p[i],p[i+1],p[j],p[j+1]))throw new Error('ring-self-intersection');
  }
  return ring;
}
function parseLine(value:unknown):HarborPosition[] {
  if(!Array.isArray(value)||value.length<2)throw new Error('line-needs-at-least-two-positions');
  if(value.length>MAX_RING_POINTS)throw new Error('line-exceeds-supported-10000-positions');
  const points=value.map(raw=>{
    if(!Array.isArray(raw)||raw.length!==2||typeof raw[0]!=='number'||typeof raw[1]!=='number')throw new Error('position-must-have-two-numeric-lon-lat-values');
    try{assertCoordinate({lon:raw[0],lat:raw[1]});}catch{throw new Error('position-outside-finite-wgs84-range');}
    return [raw[0],raw[1]] as HarborPosition;
  });
  for(let i=1;i<points.length;i++)if(same(points[i-1],points[i]))throw new Error('line-has-zero-length-edge');
  return points;
}
function parsePolygon(value:unknown):HarborPosition[][] {
  if(!Array.isArray(value)||!value.length)throw new Error('polygon-has-no-outer-ring');
  const rings=value.map(parseRing),p=rings.map(r=>planar(r,rings[0][0][0]));
  for(let i=1;i<p.length;i++){
    if(!inside(p[i][0],p[0])||ringCrosses(p[i],p[0]))throw new Error('hole-outside-or-touching-outer-ring');
    for(let j=1;j<i;j++)if(ringCrosses(p[i],p[j])||inside(p[i][0],p[j])||inside(p[j][0],p[i]))throw new Error('holes-overlap-or-nest');
  }
  return rings;
}
export type HarborGeometryValidation={supported:true;geometry:HarborGeometry;reason:null}|{supported:false;geometry:null;reason:string};
/** RFC 7946 Polygon/MultiPolygon rings and holes; no silent ring repair.
 * Winding is accepted in either order as RFC 7946 recommends for compatibility.
 * Unsupported geometries and dimensions remain explicit rejected diagnostics. */
export function validateHarborGeometry(value:unknown):HarborGeometryValidation {
  try{
    if(!object(value))throw new Error('geometry-missing-or-not-object');
    if(value.type==='LineString')return {supported:true,geometry:{type:'LineString',coordinates:parseLine(value.coordinates)},reason:null};
    if(value.type==='Polygon')return {supported:true,geometry:{type:'Polygon',coordinates:parsePolygon(value.coordinates)},reason:null};
    if(value.type==='MultiPolygon'){
      if(!Array.isArray(value.coordinates)||!value.coordinates.length)throw new Error('multipolygon-has-no-polygons');
      return {supported:true,geometry:{type:'MultiPolygon',coordinates:value.coordinates.map(parsePolygon)},reason:null};
    }
    throw new Error('unsupported-geometry-type:'+string(value.type,'missing'));
  }catch(error){return {supported:false,geometry:null,reason:error instanceof Error?error.message:String(error)};}
}
function positionsOf(geometry:HarborGeometry):HarborPosition[] {
  if(geometry.type==='LineString')return geometry.coordinates;
  return geometry.type==='Polygon'?geometry.coordinates.flat():geometry.coordinates.flat(2);
}

/** Validate the pack envelope, retain every supported feature or a reason for
 * rejection, and keep source extraction coverage separate from geometry extent.
 * Explicit input budgets reject the whole pack; they never truncate to 900. */
export function parseHarborPack(value:unknown):HarborPack {
  if(!object(value)||value.schema_version!=='port-data-pack-1')throw new Error('지원하지 않는 항만 자료 schema_version입니다.');
  if(value.crs!=='EPSG:4326')throw new Error('항만 자료의 CRS는 EPSG:4326이어야 합니다.');
  if(!object(value.coverage))throw new Error('항만 coverage 메타데이터가 없습니다.');
  const bbox=parseBBox(value.coverage.bbox);
  if(!object(value.facilities)||value.facilities.type!=='FeatureCollection'||!Array.isArray(value.facilities.features))throw new Error('항만 facilities는 FeatureCollection이어야 합니다.');
  if(value.facilities.features.length>MAX_FEATURES)throw new Error('항만 feature 수가 명시적 지원 한도 50000개를 초과합니다.');
  for(const key of ['pack_id','port_id','port_name'])if(typeof value[key]!=='string'||!value[key].trim())throw new Error('항만 '+key+'가 없습니다.');
  if(!Array.isArray(value.sources)||!value.sources.every(object))throw new Error('항만 sources 메타데이터가 잘못되었습니다.');
  if(!Array.isArray(value.missing)||!value.missing.every(v=>typeof v==='string'))throw new Error('항만 missing 메타데이터가 잘못되었습니다.');
  if(!object(value.capabilities)||!Object.values(value.capabilities).every(v=>typeof v==='boolean'))throw new Error('항만 capabilities는 boolean 메타데이터여야 합니다.');
  const features:HarborFeature[]=[],rejectedFeatures:HarborPack['rejectedFeatures']=[],allPositions:HarborPosition[]=[];
  let outsideCoverageFeatureCount=0,declaredHeightCount=0,missingHeightCount=0,invalidHeightCount=0;
  const seen=new Set<string>();
  for(const [index,raw]of value.facilities.features.entries()){
    const id=object(raw)&&(typeof raw.id==='string'||typeof raw.id==='number')?String(raw.id):'feature-index:'+index;
    const reject=(reason:string)=>rejectedFeatures.push({index,id,reason});
    if(!object(raw)||raw.type!=='Feature'){reject('invalid-geojson-feature');continue;}
    if(seen.has(id)){reject('duplicate-feature-id');continue;}seen.add(id);
    const validation=validateHarborGeometry(raw.geometry);
    if(!validation.supported){reject(validation.reason);continue;}
    const properties=object(raw.properties)?structuredClone(raw.properties):{},vertical=parseHarborHeight(properties);
    const positions=positionsOf(validation.geometry);
    if(allPositions.length+positions.length>MAX_TOTAL_POSITIONS)throw new Error('항만 좌표 수가 명시적 지원 한도 1000000개를 초과합니다.');
    for(const position of positions)allPositions.push(position);
    if(positions.some(([lon,lat])=>!harborCoverageContains(bbox,{lat,lon})))outsideCoverageFeatureCount++;
    if(vertical.status==='source-declared-osm')declaredHeightCount++;else if(vertical.status==='invalid')invalidHeightCount++;else missingHeightCount++;
    features.push({id,kind:string(properties.kind,'unknown'),name:string(properties.name),sourceUrl:typeof properties.source==='string'?properties.source:null,geometry:validation.geometry,vertical,properties});
  }
  return {schemaVersion:'port-data-pack-1',packId:value.pack_id as string,portId:value.port_id as string,portName:value.port_name as string,crs:'EPSG:4326',updatedAt:typeof value.updated_at==='string'?value.updated_at:null,origin:bboxOrigin(bbox),
    coverage:{bbox,name:string(value.coverage.name),scope:string(value.coverage.scope),definition:string(value.coverage.definition),status:string(value.coverage.status),entirePort:value.coverage.entire_port===true},
    geometryExtent:extent(allPositions),features,rejectedFeatures,sources:structuredClone(value.sources),missing:[...value.missing] as string[],capabilities:{...value.capabilities} as Record<string,boolean>,
    stats:{inputFeatureCount:value.facilities.features.length,acceptedFeatureCount:features.length,rejectedFeatureCount:rejectedFeatures.length,outsideCoverageFeatureCount,declaredHeightCount,missingHeightCount,invalidHeightCount}};
}
export const createHarborPack=parseHarborPack;

export async function loadHarborPack(url:string,options:{signal?:AbortSignal;fetcher?:typeof fetch}={}):Promise<HarborPack> {
  const response=await (options.fetcher??fetch)(url,{signal:options.signal});
  if(!response.ok)throw new Error('항만 자료 HTTP '+response.status);
  const declaredSize=Number(response.headers.get('content-length'));
  if(Number.isFinite(declaredSize)&&declaredSize>MAX_BYTES)throw new Error('항만 자료가 명시적 지원 한도 32MiB를 초과합니다.');
  const text=await response.text();
  if(new TextEncoder().encode(text).byteLength>MAX_BYTES)throw new Error('항만 자료가 명시적 지원 한도 32MiB를 초과합니다.');
  options.signal?.throwIfAborted();
  let value:unknown;try{value=JSON.parse(text);}catch{throw new Error('항만 자료 JSON을 읽을 수 없습니다.');}
  return parseHarborPack(value);
}
