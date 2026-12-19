import { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '../../app/store';
import { SDO_CHANNELS, cycleState, leadingPolarity, physics, radiation, shearLagDeg, siderealPeriodDays, siderealRateDegPerDay, sporerMeanLatitudeDeg } from '../../science';
import { RATE_LADDER } from '../../ui/timeRates';
import type { LabScene } from '../scene';
import { Card, Formula, LineChart, ModelCard, Notice, Readout, Readouts, Slider, StatusBadge, Toggle, fmt, range } from '../ui';

// 只用主畫面時間列的階梯值：非階梯流速會讓主畫面的流速標示對不上
const RATES = RATE_LADDER.filter((r) => r.daysPerSecond > 0 && r.daysPerSecond <= 30).map((r) => ({ label: r.label, d: r.daysPerSecond }));
const POL = (p: 1 | -1): string => (p > 0 ? '正（朝外）' : '負（朝內）');

/** 太陽物理實驗室（EXP-M1-rotation、EXP-M3-cycle、EXP-M2-bands）：與 3D 太陽場景連動。 */
export function SolarLabPage({ scene }: { scene: LabScene }) {
  const dispatch = useAppStore((s) => s.dispatch);
  const paused = useAppStore((s) => s.paused);
  const rate = useAppStore((s) => s.timeRateDaysPerSecond);
  const jdDay = useAppStore((s) => Math.floor(s.simTimeJdTdb));
  const [mag, setMag] = useState(1);
  const [atmo, setAtmo] = useState(true);
  const [regions, setRegions] = useState(true);
  const [lat, setLat] = useState(30);
  const [days, setDays] = useState(27);
  const c = scene.controller;

  useEffect(() => {
    dispatch({ type: 'focus', bodyId: 'sun' });
  }, [dispatch]);
  useEffect(() => {
    c?.setSunTeachingMagnification(mag);
  }, [c, mag]);
  useEffect(() => () => void c?.setSunTeachingMagnification(1), [c]);

  const cycle = cycleState(jdDay);
  const sporer = sporerMeanLatitudeDeg(cycle.phase);
  const periodCurve = useMemo(() => range(91, (i) => [i, siderealPeriodDays(i)] as const), []);
  const lag = shearLagDeg(lat, days);
  // 蝴蝶圖：Spörer 線性趨勢＋決定性散布（合成示意，非觀測）
  const butterfly = useMemo(() => {
    const north: [number, number][] = [];
    const south: [number, number][] = [];
    let seed = 12345;
    const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let k = 0; k < 2; k += 1) {
      for (let i = 0; i < 260; i += 1) {
        const ph = rnd();
        const weight = Math.sin(Math.PI * ph) ** 1.5; // 極大期附近較多（概念）
        if (rnd() > weight) continue;
        const la = sporerMeanLatitudeDeg(ph) + (rnd() - 0.5) * 14;
        (rnd() < 0.5 ? north : south).push([k + ph, la]);
      }
    }
    return { north, south };
  }, []);

  return (
    <div className="sl-page sl-page-docked">
      <Card title="場景控制">
        {!c && <Notice kind="warn">3D 場景尚未就緒（或 WebGL 不可用）：圖表與讀數仍可使用。</Notice>}
        <div className="sl-btnrow" role="group" aria-label="時間流速">
          <button type="button" aria-pressed={paused} onClick={() => dispatch({ type: 'setPaused', paused: !paused })}>{paused ? '繼續' : '暫停'}</button>
          {RATES.map((r) => (
            <button key={r.label} type="button" aria-pressed={!paused && Math.abs(rate - r.d) < 1e-12} onClick={() => { dispatch({ type: 'setTimeRate', daysPerSecond: r.d }); dispatch({ type: 'setPaused', paused: false }); }}>{r.label}</button>
          ))}
          <button type="button" onClick={() => dispatch({ type: 'focus', bodyId: 'sun' })}>聚焦太陽</button>
        </div>
        <Slider label="米粒教學放大" unit="×" value={mag} min={1} max={50} step={1} onChange={setMag} testId="sun-magnify" />
        {mag > 1 && <Notice kind="warn">教學放大 {mag}×：米粒與黑子已放大顯示，<strong>不是真實比例</strong>。</Notice>}
        <Toggle label="太陽大氣（日冕、日珥、色球）" hint="程序化概念渲染，非觀測影像" checked={atmo} onChange={(v) => { setAtmo(v); c?.setSunAtmosphereVisible(v); }} />
        <Toggle label="黑子與光斑" hint="示意佈局，非某日實際分布" checked={regions} onChange={(v) => { setRegions(v); c?.setSunActiveRegionsVisible(v); }} />
        <ModelCard level="concept" title="3D 太陽表面與大氣" sourceIds={['p1bCarryover']} limits={['光球米粒、黑子、日冕與日珥為程序化示意渲染（白光概念模式），不是儀器觀測影像，也不是輻射 MHD 模擬。', '日面整體以單一角速度旋轉；差動自轉以右側圖表與讀數呈現。', '已知畫質缺陷（A5 未通過）：近距離日冕紋理、冕環同心感等，列於缺陷清單。']} />
      </Card>

      <Card title="差動自轉實驗">
        <div id="exp-rotation">
          <Slider label="日面緯度" unit="°" value={lat} min={0} max={85} step={1} onChange={setLat} testId="rot-lat" />
          <Slider label="經過時間" unit="日" value={days} min={1} max={120} step={1} onChange={setDays} />
          <Readouts>
            <Readout label="恆星自轉率" value={siderealRateDegPerDay(lat).toFixed(3)} unit="°/日" />
            <Readout label="恆星自轉週期" value={siderealPeriodDays(lat).toFixed(2)} unit="日" />
            <Readout label="赤道週期" value={siderealPeriodDays(0).toFixed(2)} unit="日" />
            <Readout label={`${days} 日後落後赤道`} value={lag.toFixed(1)} unit="° 經度" />
          </Readouts>
          <LineChart title="恆星自轉週期隨緯度" xLabel="緯度（°）" yLabel="週期（日）" series={[{ label: 'Snodgrass & Ulrich 1990（Doppler）', color: '#ffb703', points: periodCurve }]} markers={[{ x: lat, y: siderealPeriodDays(lat), label: '目前緯度' }]} height={200} />
          <Formula caption="恆星（慣性）參考系的角速度；會合週期（由地球看）較長">ω(φ) = A + B sin²φ + C sin⁴φ　　P = 360°/ω</Formula>
          <ModelCard level="approx" title="差動自轉剖面" sourceIds={['snodgrassUlrich1990']} limits={['係數為光球 Doppler 量測的擬合；黑子、磁特徵等不同示蹤物的係數不同。', '角速度為恆星參考系；與 Carrington 會合週期（約 27.3 日）不可直接比較。', '高緯度（> 75°）為外推。']} />
        </div>
      </Card>

      <Card title="活動週期、Hale 極性與蝴蝶圖">
        <div id="exp-cycle">
          <Readouts>
            <Readout label="模擬日期所在週期" value={`第 ${cycle.cycleNumber} 週期`} note={cycle.parity === 'even' ? '偶數週期' : '奇數週期'} />
            <Readout label="週期相位" value={(cycle.phase * 100).toFixed(1)} unit="%" note="以平均 11 年、線性估算" />
            <Readout label="黑子帶平均緯度（Spörer）" value={`±${sporer.toFixed(1)}`} unit="°" />
            <Readout label="北半球領先黑子極性" value={POL(leadingPolarity(20, cycle.cycleNumber))} />
            <Readout label="南半球領先黑子極性" value={POL(leadingPolarity(-20, cycle.cycleNumber))} />
          </Readouts>
          <svg viewBox="0 0 560 220" className="sl-plot" role="img" aria-label="合成蝴蝶圖：黑子出現緯度隨兩個活動週期由高緯向赤道漂移">
            <rect x={50} y={10} width={500} height={180} className="sl-frame" />
            <line x1={50} x2={550} y1={100} y2={100} className="sl-grid" />
            {butterfly.north.map(([x, y], i) => <circle key={`n${i}`} cx={50 + x * 250} cy={100 - y * 2.2} r={1.8} fill={Math.floor(x) === 0 ? '#ff7a45' : '#4cc9f0'} />)}
            {butterfly.south.map(([x, y], i) => <circle key={`s${i}`} cx={50 + x * 250} cy={100 + y * 2.2} r={1.8} fill={Math.floor(x) === 0 ? '#4cc9f0' : '#ff7a45'} />)}
            <line x1={50 + cycle.phase * 250} x2={50 + cycle.phase * 250} y1={10} y2={190} stroke="#ffb703" strokeDasharray="4 3" />
            <text x={45} y={26} textAnchor="end" className="sl-tick">+40°</text>
            <text x={45} y={104} textAnchor="end" className="sl-tick">0°</text>
            <text x={45} y={190} textAnchor="end" className="sl-tick">−40°</text>
            <text x={175} y={208} textAnchor="middle" className="sl-tick">週期 N</text>
            <text x={425} y={208} textAnchor="middle" className="sl-tick">週期 N+1（極性反轉）</text>
          </svg>
          <p className="sl-dim">顏色代表領先黑子極性（橘／藍相反）：同一週期南北半球相反，下一週期全部反轉（Hale 定律；完整磁週期約 22 年）。黃線：目前相位。</p>
          <Notice kind="warn">此蝴蝶圖是依 Spörer 線性趨勢產生的<strong>合成示意</strong>（決定性亂數），不是黑子觀測紀錄；週期長度、起點與緯度趨勢的來源查證狀態為二手／待查證。</Notice>
          <ModelCard level="approx" title="週期相位、Spörer 與 Hale 定律" sourceIds={['sidcCycle25Wikipedia', 'chenHale2025', 'handoutSporer']} limits={['週期以固定 11 年長度由第 25 週期起點線性推算；實際週期長度 9–14 年不等。', 'Hale 定律為統計趨勢，存在反 Hale 活動區。', 'Spörer 緯度兩端值取自講義趨勢（待查證）。']} />
        </div>
      </Card>

      <RadiationCard />

      <Card title="觀測波段（SDO）">
        <div id="exp-bands">
          <table className="sl-table" tabIndex={0}>
            <caption>NASA SDO AIA／HMI 波段 <StatusBadge status="verified" /></caption>
            <thead><tr><th>波長（Å）</th><th>主要離子／譜線</th><th>大氣區域（原文）</th><th>log T（K）</th></tr></thead>
            <tbody>
              {SDO_CHANNELS.map((ch) => (
                <tr key={ch.id}><th className="sl-mono">{ch.wavelengthAngstrom}</th><td>{ch.primary.join('、')}</td><td>{ch.region}</td><td className="sl-mono">{ch.logTemperatureK.join('、')}</td></tr>
              ))}
            </tbody>
          </table>
          <Notice kind="warn">3D 場景目前只有<strong>白光概念渲染</strong>；Hα 與 EUV 的教學合成模式尚未實作，本平台也不內嵌真實 SDO 影像（授權未逐資產確認）。此實驗標為部分完成。</Notice>
        </div>
      </Card>

      <Card title="閃焰與日冕物質拋射">
        <ul className="sl-list">
          <li><b>閃焰</b>：活動區上方磁場重聯，數分鐘內釋放儲存的磁能，以 X 射線峰值通量分級（A、B、C、M、X）。</li>
          <li><b>CME</b>：帶磁場的電漿團被拋入行星際空間；速度數百至數千 km/s，一至數天抵達地球。</li>
        </ul>
        <p className="sl-dim">等級換算、CME 傳播（Drag-Based Model）與歷史事件摘要在「太空天氣」頁。3D 場景沒有閃焰／CME 動畫（未實作）。</p>
      </Card>
    </div>
  );
}

