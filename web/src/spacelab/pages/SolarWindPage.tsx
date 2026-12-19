import { useMemo, useState } from 'react';
import { boris, parker, physics } from '../../science';
import { useWindLab } from '../stage/stageStore';
import { Card, Formula, LineChart, ModelCard, Notice, Readout, Readouts, Slider, Toggle, fmt, range } from '../ui';

const AU = physics.PHYSICS.auM;
const RSUN = physics.PHYSICS.rSunM;
const DEG = 180 / Math.PI;

/** 太陽風與日球層（EXP-M4-parker）：Parker 等溫風解＋Parker 螺旋。 */
export function SolarWindPage() {
  // 與 3D 動態實驗共用同一份參數：改這裡，動畫同步改變
  const tMK = useWindLab((s) => s.temperatureMK);
  const n1 = useWindLab((s) => s.densityCm3);
  const tracked = useWindLab((s) => s.tracked);
  const setLab = useWindLab((s) => s.set);
  const setTMK = (v: number): void => setLab({ temperatureMK: v });
  const setN1 = (v: number): void => setLab({ densityCm3: v });
  const [showBranches, setShowBranches] = useState(true);
  const [speed, setSpeed] = useState(400);
  const [period, setPeriod] = useState(25.38);
  const [rAu, setRAu] = useState(1);

  const wind = useMemo(() => parker.createParkerWind(tMK * 1e6, n1 * 1e6), [tMK, n1]);
  const rcRsun = wind.criticalRadiusM / RSUN;
  const xs = useMemo(() => range(160, (i) => [10 ** (Math.log10(1.02) + (i / 159) * (Math.log10(430) - Math.log10(1.02))), 0] as const).map((p) => p[0]), []);
  const cs = wind.soundSpeedMS / 1e3;
  const transonic = xs.map((x) => [x, cs * parker.parkerMach((x * RSUN) / wind.criticalRadiusM)] as const);
  const breeze = xs.map((x) => [x, cs * parker.parkerMach((x * RSUN) / wind.criticalRadiusM, 'subsonic')] as const);
  const superIn = xs.map((x) => [x, cs * parker.parkerMach((x * RSUN) / wind.criticalRadiusM, 'supersonic')] as const);
  const at1 = wind.at(AU);
  const residual = parker.parkerResidual(AU / wind.criticalRadiusM, at1.mach);
  const density = xs.map((x) => [x, wind.at(x * RSUN).numberDensityM3 / 1e6] as const);

  const omega = parker.angularSpeedRadS(period);
  const psi = parker.parkerSpiralAngleRad(rAu * AU, speed * 1e3, omega);
  const psi2 = parker.parkerSpiralAngleRad(rAu * AU, 2 * speed * 1e3, omega);
  const view = 5.2;
  const S = 230;
  const spiral = (v: number, phi0: number): string => {
    let d = '';
    for (let i = 0; i <= 160; i += 1) {
      const r = (i / 160) * view;
      const phi = parker.parkerSpiralLongitudeRad(r * AU, v * 1e3, omega, phi0);
      d += `${i ? 'L' : 'M'}${((r / view) * S * Math.cos(phi)).toFixed(1)},${(-(r / view) * S * Math.sin(phi)).toFixed(1)}`;
    }
    return d;
  };
  const px = (rAu / view) * S;
  const phiHere = parker.parkerSpiralLongitudeRad(rAu * AU, speed * 1e3, omega, 0);
  const connection = parker.parkerConnectionLongitudeDeg(rAu * AU, speed * 1e3, omega);
  const pathM = parker.parkerSpiralPathLengthM(rAu * AU, speed * 1e3, omega);

  return (
    <div className="sl-page">
      <Card title="Parker 等溫太陽風">
        <div className="sl-controls">
          <Slider label="日冕溫度 T" unit="MK" value={tMK} min={0.5} max={3} step={0.05} onChange={setTMK} format={(v) => v.toFixed(2)} testId="wind-temp" />
          <Slider label="1 AU 質子數密度（邊界條件）" unit="cm⁻³" value={n1} min={1} max={30} step={0.5} onChange={setN1} />
          <Toggle label="顯示另外兩個數學分支" hint="次音速「微風」解與全域超音速解（非太陽風）" checked={showBranches} onChange={setShowBranches} />
        </div>
        <LineChart
          title="太陽風速度隨日心距離"
          xLabel="日心距離（R☉）"
          yLabel="速度（km/s）"
          xLog
          yDomain={[0, Math.max(900, cs * 6)]}
          series={[
            { label: '跨音速解（太陽風）', color: '#4cc9f0', points: transonic },
            ...(showBranches ? [{ label: '次音速分支（微風）', color: '#9aa8c4', points: breeze, dashed: true }, { label: '超音速分支', color: '#c084fc', points: superIn, dashed: true }] : []),
          ]}
          markers={[{ x: rcRsun, y: cs, label: '臨界點（v = c_s）' }, { x: AU / RSUN, label: '1 AU', color: '#4ade80' }, { y: cs, label: '聲速 c_s', color: '#ff6b6b' }, ...(tracked ? [{ x: tracked.radiusRsun, y: tracked.speedKmS, label: '被追蹤的電漿團', color: '#ffffff' }] : [])]}
        />
        <Readouts>
          <Readout label="等溫聲速 c_s" value={cs.toFixed(1)} unit="km/s" note="μ = 0.6" />
          <Readout label="臨界半徑 r_c" value={rcRsun.toFixed(2)} unit="R☉" />
          <Readout label="1 AU 風速" value={(at1.speedMS / 1e3).toFixed(0)} unit="km/s" />
          <Readout label="1 AU 馬赫數" value={at1.mach.toFixed(2)} />
          <Readout label="求根殘差（1 AU）" value={fmt(Math.abs(residual), 2)} note="|w − ln w − RHS|" />
          <Readout label="質量通量 n r² v" value={fmt(at1.numberDensityM3 * AU * AU * at1.speedMS, 4)} unit="s⁻¹·sr⁻¹" note="各半徑守恆" />
          <Readout label="1 AU 動壓" value={parker.dynamicPressureNPa(n1, at1.speedMS / 1e3).toFixed(2)} unit="nPa" />
        </Readouts>
        <LineChart title="質量守恆的數密度" xLabel="日心距離（R☉）" yLabel="n（cm⁻³）" xLog yLog series={[{ label: 'n(r) = n₁ r₁² v₁ / (r² v)', color: '#ffb703', points: density }]} height={200} />
        <Formula caption="等溫 Parker 方程；臨界點 r_c = GM☉/(2c_s²)">(v/c_s)² − ln (v/c_s)² = 4 ln(r/r_c) + 4 r_c/r − 3</Formula>
        <ModelCard level="approx" title="Parker 等溫風（1958）" sourceIds={['parker1958', 'codata2018']} limits={['球對稱、定常、等溫、單流體；真實日冕非等溫，且有快風／慢風與磁場結構。', '高溫時 1 AU 風速偏高是等溫假設的已知結果；本模型不用於預報。', '密度以 1 AU 邊界條件定標（使用者輸入），不是由日冕底部密度推得。', '不是 MHD 模擬；不含磁力、Alfvén 波加熱與自轉回饋。']} />
      </Card>

      <Card title="Parker 螺旋實驗">
        <div id="exp-parker" className="sl-split">
          <svg viewBox="-250 -250 500 500" className="sl-plot" role="img" aria-label={`Parker 螺旋俯視圖：風速 ${speed} 公里每秒、距離 ${rAu} 天文單位處螺旋角 ${(psi * DEG).toFixed(1)} 度`}>
            {[1, 2, 3, 4, 5].map((a) => (
              <g key={a}>
                <circle r={(a / view) * S} className="sl-ring" />
                <text x={(a / view) * S + 3} y={-3} className="sl-tick">{a} AU</text>
              </g>
            ))}
            {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => <path key={k} d={spiral(speed, (k * Math.PI) / 4)} fill="none" stroke="#4cc9f0" strokeWidth={k === 0 ? 2.4 : 1} opacity={k === 0 ? 1 : 0.45} />)}
            <path d={spiral(speed * 2, 0)} fill="none" stroke="#ffb703" strokeWidth={1.6} strokeDasharray="5 4" />
            <line x1={0} y1={0} x2={S * Math.cos(phiHere)} y2={-S * Math.sin(phiHere)} stroke="#9aa8c4" strokeDasharray="2 4" />
            <circle cx={px * Math.cos(phiHere)} cy={-px * Math.sin(phiHere)} r={5} fill="#4ade80" stroke="#05070d" />
            <circle r={6} fill="#ffcf5c" />
          </svg>
          <div>
            <Slider label="徑向風速 v" unit="km/s" value={speed} min={200} max={900} step={10} onChange={setSpeed} testId="spiral-speed" />
            <Slider label="恆星自轉週期" unit="日" value={period} min={24} max={36} step={0.02} onChange={setPeriod} format={(v) => v.toFixed(2)} />
            <Slider label="日心距離 r" unit="AU" value={rAu} min={0.2} max={5} step={0.05} onChange={setRAu} format={(v) => v.toFixed(2)} />
            <Readouts>
              <Readout label="螺旋角 ψ" value={(psi * DEG).toFixed(2)} unit="°" note={`${psi.toFixed(4)} rad`} />
              <Readout label="tan ψ" value={Math.tan(psi).toFixed(4)} />
              <Readout label="風速加倍時 ψ" value={(psi2 * DEG).toFixed(2)} unit="°" note={`tanψ 比值 ${(Math.tan(psi2) / Math.tan(psi)).toFixed(3)}`} />
              <Readout label="自轉角速度 Ω" value={fmt(omega, 4)} unit="rad/s" />
              <Readout label="磁力線足點經度" value={`W ${connection.toFixed(0)}`} unit="°" note="相對正對觀測者的日面子午線；超過 90° 表示在日面背側" />
              <Readout label="沿磁力線路徑長" value={(pathM / AU).toFixed(3)} unit="AU" note={`直線 ${rAu.toFixed(2)} AU`} />
              <Readout label="光／X 射線到達" value={(rAu * AU / physics.PHYSICS.c / 60).toFixed(1)} unit="分" note="直線傳播" />
              <Readout label="100 MeV 質子最短到達" value={(pathM / boris.speedFromKineticEnergy(1e8, boris.PROTON).speedMS / 60).toFixed(1)} unit="分" note="沿磁力線、無散射的下限" />
              <Readout label="10 MeV 質子最短到達" value={(pathM / boris.speedFromKineticEnergy(1e7, boris.PROTON).speedMS / 60).toFixed(1)} unit="分" note="沿磁力線、無散射的下限" />
            </Readouts>
            <p className="sl-dim">藍線：目前風速的磁力線；黃色虛線：風速加倍；灰色虛線：徑向。綠點：量測位置。視角為由太陽北極俯視，自轉逆時針。</p>
          </div>
        </div>
        <Formula caption="赤道面、定速徑向外流、磁場凍結於電漿">tan ψ = Ω r / v　　φ(r) = φ₀ − Ω r / v</Formula>
        <Notice>螺旋是「磁力線」的形狀；電漿本身沿徑向外流，並不沿螺線運動。</Notice>
        <Notice>高能帶電粒子被磁場束縛、沿磁力線傳播，所以日面<strong>西半球</strong>（約 W60° 附近）的閃焰粒子較容易到達地球；這是統計趨勢，實際事件還受 CME 震波範圍與磁力線擾動影響。到達時間是「沒有任何散射」的下限，實際通常更晚。</Notice>
        <ModelCard level="approx" title="Parker 螺旋" sourceIds={['parker1958']} limits={['定速、赤道面、忽略源面半徑與湍流；高緯度需乘 sinθ。', '日球層尺度（終端震波、日球層頂）未建模；圖中距離僅到 5 AU。', '座標：日心、赤道面極座標，由北極俯視、自轉方向為正。']} />
      </Card>
    </div>
  );
}
