import { ROUTE_ID, toShipSpec } from './contracts';
import {
  validateCoupledRecord,
  type CoupledSimulationRecord,
  type CoupledTelemetry,
  type CoupledVoyageComparison,
  type CurrentSourceStatus,
} from './core/coupled-voyage';
import type { Waypoint } from './core/types';
import { escapeHTML as e, fmt, type Ship } from './data';

export function currentStatusLabel(status: CurrentSourceStatus): string {
  switch (status) {
    case 'off':
      return '해류 미결합';
    case 'uniform_applied':
      return '사용자 균일 해류 적용';
    case 'geostrophic_applied':
      return '보관 지형류 벡터 이류 적용';
    case 'geostrophic_missing':
      return '보관 지형류 원자료 결측 (보간 거부 · 0 m/s)';
    case 'geostrophic_outside_period':
      return '보관 지형류 유효기간 밖 (외삽 거부 · 0 m/s)';
    case 'geostrophic_unavailable':
      return '보관 지형류 미조회 (분석 탭에서 읽기 후 결합)';
  }
}

export function validateCoupledArchiveRecord(
  value: unknown,
  ships: Ship[],
  waypoints: Waypoint[],
  routeId = ROUTE_ID,
): CoupledSimulationRecord {
  const record = validateCoupledRecord(value);
  if (
    record.mission.routeId !== routeId ||
    record.waypoints.length !== waypoints.length ||
    record.waypoints.some((p, i) => p.lat !== waypoints[i]?.lat || p.lon !== waypoints[i]?.lon)
  ) {
    throw new Error('결합 기록의 항로 판본 또는 좌표가 선택한 고정 후보와 다릅니다.');
  }
  const source = ships.find(s => s.id === record.ship.id);
  if (!source || JSON.stringify(toShipSpec(source)) !== JSON.stringify(toShipSpec(record.ship))) {
    throw new Error('결합 기록의 선박 스냅샷이 현재 지원하는 제원·응답 판본과 다릅니다.');
  }
  return record;
}

function signedFmt(n: number, digits = 2): string {
  return (n > 0 ? '+' : '') + fmt(n, digits);
}

function renderSpeedChart(comp: CoupledVoyageComparison): string {
  const width = 860;
  const height = 205;
  const left = 58;
  const top = 24;
  const plotW = 776;
  const plotH = 136;
  const maxT = Math.max(1, comp.durationS);
  const allSpeeds = comp.samples.flatMap(s => [s.nomotoSpeedKn, s.coupledLosStwKn, s.coupledLosSogKn]);
  const maxV = Math.max(2, ...allSpeeds) * 1.08;
  const x = (t: number) => left + (t / maxT) * plotW;
  const y = (v: number) => top + plotH - (Math.max(0, v) / maxV) * plotH;
  const linePath = (pick: (s: CoupledVoyageComparison['samples'][number]) => number) =>
    comp.samples
      .map((s, i) => `${i === 0 ? 'M' : 'L'}${x(s.elapsedS).toFixed(2)} ${y(pick(s)).toFixed(2)}`)
      .join(' ');

  return `<svg class="weather-chart" id="coupled-speed-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="시간 경과에 따른 v1 기본 속력, v2 결합 대수속력 STW, v2 결합 대지속력 SOG 비교 차트">
    <path d="M${left} ${top}V${top + plotH}H${left + plotW}" fill="none" stroke="#52707e"/>
    <path d="${linePath(s => s.nomotoSpeedKn)}" fill="none" stroke="#f3be73" stroke-width="1.9" stroke-dasharray="5 4"/>
    <path d="${linePath(s => s.coupledLosStwKn)}" fill="none" stroke="#76dcca" stroke-width="2.3"/>
    <path d="${linePath(s => s.coupledLosSogKn)}" fill="none" stroke="#6bb8ff" stroke-width="2.1"/>
    <g fill="#9eb6c5" font-size="12">
      <text x="6" y="${top + 8}">${fmt(maxV, 1)} kn</text>
      <text x="6" y="${top + plotH}">0.0 kn</text>
      <text x="${left}" y="184">0 s</text>
      <text x="${left + plotW}" y="184" text-anchor="end">${fmt(comp.durationS, 0)} s</text>
      <text x="${left + 12}" y="${top + 14}" fill="#f3be73">점선: v1 Nomoto (${fmt(comp.summary.nomotoFinalSpeedKn, 2)} kn)</text>
      <text x="${left + 260}" y="${top + 14}" fill="#76dcca">청록: v2 결합 STW (${fmt(comp.summary.coupledLosFinalStwKn, 2)} kn)</text>
      <text x="${left + 520}" y="${top + 14}" fill="#6bb8ff">하늘: v2 결합 SOG (${fmt(comp.summary.coupledLosFinalSogKn, 2)} kn)</text>
    </g>
  </svg>`;
}

