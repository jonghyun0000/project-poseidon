import {scenarioControls,assumptionPanel,zigzagPanel} from './zigzag-panel';
import type {MmgScenarioId} from './core/mmg-reference';
import {MMG_REFERENCE,getMmgControls} from './core/mmg-reference';
import type {MmgControlId} from './core/mmg-controls';
import type {MmgConditionComparison} from './core/mmg-condition-study';
import {controlPresetSelector,controlsComparisonPanel} from './mmg-controls-panel';
import type {MmgDiagnosticBenchmark as MmgBenchmark} from './core/mmg-diagnostics';
import {mmgDiagnosticsPanel} from './mmg-diagnostics-panel';
import {escapeHTML as e,fmt} from './data';
export function maneuverPanel(result:MmgBenchmark|null,busy:boolean,error:string|null,scenarioId:MmgScenarioId='baseline',selectedZigzag=10,forceAxis:0|1|2=2,controlId:MmgControlId='reference',comparison?:MmgConditionComparison):string {
  const p=MMG_REFERENCE;
  const applied=result?.controls||getMmgControls(controlId);
  const controls='<div class="report-actions"><button class="primary" id="mmg-run" '+(busy?'disabled':'')+'>'+(result?'다시 계산':'네 조건 선회·지그재그 계산')+'</button>'+(busy?'<button class="secondary" id="mmg-cancel">계산 취소</button><span role="status">네 제어조건 계산 중…</span>':'')+(result?'<button class="secondary" id="mmg-export">조건·궤적 JSON 내보내기</button>':'')+'</div>';
  let output='';
  if(result){
    const rows=result.turns.flatMap(t=>{
      const r=p.reference.find(r=>r.rudderDeg===t.rudderDeg)!;
      return (['advanceL','tacticalL'] as const).map(key=>'<tr><td>'+(t.rudderDeg>0?'우현 +35°':'좌현 −35°')+' · '+(key==='advanceL'?'전진거리 / L':'전술직경 / L')+'</td><td>'+fmt(t[key],4)+'</td><td>'+fmt(r.calculation[key],2)+'</td><td>'+fmt(100*(t[key]/r.calculation[key]-1),2)+'%</td><td>'+fmt(r.experiment[key],2)+'</td><td>'+fmt(100*(t[key]/r.experiment[key]-1),2)+'%</td></tr>');
    }).join('');
    // Equal scale in both axes; x right=starboard, y up=initial forward, units /L.
    const all=result.turns.flatMap(t=>t.samples),ys=all.map(s=>s.starboardM/p.lengthM),xs=all.map(s=>s.forwardM/p.lengthM);
    const loY=Math.min(...ys)-.4,hiY=Math.max(...ys)+.4,loX=Math.min(...xs)-.4,hiX=Math.max(...xs)+.4;
    const scale=Math.min(640/(hiY-loY),360/(hiX-loX)),width=720,height=440;
    const x=(v:number)=>width/2+(v-(loY+hiY)/2)*scale,y=(v:number)=>height/2-(v-(loX+hiX)/2)*scale;
    const paths=result.turns.map((t,i)=>'<path d="'+t.samples.map((s,j)=>(j?'L':'M')+x(s.starboardM/p.lengthM).toFixed(2)+' '+y(s.forwardM/p.lengthM).toFixed(2)).join(' ')+'" fill="none" stroke="'+(i?'#eab676':'#66d6c4')+'" stroke-width="2.5"/>'+[t.at90,t.at180].map(s=>'<circle cx="'+x(s.starboardM/p.lengthM)+'" cy="'+y(s.forwardM/p.lengthM)+'" r="4" fill="'+(i?'#eab676':'#66d6c4')+'"/>').join('')).join('');
    const grid=Array.from({length:Math.ceil(hiY)-Math.floor(loY)+1},(_,i)=>Math.floor(loY)+i).map(v=>'<line x1="'+x(v)+'" x2="'+x(v)+'" y1="40" y2="400" stroke="#233945"/><text x="'+x(v)+'" y="420" text-anchor="middle">'+v+'</text>').join('')+Array.from({length:Math.ceil(hiX)-Math.floor(loX)+1},(_,i)=>Math.floor(loX)+i).map(v=>'<line x1="40" x2="680" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#233945"/><text x="25" y="'+y(v)+'" text-anchor="middle">'+v+'</text>').join('');
    output=zigzagPanel(result,selectedZigzag)+'<div class="mmg-result"><div class="analysis-title spaced"><h3>선회 궤적 · 선택한 비교 조건</h3><span class="tiny-badge">두 축 동일 축척 · 160 s</span></div><svg class="mmg-chart" viewBox="0 0 720 440" role="img" aria-label="KVLCC2 모형의 좌현과 우현 선회, 전진거리와 전술직경 비교">'+grid+paths+'<circle cx="'+x(0)+'" cy="'+y(0)+'" r="5" fill="white"/><text x="360" y="438" text-anchor="middle">초기 진행방향 위 ↑ · 우현 방향 오른쪽 → · 좌표 / L</text></svg><p class="micro muted">청록: 우현 +35° · 주황: 좌현 −35° · 점: 방위 변화 90° / 180°. 문헌 실험 궤적 원형은 미확보이며 이 선은 이번 계산 결과입니다.</p><div class="table-wrap"><table id="mmg-comparison"><thead><tr><th>선회 / 지표</th><th>이번 계산</th><th>논문 계산</th><th>계산 대비 차이</th><th>논문 모형시험</th><th>시험 대비 차이</th></tr></thead><tbody>'+rows+'</tbody></table></div><p class="micro muted">전진거리: 90° 방위 변화 시 초기 진행축 거리. 전술직경: 180° 시 초기 진행축에서 횡거리. L=7 m, 중간 사건은 보간. 상대 차이=(이번 값/참고 값−1)×100; 시험 수용 판정은 아직 없습니다. 논문 표4의 반올림 값을 비교합니다.</p><p>일정 프로펠러 '+fmt(result.turns[0].propellerRps,4)+' rps · 계산 간격 '+result.stepS+' s · 기록 간격 0.1 s</p></div>';
  }
  return '<div class="analysis-title"><div><span class="eyebrow">PUBLIC MANOEUVRING REFERENCE</span><h3>KVLCC2 공개 모형 · 선회·지그재그 비교</h3></div><span class="tiny-badge amber">근사 기준모델 · 실선 미검증</span></div><div class="notice">선택한 선박과 항해를 보존하는 별도 비교입니다. 길이 7 m의 공개 유조선 모형 계수를 사용하며 기존 12척의 조종성에 적용하지 않습니다.</div><div class="comparison-grid"><article><h3>공개 L7 모형</h3><p>길이 7.00 m · 폭 1.27 m<br/>흘수 0.46 m · 배수용적 3.27 m³</p></article><article><h3>정수 중 선회·지그재그</h3><p>초기 속도 '+fmt(p.initialSpeedMps,4)+' m/s<br/>선회 ±35° / 지그재그10·20°<br/>타속도 '+fmt(applied.steeringRateDegS,3)+' °/s</p></article><article><h3>계산 가정</h3><p>선체·프로펠러·타의 힘 결합<br/>선택한 일정 회전수로 계산</p></article></div><p class="micro muted">기준은 15.5 kn·1.76 °/s를 √(320/7)로 환산합니다. 별도 제어조건은 2011 원문의 타속도 또는 회전수만 바꾸며 초기속도·힘 계수는 유지합니다. R0′=0.022는 L3 계수의 상수 사용 가정입니다. 논문의 L7 Schoenherr·3차원 저항 외삽을 재현하지 않아 정밀 논문 재현으로 판정하지 않습니다. 프로펠러 위치는 기준 가정과 다른 모형의 공개 위치 감도를 구분해 선택합니다.</p>'+scenarioControls(scenarioId,busy)+controlPresetSelector(controlId,busy)+assumptionPanel()+controls+(error?'<p role="alert" class="notice">'+e(error)+'</p>':'')+output+(result&&comparison?controlsComparisonPanel(comparison,result,selectedZigzag):'')+(result?mmgDiagnosticsPanel(result.diagnostics,selectedZigzag,forceAxis):'')+'<p class="micro muted">정지·후진·파랑·바람·해류·천수·횡동요는 이번 모델에 없습니다. 실제 적재 선박의 안전 입항·조종 성능 판단에는 사용할 수 없습니다.</p><p class="micro muted"><a target="_blank" rel="noopener noreferrer" href="'+p.sourceUrl+'">Yasukawa &amp; Yoshimura (2015) · 식4–25 / 표1–5 / §5.1</a> · <a href="./data/mmg-reference.json" download>기존 기준 제원 · stage6</a> · <a target="_blank" rel="noopener noreferrer" href="'+p.licenceUrl+'">CC BY 4.0</a><br/>논문 식·계수에서 새 TypeScript 구현을 작성했습니다. 원문과 변경·범위의 기록을 함께 제공합니다.</p>';
}
