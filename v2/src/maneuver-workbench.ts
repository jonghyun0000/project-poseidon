const tabs=[['mmg','MMG 비교',['mmg-host']],['hull','저속 선체',['low-speed-host']],['surge','종운동',['surge-host']],['planar','관성 운동',['planar-host']],['hydro','유체력',['hydro-host']],['commands','명령 시간표',['command-host']],['response','기관 · 외력',['response-host','forcing-host']],['research','기록 · 보고서',['research-host']]] as const;
export type ManeuverTab=typeof tabs[number][0];
/** A canceled worker can rerender its form; preserve even invalid/unsubmitted text. */
export function retainWorkbenchInputs(host:HTMLElement) {
  const inputs=Array.from(host.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('form input[id]:not([type=file]),form select[id],form textarea[id]')).map(input=>({id:input.id,value:input.value,checked:input instanceof HTMLInputElement?input.checked:null}));
  return ()=>{for(const saved of inputs){const input=host.querySelector<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('#'+CSS.escape(saved.id));if(input){input.value=saved.value;if(input instanceof HTMLInputElement&&saved.checked!==null)input.checked=saved.checked;}}};
}
export function workbenchMarkup(){return `<h2 class="workbench-title">조종성 연구 작업대</h2><p>공개 연구모형의 가정과 결과를 검토합니다. 실제 12척 항해모형과 분리되어 있습니다.</p><div class="research-tabs" role="tablist" aria-label="조종성 연구 도구">${tabs.map(([id,label],i)=>`<button type="button" role="tab" id="research-tab-${id}" data-research-tab="${id}" aria-controls="research-tool-${id}" aria-selected="${i===0}" tabindex="${i===0?0:-1}">${label}</button>`).join('')}</div>${tabs.map(([id,,hosts],i)=>`<div role="tabpanel" id="research-tool-${id}" aria-labelledby="research-tab-${id}" tabindex="0" ${i?'hidden':''}>${hosts.map(h=>`<div id="${h}"></div>`).join('')}</div>`).join('')}`;}
export function mountWorkbench(host:HTMLElement,onLeave:()=>void) {
  let active:ManeuverTab='mmg';
  const buttons=Array.from(host.querySelectorAll<HTMLButtonElement>('[data-research-tab]'));
  const select=(id:ManeuverTab,focus=false)=>{
    if(!tabs.some(t=>t[0]===id))return;
    if(active!==id)onLeave();active=id;
    for(const button of buttons){const selected=button.dataset.researchTab===id;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;host.querySelector<HTMLElement>('#'+button.getAttribute('aria-controls'))!.hidden=!selected;if(selected&&focus)button.focus();}
  };
  host.addEventListener('click',event=>{const button=(event.target as HTMLElement).closest<HTMLButtonElement>('[data-research-tab]');if(button)select(button.dataset.researchTab as ManeuverTab);});
  host.addEventListener('keydown',event=>{
    const button=(event.target as HTMLElement).closest<HTMLButtonElement>('[data-research-tab]');if(!button)return;
    const index=buttons.indexOf(button),offset=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;
    if(offset||event.key==='Home'||event.key==='End'){event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+offset+buttons.length)%buttons.length;select(buttons[next].dataset.researchTab as ManeuverTab,true);}
  });
  return {select,get active(){return active;}};
}