function renderXteChart(comp: CoupledVoyageComparison): string {
  const width = 860;
  const height = 205;
  const left = 58;
  const top = 24;
  const plotW = 776;
  const plotH = 136;
  const maxT = Math.max(1, comp.durationS);
  const absMax = Math.max(
    10,
    ...comp.samples.map(s => Math.max(Math.abs(s.coupledLosXteM), Math.abs(s.coupledHeadingPdXteM))),
  ) * 1.1;
  const x = (t: number) => left + (t / maxT) * plotW;
  const y = (m: number) => top + plotH / 2 - (m / absMax) * (plotH / 2);
  const linePath = (pick: (s: CoupledVoyageComparison['samples'][number]) => number) =>
    comp.samples
      .map((s, i) => `${i === 0 ? 'M' : 'L'}${x(s.elapsedS).toFixed(2)} ${y(pick(s)).toFixed(2)}`)
      .join(' ');

  return `<svg class="weather-chart" id="coupled-xte-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="시간 경과에 따른 방위각 PD 조타 대 LOS 게걸음 보정 자동조타의 횡방향 항로이탈 오차 XTE 비교 차트">
    <path d="M${left} ${top}V${top + plotH}H${left + plotW}" fill="none" stroke="#52707e"/>
    <path d="M${left} ${(top + plotH / 2).toFixed(2)}H${left + plotW}" fill="none" stroke="#52707e" stroke-dasharray="3 3"/>
    <path d="${linePath(s => s.coupledHeadingPdXteM)}" fill="none" stroke="#ff8e72" stroke-width="2.0" stroke-dasharray="6 4"/>
    <path d="${linePath(s => s.coupledLosXteM)}" fill="none" stroke="#76dcca" stroke-width="2.4"/>
    <g fill="#9eb6c5" font-size="12">
      <text x="4" y="${top + 8}">+${fmt(absMax, 0)} m</text>
      <text x="4" y="${top + plotH / 2 + 4}">0 m</text>
      <text x="4" y="${top + plotH}">-${fmt(absMax, 0)} m</text>
      <text x="${left}" y="184">0 s</text>
      <text x="${left + plotW}" y="184" text-anchor="end">${fmt(comp.durationS, 0)} s</text>
      <text x="${left + 12}" y="${top + 14}" fill="#ff8e72">점선: 방위각 PD XTE (${signedFmt(comp.summary.coupledHeadingPdFinalXteM, 1)} m)</text>
      <text x="${left + 320}" y="${top + 14}" fill="#76dcca">실선: LOS + 대지침로 게걸음 보정 XTE (${signedFmt(comp.summary.coupledLosFinalXteM, 1)} m)</text>
    </g>
  </svg>`;
}

