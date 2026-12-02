import {makeResearchArchive,restoreResearch,MAX_RESEARCH_BYTES} from './research-session';
import {researchReport} from './research-report';
import {reportFonts} from './research-report-fonts';
self.onmessage=async event=>{
  const {id,kind,build,study,cursor,receipt,file}=event.data??{};
  try {
    if(kind==='import') {
      if(!(file instanceof Blob)||file.size>MAX_RESEARCH_BYTES)throw Error('연구 파일은20MiB 이하여야 합니다.');
      self.postMessage({id,kind,result:await restoreResearch(await file.text(),build)});
    } else if(kind==='save'||kind==='report'||kind==='print') {
      const archive=await makeResearchArchive(study,build,cursor);
      if(kind==='save')self.postMessage({id,kind,text:JSON.stringify(archive)});
      else {
        const preliminary=researchReport(archive,receipt);
        const fontCss=await reportFonts(preliminary.split('<script id="research-payload"')[0],build);
        self.postMessage({id,kind,text:researchReport(archive,receipt,fontCss)});
      }
    } else throw Error('지원하지 않는 연구 작업입니다.');
  }catch(error){self.postMessage({id,kind,error:(error as Error).message});}
};
