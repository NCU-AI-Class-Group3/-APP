import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../app/store';
import type { LabScene } from '../scene';
import { DEFAULT_SOLAR_FIELD_PARAMS, buildSolarFieldModel, traceSolarField, type FieldLineSummary, type SolarFieldParams } from '../solarField';
import { radiation } from '../../science';
import { Card, Formula, ModelCard, Notice, Readout, Readouts, Slider, Toggle } from '../ui';

const POL = (p: 1 | -1): string => (p > 0 ? '＋（朝外）' : '−（朝內）');

/** 黑子與磁場（EXP-M3-magnetic）：全域偶極＋活動區雙極的磁力線，接到 3D 太陽。 */
export function SunspotsPage({ scene }: { scene: LabScene }) {
  const dispatch = useAppStore((s) => s.dispatch);
  // 以「日」為單位訂閱：磁場模型只隨週期變化，不需每幀重算
  const jdDay = useAppStore((s) => Math.floor(s.simTimeJdTdb));
  const [visible, setVisible] = useState(true);
  const [p, setP] = useState(DEFAULT_SOLAR_FIELD_PARAMS);
  const [summary, setSummary] = useState<FieldLineSummary | null>(null);
  const [state, setState] = useState<'idle' | 'tracing' | 'error'>('idle');
  const job = useRef(0);
  const c = scene.controller;
  const params: SolarFieldParams = useMemo(() => ({ ...p, jdTdb: jdDay }), [p, jdDay]);
  const seeds = useMemo(() => c?.getSunActiveRegions() ?? [], [c]);
  const field = useMemo(() => buildSolarFieldModel(params, seeds), [params, seeds]);

  useEffect(() => {
    dispatch({ type: 'focus', bodyId: 'sun' });
  }, [dispatch]);

  useEffect(() => {
    const id = ++job.current;
    if (!c || !visible) {
      void c?.setSunFieldLines(null);
      setSummary(null);
      setState('idle');
      return;
    }
    setState('tracing');
    // 過時工作以序號取消：參數變動後舊結果不得寫入場景
    traceSolarField(field, params, { isCancelled: () => job.current !== id }).then(
      (traced) => {
        if (!traced || job.current !== id) return;
        void c.setSunFieldLines(traced.batch);
        setSummary(traced.summary);
        setState('idle');
      },
      () => {
        if (job.current === id) setState('error');
      },
    );
  }, [c, visible, field, params]);

  // 離開頁面：取消進行中的工作並釋放場景中的磁力線
  useEffect(
    () => () => {
      job.current += 1;
      void c?.setSunFieldLines(null);
    },
    [c],
  );

  const set = <K extends keyof typeof p>(k: K, v: (typeof p)[K]): void => setP((o) => ({ ...o, [k]: v }));

  return (
    <div className="sl-page sl-page-docked">
      <Card title="太陽磁場圖層">
        {!c && <Notice kind="warn">3D 場景尚未就緒（或 WebGL 不可用）：無法顯示磁力線；下方極性表仍可使用。</Notice>}
        <div id="exp-magnetic">
          <Toggle label="顯示磁力線" checked={visible} onChange={setVisible} testId="field-visible" />
          <Toggle label="全域偶極場" checked={p.globalDipole} onChange={(v) => set('globalDipole', v)} testId="field-dipole" />
          <Toggle label="活動區雙極場" checked={p.activeRegions} onChange={(v) => set('activeRegions', v)} testId="field-bipoles" />
          <Slider label="偶極軸傾角" unit="°" value={p.dipoleTiltDeg} min={0} max={90} step={1} onChange={(v) => set('dipoleTiltDeg', v)} />
          <Slider label="活動區場強（相對全域偶極）" unit="×" value={p.regionStrength} min={5} max={200} step={5} onChange={(v) => set('regionStrength', v)} />
          <Slider label="Joy 係數 k" value={p.joyCoefficient} min={0} max={1} step={0.05} onChange={(v) => set('joyCoefficient', v)} format={(v) => v.toFixed(2)} />
          <Slider label="計算域外界" unit="R☉" value={p.outerRadiusRsun} min={1.5} max={6} step={0.1} onChange={(v) => set('outerRadiusRsun', v)} format={(v) => v.toFixed(1)} />
        </div>
        <p className="sl-legendrow" aria-label="圖例">
          <span className="sl-legend"><i style={{ background: '#ff6b2e' }} />足點朝外（＋）</span>
          <span className="sl-legend"><i style={{ background: '#409eff' }} />足點朝內（−）</span>
          <span className="sl-legend"><i style={{ background: '#9e9e9e' }} />極性未定義</span>
          <span className="sl-legend"><i style={{ background: '#7a4a30' }} />較暗：計算域截斷</span>
        </p>
        <Readouts>
          <Readout label="狀態" value={state === 'tracing' ? '計算中…' : state === 'error' ? '計算失敗' : visible ? '已更新' : '已隱藏'} />
          <Readout label="磁力線總數" value={summary ? String(summary.total) : '—'} />
          <Readout label="閉合（兩端在光球）" value={summary ? String(summary.closed) : '—'} />
          <Readout label="計算域截斷" value={summary ? String(summary.truncated) : '—'} note="抵達外界；不代表真實開放磁力線" />
          <Readout label="未完成／無效" value={summary ? String(summary.incomplete) : '—'} note={summary ? `其中 ${summary.degenerate} 條少於兩點未繪製、${summary.nullPolarity} 條極性未定義` : undefined} />
        </Readouts>
        <Notice>磁力線是<strong>磁場的幾何</strong>，與日冕電漿發光（太陽大氣圖層）是不同的物理量；兩者位置不必重合。場強為無因次示意值，不換算成 Tesla 或 Gauss。</Notice>
      </Card>

      <Card title="Hale 與 Joy 定律">
        <Readouts>
          <Readout label="目前週期" value={`第 ${field.cycle.cycleNumber} 週期`} />
          <Readout label="全域偶極極性" value={field.dipolePolarity > 0 ? '北極朝外' : '北極朝內'} note="奇偶週期反轉（教學簡化）" />
        </Readouts>
        {field.regions.length === 0 ? (
          <p className="sl-dim">沒有活動區資料（圖層關閉或場景未就緒）。</p>
        ) : (
          <table className="sl-table" tabIndex={0}>
            <caption>活動區極性（位置取自 3D 示意佈局；極性與傾角由科學模型計算）</caption>
            <thead><tr><th>區</th><th>緯度</th><th>經度</th><th>領先極性</th><th>跟隨極性</th><th>Joy 傾角</th></tr></thead>
            <tbody>
              {field.regions.map((r) => (
                <tr key={r.id}><th>{r.id + 1}</th><td className="sl-mono">{r.latitudeDeg.toFixed(1)}°</td><td className="sl-mono">{r.longitudeDeg.toFixed(1)}°</td><td>{POL(r.leading)}</td><td>{POL(r.following)}</td><td className="sl-mono">{r.tiltDeg.toFixed(1)}°</td></tr>
              ))}
            </tbody>
          </table>
        )}
        <Formula caption="Joy 定律（統計趨勢）：領先黑子較靠近赤道">傾角 ≈ k · |緯度|</Formula>
        <ModelCard level="approx" title="理想化勢場：全域偶極＋埋藏水平偶極（活動區）" sourceIds={['chenHale2025', 'haleLawSecondary', 'p1bCarryover']} limits={['不是觀測磁圖，也不是 PFSS 或全球 MHD 模擬；無電流、無扭轉。', '「計算域截斷」的線只是抵達數值外界，不等於真實開放磁通。', '固定步長 RK4：靠近磁零點或掠切光球時可能提前終止（列為未完成）。', 'Joy 係數查證狀態為待查證；活動區位置為示意佈局，3D 黑子位置與模型足點僅近似對應。', '全域偶極隨週期奇偶瞬間反轉是教學簡化；實際反轉發生在極大期附近且兩極不同步。']} />
      </Card>
      <ContrastCard />
    </div>
  );
}

