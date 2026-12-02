import {escapeHTML as e,fmt} from './data';
import {evaluateCurrentKinematics,type CurrentReport,type CurrentPack,type CurrentKinematicsSummary} from './core/geostrophic';
import type {Waypoint} from './core/types';
const status=(s:string)=>s==='ok'?'수록됨':s==='source_missing'?'원자료 결측':'자료 기간 밖';
const utc=(s:string)=>e(s.replace('T',' ').replace('.000Z',' UTC').replace('Z',' UTC'));
const number=(n:number|null,d=3)=>n===null?'—':fmt(n,d);

function kinematicsChart(kin:CurrentKinematicsSummary):string{
 const width=860,height=195,left=56,top=22,plotW=780,plotH=130;
 const speeds=kin.points.map(p=>p.passage.trackHoldGroundSpeedKn).filter((v):v is number=>v!==null);
 const minV=Math.min(kin.speedKn-1,...speeds)-0.4,maxV=Math.max(kin.speedKn+1,...speeds)+0.4,spanV=Math.max(1,maxV-minV);
 const maxDist=Math.max(1,kin.points.at(-1)?.distanceNm??1);
 const x=(d:number)=>left+(d/maxDist)*plotW,y=(v:number)=>top+plotH-((v-minV)/spanV)*plotH;
 let connected=false;
 const path=kin.points.map(p=>{
  const v=p.passage.trackHoldGroundSpeedKn;
  if(v===null){connected=false;return '';}
  const cmd=connected?'L':'M';connected=true;
  return `${cmd}${x(p.distanceNm).toFixed(2)} ${y(v).toFixed(2)}`;
 }).join(' ');
 const dots=kin.points.map(p=>{
  const v=p.passage.trackHoldGroundSpeedKn;
  if(v===null)return `<circle cx="${x(p.distanceNm).toFixed(2)}" cy="${y(kin.speedKn).toFixed(2)}" r="3.5" fill="none" stroke="#899ba8" stroke-dasharray="2 2"><title>P${p.pointNumber} · ${status(p.passage.status)}</title></circle>`;
  return `<circle cx="${x(p.distanceNm).toFixed(2)}" cy="${y(v).toFixed(2)}" r="3.5" fill="#76dcca"><title>P${p.pointNumber} · SOG ${fmt(v,2)} kn · Crab ${fmt(p.passage.crabAngleDeg??0,2)}°</title></circle>`;
 }).join('');
 return `<svg class="weather-chart" id="environment-kinematics-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="항로 거리별 계획 대수속력 대비 지형류 반영 대지속력 프로파일"><path d="M${left} ${top}V${top+plotH}H${left+plotW}" fill="none" stroke="#52707e"/><path d="M${left} ${y(kin.speedKn).toFixed(2)}H${left+plotW}" stroke="#f3be73" stroke-dasharray="4 4"/>${path?`<path d="${path}" fill="none" stroke="#76dcca" stroke-width="2.2"/>`:''}${dots}<g fill="#9eb6c5" font-size="12"><text x="4" y="${top+6}">${fmt(maxV,1)} kn</text><text x="4" y="${top+plotH}">${fmt(minV,1)} kn</text><text x="${left}" y="175">P1 · 0 nm</text><text x="${left+plotW}" y="175" text-anchor="end">P8 · ${fmt(maxDist,0)} nm</text><text x="${left+plotW-210}" y="${Math.max(14,y(kin.speedKn)-6)}" fill="#f3be73">계획 STW ${fmt(kin.speedKn,1)} kn</text></g></svg>`;
}

