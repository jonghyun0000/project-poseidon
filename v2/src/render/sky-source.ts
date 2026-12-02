import * as T from 'three';
/** Original authored static sky, retained for reproducible atlas regeneration. */
export function createSkyBackground(){
  const c=document.createElement('canvas');c.width=1024;c.height=512;const ctx=c.getContext('2d')!,g=ctx.createLinearGradient(0,0,0,512);
  g.addColorStop(0,'#506c87');g.addColorStop(.27,'#9db3c0');g.addColorStop(.47,'#d5d7cb');g.addColorStop(.5,'#e4d9bb');g.addColorStop(.53,'#5d797e');g.addColorStop(1,'#152f38');ctx.fillStyle=g;ctx.fillRect(0,0,1024,512);
  const sun=ctx.createRadialGradient(235,200,2,235,200,100);sun.addColorStop(0,'#fff3d5');sun.addColorStop(.08,'#fff0c9');sun.addColorStop(.18,'#e8d5b7');sun.addColorStop(1,'#c7ccca00');ctx.fillStyle=sun;ctx.fillRect(90,70,290,290);
  for(let i=0;i<9;i++){ctx.fillStyle=`rgba(240,237,222,${.014+i*.003})`;ctx.beginPath();ctx.ellipse(i*147%1100,100+(i%4)*24,190,8+(i%3)*7,.02,0,Math.PI*2);ctx.fill();}
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;texture.mapping=T.EquirectangularReflectionMapping;
  return texture;
}
