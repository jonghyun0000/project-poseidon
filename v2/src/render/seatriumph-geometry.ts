import * as T from 'three';
import { SEATRIUMPH_REFERENCE } from './seatriumph-reference';

type OwnGeometry = <G extends T.BufferGeometry>(geometry:G)=>G;
const stations=SEATRIUMPH_REFERENCE.authoredAssumptions.stations;
export function seatriumphWidth(z:number){
  let i=0;while(i<stations.length-2&&z>stations[i+1][0])i++;
  const [a,av]=stations[i],[b,bv]=stations[i+1],t=T.MathUtils.clamp((z-a)/(b-a),0,1);
  return T.MathUtils.lerp(av,bv,t*t*(3-2*t));
}
export function seatriumphSheer(z:number){
  const bow=Math.max(0,(z-.24)/.26),stern=Math.max(0,(-z-.34)/.16);
  return 2.2*bow*bow+.35*stern*stern;
}
/** No upper roof faces: the independently named deck is the sole top surface. */
export function seatriumphHullGeometry(L:number,B:number,D:number,F:number,under:boolean,own:OwnGeometry){
  const geometry=own(new T.BufferGeometry()),positions:number[]=[],uv:number[]=[],red:number[]=[],navy:number[]=[],nx=200,nc=under?24:5;
  for(let i=0;i<=nx;i++){
    const z=-.5+i/nx,w=B*.5*seatriumphWidth(z),sheer=seatriumphSheer(z),bow=Math.max(0,(z-.2)/.3),stern=Math.max(0,(-z-.32)/.18);
    for(let j=0;j<=nc;j++){
      if(under){const angle=Math.PI*j/nc,fraction=Math.pow(Math.sin(angle),.38),depth=D*(1-.74*bow*bow-.62*stern*stern);positions.push(-Math.cos(angle)*w,-depth*fraction,z*L-L*.026*bow*bow*fraction+L*.012*stern*stern*fraction);}
      else {const side=j<3?-1:1,level=j<3?j:5-j,y=level===0?0:level===1?F-4+sheer:F+sheer;positions.push(side*w*(level===0?1:level===1?.993:.99),y,z*L);}
      uv.push(i/nx*8,j/nc);
    }
  }
  for(let i=0;i<nx;i++)for(let j=0;j<nc;j++){
    if(!under&&j===2)continue;const a=i*(nc+1)+j,b=a+nc+1,target=!under&&(j===1||j===3)?navy:red;
    target.push(...under?[a,a+1,b,b,a+1,b+1]:[a,b,a+1,b,b+1,a+1]);
  }
  for(const i of [0,nx]){
    const a=i*(nc+1);
    if(under)for(let j=1;j<nc;j++)red.push(...i===0?[a,a+j+1,a+j]:[a,a+j,a+j+1]);
    else {const cap=(target:number[],indices:number[])=>target.push(...i===0?indices:indices.flatMap((_,k)=>k%3===0?[indices[k],indices[k+2],indices[k+1]]:[]));cap(red,[a,a+1,a+4,a,a+4,a+5]);cap(navy,[a+1,a+2,a+3,a+1,a+3,a+4]);}
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex([...red,...navy]);
  if(!under){geometry.addGroup(0,red.length,0);geometry.addGroup(red.length,navy.length,1);}geometry.computeVertexNormals();return geometry;
}
export function seatriumphDeckGeometry(L:number,B:number,F:number,own:OwnGeometry){
  const geometry=own(new T.BufferGeometry()),positions:number[]=[],uv:number[]=[],indices:number[]=[],nx=200;
  for(let i=0;i<=nx;i++){const z=-.5+i/nx,w=B*.495*seatriumphWidth(z);for(const side of [-1,0,1]){positions.push(side*w,F+seatriumphSheer(z),z*L);uv.push((side+1)*.5,i/nx*8);}}
  for(let i=0;i<nx;i++)for(let j=0;j<2;j++){const a=i*3+j,b=a+3;indices.push(a,b,a+1,b,b+1,a+1);}
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}
