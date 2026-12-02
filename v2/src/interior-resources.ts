import * as T from 'three';

/** One boarding session owns this pool; no resources survive its disposal. */
export class InteriorResources {
 private boxes=new Map<string,T.BoxGeometry>();
 private materials=new Set<T.Material>();
 box(w:number,h:number,d:number){
  const key=`${w},${h},${d}`;
  let geometry=this.boxes.get(key);
  if(!geometry){geometry=new T.BoxGeometry(w,h,d);this.boxes.set(key,geometry);}
  return geometry;
 }
 material(color:string){
  // Builders mutate display maps/emissive values, so materials stay mesh-local.
  const material=new T.MeshStandardMaterial({color,roughness:.65,metalness:.15});
  this.materials.add(material);return material;
 }
 consolidate(root:T.Object3D){
  // Only unmodified, untextured factory materials may share after builders finish.
  const plain=new Map<string,T.MeshStandardMaterial>();
  root.traverse(object=>{
   if(!(object instanceof T.Mesh)||!(object.material instanceof T.MeshStandardMaterial))return;
   const material=object.material;
   if(!this.materials.has(material)||material.map||material.emissiveMap||material.emissive.getHex()!==0||material.roughness!==.65||material.metalness!==.15)return;
   const key=material.color.toArray().join(',');
   const existing=plain.get(key);
   if(existing&&existing!==material){object.material=existing;material.dispose();this.materials.delete(material);}
   else if(!existing)plain.set(key,material);
  });
 }
 dispose(root:T.Object3D){
  const geometries=new Set<T.BufferGeometry>(this.boxes.values()),materials=new Set(this.materials),textures=new Set<T.Texture>();
  // Include replacements and partially constructed builders that never returned a disposer.
  root.traverse(object=>{if(object instanceof T.Mesh){geometries.add(object.geometry);for(const material of Array.isArray(object.material)?object.material:[object.material])materials.add(material);}});
  for(const material of materials)for(const value of Object.values(material))if(value instanceof T.Texture)textures.add(value);
  for(const texture of textures)texture.dispose();
  for(const geometry of geometries)geometry.dispose();
  for(const material of materials)material.dispose();
  this.boxes.clear();this.materials.clear();
 }
}

export function interiorLifetime(onClose:()=>void){
 let closed=false;const cleanups:(()=>void)[]=[];
 return {
  defer(cleanup:()=>void){cleanups.push(cleanup);},
  close(){
   if(closed)return;closed=true;
   const errors:unknown[]=[];
   for(const cleanup of cleanups.reverse())try{cleanup();}catch(error){errors.push(error);}
   cleanups.length=0;
   try{onClose();}catch(error){errors.push(error);}
   if(errors.length)throw new AggregateError(errors,'Interior cleanup failed');
  },
 };
}
