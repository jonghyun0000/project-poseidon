import {geodesicInverse} from './core/geodesy';
import {fromHarborLocal,toHarborLocal,type HarborLocalPoint,type HarborOrigin,type HarborPack,type HarborPosition} from './harbor';

/** A vessel placed beside a quay line **for size comparison only**.
 *
 * The harbour packs hold no berth coordinates (`relationships.berths` is
 * empty, berth alignment is "not-established"), so this is never a berth, a
 * mooring position or a statement about depth or approach. The vessel is put
 * parallel to one source edge at a stated clearance so that its true length
 * and beam can be read against that edge and the scale bar. */
export interface HarborScaleReference {
  basis:'official-comparison-edge'|'longest-pier-edge';
  featureId:string;featureName:string;edgeLabel:string;
  edge:[HarborOrigin,HarborOrigin];edgeLengthM:number;
  /** Published length for the same named quay when the comparison is in scope; reference only. */
  officialLengthM:number|null;
  clearanceM:number;center:HarborOrigin;headingDeg:number;
  /** Foot of the clearance line on the quay edge and its end on the hull side. */
  clearanceLine:[HarborOrigin,HarborOrigin];
  shipLengthM:number;shipBeamM:number;shipOverEdge:number;
  insideCoverage:boolean;
}
export type HarborScalePlan={available:true;reference:HarborScaleReference}|{available:false;reason:string};
export interface ScaleComparisonEdge {featureId:string;label:string;sourceEdge:[HarborPosition,HarborPosition];lengthM:number;officialRangeM:{min:number;max:number}|null;scopeComparable:boolean}

export const HARBOR_SCALE_CLEARANCE_M=100;

const inside=(point:HarborLocalPoint,ring:HarborLocalPoint[])=>{
  let hit=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if((a.z>point.z)!==(b.z>point.z)&&point.x<(b.x-a.x)*(point.z-a.z)/(b.z-a.z)+a.x)hit=!hit;
  }
  return hit;
};
const crosses=(a:HarborLocalPoint,b:HarborLocalPoint,c:HarborLocalPoint,d:HarborLocalPoint)=>{
  const side=(p:HarborLocalPoint,q:HarborLocalPoint,r:HarborLocalPoint)=>(q.x-p.x)*(r.z-p.z)-(q.z-p.z)*(r.x-p.x);
  return side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0;
};

/** Plan the comparison placement, or say why none can be made. Pure: reads the
 * pack and, when given, the measured official comparisons. */
