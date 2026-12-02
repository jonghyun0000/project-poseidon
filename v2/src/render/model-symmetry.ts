import * as T from 'three';

/** Port/starboard audit of a displayed vessel model, in the model root frame
 * (+z bow, +x the side the model code calls starboard). Every mesh — each
 * instance of an instanced mesh — is reduced to its bounding box; a box off
 * the centreline counts as paired when another box of the same size sits at
 * the mirrored position. What is left is on one side only. Read-only: it
 * reports where the authored parts are, it does not decide where they belong.
 * A part that straddles the centreline but is itself lopsided is not detected. */
export interface OneSidedPart { name:string; side:'+x'|'-x'; centreM:[number,number,number]; sizeM:[number,number,number]; instance:number|null }
export interface ModelSymmetry { boxes:number; onCentreline:number; paired:number; oneSided:number; oneSidedByName:Array<{name:string;side:'+x'|'-x';count:number;sample:OneSidedPart}>; toleranceM:number; lateralMomentM4:number }

export function auditModelSymmetry(root:T.Object3D,toleranceM=.06):ModelSymmetry{
  type Box={name:string;c:T.Vector3;s:T.Vector3;instance:number|null;used:boolean};
  const boxes:Box[]=[],matrix=new T.Matrix4(),instanceMatrix=new T.Matrix4(),corner=new T.Vector3(),box=new T.Box3();
  root.updateWorldMatrix(true,true);const inverse=new T.Matrix4().copy(root.matrixWorld).invert();
  root.traverse(object=>{
    const mesh=object as T.Mesh;if(!mesh.isMesh||!mesh.geometry)return;
    // Skip parts that are switched off somewhere up the chain.
    for(let node:T.Object3D|null=mesh;node&&node!==root;node=node.parent)if(!node.visible)return;
    if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();const local=mesh.geometry.boundingBox!;if(local.isEmpty())return;
    matrix.multiplyMatrices(inverse,mesh.matrixWorld);
    const add=(m:T.Matrix4,instance:number|null)=>{
      box.makeEmpty();for(let i=0;i<8;i++){corner.set(i&1?local.max.x:local.min.x,i&2?local.max.y:local.min.y,i&4?local.max.z:local.min.z).applyMatrix4(m);box.expandByPoint(corner);}
      boxes.push({name:mesh.name||'(unnamed)',c:box.getCenter(new T.Vector3()),s:box.getSize(new T.Vector3()),instance,used:false});
    };
    const instanced=mesh as unknown as T.InstancedMesh;
    if(instanced.isInstancedMesh)for(let i=0;i<instanced.count;i++){instanced.getMatrixAt(i,instanceMatrix);add(instanceMatrix.premultiply(matrix),i);}
    else add(matrix,null);
  });
  const near=(a:number,b:number)=>Math.abs(a-b)<=toleranceM;let onCentreline=0,paired=0,moment=0;const oneSided:OneSidedPart[]=[];
  // Bucket by rounded |x|, y, z so the mirror search stays near-linear for thousands of containers.
  const key=(b:Box)=>Math.round(Math.abs(b.c.x)/.25)+'/'+Math.round(b.c.y/.25)+'/'+Math.round(b.c.z/.25),buckets=new Map<string,Box[]>();
  for(const b of boxes){moment+=b.c.x*b.s.x*b.s.y*b.s.z;if(Math.abs(b.c.x)<=toleranceM){onCentreline++;b.used=true;continue;}const k=key(b);(buckets.get(k)??buckets.set(k,[]).get(k)!).push(b);}
  for(const b of boxes){
    if(b.used)continue;
    const rx=Math.round(Math.abs(b.c.x)/.25),ry=Math.round(b.c.y/.25),rz=Math.round(b.c.z/.25);let mate:Box|undefined;
    for(let dx=-1;dx<=1&&!mate;dx++)for(let dy=-1;dy<=1&&!mate;dy++)for(let dz=-1;dz<=1&&!mate;dz++){
      mate=buckets.get((rx+dx)+'/'+(ry+dy)+'/'+(rz+dz))?.find(o=>!o.used&&o!==b&&near(o.c.x,-b.c.x)&&near(o.c.y,b.c.y)&&near(o.c.z,b.c.z)&&near(o.s.x,b.s.x)&&near(o.s.y,b.s.y)&&near(o.s.z,b.s.z));
    }
    if(mate){b.used=mate.used=true;paired+=2;}
    else{b.used=true;oneSided.push({name:b.name,side:b.c.x>0?'+x':'-x',centreM:[b.c.x,b.c.y,b.c.z].map(v=>+v.toFixed(2)) as [number,number,number],sizeM:[b.s.x,b.s.y,b.s.z].map(v=>+v.toFixed(2)) as [number,number,number],instance:b.instance});}
  }
  const groups=new Map<string,{name:string;side:'+x'|'-x';count:number;sample:OneSidedPart}>();
  for(const part of oneSided){const k=part.name+'|'+part.side,g=groups.get(k);if(g)g.count++;else groups.set(k,{name:part.name,side:part.side,count:1,sample:part});}
  return {boxes:boxes.length,onCentreline,paired,oneSided:oneSided.length,oneSidedByName:[...groups.values()].sort((a,b)=>b.count-a.count).slice(0,80),toleranceM,lateralMomentM4:+moment.toFixed(1)};
}
