import { useDeferredValue, useMemo, useState } from 'react';
import { boris, earthDipole, magnetopause, mirror, parker, physics, plasma } from '../../science';
import { Card, Formula, LineChart, ModelCard, Notice, Readout, Readouts, Segmented, Slider, Toggle, fmt } from '../ui';
import { useRouteStore } from '../routeStore';

const DEG = Math.PI / 180;
const RE = physics.PHYSICS.rEarthM;

function polyline(pts: readonly (readonly [number, number])[], sx: (x: number) => number, sy: (y: number) => number): string {
  return pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join('');
}

/** 地球磁層（EXP-M5-pressure／lshell／mirror）：Shue 磁層頂、偶極 L 殼、帶電粒子實驗室。 */
export function MagnetospherePage() {
  return (
    <div className="sl-page">
      <p className="sl-btnrow">
        <button type="button" onClick={() => { useRouteStore.getState().open('solar-system'); setTimeout(() => document.getElementById('exp-magnetosphere-3d')?.scrollIntoView({ block: 'start' }), 60); }} data-testid="goto-mag3d">在 3D 場景中觀看磁層（太陽系探索頁）</button>
      </p>
      <BoundaryLab />
      <LShellLab />
      <ParticleLab />
    </div>
  );
}

function BoundaryLab() {
  const [n, setN] = useState(5);
  const [v, setV] = useState(400);
  const [bz, setBz] = useState(0);
  const [mach, setMach] = useState(8);
  const [bMag, setBMag] = useState(5);
  const [t5, setT5] = useState(1);
  const [tilt, setTilt] = useState(0);
  const [belts, setBelts] = useState(true);
  const pd = Math.min(200, Math.max(0.01, parker.dynamicPressureNPa(n, v)));
  const mp = magnetopause.shue1998(bz, pd);
  const bs = magnetopause.bowShockStandoffRe(mp.standoffRe, mach);
  const pb = magnetopause.pressureBalanceStandoffRe(pd);
  const sw = plasma.solarWindMach(n, v, Math.max(bMag, Math.abs(bz)), t5 * 1e5);
  // 視窗：X ∈ [−40, 22] R_E（向日朝左），Z ∈ [−24, 24]
  const W = 620;
  const H = 480;
  const sx = (x: number): number => ((22 - x) / 62) * W;
  const sy = (z: number): number => ((24 - z) / 48) * H;
  const boundary = (f: (th: number) => number, maxDeg: number): (readonly [number, number])[] => {
    const up: [number, number][] = [];
    for (let d = 0; d <= maxDeg; d += 1) {
      const r = f(d * DEG);
      up.push([r * Math.cos(d * DEG), r * Math.sin(d * DEG)]);
    }
    return [...up.map(([x, z]) => [x, -z] as const).reverse(), ...up];
  };
  const mpPts = boundary((th) => magnetopause.magnetopauseRadiusRe(mp, th), 165);
  const bsPts = boundary((th) => magnetopause.bowShockRadiusRe(bs, th), 150);
  const lines = [2, 3, 4, 6, 8, 10].flatMap((l) => [0, Math.PI].map((lon) => ({ l, pts: earthDipole.traceDipoleLine(l, lon, tilt * DEG, 80) })));
  const sweep = [0.5, 1, 2, 4, 8, 16, 32].map((p) => [p, magnetopause.shue1998(bz, p).standoffRe] as const);
  const sweepPb = [0.5, 1, 2, 4, 8, 16, 32].map((p) => [p, magnetopause.pressureBalanceStandoffRe(p)] as const);
  const geo = 6.6;
  return (
    <Card title="太陽風動壓與日側磁層">
      <div id="exp-pressure" className="sl-split">
        <svg viewBox={`0 0 ${W} ${H}`} className="sl-plot" role="img" aria-label={`磁層子午面：磁層頂日下點 ${mp.standoffRe.toFixed(1)} 地球半徑、弓形震波 ${bs.toFixed(1)} 地球半徑`}>
          <defs>
            <clipPath id="mp-clip"><path d={`${polyline(mpPts, sx, sy)}Z`} /></clipPath>
          </defs>
          <path d={`${polyline(bsPts, sx, sy)}`} fill="rgba(255,183,3,0.07)" stroke="#ffb703" strokeWidth={1.6} strokeDasharray="6 4" />
          <path d={`${polyline(mpPts, sx, sy)}`} fill="rgba(76,201,240,0.10)" stroke="#4cc9f0" strokeWidth={2.2} />
          <g clipPath="url(#mp-clip)">
            {belts && (
              <g opacity={0.5}>
                {[[1.2, 2.5, '#ff6b6b'], [3, 7, '#c084fc']].map(([a, b, c]) =>
                  [0, Math.PI].map((lon) => {
                    const outer = earthDipole.traceDipoleLine(b as number, lon, tilt * DEG, 60).map((p) => [p.x, p.z] as const);
                    const inner = earthDipole.traceDipoleLine(a as number, lon, tilt * DEG, 60).map((p) => [p.x, p.z] as const).reverse();
                    return <path key={`${a}-${lon}`} d={`${polyline([...outer, ...inner], sx, sy)}Z`} fill={c as string} opacity={0.35} />;
                  }),
                )}
              </g>
            )}
            <rect x={sx(-8)} y={sy(1.2)} width={sx(-40) - sx(-8)} height={sy(-1.2) - sy(1.2)} fill="rgba(255,120,80,0.18)" />
            {lines.map(({ l, pts }, i) => pts.length >= 2 && <path key={i} d={polyline(pts.map((p) => [p.x, p.z] as const), sx, sy)} fill="none" stroke="#dfe6f3" strokeWidth={1} opacity={0.75}><title>{`L = ${l}`}</title></path>)}
          </g>
          <circle cx={sx(0)} cy={sy(0)} r={W / 62} fill="#3b82f6" stroke="#dfe6f3" />
          <path d={`M${sx(0)},${sy(1)}A${W / 62},${W / 62} 0 0 1 ${sx(0)},${sy(-1)}Z`} fill="#0b1220" />
          <text x={sx(mp.standoffRe) - 4} y={sy(0) - 8} textAnchor="end" className="sl-tick">磁層頂</text>
          <text x={sx(bs) - 6} y={sy(6)} textAnchor="end" className="sl-tick" fill="#ffb703">弓形震波（概念外形）</text>
          <text x={sx((mp.standoffRe + bs) / 2)} y={sy(-9)} textAnchor="middle" className="sl-tick">磁鞘</text>
          <text x={sx(-24)} y={sy(0) + 4} textAnchor="middle" className="sl-tick">電漿片（概念）</text>
          <text x={sx(-24)} y={sy(9)} textAnchor="middle" className="sl-tick">磁尾瓣區</text>
          <text x={10} y={18} className="sl-tick">← 太陽風　☀ 向日側</text>
          <line x1={sx(22)} x2={sx(-40)} y1={sy(0)} y2={sy(0)} className="sl-grid" />
          {[-30, -20, -10, 10, 20].map((x) => <text key={x} x={sx(x)} y={H - 6} textAnchor="middle" className="sl-tick">{x}</text>)}
          <text x={W - 6} y={H - 6} textAnchor="end" className="sl-axis">X（R_E）</text>
        </svg>
        <div>
          <Slider label="太陽風數密度 n" unit="cm⁻³" value={n} min={1} max={60} step={0.5} onChange={setN} testId="mag-density" />
          <Slider label="太陽風速度 v" unit="km/s" value={v} min={250} max={1200} step={10} onChange={setV} testId="mag-speed" />
          <Slider label="IMF Bz" unit="nT" value={bz} min={-20} max={20} step={0.5} onChange={setBz} testId="mag-bz" />
          <Slider label="上游磁聲馬赫數" value={mach} min={2} max={15} step={0.5} onChange={setMach} testId="mag-mach" />
          <details className="sl-details">
            <summary>由太陽風參數估算馬赫數</summary>
            <Slider label="IMF 強度 |B|" unit="nT" value={bMag} min={1} max={40} step={0.5} onChange={setBMag} testId="mag-bmag" />
            <Slider label="質子與電子溫度" unit="×10⁵ K" value={t5} min={0.2} max={10} step={0.1} onChange={setT5} format={(x) => x.toFixed(1)} />
            <Readouts>
              <Readout label="Alfvén 速度 v_A" value={sw.alfvenSpeedKmS.toFixed(1)} unit="km/s" />
              <Readout label="聲速 c_s" value={sw.soundSpeedKmS.toFixed(1)} unit="km/s" />
              <Readout label="Alfvén 馬赫數" value={sw.alfvenMach.toFixed(1)} />
              <Readout label="快磁聲馬赫數" value={sw.fastMach.toFixed(1)} note="v / √(v_A² + c_s²)" />
              <Readout label="電漿 β" value={sw.beta.toFixed(2)} note="熱壓／磁壓" />
            </Readouts>
            <button type="button" onClick={() => setMach(Math.min(15, Math.max(2, Math.round(sw.fastMach * 2) / 2)))} data-testid="mag-apply-mach">套用到弓形震波（限 2–15）</button>
            <p className="sl-dim">理想 MHD、單流體、T_e = T_p；|B| 至少要有 |B_z| 那麼大。太陽風相對於快磁聲波是超音速，所以地球前方會形成弓形震波。</p>
          </details>
          <Slider label="偶極傾角" unit="°" value={tilt} min={-35} max={35} step={1} onChange={setTilt} />
          <Toggle label="輻射帶示意" hint="內帶 L≈1.2–2.5、外帶 L≈3–7（概念範圍，實際隨磁暴劇烈變化）" checked={belts} onChange={setBelts} />
          <Readouts>
            <Readout label="動壓 P_dyn = m_p n v²" value={pd.toFixed(2)} unit="nPa" />
            <Readout label="磁層頂日下點 r₀（Shue）" value={mp.standoffRe.toFixed(2)} unit="R_E" />
            <Readout label="張開指數 α" value={mp.alpha.toFixed(3)} />
            <Readout label="壓力平衡估計" value={pb.toFixed(2)} unit="R_E" note="偶極、f=2 理想化" />
            <Readout label="弓形震波日下點" value={bs.toFixed(2)} unit="R_E" />
            <Readout label="磁鞘厚度（日下點）" value={(bs - mp.standoffRe).toFixed(2)} unit="R_E" />
            <Readout label="地球同步軌道（6.6 R_E）" value={mp.standoffRe < geo ? '在磁層頂外（暴露於磁鞘）' : '在磁層內'} />
          </Readouts>
        </div>
      </div>
      <LineChart title="日下點距離隨動壓變化" xLabel="動壓（nPa）" yLabel="r₀（R_E）" xLog series={[{ label: `Shue 1998（Bz = ${bz} nT）`, color: '#4cc9f0', points: sweep }, { label: '壓力平衡 ∝ P^(−1/6)', color: '#9aa8c4', points: sweepPb, dashed: true }]} markers={[{ x: pd, y: mp.standoffRe, label: '目前條件' }, { y: geo, label: '地球同步軌道', color: '#4ade80' }]} height={210} />
      <Formula caption="Shue et al. (1998)；Bz 單位 nT、D_p 單位 nPa、r 單位 R_E">r = r₀ (2/(1+cos θ))^α　r₀ = [10.22 + 1.29 tanh(0.184(B_z + 8.14))] D_p^(−1/6.6)　α = (0.58 − 0.007 B_z)(1 + 0.024 ln D_p)</Formula>
      <Notice kind="warn">圖中三種元素彼此<strong>不具物理自洽性</strong>：偶極磁力線未因太陽風壓縮而變形，只是被 Shue 邊界裁切；弓形震波外形、電漿片、磁尾瓣區與輻射帶範圍為概念示意。磁層內部若需真實場形，需 Tsyganenko 類經驗模型（未實作）。</Notice>
      <ModelCard level="approx" title="磁層頂（Shue 1998）與弓形震波 standoff（Farris & Russell 1994）" sourceIds={['shue1998', 'farrisRussell1994', 'slMagPrototype']} limits={['經驗模型：軸對稱、只依賴 Bz 與動壓；極端條件屬外推。', '動壓僅計質子（未含 α 粒子，實務常乘約 1.16）。', '座標為教學用理想化日地系（+X 向日、+Z 參考北），非嚴格 GSM。', '弓形震波只有日下點距離有來源；整體外形為概念曲線。']} />
    </Card>
  );
}

