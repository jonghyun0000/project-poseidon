import * as T from 'three';
import { AURORA_REFERENCE } from './aurora-reference';

type OwnGeometry = <G extends T.BufferGeometry>(geometry:G)=>G;
const authored=AURORA_REFERENCE.authoredAssumptions;
function widthAt(z:number,stations:readonly (readonly number[])[]){
  let i=0;while(i<stations.length-2&&z>stations[i+1][0])i++;
  const [a,av]=stations[i],[b,bv]=stations[i+1],t=T.MathUtils.clamp((z-a)/(b-a),0,1);
  return T.MathUtils.lerp(av,bv,t*t*(3-2*t));
}
export const auroraLowerWidth=(z:number)=>widthAt(z,authored.lowerHullStations);
export const auroraCargoWidth=(z:number)=>widthAt(z,authored.cargoCasingStations);
export const auroraLowerZ=(z:number,L:number)=>L*(z-authored.lowerHullForeCutbackOverLoa*T.MathUtils.smoothstep(z,.25,.5));
export function auroraPaintBoundary(z:number){
  const roof=authored.weatherDeckLocalYM,stern=T.MathUtils.smoothstep(-z,.34,.48),bow=T.MathUtils.smoothstep(z,.24,.48);
  return Math.min(roof-.5,authored.paintBoundaryMidLocalYM+authored.paintBoundaryBowRiseM*bow+(roof-authored.paintBoundaryMidLocalYM-.5)*stern);
}
export function auroraBodyPoint(z:number,y:number,side:number,L:number,B:number){
  const base=authored.freeboardM,boundary=auroraPaintBoundary(z),roof=authored.weatherDeckLocalYM,t=T.MathUtils.clamp((y-base)/(boundary-base),0,1);
  const lower=B*.5*authored.cargoCasingBeamScale*auroraLowerWidth(z),upper=B*.5*authored.cargoCasingBeamScale*auroraCargoWidth(z);
  const tumble=y>boundary?T.MathUtils.lerp(1,.997,(y-boundary)/(roof-boundary)):1;
  return new T.Vector3(side*T.MathUtils.lerp(lower,upper,t)*tumble,y,T.MathUtils.lerp(auroraLowerZ(z,L),z*L,t));
}
function finish(geometry:T.BufferGeometry,positions:number[],uv:number[],indices:number[]){
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}
/** Lower structural display hull, with a .03LOA shorter forebody than the upper casing. */
export function auroraHullGeometry(L:number,B:number,D:number,F:number,under:boolean,own:OwnGeometry){
  const geometry=own(new T.BufferGeometry()),positions:number[]=[],uv:number[]=[],indices:number[]=[],nx=160,nc=under?24:3;
  for(let i=0;i<=nx;i++){
    const z=-.5+i/nx,w=B*.5*auroraLowerWidth(z),bow=Math.max(0,(z-.18)/.32),stern=Math.max(0,(-z-.32)/.18);
    for(let j=0;j<=nc;j++){
      if(under){const angle=Math.PI*j/nc,s=Math.sin(angle),depth=D*(1-.72*bow*bow-.56*stern*stern);positions.push(-Math.cos(angle)*w*(1-.10*s*s),-depth*Math.pow(s,.48),auroraLowerZ(z,L)-L*.024*bow*bow*s+L*.008*stern*stern*s);}
      else {const side=j<2?-1:1,top=j===1||j===2;positions.push(side*w*(top?authored.cargoCasingBeamScale:1),top?F:0,auroraLowerZ(z,L));}
      uv.push(i/nx*8,j/nc);
    }
  }
  for(let i=0;i<nx;i++)for(let j=0;j<nc;j++){
    if(!under&&j===1)continue;const a=i*(nc+1)+j,b=a+nc+1;indices.push(...under?[a,a+1,b,b,a+1,b+1]:[a,b,a+1,b,b+1,a+1]);
  }
  for(const i of [0,nx]){const a=i*(nc+1);if(under)for(let j=1;j<nc;j++)indices.push(...i===0?[a,a+j+1,a+j]:[a,a+j,a+j+1]);else indices.push(...i===0?[a,a+1,a+2,a,a+2,a+3]:[a,a+2,a+1,a,a+3,a+2]);}
  return finish(geometry,positions,uv,indices);
}
/** Sole lower deck surface. The cargo casing has neither bottom nor roof caps. */
export function auroraLowerDeckGeometry(L:number,B:number,F:number,own:OwnGeometry){
  const geometry=own(new T.BufferGeometry()),positions:number[]=[],uv:number[]=[],indices:number[]=[],nx=160;
  for(let i=0;i<=nx;i++){const z=-.5+i/nx,w=B*.5*authored.cargoCasingBeamScale*auroraLowerWidth(z);for(const side of [-1,0,1]){positions.push(side*w,F,auroraLowerZ(z,L));uv.push((side+1)*.5,i/nx*8);}}
  for(let i=0;i<nx;i++)for(let j=0;j<2;j++){const a=i*3+j,b=a+3;indices.push(a,b,a+1,b,b+1,a+1);}
  return finish(geometry,positions,uv,indices);
}
/** Continuous rounded sides and flared bow, two contiguous paint groups, no duplicate deck. */
export function auroraCargoGeometry(L:number,B:number,own:OwnGeometry){
  const geometry=own(new T.BufferGeometry()),positions:number[]=[],uv:number[]=[],dark:number[]=[],light:number[]=[],nx=200,nc=5;
  for(let i=0;i<=nx;i++){
    const z=-.5+i/nx,boundary=auroraPaintBoundary(z),heights=[authored.freeboardM,boundary,authored.weatherDeckLocalYM];
    for(let j=0;j<=nc;j++){const side=j<3?-1:1,level=j<3?j:5-j,p=auroraBodyPoint(z,heights[level],side,L,B);positions.push(p.x,p.y,p.z);uv.push(i/nx*8,level*.5);}
  }
  for(let i=0;i<nx;i++)for(let j=0;j<nc;j++){if(j===2)continue;const a=i*6+j,b=a+6,target=j===0||j===4?dark:light;target.push(a,b,a+1,b,b+1,a+1);}
  for(const i of [0,nx]){const a=i*6,cap=(list:number[],v:number[])=>list.push(...i===0?v:v.flatMap((_,k)=>k%3===0?[v[k],v[k+2],v[k+1]]:[]));cap(dark,[a,a+1,a+4,a,a+4,a+5]);cap(light,[a+1,a+2,a+3,a+1,a+3,a+4]);}
  finish(geometry,positions,uv,[...dark,...light]);geometry.addGroup(0,dark.length,0);geometry.addGroup(dark.length,light.length,1);return geometry;
}
/** Flat upper main roof and recessed forward working deck use separate nonoverlapping ranges. */
export function auroraWeatherDeckGeometry(L:number,B:number,y:number,aft:number,fore:number,insetM:number,own:OwnGeometry){
  const geometry=own(new T.BufferGeometry()),positions:number[]=[],uv:number[]=[],indices:number[]=[],nx=100;
  for(let i=0;i<=nx;i++){const z=T.MathUtils.lerp(aft,fore,i/nx),outer=auroraBodyPoint(z,authored.weatherDeckLocalYM,1,L,B),w=Math.max(.1,outer.x-insetM);for(const side of [-1,0,1]){positions.push(side*w,y,z*L);uv.push((side+1)*.5,i/nx*6);}}
  for(let i=0;i<nx;i++)for(let j=0;j<2;j++){const a=i*3+j,b=a+3;indices.push(a,b,a+1,b,b+1,a+1);}
  return finish(geometry,positions,uv,indices);
}
/** An inward face and top lip close the authored raised bow bulwark around the recess. */
export function auroraForeBulwarkGeometry(L:number,B:number,own:OwnGeometry){
  const geometry=own(new T.BufferGeometry()),positions:number[]=[],uv:number[]=[],indices:number[]=[],roof=authored.weatherDeckLocalYM,floor=roof-authored.forwardRecessDepthM,points:T.Vector3[]=[];
  for(let i=0;i<=48;i++){const z=T.MathUtils.lerp(authored.forwardRecessAftZOverLoa,.5,i/48);points.push(auroraBodyPoint(z,roof,-1,L,B));}
  for(let i=48;i>=0;i--){const z=T.MathUtils.lerp(authored.forwardRecessAftZOverLoa,.5,i/48);points.push(auroraBodyPoint(z,roof,1,L,B));}
  for(let i=0;i<points.length;i++){
    const p=points[i],innerX=p.x-Math.sign(p.x)*.4,innerZ=p.z>=L*.499?p.z-.4:p.z;
    positions.push(p.x,roof,p.z,innerX,roof,innerZ,innerX,floor,innerZ);uv.push(i/points.length*8,1,i/points.length*8,.8,i/points.length*8,0);
  }
  for(let i=0;i<points.length-1;i++){const a=i*3,b=a+3;indices.push(a,b,a+1,b,b+1,a+1,a+1,b+1,a+2,b+1,b+2,a+2);}
  return finish(geometry,positions,uv,indices);
}
/** A single vertical step face closes the rear of the recess without deck caps. */
export function auroraRecessAftBulkheadGeometry(L:number,B:number,own:OwnGeometry){
  const geometry=own(new T.BufferGeometry()),roof=authored.weatherDeckLocalYM,floor=roof-authored.forwardRecessDepthM,z=L*authored.forwardRecessAftZOverLoa,w=auroraBodyPoint(authored.forwardRecessAftZOverLoa,roof,1,L,B).x-.4;
  return finish(geometry,[-w,floor,z,w,floor,z,-w,roof,z,w,roof,z],[0,0,1,0,0,1,1,1],[0,1,2,1,3,2]);
}
/** One self-authored text region follows each actual curved side, with no source-photo pixels. */
export function auroraSideLabelGeometry(L:number,B:number,side:number,zMin:number,zMax:number,yMin:number,yMax:number,atlasRect:readonly number[],own:OwnGeometry){
  const geometry=own(new T.BufferGeometry()),positions:number[]=[],uv:number[]=[],indices:number[]=[],nx=48;
  for(let i=0;i<=nx;i++){
    const z=T.MathUtils.lerp(zMin,zMax,i/nx),u=T.MathUtils.lerp(atlasRect[0],atlasRect[2],side<0?i/nx:1-i/nx);
    for(const [j,y]of[yMin,yMax].entries()){const p=auroraBodyPoint(z,y,side,L,B);p.x+=side*.025;positions.push(p.x,p.y,p.z);uv.push(u,j===0?atlasRect[1]:atlasRect[3]);}
  }
  for(let i=0;i<nx;i++){const a=i*2,b=a+2;indices.push(...side<0?[a,b,a+1,b,b+1,a+1]:[a,a+1,b,b,a+1,b+1]);}
  return finish(geometry,positions,uv,indices);
}
