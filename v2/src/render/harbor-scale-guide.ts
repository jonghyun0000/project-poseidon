import * as T from 'three';
import { HARBOR_DISPLAY } from './harbor';

/** Flat marks for the size-comparison placement, in harbour-anchor metres
 * (+x east, +z north, like the harbour buffers): the reference quay edge and
 * the clearance line from that edge to the hull side with end caps. They mark
 * where the stated numbers are measured; they are not a berth, a fender line
 * or a navigational limit. */
export interface HarborScaleGuidePoints { edge:[{x:number;z:number},{x:number;z:number}]; clearance:[{x:number;z:number},{x:number;z:number}] }
export function buildHarborScaleGuide(points:HarborScaleGuidePoints){
  const positions:number[]=[],colors:number[]=[],y=HARBOR_DISPLAY.basePlaneM+.6;
  const ribbon=(a:{x:number;z:number},b:{x:number;z:number},width:number,color:T.Color)=>{
    const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz)||1,nx=-dz/length*width/2,nz=dx/length*width/2;
    const corners=[[a.x+nx,a.z+nz],[a.x-nx,a.z-nz],[b.x+nx,b.z+nz],[b.x-nx,b.z-nz]];
    for(const i of [0,1,2,2,1,3]){positions.push(corners[i][0],y,corners[i][1]);colors.push(color.r,color.g,color.b);}
  };
  const edgeColor=new T.Color('#ffcf70'),lineColor=new T.Color('#8fe3ff'),[a,b]=points.edge,[foot,side]=points.clearance;
  ribbon(a,b,7,edgeColor);
  ribbon(foot,side,3,lineColor);
  // End caps perpendicular to the clearance line.
  const dx=side.x-foot.x,dz=side.z-foot.z,length=Math.hypot(dx,dz)||1,px=-dz/length*16,pz=dx/length*16;
  for(const end of [foot,side])ribbon({x:end.x-px,z:end.z-pz},{x:end.x+px,z:end.z+pz},3,lineColor);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,fog:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-12});
  const mesh=new T.Mesh(geometry,material);mesh.name='harbor-scale-guide';mesh.renderOrder=4;
  return {mesh,dispose(){mesh.removeFromParent();geometry.dispose();material.dispose();}};
}
