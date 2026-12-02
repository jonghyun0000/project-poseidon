import css from './assets/fonts/fonts.css?raw';
import license from './assets/fonts/ibmplexsanskr-OFL.txt?raw';
import {sha256,type ResearchBuild} from './research-session';
const urls=import.meta.glob<string>('./assets/fonts/*.woff2',{eager:true,query:'?url',import:'default'});
/** Embed existing OFL font bytes only; the saved report makes no font requests. */
export async function reportFonts(visibleHtml:string,build:ResearchBuild) {
  const glyphs=new Set(Array.from(visibleHtml).map(c=>c.codePointAt(0)!));
  const faces=[...css.matchAll(/@font-face\s*\{([^}]+)\}/g)].map(m=>m[1]).filter(f=>f.includes("font-family: 'IBM Plex Sans KR'")&&/font-weight:\s*400\s*;/.test(f));
  const selected=faces.filter(face=>{
    const range=face.match(/unicode-range:\s*([^;]+);/)?.[1];if(!range)throw Error('보고서 글꼴 범위 누락');
    return range.split(',').some(r=>{
      const [first,last]=r.trim().replace(/^U\+/i,'').split('-'),lo=parseInt(first.replaceAll('?','0'),16),hi=parseInt((last??first).replaceAll('?','F'),16);
      return [...glyphs].some(n=>n>=lo&&n<=hi);
    });
  });
  const embedded=await Promise.all(selected.map(async face=>{
    const name=face.match(/url\(\.\/([a-f0-9]+\.woff2)\)/)?.[1];if(!name)throw Error('보고서 글꼴 경로 누락');
    const url=urls['./assets/fonts/'+name],expected=build.files.find(f=>f.path==='src/assets/fonts/'+name)?.sha256;
    if(!url||!expected)throw Error('보고서 글꼴 판본 누락');
    const response=await fetch(url);if(!response.ok)throw Error('보고서 글꼴 읽기 실패');
    const bytes=new Uint8Array(await response.arrayBuffer());if(await sha256(bytes)!==expected)throw Error('보고서 글꼴 SHA 불일치');
    let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return '@font-face{'+face.replace("'IBM Plex Sans KR'",'PoseidonReport').replace(/url\([^)]+\)/,'url(data:font/woff2;base64,'+btoa(binary)+')')+'}';
  }));
  return '/* '+license.replaceAll('*/','* /')+' */\n'+embedded.join('\n');
}
