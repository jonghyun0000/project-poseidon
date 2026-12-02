import {interiorNavigation,type InteriorDestination,type InteriorPosition} from './interior-destinations';
export type {InteriorDestination} from './interior-destinations';
export function interiorGuidance(shipId:string,footY:number,yaw:number,target:InteriorDestination,position?:InteriorPosition,includePlan=false){
 const compact=['asd','fcs'].includes(shipId),height=compact?2.4:3.6;
 const level=Math.abs(footY)<.06?'main':Math.abs(footY-height)<.06?'bridge':Math.abs(footY+height)<.06?'engine':footY>0?'bridge-stairs':'engine-stairs';
 const floors={main:'주갑판',bridge:'선교층',engine:'기관실층','bridge-stairs':'선교 연결 계단','engine-stairs':'기관실 연결 계단'};
 const directions=['앞쪽','앞·왼쪽','왼쪽','뒤·왼쪽','뒤쪽','뒤·오른쪽','오른쪽','앞·오른쪽'];
 const heading=directions[((Math.round(yaw/(Math.PI/4))%8)+8)%8];
 const fromBridge='선교 중앙 계단으로 주갑판까지 내려오세요. ';
 const fromEngine=compact?'기관실 앞쪽 계단으로 주갑판까지 올라오세요. ':'기관실 입구 왼쪽 계단으로 주갑판까지 올라오세요. ';
 let route='';
 if(target==='bridge')route=level==='bridge'?'선교층입니다. 중앙 통로에서 콘솔을 둘러보세요.':(footY<-.06?fromEngine:'')+'출입문에서 안쪽을 향해 중앙 통로로 직진한 뒤 선교 계단을 올라가세요.';
 else if(target==='engine')route=level==='engine'?'기관실층입니다. 장비 사이 통로로 이동하세요.':(footY>.06?fromBridge:'')+(compact?'출입문 안에서 오른쪽으로 이동한 뒤 뒤쪽 하행 계단으로 내려가세요.':'출입문 안에서 오른쪽 계단을 따라 내려가세요.');
 else route=(footY>.06?fromBridge:footY<-.06?fromEngine:'')+'주갑판 중앙 통로로 돌아와 외부 갑판 쪽 출입문으로 이동하세요. 문 근처에서 E로 조작할 수 있습니다.';
 const navigation=position?interiorNavigation(shipId,footY,target,position,includePlan):undefined;
 return {level,floor:floors[level],heading,route,arrived:false,next:null,...navigation};
}
