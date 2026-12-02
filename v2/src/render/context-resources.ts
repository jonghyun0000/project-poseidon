import * as T from 'three';

/** Notify renderer owners while their context is lost. Retained CPU geometry,
 * materials, texture Sources/images, instance data, graph and source leases stay
 * intact so the same objects can upload again after restoration. Render targets
 * are excluded: their framebuffer owner must release them explicitly. */
export function releaseObjectGpuResources(roots:Iterable<T.Object3D>){
 const instances=new Set<T.InstancedMesh>(),geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>();
 const texture=(value:unknown)=>{if(value instanceof T.Texture&&!value.isRenderTargetTexture)textures.add(value);else if(Array.isArray(value))for(const item of value)if(item instanceof T.Texture&&!item.isRenderTargetTexture)textures.add(item);};
 for(const root of roots)root.traverse(object=>{
  const mesh=object as T.Mesh;if(mesh.geometry)geometries.add(mesh.geometry);
  if(mesh.material)for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])materials.add(material);
  if(object instanceof T.InstancedMesh){instances.add(object);texture(object.morphTexture);}
 });
 for(const material of materials){
  Object.values(material).forEach(texture);
  const uniforms=(material as T.ShaderMaterial).uniforms;if(uniforms)for(const uniform of Object.values(uniforms))texture(uniform.value);
 }
 let failed=false,failure:unknown;const attempt=(operation:()=>void)=>{try{operation();}catch(error){if(!failed){failed=true;failure=error;}}};
 // InstancedMesh.dispose also clears its CPU morphTexture. Its public dispose
 // event is the renderer's GPU-buffer notification; retain that CPU field and
 // release the morph texture's GPU wrapper once with the other unique textures.
 for(const instance of instances)attempt(()=>instance.dispatchEvent({type:'dispose'}));
 for(const value of textures)attempt(()=>value.dispose());
 for(const value of geometries)attempt(()=>value.dispose());
 for(const value of materials)attempt(()=>value.dispose());
 if(failed)throw failure;
 return {instances:instances.size,geometries:geometries.size,materials:materials.size,textures:textures.size};
}
