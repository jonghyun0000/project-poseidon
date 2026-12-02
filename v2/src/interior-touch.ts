export type InteriorTouchDirection='forward'|'back'|'left'|'right';
const vectors:Record<InteriorTouchDirection,{x:number;z:number}>={forward:{x:0,z:-1},back:{x:0,z:1},left:{x:-1,z:0},right:{x:1,z:0}};
/** Pointer IDs own their held direction; another finger cannot release it. */
export function interiorTouchState(){
 const held=new Map<number,InteriorTouchDirection>();
 return {
  begin(id:number,direction:InteriorTouchDirection){if(held.has(id))return false;held.set(id,direction);return true;},
  end(id:number){held.delete(id);},clear(){held.clear();},
  axes(){let x=0,z=0;for(const direction of held.values()){x+=vectors[direction].x;z+=vectors[direction].z;}return{x:Math.sign(x),z:Math.sign(z)};},
  active(direction:InteriorTouchDirection){return [...held.values()].includes(direction);},
 };
}
export function mountInteriorTouch(host:HTMLElement,available:()=>boolean){
 const state=interiorTouchState(),root=document.createElement('div');root.className='interior-touch';root.dataset.touchControls='';root.oncontextmenu=event=>event.preventDefault();root.setAttribute('role','group');root.setAttribute('aria-label','선내 이동 · 버튼을 누른 채 걷기');
 const labels:Record<InteriorTouchDirection,string>={forward:'앞으로 이동',back:'뒤로 이동',left:'왼쪽으로 이동',right:'오른쪽으로 이동'},symbols={forward:'▲',back:'▼',left:'◀',right:'▶'};
 const buttons=new Map<InteriorTouchDirection,HTMLButtonElement>(),captures=new Map<number,HTMLButtonElement>();let disposed=false;
 function render(){for(const [direction,button]of buttons){const pressed=String(state.active(direction));if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);}}
 function release(id:number){const button=captures.get(id);captures.delete(id);state.end(id);if(button?.hasPointerCapture(id))button.releasePointerCapture(id);render();}
 for(const direction of ['forward','left','back','right']as const){const button=document.createElement('button');button.type='button';button.dataset.touchDirection=direction;button.setAttribute('aria-label',labels[direction]+' · 누르고 있기');button.textContent=symbols[direction];button.onpointerdown=event=>{if(disposed||!available())return;event.preventDefault();event.stopPropagation();if(!state.begin(event.pointerId,direction))return;captures.set(event.pointerId,button);try{button.setPointerCapture(event.pointerId);}catch{release(event.pointerId);return;}render();};button.onpointerup=button.onpointercancel=button.onlostpointercapture=event=>{release(event.pointerId);};buttons.set(direction,button);root.append(button);}
 const caption=document.createElement('small');caption.textContent='누르고 이동';root.append(caption);host.append(root);render();
 function clear(){state.clear();const ids=[...captures.keys()];for(const id of ids)release(id);render();}
 return {axes:()=>state.axes(),clear,dispose(){if(disposed)return;disposed=true;clear();for(const button of buttons.values())button.onpointerdown=button.onpointerup=button.onpointercancel=button.onlostpointercapture=null;root.oncontextmenu=null;root.remove();}};
}