function LShellLab() {
  const [l, setL] = useState(4);
  const pts = earthDipole.traceDipoleLine(l, 0, 0, 120);
  const inv = earthDipole.invariantLatitudeRad(l) / DEG;
  const bEq = earthDipole.equatorialFieldT(l);
  const profile = pts.map((p) => {
    const lat = Math.atan2(p.z, Math.hypot(p.x, p.y));
    return [lat / DEG, earthDipole.dipoleFieldRatio(lat) * bEq * 1e9] as const;
  });
  return (
    <Card title="地球偶極磁力線與 L 殼">
      <div id="exp-lshell" className="sl-controls">
        <Slider label="L 殼" value={l} min={1.2} max={10} step={0.1} onChange={setL} format={(v) => v.toFixed(1)} testId="lshell" />
      </div>
      <Readouts>
        <Readout label="赤道距地心" value={l.toFixed(1)} unit="R_E" note={`離地高度 ${(l - 1).toFixed(1)} R_E`} />
        <Readout label="不變緯度 Λ" value={inv.toFixed(2)} unit="°" note="cos²Λ = 1/L" />
        <Readout label="赤道場強 B_eq" value={fmt(bEq * 1e9, 4)} unit="nT" />
        <Readout label="足點場強" value={fmt(profile[0]![1], 4)} unit="nT" />
        <Readout label="鏡比 B_foot/B_eq" value={fmt(profile[0]![1] / (bEq * 1e9), 4)} />
        <Readout label="赤道損失錐" value={(mirror.dipoleLossConeRad(Math.max(l, 1.0002)) / DEG).toFixed(2)} unit="°" />
      </Readouts>
      <LineChart title="沿磁力線的場強" xLabel="磁緯（°）" yLabel="|B|（nT）" yLog series={[{ label: `L = ${l.toFixed(1)}`, color: '#4cc9f0', points: profile }]} height={210} />
      <Formula caption="中心偶極；B_E 為赤道表面場強">r = L cos²λ　　B(λ) = (B_E / L³) · √(1 + 3 sin²λ) / cos⁶λ</Formula>
      <ModelCard level="approx" title="中心偶極場" sourceIds={['slMagPrototype']} limits={['不含 IGRF 高階項、偶極偏心（南大西洋異常無法呈現）與外源電流。', 'L = 4 表示赤道處距地心 4 R_E（高度 3 R_E），不是高度 4 R_E。', 'B_E 採教學圓整值 3.1×10⁻⁵ T。']} />
    </Card>
  );
}