export function coupledVoyagePanel(
  comparison: CoupledVoyageComparison,
  activeMode: 'nomoto-v1' | 'coupled-v2',
  liveTelemetry: CoupledTelemetry | null,
): string {
  const s = comparison.summary;
  const p = comparison.parameters;
  const f = comparison.forcing;

  const forcingSummaryParts = [
    f.waveMode === 'mission_sea' ? '파랑 STAWAVE-1 결합' : '파랑 미결합',
    f.currentMode === 'geostrophic_pack'
      ? '보관 지형류 팩 이류'
      : f.currentMode === 'uniform'
        ? `균일 해류 ${fmt(f.currentSpeedMps, 2)} m/s (${fmt(f.currentTowardsDeg, 0)}° 방향)`
        : '해류 미결합',
    f.windMode === 'uniform'
      ? `균일 바람 ${fmt(f.windSpeedMps, 1)} m/s (${fmt(f.windFromDeg, 0)}°에서 불어옴)`
      : '바람 미결합',
  ];

  const liveBanner =
    activeMode === 'coupled-v2' && liveTelemetry
      ? `<div class="notice"><strong>현재 3D 조종 활성 모드: 결합 3자유도·해양외력 (coupled-3dof-env/1)</strong> · 실시간 대수속력 STW ${fmt(liveTelemetry.stwKn, 2)} kn / 대지속력 SOG ${fmt(liveTelemetry.sogKn, 2)} kn · 침로 보정각(Crab) ${signedFmt(liveTelemetry.crabAngleDeg, 2)}° · 선체 편류각(Leeway) ${signedFmt(liveTelemetry.leewayDeg, 2)}° · 항로이탈 XTE ${signedFmt(liveTelemetry.crossTrackErrorM, 1)} m · 파랑 부가저항 ${fmt(liveTelemetry.waveAddedResistanceN * 1e-3, 1)} kN · ${e(currentStatusLabel(liveTelemetry.currentStatus))}</div>`
      : `<p class="micro muted">현재 3D 조종은 기본 1차 시연(<code>nomoto-demo/1</code> · 외력 미결합) 상태입니다. 왼쪽 사이드바의 <strong>항해 동역학 모델</strong>에서 <strong>결합 3자유도·해양외력 (Coupled v2)</strong>을 선택하면 동일한 3D 항해 화면에서 해류 이류·풍압·파랑 부가저항·게걸음 보정 자동조타가 실시간으로 작동합니다. 아래 표와 차트는 현재 선택한 선박·흘수·외력 조건에서 추진 명령 ${Math.round(comparison.throttle * 100)}% 기준 ${fmt(comparison.durationS, 0)} 초 정량 대조 결과입니다.</p>`;

  const xteReductionText =
    s.xteReductionPercent !== null
      ? `방위각 PD 대비 ${fmt(s.xteReductionPercent, 1)}% 이탈 감소`
      : '횡방향 외력 없음 (동일 경로 유지)';

  return `<div id="coupled-voyage-panel">
    <div class="analysis-title">
      <div>
        <span class="eyebrow">COUPLED 3-DOF &amp; ENVIRONMENT DYNAMICS</span>
        <h3>결합 3자유도·해양외력 항해 동역학 대조</h3>
      </div>
      <span class="tiny-badge amber">선종 경험식 참조 · 실선 시운전 미보정</span>
    </div>
    <p>동일한 선박(<strong>${e(comparison.shipName)}</strong> · 흘수 ${fmt(comparison.draftM, 2)} m)과 출항 구간에서 <strong>v1 1차 Nomoto 시연</strong>(외력 미결합) 대비 <strong>v2 평면 3자유도(전후진 u · 좌우동요 v · 선수동요 r) + 해양외력 결합 모델</strong>(${e(forcingSummaryParts.join(' · '))})의 비자발 속력 손실, 대지속력(SOG) 변화, 횡이류 항로이탈(XTE) 및 LOS 게걸음(Crab) 보정 성능을 정량 비교합니다.</p>
    ${liveBanner}
    <div class="evidence-grid">
      <article>
        <small>파랑·바람 비자발 속력 손실 (추진 ${Math.round(comparison.throttle * 100)}%)</small>
        <strong>${signedFmt(-s.involuntarySpeedLossKn, 2)} <em>kn</em></strong>
        <p>정수 Nomoto ${fmt(s.nomotoFinalSpeedKn, 2)} kn → 결합 STW ${fmt(s.coupledLosFinalStwKn, 2)} kn<br/>해류 합성 대지속력 SOG ${fmt(s.coupledLosFinalSogKn, 2)} kn (${signedFmt(s.groundSpeedDeltaVsNomotoKn, 2)} kn)</p>
      </article>
      <article>
        <small>횡이류 항로이탈 억제 (LOS + 게걸음 보정)</small>
        <strong>${signedFmt(s.coupledLosFinalXteM, 1)} <em>m</em></strong>
        <p>방위각 PD 최종 XTE ${signedFmt(s.coupledHeadingPdFinalXteM, 1)} m (${e(xteReductionText)})<br/>Crab ${signedFmt(s.coupledLosFinalCrabDeg, 2)}° · Leeway ${signedFmt(s.coupledLosFinalLeewayDeg, 2)}°</p>
      </article>
      <article>
        <small>정상상태 외력 분해 · 누적 추진일</small>
        <strong>${fmt(s.steadyWaveAddedResistanceKnForce, 1)} <em>kN</em></strong>
        <p>STAWAVE-1 파랑 부가저항 R_aw · 풍압 종/횡 ${signedFmt(s.steadyWindLongitudinalKnForce, 1)} / ${signedFmt(s.steadyWindLateralKnForce, 1)} kN<br/>${fmt(comparison.durationS, 0)} s 누적 유효 추진일 ${fmt(s.cumulativePropulsiveEnergyMj, 1)} MJ</p>
      </article>
    </div>
    <h4>속력 응답 프로파일 (정수 Nomoto vs 결합 STW · SOG)</h4>
    ${renderSpeedChart(comparison)}
    <h4>횡방향 항로이탈 오차 프로파일 (방위각 PD 표류 vs LOS + 대지침로 게걸음 보정)</h4>
    ${renderXteChart(comparison)}
    <div class="table-wrap" tabindex="0" role="region" aria-label="항해 동역학 3종 정량 비교 표">
      <table id="coupled-comparison-table">
        <thead>
          <tr>
            <th scope="col">비교 모델</th>
            <th scope="col">동역학·조타 구성</th>
            <th scope="col">최종 STW [kn]</th>
            <th scope="col">최종 SOG [kn]</th>
            <th scope="col">STW 손실 [kn]</th>
            <th scope="col">Crab [°]</th>
            <th scope="col">Leeway [°]</th>
            <th scope="col">최대 |XTE| [m]</th>
            <th scope="col">최종 XTE [m]</th>
            <th scope="col">해류 결합 상태</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>v1 기본 시연</strong><br/><small>nomoto-demo/1</small></td>
            <td>1차 선수동요 + 1차 종운동 · 외력 미결합</td>
            <td>${fmt(s.nomotoFinalSpeedKn, 2)}</td>
            <td>${fmt(s.nomotoFinalSpeedKn, 2)}</td>
            <td>0.00</td>
            <td>0.00°</td>
            <td>0.00°</td>
            <td>—</td>
            <td>—</td>
            <td>외력 미결합</td>
          </tr>
          <tr>
            <td><strong>v2 방위각 PD</strong><br/><small>coupled-3dof-env/1</small></td>
            <td>3자유도(u,v,r) + 해류·바람·STAWAVE-1 · 선수방위만 추종</td>
            <td>—</td>
            <td>—</td>
            <td>—</td>
            <td>—</td>
            <td>—</td>
            <td>${fmt(s.coupledHeadingPdMaxAbsXteM, 1)}</td>
            <td>${signedFmt(s.coupledHeadingPdFinalXteM, 1)}</td>
            <td>${e(currentStatusLabel(s.currentStatusAtEnd))}</td>
          </tr>
          <tr>
            <td><strong>v2 LOS + 게걸음 보정</strong><br/><small>coupled-3dof-env/1</small></td>
            <td>3자유도(u,v,r) + 해류·바람·STAWAVE-1 + COG Crab 보정</td>
            <td>${fmt(s.coupledLosFinalStwKn, 2)}</td>
            <td>${fmt(s.coupledLosFinalSogKn, 2)}</td>
            <td>${fmt(s.involuntarySpeedLossKn, 2)}</td>
            <td>${signedFmt(s.coupledLosFinalCrabDeg, 2)}°</td>
            <td>${signedFmt(s.coupledLosFinalLeewayDeg, 2)}°</td>
            <td>${fmt(s.coupledLosMaxAbsXteM, 1)}</td>
            <td>${signedFmt(s.coupledLosFinalXteM, 1)}</td>
            <td>${e(currentStatusLabel(s.currentStatusAtEnd))}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <details>
      <summary>파생 선체 유체력·풍압·파랑 매개변수 및 모델 한계 (${e(comparison.shipName)} · ${e(p.styleProfileId)} 참조군)</summary>
      <div class="table-wrap" tabindex="0" role="region" aria-label="파생 선체 동역학 매개변수 표">
        <table id="coupled-parameters-table">
          <thead>
            <tr>
              <th scope="col">항목</th>
              <th scope="col">파생값</th>
              <th scope="col">단위·정의</th>
              <th scope="col">근거·보정 등급</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>참조 방형계수 C_b</td><td>${fmt(p.blockCoefficientRef, 2)}</td><td>무차원 (선종 참조)</td><td>공개 주요치수 + 선종 형상군 · 실선 오프셋 아님</td></tr>
            <tr><td>배수량 / 종·횡 유효질량</td><td>${fmt(p.displacementMassKg / 1000, 0)} / ${fmt(p.surgeTotalMassKg / 1000, 0)} / ${fmt(p.swayTotalMassKg / 1000, 0)}</td><td>t (m, m+m_x, m+m_y)</td><td>해수 1,025 kg/m³ · 부가질량 종횡비 근사</td></tr>
            <tr><td>선수동요 총관성 (I_zz + J_zz)</td><td>${fmt(p.yawTotalInertiaKgM2 / 1e6, 2)}</td><td>10⁶ kg·m²</td><td>선장 반경 0.25 L + 부가관성 근사</td></tr>
            <tr><td>최대 전진 / 후진 유효추력</td><td>${fmt(p.maxAheadThrustN / 1000, 1)} / ${fmt(p.maxAsternThrustN / 1000, 1)}</td><td>kN</td><td>선언 maxSpeedKn 및 후진 -25% 정합</td></tr>
            <tr><td>Clarke 무차원 감쇠 (Y_v′, Y_r′, N_v′, N_r′)</td><td>${fmt(p.linearYvCoeff, 4)}, ${fmt(p.linearYrCoeff, 4)}, ${fmt(p.linearNvCoeff, 4)}, ${fmt(p.linearNrCoeff, 4)}</td><td>무차원 (양정부호 감쇠 보장)</td><td>Clarke (1983) 선형식 + 직교류 항력 C_D=1.1</td></tr>
            <tr><td>정면 / 측면 풍압 투영면적 · 풍압중심</td><td>${fmt(p.frontalWindAreaM2, 0)} / ${fmt(p.lateralWindAreaM2, 0)} · ${signedFmt(p.windCenterXM, 2)}</td><td>m² / m (선체 중앙 기준)</td><td>Blendermann (1994) 형상비 참조 · 실선 GA 아님</td></tr>
            <tr><td>STAWAVE-1 선수 수선장 L_BWL</td><td>${fmt(p.bowWaterlineLengthM, 1)}</td><td>m</td><td>ISO 15016:2015 STAWAVE-1 선수 반사 참조</td></tr>
          </tbody>
        </table>
      </div>
      ${comparison.limitations.map(line => `<p class="micro muted">• ${e(line)}</p>`).join('')}
    </details>
    <div class="report-actions">
      <button class="secondary" id="coupled-json">결합 동역학 JSON</button>
      <button class="secondary" id="coupled-csv">결합 동역학 시계열 CSV</button>
    </div>
  </div>`;
}