export function planHarborScaleReference(pack:HarborPack,comparisons:readonly ScaleComparisonEdge[]|null,ship:{lengthM:number;beamM:number},clearanceM=HARBOR_SCALE_CLEARANCE_M):HarborScalePlan{
  if(!(ship.lengthM>0&&ship.beamM>0&&clearanceM>0))return {available:false,reason:'선박 치수 또는 이격 거리가 올바르지 않습니다.'};
  const polygons=pack.features.filter(f=>f.geometry.type==='Polygon');
  let featureId='',edge:[HarborPosition,HarborPosition]|null=null,basis:HarborScaleReference['basis']='longest-pier-edge',edgeLabel='',officialLengthM:number|null=null;
  const official=comparisons?.find(c=>c.scopeComparable&&polygons.some(f=>f.id===c.featureId));
  if(official){
    featureId=official.featureId;edge=official.sourceEdge;basis='official-comparison-edge';edgeLabel=official.label;
    officialLengthM=official.officialRangeM&&official.officialRangeM.min===official.officialRangeM.max?official.officialRangeM.min:null;
  }else{
    // Without an official comparison, the longest straight edge of a pier outline.
    let longest=0;
    for(const feature of polygons.filter(f=>f.kind==='pier')){
      const ring=(feature.geometry as {coordinates:HarborPosition[][]}).coordinates[0];
      for(let i=0;i+1<ring.length;i++){
        const length=geodesicInverse({lon:ring[i][0],lat:ring[i][1]},{lon:ring[i+1][0],lat:ring[i+1][1]}).distanceM;
        if(length>longest){longest=length;featureId=feature.id;edge=[ring[i],ring[i+1]];edgeLabel=(feature.name||'부두')+' 원형의 가장 긴 변';}
      }
    }
  }
  if(!edge)return {available:false,reason:'이 항만 자료에는 부두선(pier) 형상이 없어 치수 비교 배치를 만들 수 없습니다.'};
  const feature=polygons.find(f=>f.id===featureId)!,a={lon:edge[0][0],lat:edge[0][1]},b={lon:edge[1][0],lat:edge[1][1]};
  const edgeLengthM=geodesicInverse(a,b).distanceM;
  if(!(edgeLengthM>1))return {available:false,reason:'기준 부두선의 길이를 구할 수 없습니다.'};
  // Work in metres about the edge midpoint (azimuthal equidistant, as the harbour view does).
  const half=toHarborLocal(a,b),mid=fromHarborLocal(a,{x:half.x/2,z:half.z/2});
  const A=toHarborLocal(mid,a),B=toHarborLocal(mid,b),length=Math.hypot(B.x-A.x,B.z-A.z),along={x:(B.x-A.x)/length,z:(B.z-A.z)/length};
  const local=(ring:HarborPosition[])=>ring.map(([lon,lat])=>toHarborLocal(mid,{lon,lat}));
  const own=local((feature.geometry as {coordinates:HarborPosition[][]}).coordinates[0]);
  // The side of the edge that is not the facility's own outline.
  let normal={x:along.z,z:-along.x};
  if(inside({x:normal.x*2,z:normal.z*2},own))normal={x:-normal.x,z:-normal.z};
  if(inside({x:normal.x*2,z:normal.z*2},own))return {available:false,reason:'기준 부두선의 바깥쪽을 정할 수 없습니다.'};
  const offset=clearanceM+ship.beamM/2,center={x:normal.x*offset,z:normal.z*offset};
  const corner=(l:number,w:number)=>({x:center.x+along.x*l*ship.lengthM/2+normal.x*w*ship.beamM/2,z:center.z+along.z*l*ship.lengthM/2+normal.z*w*ship.beamM/2});
  const footprint=[corner(1,1),corner(1,-1),corner(-1,-1),corner(-1,1)];
  // The footprint must not lie on any source outline: that would draw a ship on a facility.
  for(const other of polygons){
    const ring=local((other.geometry as {coordinates:HarborPosition[][]}).coordinates[0]);
    const overlap=footprint.some(p=>inside(p,ring))||inside(center,ring)||ring.some(p=>inside(p,footprint))
      ||footprint.some((p,i)=>ring.some((q,j)=>j+1<ring.length&&crosses(p,footprint[(i+1)%4],q,ring[j+1])));
    if(overlap)return {available:false,reason:'이격 '+clearanceM+' m 자체 배치가 시설 형상('+(other.name||other.id)+')과 겹쳐 표시하지 않습니다.'};
  }
  const centerGeo=fromHarborLocal(mid,center),[west,south,east,north]=pack.coverage.bbox;
  const headingDeg=((Math.atan2(along.x,along.z)*180/Math.PI)%360+360)%360;
  return {available:true,reference:{basis,featureId,featureName:feature.name||feature.id,edgeLabel,edge:[a,b],edgeLengthM,officialLengthM,clearanceM,center:centerGeo,headingDeg,
    clearanceLine:[mid,fromHarborLocal(mid,{x:normal.x*clearanceM,z:normal.z*clearanceM})],
    shipLengthM:ship.lengthM,shipBeamM:ship.beamM,shipOverEdge:ship.lengthM/edgeLengthM,
    insideCoverage:centerGeo.lon>=west&&centerGeo.lon<=east&&centerGeo.lat>=south&&centerGeo.lat<=north}};
}