const T_SUN = radiation.SOLAR_EFFECTIVE_TEMPERATURE_K.value;

const spectrum = (t: number) => range(146, (i) => [100 + i * 20, radiation.planckSpectralRadiance((100 + i * 20) * 1e-9, t) * 1e-13] as const);

/** 光球輻射：黑體譜、Wien、Stefan–Boltzmann 與灰大氣臨邊昏暗（approx）。 */
function RadiationCard() {
  const [temp, setTemp] = useState(T_SUN);
  const sunCurve = useMemo(() => spectrum(T_SUN), []);
  const curve = useMemo(() => spectrum(temp), [temp]);
  const limb = useMemo(() => range(101, (i) => [i / 100, radiation.eddingtonLimbDarkening(radiation.muFromDiskRadius(i / 100))] as const), []);
  const peakNm = radiation.wienPeakWavelengthM(temp) * 1e9;
  const lum = radiation.blackbodyLuminosityW(physics.PHYSICS.rSunM, temp);
  const band = peakNm < 380 ? '紫外' : peakNm > 750 ? '紅外' : '可見光';
  return (
    <Card title="光球輻射與臨邊昏暗">
      <div id="exp-radiation">
        <Slider label="有效溫度" unit="K" value={temp} min={3000} max={10000} step={1} onChange={setTemp} testId="rad-temp" />
        <Readouts>
          <Readout label="峰值波長（Wien）" value={peakNm.toFixed(0)} unit="nm" note={band} />
          <Readout label="表面出射度 σT⁴" value={fmt(radiation.radiantExitanceWPerM2(temp), 4)} unit="W/m²" />
          <Readout label="半徑 1 R☉ 的光度" value={fmt(lum / radiation.SOLAR_LUMINOSITY_W.value, 4)} unit="L☉" note={`${fmt(lum, 4)} W`} />
          <Readout label="1 AU 輻照度" value={radiation.irradianceWPerM2(lum, physics.PHYSICS.auM).toFixed(0)} unit="W/m²" note="太陽標稱值約 1361" />
        </Readouts>
        <LineChart title="黑體光譜輻射率 B_λ" xLabel="波長（nm）" yLabel="B_λ（10¹³ W m⁻² sr⁻¹ m⁻¹）" series={[{ label: `太陽 ${T_SUN} K`, color: '#ffb703', points: sunCurve }, { label: `${temp} K`, color: '#4cc9f0', points: curve }]} markers={[{ x: peakNm, y: radiation.planckSpectralRadiance(peakNm * 1e-9, temp) * 1e-13, label: '峰值' }]} height={220} />
        <LineChart title="臨邊昏暗（灰大氣）" xLabel="日面投影半徑 r/R" yLabel="I / I(中心)" series={[{ label: 'I(μ)/I(1) = (2+3μ)/5', color: '#ff7a45', points: limb }]} yDomain={[0, 1.05]} height={180} />
        <Formula caption="μ = cos θ = √(1 − (r/R)²)；看向日面邊緣時視線斜穿大氣，只看到較高、較冷的層">B_λ = 2hc²/λ⁵ · 1/(e^(hc/λk_BT) − 1)　　λ_max T = b　　L = 4πR²σT⁴</Formula>
        <ModelCard level="approx" title="等效黑體與 Eddington 灰大氣" sourceIds={['codata2018']} limits={['太陽光譜不是嚴格黑體：有夫朗和斐吸收線，不透明度隨波長變化；此處只是等效溫度黑體。', '臨邊昏暗採灰大氣線性律（邊緣 0.4）；實際係數隨波長變化，藍光較明顯、紅外較平。', '只適用光球連續譜；色球、過渡區與日冕以譜線發射為主，不是黑體，溫度不能用 Wien 定律由顏色推得。', '3D 場景的日面明暗為美術渲染，未套用此模型。']} />
      </div>
    </Card>
  );
}