function ParticleLab() {
  const [speciesId, setSpeciesId] = useState<'proton' | 'electron'>('proton');
  const [logE, setLogE] = useState(6);
  const [l, setL] = useState(3);
  const [pitch, setPitch] = useState(45);
  const [integ, setInteg] = useState<boris.Integrator>('boris');
  const params = useDeferredValue({ speciesId, logE, l, pitch, integ });
  const result = useMemo(() => {
    const species = params.speciesId === 'proton' ? boris.PROTON : boris.ELECTRON;
    const energyEv = 10 ** params.logE;
    const { speedMS, gamma } = boris.speedFromKineticEnergy(energyEv, species);
    const bEq = earthDipole.equatorialFieldT(params.l);
    const omega = boris.gyroFrequencyRadS(species, bEq, gamma);
    const gyroT = (2 * Math.PI) / omega;
    const alpha = params.pitch * DEG;
    const bounce = mirror.bouncePeriodApproxS(params.l, speedMS, alpha);
    const stepsPerGyro = 24;
    const dt = gyroT / stepsPerGyro;
    const wanted = Math.ceil((1.25 * bounce) / dt);
    const maxSteps = Math.min(150_000, Math.max(2000, wanted));
    const field = mirror.earthDipoleFieldSI();
    const atmosphere = RE + 100e3;
    const traj = boris.integrateTrajectory(mirror.equatorialLaunchState(params.l, energyEv, alpha, species), species, field, {
      integrator: params.integ,
      dtS: dt,
      maxSteps,
      sampleEvery: Math.max(1, Math.floor(maxSteps / 3000)),
      stopWhen: (s) => Math.hypot(s.positionM.x, s.positionM.y, s.positionM.z) <= atmosphere,
    });
    const meridian: [number, number][] = [];
    const top: [number, number][] = [];
    let maxLat = 0;
    for (let i = 0; i < traj.sampleCount; i += 1) {
      const x = traj.positionsM[i * 3]! / RE;
      const y = traj.positionsM[i * 3 + 1]! / RE;
      const z = traj.positionsM[i * 3 + 2]! / RE;
      meridian.push([Math.hypot(x, y), z]);
      top.push([x, y]);
      maxLat = Math.max(maxLat, Math.abs(Math.atan2(z, Math.hypot(x, y))));
    }
    return { species, energyEv, speedMS, gamma, bEq, gyroT, bounce, drift: mirror.driftPeriodApproxS(params.l, speedMS, gamma, alpha, species), traj, meridian, top, maxLat, truncated: wanted > maxSteps, gyroR: boris.gyroRadiusM(species, speedMS * Math.sin(alpha), bEq, gamma), simT: traj.steps * dt };
  }, [params]);
  const lossCone = mirror.dipoleLossConeRad(l) / DEG;
  const mirrorLat = mirror.mirrorLatitudeRad(pitch * DEG) / DEG;
  const trapped = mirror.isTrapped(pitch * DEG, l, 1 + 100e3 / RE);
  const guide = earthDipole.traceDipoleLine(l, 0, 0, 100).map((p) => [Math.hypot(p.x, p.y), p.z] as const);
  const ext = Math.max(1.6, l * 1.05);
  return (
    <Card title="帶電粒子實驗室：迴旋、磁鏡與損失錐">
      <div id="exp-mirror" className="sl-controls">
        <Segmented label="粒子" value={speciesId} options={[{ id: 'proton', label: '質子' }, { id: 'electron', label: '電子' }]} onChange={setSpeciesId} />
        <Segmented label="積分器" value={integ} options={[{ id: 'boris', label: 'Boris' }, { id: 'rk4', label: 'RK4（對照）' }]} onChange={setInteg} />
        <Slider label="動能" value={logE} min={3} max={7.5} step={0.05} onChange={setLogE} format={(v) => (10 ** v >= 1e6 ? `${(10 ** v / 1e6).toFixed(2)} MeV` : `${(10 ** v / 1e3).toFixed(1)} keV`)} testId="particle-energy" />
        <Slider label="L 殼（赤道出發）" value={l} min={1.5} max={7} step={0.1} onChange={setL} format={(v) => v.toFixed(1)} />
        <Slider label="赤道投擲角 α_eq" unit="°" value={pitch} min={2} max={90} step={1} onChange={setPitch} testId="particle-pitch" />
      </div>
      <div className="sl-split">
        <LineChart title="粒子軌跡（子午面投影）" xLabel="ρ = √(x²+y²)（R_E）" yLabel="z（R_E）" xDomain={[0, ext]} yDomain={[-ext * 0.75, ext * 0.75]} series={[{ label: `L = ${l.toFixed(1)} 磁力線`, color: '#9aa8c4', points: guide, dashed: true }, { label: '粒子軌跡（逐粒子積分）', color: '#4ade80', points: result.meridian }]} height={300} />
        <LineChart title="粒子軌跡（俯視，顯示經向漂移）" xLabel="x（R_E）" yLabel="y（R_E）" xDomain={[-ext, ext]} yDomain={[-ext, ext]} series={[{ label: '粒子軌跡', color: '#4ade80', points: result.top }]} height={300} />
      </div>
      <Readouts>
        <Readout label="判定（解析損失錐）" value={trapped ? '捕獲：在兩鏡點間彈跳' : '位於損失錐內：沉降至大氣'} />
        <Readout label="數值結果" value={result.traj.end === 'stopped' ? '抵達 100 km 高度（沉降）' : result.traj.end === 'nonFinite' ? '數值失效' : '積分結束（未沉降）'} />
        <Readout label="赤道損失錐 α_LC" value={lossCone.toFixed(2)} unit="°" />
        <Readout label="鏡點磁緯（解析）" value={mirrorLat.toFixed(2)} unit="°" />
        <Readout label="最大磁緯（數值）" value={(result.maxLat / DEG).toFixed(2)} unit="°" />
        <Readout label="速率 v/c" value={(result.speedMS / physics.PHYSICS.c).toFixed(4)} note={`γ = ${result.gamma.toFixed(4)}`} />
        <Readout label="迴旋半徑（赤道）" value={fmt(result.gyroR / 1e3, 3)} unit="km" />
        <Readout label="迴旋週期（赤道）" value={fmt(result.gyroT, 3)} unit="s" />
        <Readout label="彈跳週期（近似式）" value={fmt(result.bounce, 3)} unit="s" />
        <Readout label="漂移週期（繞地球一周，近似式）" value={fmt(result.drift, 3)} unit="s" note={`${mirror.driftSense(result.species) < 0 ? '向西' : '向東'}漂移；不含電場漂移`} />
        <Readout label="積分步數／模擬時間" value={`${result.traj.steps}`} note={`${fmt(result.simT, 3)} s`} />
        <Readout label="|u| 相對漂移" value={fmt(result.traj.maxSpeedDrift, 2)} note={integ === 'boris' ? 'Boris：應在機器精度' : 'RK4：隨步數累積'} />
      </Readouts>
      {result.truncated && <Notice kind="warn">此組參數的彈跳週期需要超過 150,000 步，已在步數上限截斷；圖中只顯示部分軌跡（未完成一次彈跳）。可提高能量、改用質子或降低 L。</Notice>}
      <Formula caption="Lorentz 力、絕熱磁鏡條件與偶極損失錐">m d(γv)/dt = q v × B　　sin²α_eq = B_eq / B_m　　sin²α_LC = 1 / (L³ √(4 − 3/L))</Formula>
      <ModelCard level="simulated" title="單粒子測試粒子積分（Boris／RK4）" sourceIds={['boris1970', 'codata2018', 'slMagPrototype']} limits={['靜態中心偶極、無電場、無碰撞、無波粒交互作用；真實輻射帶粒子受這些過程支配。', 'Float64 積分；每迴旋 24 步、最多 150,000 步（有界），於主執行緒同步預計算並以延遲值避免過時結果。', '圖中為逐粒子科學積分結果，不是裝飾粒子；高能粒子迴旋半徑大時，數值鏡點與絕熱解析值會有差異。', '大氣邊界取 100 km 高度；彈跳週期為近似式。']} />
    </Card>
  );
}
