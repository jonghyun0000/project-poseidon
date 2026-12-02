import * as T from 'three';

type Box = (x:number,y:number,z:number,width:number,height:number,depth:number,color:string,solid?:boolean)=>T.Mesh;

// Mounted on the engine-room side of the bulkhead, left of the open stairs.
export function addCompactEngineReturnSign(box: Box) {
 const signCanvas=document.createElement('canvas');
 signCanvas.width=512;signCanvas.height=160;
 const signContext=signCanvas.getContext('2d');
 if(!signContext)return;
 const returnSign=box(.65,-1.25,10.102,1.18,.4,.035,'#ffffff',false);
 signContext.fillStyle='#173745';signContext.fillRect(0,0,512,160);
 signContext.strokeStyle='#a3c2b8';signContext.lineWidth=4;signContext.strokeRect(8,8,496,144);
 signContext.fillStyle='#e9f0e8';signContext.font='bold 55px sans-serif';signContext.fillText('갑판 복귀',28,72);
 signContext.font='bold 25px sans-serif';signContext.fillText('TO MAIN DECK',30,119);
 signContext.font='bold 84px sans-serif';signContext.fillText('→',382,107);
 const signTexture=new T.CanvasTexture(signCanvas);signTexture.colorSpace=T.SRGBColorSpace;
 const signMaterial=(returnSign.material as T.MeshStandardMaterial).clone();
 signMaterial.map=signTexture;returnSign.material=signMaterial;
}