const T_PHOT = radiation.SOLAR_EFFECTIVE_TEMPERATURE_K.value;

/** 黑子為什麼看起來是黑的：等效黑體的亮度對比（approx）。 */
function ContrastCard() {
  const [tUmbra, setTUmbra] = useState(4000);
  const bol = (tUmbra / T_PHOT) ** 4;
  const at = (nm: number): number => radiation.planckSpectralRadiance(nm * 1e-9, tUmbra) / radiation.planckSpectralRadiance(nm * 1e-9, T_PHOT);
  return (
    <Card title="黑子為什麼是「黑」的">
      <div id="exp-contrast">
        <Slider label="本影溫度（假設值）" unit="K" value={tUmbra} min={3000} max={5700} step={50} onChange={setTUmbra} testId="umbra-temp" />
        <Readouts>
          <Readout label="總輻射亮度比（T⁴）" value={(bol * 100).toFixed(0)} unit="%" note={`相對 ${T_PHOT} K 光球`} />
          <Readout label="藍光 450 nm 亮度比" value={(at(450) * 100).toFixed(0)} unit="%" />
          <Readout label="紅光 650 nm 亮度比" value={(at(650) * 100).toFixed(0)} unit="%" />
          <Readout label="紅外 1600 nm 亮度比" value={(at(1600) * 100).toFixed(0)} unit="%" />
          <Readout label="本影峰值波長" value={(radiation.wienPeakWavelengthM(tUmbra) * 1e9).toFixed(0)} unit="nm" />
        </Readouts>
        <Notice>黑子並不是不發光：本影仍有數千 K，單獨放在夜空會非常明亮。它看起來黑，是因為和周圍更熱的光球相比亮度低很多；波長越短對比越強，所以在紅外線中黑子明顯較「淡」。</Notice>
        <Formula caption="等效黑體；強磁場抑制對流熱輸送，使本影較冷">I_本影 / I_光球 = B_λ(T_本影) / B_λ(T_光球)　　總輻射比 = (T_本影 / T_光球)⁴</Formula>
        <ModelCard level="approx" title="黑子亮度對比（等效黑體）" sourceIds={['codata2018']} limits={['本影溫度由你設定；3000–4500 K 為教科書常見量級，本平台未收錄具來源的黑子溫度觀測資料。', '以黑體近似；實際本影光譜有大量分子吸收帶，對比會偏離此估計。', '未區分本影與半影，也未含臨邊昏暗與 Wilson 效應。', '3D 場景黑子的明暗為美術渲染，未套用此模型。']} />
      </div>
    </Card>
  );
}
