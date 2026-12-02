import records from './interior-evidence.json';
export interface InteriorEvidenceSource {title:string;url:string;publisher:string;kind:string;reviewedOn:string;edition:string|null;scope:string;}
export interface InteriorEvidence {id:string;name:string;identity:string;alignment:string;drawingStatus:string;facts:string[];modelComparison:string[];missing:string[];sources:InteriorEvidenceSource[];}
export const interiorEvidence:readonly InteriorEvidence[]=records;
export function evidenceFor(id:string){return interiorEvidence.find(record=>record.id===id);}

/** Created on demand, independent of scene/model resource ownership. */
export function mountInteriorEvidence(dialog:HTMLDialogElement,host:HTMLElement,id:string,pauseInput:()=>void){
 const button=document.createElement('button');button.type='button';button.dataset.evidenceOpen='';button.textContent='모델 근거';button.setAttribute('aria-expanded','false');
 dialog.querySelector('header')!.insertBefore(button,dialog.querySelector('[data-exit]'));
 let panel:HTMLElement|undefined,closeButton:HTMLButtonElement|undefined;
 let opener=button;
 const isOpen=()=>!!panel&&!panel.hidden;
 function close(){if(!isOpen())return false;panel!.hidden=true;panel!.style.display='none';button.setAttribute('aria-expanded','false');pauseInput();const focusTarget=opener;opener=button;focusTarget.focus();return true;}
 function add(parent:HTMLElement,tag:string,text:string){const element=document.createElement(tag);element.textContent=text;parent.append(element);return element;}
 function list(title:string,items:readonly string[]){add(panel!,'h3',title).style.cssText='font-size:15px;margin:16px 0 6px';const ul=add(panel!,'ul','');ul.style.cssText='padding-left:20px;margin:0';for(const item of items)add(ul,'li',item).style.marginBottom='6px';}
 function open(trigger=button){
  if(isOpen())return;
  opener=trigger;
  pauseInput();
  if(!panel){
   panel=document.createElement('section');panel.id='interior-evidence-panel';button.setAttribute('aria-controls',panel.id);panel.dataset.evidencePanel=id;panel.tabIndex=-1;panel.setAttribute('role','region');panel.setAttribute('aria-label','내부 모델 근거');panel.style.cssText='position:absolute;z-index:3;right:12px;top:74px;width:min(460px,calc(100% - 24px));max-height:calc(100% - 86px);overflow:auto;box-sizing:border-box;background:#102330;color:#eef5f7;border:1px solid #8ea8b4;border-radius:10px;padding:16px;font-size:14px;line-height:1.55;box-shadow:0 8px 24px #0008';
   const heading=add(panel,'div','');heading.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:12px;position:sticky;top:-16px;background:#102330;padding:8px 0';add(heading,'h2','내부 모델 근거').style.cssText='font-size:18px;margin:0';closeButton=document.createElement('button');closeButton.type='button';closeButton.dataset.evidenceClose='';closeButton.textContent='근거 닫기';closeButton.onclick=close;heading.append(closeButton);
   const record=evidenceFor(id);panel.dataset.alignment='not-registered';
   if(record){
    add(panel,'strong',record.name+' · '+record.identity);add(panel,'p',record.alignment+' · '+record.drawingStatus).dataset.evidenceStatus='';
    list('확인한 공식 사실',record.facts);list('현재 모델과의 대응·차이',record.modelComparison);list('미확보·추가 검증',record.missing);
    add(panel,'h3','출처와 적용 범위').style.fontSize='15px';
    for(const source of record.sources){const article=add(panel,'article','');article.style.marginBottom='14px';const link=add(article,'a',source.title)as HTMLAnchorElement;link.href=source.url;link.target='_blank';link.rel='noopener noreferrer';link.style.cssText='color:#91e2e4;text-decoration:underline';add(article,'p',source.kind+' · '+source.publisher+' · 검토 '+source.reviewedOn).style.margin='4px 0';add(article,'p',source.edition??'판본·발행일 미기재').style.margin='4px 0';add(article,'p',source.scope).style.margin='4px 0';}
   }else add(panel,'p','등록된 내부 근거 없음 · 모델 좌표 정합 미완료');
   add(panel,'p','계기 화면은 데모입니다. 공식 제원·사진이나 공개 배치도 열람이 이 모델의 실측 정합·운항 검증을 뜻하지 않습니다.').style.cssText='border-top:1px solid #527182;padding-top:12px';
   add(panel,'p','근거를 보는 동안 보행·문 조작·시선 드래그가 멈춥니다. Esc로 근거를 닫을 수 있습니다.');host.append(panel);
  }
  panel.hidden=false;panel.style.display='block';button.setAttribute('aria-expanded','true');panel.focus();
 };
 button.onclick=()=>{if(!close())open();};
 return {isOpen,open,close,dispose(){button.onclick=null;if(closeButton)closeButton.onclick=null;panel?.remove();button.remove();}};
}
