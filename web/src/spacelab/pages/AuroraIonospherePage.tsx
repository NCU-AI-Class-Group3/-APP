import { useState } from 'react';
import { aurora, ionosphere } from '../../science';
import { Card, Formula, LineChart, ModelCard, Notice, Readout, Readouts, Slider, StatusBadge, fmt, range } from '../ui';

const DEG = Math.PI / 180;

/** 極光與電離層（EXP-M6-aurora、EXP-M7-radio、EXP-M7-fountain）。 */
export function AuroraIonospherePage() {
  return (
    <div className="sl-page">
      <AuroraLab />
      <RadioLab />
      <FountainLab />
    </div>
  );
}

function AuroraLab() {
  const [kp, setKp] = useState(3);
  const [lat, setLat] = useState(60);
  const [energy, setEnergy] = useState(0.5);
  const S = 190;
  const rr = (magLat: number): number => ((90 - magLat) / 50) * S;
  const ring = (which: 'equatorwardDeg' | 'polewardDeg'): string => {
    let d = '';
    for (let i = 0; i <= 96; i += 1) {
      const mlt = (i / 96) * 24;
      const ang = (mlt / 24) * 2 * Math.PI; // 0＝午夜在下方
      const r = rr(aurora.conceptualOval(kp, mlt)[which]);
      d += `${i ? 'L' : 'M'}${(r * Math.sin(ang)).toFixed(1)},${(r * Math.cos(ang)).toFixed(1)}`;
    }
    return `${d}Z`;
  };
  const o = aurora.conceptualOval(kp, 0);
  const vis = aurora.auroraVisibility(kp, lat);
  const emissions = aurora.AURORAL_EMISSIONS.value;
  return (
    <Card title="極光形成與發光顏色">
      <div id="exp-aurora" className="sl-split">
        <svg viewBox="-210 -210 420 420" className="sl-plot" role="img" aria-label={`概念極光橢圓：Kp ${kp}，午夜側赤道邊界磁緯 ${o.equatorwardDeg.toFixed(0)} 度`}>
          {[80, 70, 60, 50, 40].map((m) => (
            <g key={m}>
              <circle r={rr(m)} className="sl-ring" />
              <text x={3} y={-rr(m) + 11} className="sl-tick">{m}°</text>
            </g>
          ))}
          <path d={`${ring('equatorwardDeg')} ${ring('polewardDeg')}`} fillRule="evenodd" fill="rgba(109,255,122,0.35)" stroke="#6dff7a" />
          <circle cx={0} cy={rr(Math.abs(lat))} r={5} fill="#ffb703" stroke="#05070d" />
          <text x={0} y={-196} textAnchor="middle" className="sl-tick">正午（向日）</text>
          <text x={0} y={205} textAnchor="middle" className="sl-tick">午夜</text>
        </svg>
        <div>
          <Slider label="地磁活動 Kp" value={kp} min={0} max={9} step={1} onChange={setKp} testId="aurora-kp" />
          <Slider label="觀測者磁緯" unit="°" value={lat} min={30} max={85} step={1} onChange={setLat} />
          <Slider label="沉降電子能量" unit="keV" value={energy} min={-1} max={2} step={0.05} onChange={setEnergy} format={(v) => (10 ** v).toFixed(2)} />
          <Readouts>
            <Readout label="午夜側赤道邊界" value={o.equatorwardDeg.toFixed(1)} unit="° 磁緯" />
            <Readout label="午夜側極側邊界" value={o.polewardDeg.toFixed(1)} unit="° 磁緯" />
            <Readout label="觀測者（午夜）" value={vis === 'overhead' ? '位於橢圓下方' : vis === 'horizon' ? '可能在地平線附近看到' : '概念模型下看不到'} />
            <Readout label="主要沉積高度（概念）" value={aurora.conceptualStoppingAltitudeKm(10 ** energy).toFixed(0)} unit="km" note="能量越高穿得越深" />
          </Readouts>
          <p className="sl-dim">黃點：觀測者位置。圖心為地磁極，同心圓為磁緯。</p>
        </div>
      </div>
      <Notice kind="warn">此極光橢圓是<strong>概念模型</strong>（Kp 每升 1 級邊界南移約 2° 的線性示意），不是 Feldstein–Starkov、OVATION 等經驗模型，數值不可當作預報或觀測；經驗模型尚未實作。</Notice>
      <table className="sl-table" tabIndex={0}>
        <caption>主要極光譜線 <StatusBadge status={aurora.AURORAL_EMISSIONS.status} /></caption>
        <thead><tr><th>顏色</th><th>發光物種</th><th>波長（nm）</th><th>典型高度（km）</th><th>說明</th></tr></thead>
        <tbody>
          {emissions.map((e) => (
            <tr key={e.id}>
              <th><i className="sl-swatch" style={{ background: e.displayHex }} />{e.colorName}</th>
              <td>{e.species}</td>
              <td className="sl-mono">{e.wavelengthNm}</td>
              <td className="sl-mono">{e.altitudeKm[0]}–{e.altitudeKm[1]}</td>
              <td>{e.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ModelCard level="concept" title="極光橢圓（概念）與發光譜線" sourceIds={['chapman1931']} limits={['橢圓位置為定性示意；沉積高度為教科書量級的對數內插。', '不含大氣化學、能量沉降計算或輻射傳輸；顯示色為概念用色。', '譜線波長為標準值（二手來源，待補一手光譜文獻）。']} />
    </Card>
  );
}

function RadioLab() {
  const [chi, setChi] = useState(30);
  const [day, setDay] = useState(1);
  const [fMHz, setFMHz] = useState(5);
  const [inc, setInc] = useState(60);
  const z = chi * DEG;
  const profile = range(190, (i) => {
    const hKm = 60 + i * 3;
    return [ionosphere.electronDensityM3(hKm, z, day), hKm] as const;
  });
  const night = range(190, (i) => [ionosphere.electronDensityM3(60 + i * 3, z, 0), 60 + i * 3] as const);
  const peak = profile.reduce((a, b) => (b[0] > a[0] ? b : a));
  const foF2 = ionosphere.plasmaFrequencyHz(peak[0]);
  const refl = ionosphere.reflectionHeightKm(fMHz * 1e6, z, day);
  const muf = ionosphere.maximumUsableFrequencyHz(foF2, inc * DEG);
  const layers = ionosphere.TEACHING_LAYERS;
  return (
    <Card title="電漿頻率與電波截止">
      <div id="exp-radio" className="sl-split">
        <LineChart title="電子密度剖面" xLabel="電子密度（m⁻³）" yLabel="高度（km）" xLog xDomain={[1e7, 3e12]} yDomain={[60, 630]} series={[{ label: '目前條件', color: '#4cc9f0', points: profile }, { label: '夜間（概念殘留）', color: '#9aa8c4', points: night, dashed: true }]} markers={[...(refl !== null ? [{ y: refl, label: `${fMHz} MHz 反射高度`, color: '#ffb703' }] : []), ...layers.map((l) => ({ y: l.peakHeightKm, label: `${l.id} 層峰高（χ=0）`, color: '#25304a' }))]} height={330} />
        <div>
          <Slider label="太陽天頂角 χ" unit="°" value={chi} min={0} max={85} step={1} onChange={setChi} testId="iono-zenith" />
          <Slider label="日照比例（1＝日間、0＝夜間）" value={day} min={0} max={1} step={0.05} onChange={setDay} format={(v) => v.toFixed(2)} />
          <Slider label="電波頻率 f（垂直入射）" unit="MHz" value={fMHz} min={0.5} max={30} step={0.1} onChange={setFMHz} format={(v) => v.toFixed(1)} testId="iono-freq" />
          <Slider label="斜向入射角 i" unit="°" value={inc} min={0} max={80} step={1} onChange={setInc} />
          <Readouts>
            <Readout label="峰值密度 N_m" value={fmt(peak[0], 3)} unit="m⁻³" note={`高度 ${peak[1]} km`} />
            <Readout label="臨界頻率 f_c" value={(foF2 / 1e6).toFixed(2)} unit="MHz" />
            <Readout label="垂直入射結果" value={refl === null ? '穿透電離層' : `在 ${refl.toFixed(0)} km 反射`} />
            <Readout label="斜向 MUF = f_c · sec i" value={(muf / 1e6).toFixed(2)} unit="MHz" />
          </Readouts>
        </div>
      </div>
      <Formula caption="α-Chapman 層與電漿頻率（n：m⁻³、f：Hz）">n = n_m0 · exp[½(1 − y − sec χ · e^(−y))]，y = (z − z_m0)/H　　f_p = (1/2π)√(n e²/ε₀m_e) ≈ 8.98 √n</Formula>
      <table className="sl-table" tabIndex={0}>
        <caption>教學用層參數（概念典型值，非 IRI 或觀測）</caption>
        <thead><tr><th>層</th><th>峰高（km）</th><th>峰值密度（m⁻³）</th><th>標高 H（km）</th><th>夜間殘留比例</th></tr></thead>
        <tbody>{layers.map((l) => <tr key={l.id}><th>{l.id}</th><td>{l.peakHeightKm}</td><td>{fmt(l.peakDensityM3, 2)}</td><td>{l.scaleHeightKm}</td><td>{l.nightFraction}</td></tr>)}</tbody>
      </table>
      <ModelCard level="approx" title="Chapman 層與電波傳播" sourceIds={['chapman1931', 'codata2018']} limits={['Chapman 理論假設單一成分、等溫、平面分層與光化學平衡；F2 層受輸運主導，僅示意。', '層參數為教學典型量級，無特定時地的觀測資料支援（觀測資料層未啟用）。', 'χ > 85° 的掠射需 Chapman 函數，未實作；夜間以固定殘留比例概念處理。', '忽略吸收（D 層）、碰撞與地磁造成的 O／X 波分裂；MUF 為平面地球正割定律。']} />
    </Card>
  );
}

function FountainLab() {
  const [k, setK] = useState(0.7);
  const pts = range(121, (i) => [-60 + i, ionosphere.fountainRelativeDensity(-60 + i, k)] as const);
  return (
    <Card title="赤道噴泉效應（概念）">
      <div id="exp-fountain" className="sl-controls">
        <Slider label="E×B 上抬強度（相對）" value={k} min={0} max={1} step={0.05} onChange={setK} format={(v) => v.toFixed(2)} testId="fountain" />
      </div>
      <LineChart title="F2 層相對峰值密度隨磁緯" xLabel="磁緯（°）" yLabel="相對密度" series={[{ label: '概念剖面', color: '#c084fc', points: pts }]} markers={[{ x: 15, label: '北駝峰（約 +15°）' }, { x: -15, label: '南駝峰（約 −15°）' }]} height={220} />
      <p className="sl-list">磁赤道上方，東向電場與近水平的北向磁場造成向上的 E×B 漂移；電漿被抬升後沿磁力線向兩側下滑擴散，在磁緯約 ±15° 堆積成雙峰（赤道電離異常），磁赤道上反而形成低谷。</p>
      <Notice kind="warn">此圖為形狀示意：沒有計算 E×B 漂移、擴散或復合，也沒有 TEC 觀測資料。雙峰位置與深度不可當作數值結果。</Notice>
      <ModelCard level="concept" title="赤道噴泉／赤道電離異常" sourceIds={[]} limits={['純概念示意，無物理模式與觀測資料。']} />
    </Card>
  );
}
