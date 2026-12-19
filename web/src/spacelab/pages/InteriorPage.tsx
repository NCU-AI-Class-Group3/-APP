import { useMemo, useState } from 'react';
import { interior } from '../../science';
import { Card, Formula, LineChart, ModelCard, Notice, Readout, Readouts, Segmented, Slider, fmt, range } from '../ui';

type Quantity = 'temperatureK' | 'densityGCm3' | 'pressureDynCm2' | 'soundSpeedCmS';
const Q: Record<Quantity, { label: string; unit: string; log: boolean; color: string }> = {
  temperatureK: { label: '溫度', unit: 'K', log: true, color: '#ffb703' },
  densityGCm3: { label: '密度', unit: 'g/cm³', log: true, color: '#4cc9f0' },
  pressureDynCm2: { label: '壓力', unit: 'dyn/cm²', log: true, color: '#c084fc' },
  soundSpeedCmS: { label: '聲速', unit: 'cm/s', log: false, color: '#4ade80' },
};
const ZONE = { core: '核心（核融合）', radiative: '輻射層（輻射擴散傳能）', convective: '對流層（對流傳能）' } as const;
const ZONE_COLOR = { core: '#fff1c1', radiative: '#ffb347', convective: '#e8632a' } as const;

/** 太陽內部剖面（EXP-M1-interior）與大氣分層（EXP-M2-atmosphere，概念）。 */
export function InteriorPage() {
  const [r, setR] = useState(0.3);
  const [q, setQ] = useState<Quantity>('temperatureK');
  const here = interior.interiorAt(r);
  const zone = interior.interiorZone(r);
  const curve = useMemo(() => range(201, (i) => [i / 200, interior.interiorAt(i / 200)[q]] as const), [q]);
  const pp = interior.ppChainEnergy();
  const base = interior.CONVECTION_ZONE_BASE_R.value;
  const core = interior.CORE_OUTER_R.value;
  const R = 150;
  return (
    <div className="sl-page">
      <Card title="太陽徑向剖面實驗">
        <div id="exp-interior" className="sl-split">
          <div>
            <svg viewBox="-170 -170 340 340" className="sl-cutaway" role="img" aria-label={`太陽剖面：目前半徑 ${r.toFixed(2)} 太陽半徑，位於${ZONE[zone]}`}>
              <circle r={R} fill={ZONE_COLOR.convective} />
              <circle r={R * base} fill={ZONE_COLOR.radiative} />
              <circle r={R * core} fill={ZONE_COLOR.core} />
              <circle r={Math.max(1, R * r)} fill="none" stroke="#05070d" strokeWidth={3} />
              <circle r={Math.max(1, R * r)} fill="none" stroke="#4cc9f0" strokeWidth={1.5} strokeDasharray="6 4" />
              <text x={0} y={5} textAnchor="middle" className="sl-cut-label">核心</text>
              <text x={0} y={-R * (core + base) * 0.5} textAnchor="middle" className="sl-cut-label">輻射層</text>
              <text x={0} y={-R * (base + 1) * 0.5 + 4} textAnchor="middle" className="sl-cut-label">對流層</text>
            </svg>
            <p className="sl-dim sl-center">剖面示意（分區邊界：核心 0.25 R☉ 為教學分區、對流層底 ≈0.713 R☉）</p>
          </div>
          <div>
            <Slider label="半徑 r/R☉" value={r} min={0} max={1} step={0.005} onChange={setR} format={(v) => v.toFixed(3)} testId="interior-radius" />
            <Segmented label="物理量" value={q} options={(Object.keys(Q) as Quantity[]).map((k) => ({ id: k, label: Q[k].label }))} onChange={setQ} />
            <Readouts>
              <Readout label="所在分區" value={ZONE[zone]} />
              <Readout label="溫度 T" value={fmt(here.temperatureK, 4)} unit="K" />
              <Readout label="密度 ρ" value={fmt(here.densityGCm3, 4)} unit="g/cm³" />
              <Readout label="壓力 p" value={fmt(here.pressureDynCm2, 4)} unit="dyn/cm²" />
              <Readout label="聲速 c" value={fmt(here.soundSpeedCmS / 1e5, 4)} unit="km/s" />
              <Readout label="Γ₁" value={here.gamma1.toFixed(4)} />
            </Readouts>
          </div>
        </div>
        <LineChart title={`${Q[q].label}的徑向剖面`} xLabel="r/R☉" yLabel={`${Q[q].label}（${Q[q].unit}）`} yLog={Q[q].log} series={[{ label: `Model S ${Q[q].label}`, color: Q[q].color, points: curve }]} markers={[{ x: r, y: here[q], label: '目前半徑' }, { x: core, label: '核心外緣（教學分區）', color: '#9aa8c4' }, { x: base, label: '對流層底', color: '#e8632a' }]} />
        <ModelCard level="simulated" title="標準太陽模型 Model S" sourceIds={['modelS1996']} limits={['資料為太陽模型的計算輸出，不是直接觀測；模型由日震學約束。', '收錄原表 25 列抽樣，列間內插；近表層（r > 0.95）梯度大，內插誤差較大。', '核心外緣 0.25 R☉ 是教學分區：核反應率隨半徑連續下降，沒有銳利邊界。', '不含自轉、磁場與 1996 年之後的元素豐度修訂。']} />
      </Card>

      <Card title="核融合與能量傳輸">
        <Formula caption="pp 鏈淨反應（教學計算；原子質量為通行值）">4 ¹H → ⁴He + 2e⁺ + 2νₑ + 能量　　E = Δm c²</Formula>
        <Readouts>
          <Readout label="質量虧損比例" value={(pp.massDefectFraction * 100).toFixed(3)} unit="%" />
          <Readout label="每次淨反應釋能" value={pp.energyMeV.toFixed(2)} unit="MeV" note="含微中子帶走的部分" />
          <Readout label="中心溫度（Model S）" value={fmt(interior.interiorAt(0).temperatureK, 4)} unit="K" />
          <Readout label="中心密度（Model S）" value={fmt(interior.interiorAt(0).densityGCm3, 4)} unit="g/cm³" />
        </Readouts>
        <ul className="sl-list">
          <li><b>核心</b>：高溫高密度使質子能藉量子穿隧融合；能量以光子與微中子形式釋出。</li>
          <li><b>輻射層</b>：光子不斷被吸收再發射，能量以擴散方式緩慢向外（時間尺度遠長於光直線穿越的 2 秒多）。</li>
          <li><b>對流層</b>：溫度梯度超過絕熱梯度，熱電漿上升、冷卻後下沉；表面的米粒組織即對流胞頂部。</li>
        </ul>
        <Notice>能量傳輸的時間尺度與亮度計算未實作成數值模型，僅文字說明。</Notice>
      </Card>

      <Card title="太陽大氣分層（概念）">
        <div id="exp-atmosphere">
          <table className="sl-table" tabIndex={0}>
            <caption>大氣分層定性比較（概念示意；溫度與厚度為教科書量級，本輪未收錄具來源的數值剖面）</caption>
            <thead>
              <tr><th>層</th><th>主要觀測方式</th><th>特徵</th><th>代表結構</th></tr>
            </thead>
            <tbody>
              <tr><th>光球</th><td>白光（可見光連續譜）</td><td>可見「表面」；有效溫度約 5800 K（Model S 表面 5778 K）</td><td>米粒組織、黑子、光斑</td></tr>
              <tr><th>色球</th><td>Hα（656.3 nm）、Ca II</td><td>位於光球之上；溫度先降後升</td><td>針狀體、日珥／暗條、譜斑</td></tr>
              <tr><th>過渡區</th><td>紫外／極紫外</td><td>很薄；溫度急遽上升</td><td>—</td></tr>
              <tr><th>日冕</th><td>極紫外、X 射線、日全食白光</td><td>百萬 K 量級、極稀薄；加熱機制仍是研究課題</td><td>冕環、冕洞、冕流</td></tr>
            </tbody>
          </table>
          <Notice kind="warn">大氣「溫度—高度」數值剖面尚未提供：缺少已核對來源的模型表（例如半經驗大氣模型），依資料誠實規則不繪製捏造的曲線。此實驗標為部分完成。</Notice>
        </div>
      </Card>
    </div>
  );
}
