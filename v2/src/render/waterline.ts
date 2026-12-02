import * as T from 'three';

/** Still-water outline of the displayed hull, in the vessel pose frame
 * (+z bow, +x starboard, y=0 still water). Display-only: it places authored
 * foam against the drawn hull and is never fed to the simulation. */
export type WaterlineOutline={zMin:number;zMax:number;half:Float32Array;maxHalf:number;source:'hull-mesh-slice'|'length-beam-approximation';samples:number};

const STATIONS=48;
/** Number of half-breadth stations in every outline (shader uniform length). */
export const WATERLINE_STATIONS=STATIONS;

/** Authored L/B outline for callers without a hull mesh (isolated wake tests,
 * or a model whose hull could not be sliced). Not a measured hull form. */
export function approximateWaterline(lengthM:number,beamM:number):WaterlineOutline{
  const zMin=-lengthM*.477,zMax=lengthM*.495,half=new Float32Array(STATIONS);let maxHalf=0;
  for(let i=0;i<STATIONS;i++){
    const u=1-(i+.5)/STATIONS; // 0 at the stem, 1 at the stern
    const entrance=Math.min(1,Math.pow(u/.24,.7)),run=.76+.24*Math.min(1,(1-u)/.10);
    half[i]=beamM*.5*entrance*run;maxHalf=Math.max(maxHalf,half[i]);
  }
  return {zMin,zMax,half,maxHalf,source:'length-beam-approximation',samples:0};
}

/** Half-breadth at an axial position; zero outside the waterline length. */
export function halfBreadthAt(outline:WaterlineOutline,z:number){
  if(!(z>outline.zMin&&z<outline.zMax))return 0;
  const f=(z-outline.zMin)/(outline.zMax-outline.zMin)*STATIONS-.5,i=Math.floor(f),t=f-i,n=STATIONS-1;
  const a=outline.half[Math.max(0,Math.min(n,i))],b=outline.half[Math.max(0,Math.min(n,i+1))];
  // Taper to zero within the end half-stations so the stem and transom close.
  const end=Math.min(1,(z-outline.zMin)/((outline.zMax-outline.zMin)/STATIONS*.5),(outline.zMax-z)/((outline.zMax-outline.zMin)/STATIONS*.5));
  return (a+(b-a)*t)*Math.max(0,end);
}

/** Slice hull meshes with the still-water plane of the pose frame. `root` is
 * the vessel root attached to the pose group; matrices are composed from local
 * transforms so the current display pitch/roll/heave cannot leak in. Returns
 * null when the plane does not cut the meshes. Geometry is only read.
 * `planeY` moves the cut above (or below) still water in metres. */
export function sliceWaterline(root:T.Object3D,meshes:T.Mesh[],planeY=0):WaterlineOutline|null{
  const xs:number[]=[],zs:number[]=[],a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),matrix=new T.Matrix4();
  const push=(p:T.Vector3,q:T.Vector3)=>{
    // Vertices on the plane count once per edge; crossings are interpolated.
    if(Math.abs(p.y)<1e-6){xs.push(p.x);zs.push(p.z);}
    if((p.y<-1e-6&&q.y>1e-6)||(p.y>1e-6&&q.y<-1e-6)){const t=p.y/(p.y-q.y);xs.push(p.x+(q.x-p.x)*t);zs.push(p.z+(q.z-p.z)*t);}
  };
  for(const mesh of meshes){
    const position=mesh.geometry?.getAttribute('position');if(!position)continue;
    const chain:T.Object3D[]=[];let node:T.Object3D|null=mesh;
    while(node){chain.push(node);if(node===root)break;node=node.parent;}
    if(chain.at(-1)!==root)continue;
    matrix.identity();
    for(let i=chain.length-1;i>=0;i--){const object=chain[i];if(object.matrixAutoUpdate)object.updateMatrix();matrix.multiply(object.matrix);}
    const index=mesh.geometry.getIndex(),count=index?index.count:position.count;
    for(let i=0;i+2<count;i+=3){
      const ia=index?index.getX(i):i,ib=index?index.getX(i+1):i+1,ic=index?index.getX(i+2):i+2;
      a.fromBufferAttribute(position,ia).applyMatrix4(matrix);b.fromBufferAttribute(position,ib).applyMatrix4(matrix);c.fromBufferAttribute(position,ic).applyMatrix4(matrix);
      // A slice above the water is the same cut with the plane moved up.
      a.y-=planeY;b.y-=planeY;c.y-=planeY;
      if((a.y>1e-6&&b.y>1e-6&&c.y>1e-6)||(a.y<-1e-6&&b.y<-1e-6&&c.y<-1e-6))continue;
      push(a,b);push(b,c);push(c,a);
    }
  }
  if(xs.length<8)return null;
  let zMin=Infinity,zMax=-Infinity;for(const z of zs){zMin=Math.min(zMin,z);zMax=Math.max(zMax,z);}
  if(!(zMax-zMin>1e-3))return null;
  const half=new Float32Array(STATIONS).fill(-1);let maxHalf=0;
  for(let i=0;i<xs.length;i++){const bin=Math.max(0,Math.min(STATIONS-1,Math.floor((zs[i]-zMin)/(zMax-zMin)*STATIONS)));half[bin]=Math.max(half[bin],Math.abs(xs[i]));}
  // Stations without a crossing take the nearest filled neighbours.
  for(let i=0;i<STATIONS;i++){
    if(half[i]>=0)continue;let lo=i-1,hi=i+1;while(lo>=0&&half[lo]<0)lo--;while(hi<STATIONS&&half[hi]<0)hi++;
    half[i]=lo>=0&&hi<STATIONS?half[lo]+(half[hi]-half[lo])*(i-lo)/(hi-lo):lo>=0?half[lo]:hi<STATIONS?half[hi]:0;
  }
  for(const value of half)maxHalf=Math.max(maxHalf,value);
  if(!(maxHalf>1e-3))return null;
  return {zMin,zMax,half,maxHalf,source:'hull-mesh-slice',samples:xs.length};
}
