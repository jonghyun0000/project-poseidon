import type {HydroEnvironmentStudy} from './core/hydro-environment-study';
import {recordedTimes,playbackTime,type ResearchCursor} from './core/research-inspector';
import {researchPanel} from './research-panel';
import type {ResearchBuild,ResearchReceipt,restoreResearch} from './research-session';
import {download} from './data';
type Restored=Awaited<ReturnType<typeof restoreResearch>>;
type Job='import'|'save'|'report'|'print';
export class ResearchWorkspace {
  private host:HTMLElement|null=null;
  private study:HydroEnvironmentStudy|null=null;
  private cursor:ResearchCursor={timeS:0,caseId:'water-only',speed:1};
  private receipt:ResearchReceipt|null=null;
  private worker:Worker|null=null;
  private job:Job|null=null;
  private epoch=0;
  private timer:ReturnType<typeof setTimeout>|null=null;
  private message:string|null=null;
  private frame:number|null=null;
  private playing=false;
  private printFrame:HTMLIFrameElement|null=null;
  private printUrl:string|null=null;
  private printTimer:ReturnType<typeof setTimeout>|null=null;
  constructor(private options:{build:()=>ResearchBuild|null;active:()=>boolean;onImportStart:()=>void;onRestore:(result:Restored)=>void}){}
  mount(host:HTMLElement) {
    this.host=host;
    host.onclick=event=>{
      const id=(event.target as HTMLElement).closest('button')?.id;
      if(id==='research-cancel')this.cancel('연구 작업을 취소했습니다.');
      if(id==='research-save')this.start('save');
      if(id==='research-report')this.start('report');
      if(id==='research-print')this.start('print');
      if(id==='research-play')this.togglePlayback();
      if(!this.study)return;
      const times=recordedTimes(this.study),index=times.indexOf(this.cursor.timeS);
      if(id==='research-prev'||id==='research-next'){this.pause();this.cursor.timeS=times[Math.max(0,Math.min(times.length-1,index+(id==='research-prev'?-1:1)))];this.render();}
      if(id==='research-seek'){
        const input=host.querySelector<HTMLInputElement>('#research-time')!,t=Number(input.value);this.pause();
        if(!input.value.trim()||!times.includes(t))this.message='실제로 기록된 시각만 조회할 수 있습니다. 이전·다음 표본 또는 슬라이더를 사용하세요.';
        else{this.cursor.timeS=t;this.message=null;}this.render();
      }
    };
    host.onchange=event=>{
      const input=event.target as HTMLInputElement;
      if(input.id==='research-file'&&input.files?.[0])this.start('import',input.files[0]);
      if(input.id==='research-case'){this.pause();this.cursor.caseId=input.value;this.render();}
      if(input.id==='research-speed'){this.pause();this.cursor.speed=Number(input.value)as 1|10|60;this.render();}
    };
    host.oninput=event=>{
      const input=event.target as HTMLInputElement;
      if(input.id==='research-slider'&&this.study){this.pause();this.cursor.timeS=recordedTimes(this.study)[Number(input.value)];this.render();this.host?.querySelector<HTMLElement>('#research-slider')?.focus();}
    };
    this.render();
  }
  setStudy(study:HydroEnvironmentStudy|null) {
    if(this.study===study)return;
    this.cancel();this.study=study;this.cursor={timeS:0,caseId:'water-only',speed:1};this.receipt=null;this.message=study?'새 실행결과가 기록되었습니다.':null;this.render();
  }
  snapshot(){return {busy:!!this.worker,job:this.job,message:this.message,playing:this.playing,cursor:{...this.cursor},receipt:this.receipt?structuredClone(this.receipt):null};}
  pause(){if(this.frame!==null)cancelAnimationFrame(this.frame);this.frame=null;this.playing=false;}
  private clearPrint() {
    this.printFrame?.remove();this.printFrame=null;
    if(this.printUrl)URL.revokeObjectURL(this.printUrl);this.printUrl=null;
    if(this.printTimer!==null)clearTimeout(this.printTimer);this.printTimer=null;
  }
  cancel(message?:string){
    this.epoch++;this.worker?.terminate();this.worker=null;this.job=null;
    if(this.timer!==null)clearTimeout(this.timer);this.timer=null;
    this.pause();this.clearPrint();if(message)this.message=message;this.render();
  }
  private render(){if(this.host)this.host.innerHTML=researchPanel(this.study,this.cursor,this.job,this.message,this.playing,this.receipt?`복원 검사: 전체 결과 exact / 생성 ${this.receipt.producerSource.slice(0,12)} / 검사 ${this.receipt.validatorSource.slice(0,12)}.`:'현재 실행 결과.');}
  private togglePlayback(){
    if(!this.study)return;
    if(this.playing){this.pause();this.render();return;}
    const times=recordedTimes(this.study),endS=Math.max(...this.study.cases.map(c=>c.end.timeS));
    if(this.cursor.timeS>=endS)this.cursor.timeS=0;
    const startS=this.cursor.timeS,startMs=performance.now(),speed=this.cursor.speed;
    this.playing=true;this.render();
    const tick=()=>{
      if(!this.playing||!this.options.active()) {this.pause();this.render();return;}
      const next=playbackTime(times,startS,performance.now()-startMs,speed,endS);
      if(next.timeS!==this.cursor.timeS){this.cursor.timeS=next.timeS;this.render();}
      if(next.done){this.pause();this.render();return;}
      this.frame=requestAnimationFrame(tick);
    };
    this.frame=requestAnimationFrame(tick);
  }
  private print(html:string,id:number) {
    this.clearPrint();const frame=document.createElement('iframe');frame.title='연구 보고서 인쇄';frame.style.cssText='position:fixed;width:1px;height:1px;left:-10000px;border:0';
    this.printFrame=frame;this.printUrl=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
    frame.onload=async()=>{
      try{await frame.contentDocument?.fonts.ready;if(id!==this.epoch||this.printFrame!==frame||!this.options.active())return;frame.contentWindow?.addEventListener('afterprint',()=>{if(this.printFrame===frame)this.clearPrint();},{once:true});frame.contentWindow?.print();}
      catch(error){this.message='인쇄 준비 실패: '+(error as Error).message;this.clearPrint();this.render();}
    };
    frame.src=this.printUrl;document.body.append(frame);
    this.printTimer=setTimeout(()=>this.clearPrint(),120000);
  }
  private start(kind:Job,file?:File) {
    this.cancel();if(kind==='import')this.options.onImportStart();
    const build=this.options.build();if(!build){this.message='코드 판본을 불러온 뒤 다시 시도하세요.';this.render();return;}
    if(kind!=='import'&&!this.study)return;
    const id=this.epoch;
    try {
      const worker=new Worker(new URL('./research-session.worker.ts',import.meta.url),{type:'module'});this.worker=worker;this.job=kind;this.message=null;
      const current=()=>this.worker===worker&&this.epoch===id&&this.options.active();
      const finish=(error?:string)=>{worker.terminate();this.worker=null;this.job=null;if(this.timer!==null)clearTimeout(this.timer);this.timer=null;if(error)this.message=error;this.render();};
      worker.onmessage=event=>{
        if(!current()||event.data?.id!==id||event.data?.kind!==kind)return;
        if(event.data.error){finish(String(event.data.error));return;}
        try {
          if(kind==='import'){
            const result=event.data.result as Restored;
            if(result?.study?.schemaVersion!=='poseidon-hydro-environment-study/1'||result.receipt?.fullResultExact!==true)throw Error('복원 응답 형식이 유효하지 않습니다.');
            this.study=result.study;this.cursor=result.cursor;this.receipt=result.receipt;this.options.onRestore(result);this.message='계산 판본과 재실행 전체 결과가 정확히 일치하여 복원했습니다.';
          }else{
            if(typeof event.data.text!=='string')throw Error('내보내기 응답 형식이 유효하지 않습니다.');
            if(kind==='print')this.print(event.data.text,id);
            else download(kind==='save'?'poseidon-research-session.json':'poseidon-research-report.html',event.data.text,kind==='save'?'application/json':'text/html;charset=utf-8');
            this.message=kind==='print'?'인쇄 보고서를 준비했습니다.':'연구 파일을 저장했습니다.';
          }
          finish();
        }catch(error){finish((error as Error).message);}
      };
      worker.onerror=event=>{event.preventDefault();if(current())finish('연구 작업 실패: '+event.message);};
      this.timer=setTimeout(()=>{if(current())finish('연구 작업 제한시간30초를 초과했습니다.');},30000);
      worker.postMessage({id,kind,file,build,study:this.study,cursor:{...this.cursor},receipt:this.receipt});
    }catch(error){this.cancel((error as Error).message);}
    this.render();
  }
}