export function environmentPanel(pack:CurrentPack|null,report:CurrentReport|null,busy:boolean,error:string|null,waypoints?:Waypoint[]){
 const head=`<div class="analysis-title"><div><span class="eyebrow">GEOSTROPHIC CURRENT · DATED ANALYSIS</span><h3>항로의 지형류 분석 자료</h3></div><span class="tiny-badge amber">미래 예보 아님</span></div><p>NOAA/AOML 위성 고도계·기후장 기반 일별 지형류 성분입니다. 총해류·조류·조위가 아니며 연안·저위도 운항 적용은 검증하지 않았습니다. 조종·ETA·UKC에 적용하지 않습니다.</p>`;
 const actions=`<div class="report-actions"><button class="secondary" id="environment-load" ${busy?'disabled':''}>${pack?'보관 자료 다시 읽기':'보관 지형류 자료 읽기'}</button>${busy?'<button class="secondary" id="environment-cancel">읽기 취소</button>':''}</div>`;
 if(!pack||!report)return head+(error?`<p role="alert" class="notice">${e(error)}</p>`:'')+`<p class="micro muted">${busy?'고정 판본·좌표·단위·시간을 확인하고 있습니다.':'2026-09-30–10-13 UTC · 0.2° / 일별 · 고정 항로 8개 지점. 자료를 읽으면 원자료 결측과 통과 시각의 범위 밖 상태를 함께 표시합니다.'}</p>`+actions;
 const cells=(s:CurrentReport['rows'][number]['snapshot'])=>`<td>${number(s.eastMps)}</td><td>${number(s.northMps)}</td><td>${number(s.speedMps)}</td><td>${s.towardsDeg===null?'—':number(s.towardsDeg,1)+'°'}</td><td>${status(s.status)}</td>`;
 const columns='<th scope="col">동향 m/s</th><th scope="col">북향 m/s</th><th scope="col">속력 m/s</th><th scope="col">흐르는 방향</th><th scope="col">상태</th>';
 const kin=evaluateCurrentKinematics(report,waypoints);
 const basisLabel=kin.azimuthBasis==='waypoint-tangent'?'40점 항로 접선 방위':'8점 현(chord) 방위';
 const kinSummary=kin.evaluatedSegmentsCount>0?`유효 연속 구간 ${kin.evaluatedSegmentsCount}/${kin.totalSegmentsCount}개 (${fmt(kin.evaluatedDistanceNm,1)} nm · ${basisLabel}) · 정속 기준 ${fmt(kin.plannedHours!,2)} h → 지형류 이류 반영 ${fmt(kin.currentAdjustedHours!,2)} h (차이 ${kin.deltaHours!>=0?'+':''}${fmt(kin.deltaHours!,2)} h · 결측 구간 미포함)`:'통과 시각이 수록된 연속 구간이 없어 구간 통과시간 감도를 합산하지 않습니다.';
 const kinTable=`<h4>항로 방위 기준 대지속력·편류각 감도 (운동학 참조)</h4><p class="micro muted" data-current-kinematics-summary>${e(kinSummary)} · 선체 동역학(Engine) 자동 조타에 강제 주입하지 않은 순수 속도 벡터 합성 참조입니다.</p>${kinematicsChart(kin)}<div class="table-wrap" tabindex="0" role="region" aria-label="항로 방위 기준 대지속력 및 편류각 감도 표"><table id="environment-kinematics"><thead><tr><th scope="col">검사점</th><th scope="col">구간 방위</th><th scope="col">종방향 해류 m/s</th><th scope="col">횡방향 해류 m/s</th><th scope="col">침로 보정각(Crab)</th><th scope="col">항로 유지 대지속력 kn</th><th scope="col">속력 증감 kn</th><th scope="col">상태</th></tr></thead><tbody>${kin.points.map(p=>`<tr><td>P${p.pointNumber}</td><td>${fmt(p.courseDeg,1)}°</td><td>${number(p.passage.alongTrackMps)}</td><td>${number(p.passage.crossTrackMps)}</td><td>${p.passage.crabAngleDeg===null?'—':fmt(p.passage.crabAngleDeg,2)+'°'}</td><td>${number(p.passage.trackHoldGroundSpeedKn,2)}</td><td>${p.passage.speedDeltaKn===null?'—':(p.passage.speedDeltaKn>=0?'+':'')+fmt(p.passage.speedDeltaKn,2)}</td><td>${status(p.passage.status)}</td></tr>`).join('')}</tbody></table></div>`;
 return head+`<p class="micro muted">자료 유효기간 ${utc(pack.validStart)} – ${utc(pack.validEnd)}<br/>수집 완료 ${utc(pack.capturedAt)} · 발행 시각 미제공 · 메타데이터의 정확한 수신 시각 미기록</p><label for="environment-date">분포 비교 시각 (UTC)</label> <select id="environment-date">${pack.points[0].items.map(i=>`<option value="${i.validUtc}" ${i.validUtc===report.selectedUtc?'selected':''}>${utc(i.validUtc)}</option>`).join('')}</select><h4>선택 시각의 8개 지점</h4><p class="micro muted">요청점에 가장 가까운 제공 격자. 공간 보간 없음. 방향은 북 0°·동 90°이며 흐르는 쪽을 뜻합니다.</p><div class="table-wrap" tabindex="0" role="region" aria-label="선택 시각 8개 지점 지형류 표"><table id="environment-snapshot"><thead><tr><th scope="col">검사점</th><th scope="col">요청 / 응답 위도·경도</th><th scope="col">격자 거리</th>${columns}</tr></thead><tbody>${report.rows.map((r,i)=>`<tr><td>P${i+1}</td><td>${fmt(r.requested.lat,4)}, ${fmt(r.requested.lon,4)}<br/>${fmt(r.grid.lat,1)}, ${fmt(r.grid.lon,1)}</td><td>${fmt(r.gridDistanceM/1000,2)} km</td>${cells(r.snapshot)}</tr>`).join('')}</tbody></table></div><h4>현재 항해 설정의 통과 시각 대조</h4><p class="micro muted">출항 ${utc(report.departureUtc)} · ${report.speedKn} kn 정속 · 유효한 일별 두 벡터 성분만 시간 보간 · 범위 밖 외삽 없음</p><div class="table-wrap" tabindex="0" role="region" aria-label="통과 시각 대조 8개 지점 지형류 표"><table id="environment-passage"><thead><tr><th scope="col">검사점</th><th scope="col">예상 통과 UTC</th>${columns}</tr></thead><tbody>${report.rows.map((r,i)=>`<tr><td>P${i+1}</td><td>${utc(r.passage.whenUtc)}</td>${cells(r.passage)}</tr>`).join('')}</tbody></table></div>${kinTable}<details><summary>원형 자료와 판본</summary><p class="micro muted">패키지 SHA-256 ${e(pack.sha256)}<br/>SHA는 보관 무결성 확인이며 제공자 전자서명이 아닙니다.</p><a href="https://cwcgom.aoml.noaa.gov/erddap/info/miamicurrents/index.html" target="_blank" rel="noreferrer">NOAA/AOML 메타데이터</a> · <a href="./data/sources/geostrophic-stage11/receipt.json" download>수입 영수증</a></details><div class="report-actions"><button class="secondary" id="environment-json">지형류 JSON</button><button class="secondary" id="environment-csv">지형류 CSV</button><button class="secondary" id="environment-kinematics-csv">운동학 감도 CSV</button></div>`+actions;
}
export function currentCsv(r:CurrentReport){
 const header='kind,point,requested_lat,requested_lon,grid_lat,grid_lon,grid_distance_m,when_utc,east_mps,north_mps,speed_mps,towards_deg,status,bracket_start_utc,bracket_end_utc,ship_id,departure_utc,plan_speed_kn,pack_sha256';
 const rows=r.rows.flatMap((row,i)=>['snapshot','passage'].map(kind=>{const s=row[kind as 'snapshot'|'passage'];return [kind,i+1,row.requested.lat,row.requested.lon,row.grid.lat,row.grid.lon,row.gridDistanceM,s.whenUtc,s.eastMps??'',s.northMps??'',s.speedMps??'',s.towardsDeg??'',s.status,...[s.bracketUtc[0]??'',s.bracketUtc[1]??''],r.shipId,r.departureUtc,r.speedKn,r.packSha256].join(',');}));
 return '\uFEFF'+[header,...rows].join('\n');
}
export function currentKinematicsCsv(kin:CurrentKinematicsSummary){
 const header='record_type,azimuth_basis,point_or_segment,waypoint_index,distance_or_span_nm,course_deg,along_track_mps,cross_track_mps,crab_angle_deg,heading_hold_sog_kn,track_hold_sog_kn,speed_delta_kn,planned_hours,current_adjusted_hours,delta_hours,status,ship_id,departure_utc,plan_speed_kn';
 const pointRows=kin.points.map(p=>['point',kin.azimuthBasis,p.pointNumber,p.waypointIndex,p.distanceNm,p.courseDeg,p.passage.alongTrackMps??'',p.passage.crossTrackMps??'',p.passage.crabAngleDeg??'',p.passage.headingHoldGroundSpeedKn??'',p.passage.trackHoldGroundSpeedKn??'',p.passage.speedDeltaKn??'','','','',p.passage.status,kin.shipId,kin.departureUtc,kin.speedKn].join(','));
 const segRows=kin.segments.map(s=>['segment',kin.azimuthBasis,`${s.fromPoint}->${s.toPoint}`,'',s.spanNm,'','','','','',s.meanTrackGroundSpeedKn??'','',s.plannedHours,s.currentAdjustedHours??'',s.deltaHours??'',s.status,kin.shipId,kin.departureUtc,kin.speedKn].join(','));
 return '\uFEFF'+[header,...pointRows,...segRows].join('\n');
}