export function coupledVoyageCsv(comp: CoupledVoyageComparison): string {
  const header =
    'elapsed_s,nomoto_speed_kn,coupled_los_stw_kn,coupled_los_sog_kn,coupled_los_heading_deg,coupled_los_cog_deg,coupled_los_crab_deg,coupled_los_leeway_deg,coupled_los_xte_m,coupled_heading_pd_xte_m,wave_added_resistance_kn_force,wind_force_x_kn_force,wind_force_y_kn_force,ship_id,draft_m,throttle,wave_mode,current_mode,wind_mode,guidance_mode';
  const rows = comp.samples.map(s =>
    [
      s.elapsedS,
      s.nomotoSpeedKn,
      s.coupledLosStwKn,
      s.coupledLosSogKn,
      s.coupledLosHeadingDeg,
      s.coupledLosCogDeg ?? '',
      s.coupledLosCrabDeg,
      s.coupledLosLeewayDeg,
      s.coupledLosXteM,
      s.coupledHeadingPdXteM,
      s.waveAddedResistanceKnForce,
      s.windForceXKnForce,
      s.windForceYKnForce,
      comp.shipId,
      comp.draftM,
      comp.throttle,
      comp.forcing.waveMode,
      comp.forcing.currentMode,
      comp.forcing.windMode,
      comp.forcing.guidanceMode,
    ].join(','),
  );
  return '\uFEFF' + [header, ...rows].join('\n');
}
