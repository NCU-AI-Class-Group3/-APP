import { useEffect, useMemo, useState } from 'react';
import { dbm, dst, parker, swEvents, swScales } from '../../science';
import { Card, Formula, LineChart, ModelCard, Notice, Readout, Readouts, Slider, StatusBadge, fmt, range } from '../ui';

const NONE = '無資料';

/** 太空天氣（EXP-M6-indices、EXP-M8-impact）：事件鏈、NOAA 等級、DBM、歷史事件摘要。 */
export function SpaceWeatherPage() {
  return (
    <div className="sl-page">
      <LiveStatus />
      <ChainLab />
      <DbmLab />
      <DstLab />
      <EventsLab />
    </div>
  );
}

function LiveStatus() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = (): void => setOnline(true);
    const off = (): void => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return (
    <Card title="即時資料狀態">
      <Readouts>
        <Readout label="網路" value={online ? '線上' : '離線'} />
        <Readout label="即時 Kp／Dst／AE" value={NONE} note="未連接即時資料來源" />
        <Readout label="即時太陽風（n、v、Bz）" value={NONE} note="未連接即時資料來源" />
        <Readout label="GOES X 射線／質子通量" value={NONE} note="未連接即時資料來源" />
      </Readouts>
      <Notice>本版本<strong>沒有</strong>連接任何即時太空天氣資料服務（未經授權不向外部服務傳送請求）。所有數值欄位在沒有資料時顯示「{NONE}」，不以模型或預設值填補。下方實驗全部離線可用。</Notice>
    </Card>
  );
}

function ChainLab() {
  const [logFlux, setLogFlux] = useState(-4);
  const [logPfu, setLogPfu] = useState(1);
  const [kp, setKp] = useState(5);
  const flux = 10 ** logFlux;
  const r = swScales.rScaleFromXrayFlux(flux) ?? 0;
  const s = swScales.sScaleFromProtonFlux(10 ** logPfu) ?? 0;
  const g = swScales.gScaleFromKp(kp) ?? 0;
  const level = { G: g, S: s, R: r };
  return (
    <Card title="事件鏈與工程影響">
      <ol id="exp-impact" className="sl-chain">
        <li><b>閃焰</b><span>電磁輻射約 8 分鐘抵達 → 日照面電離層 D 層增強 → HF 無線電中斷（R）</span></li>
        <li><b>太陽高能粒子</b><span>數十分鐘至數小時抵達 → 極區吸收、衛星單粒子效應（S）</span></li>
        <li><b>CME</b><span>約 1–4 天抵達 → 若行星際磁場南向（Bz &lt; 0）且持續 → 地磁暴（G）</span></li>
      </ol>
      <div className="sl-controls">
        <Slider label="X 射線峰值通量" value={logFlux} min={-7} max={-2.5} step={0.05} onChange={setLogFlux} format={(v) => `${swScales.fluxToFlareClass(10 ** v)}（${fmt(10 ** v, 2)} W/m²）`} testId="sw-flux" />
        <Slider label="≥10 MeV 質子通量" value={logPfu} min={-1} max={5.5} step={0.1} onChange={setLogPfu} format={(v) => `${fmt(10 ** v, 2)} pfu`} />
        <Slider label="Kp 指數（觀測輸入）" value={kp} min={0} max={9} step={1} onChange={setKp} testId="sw-kp" />
      </div>
      <Readouts>
        <Readout label="無線電中斷" value={r === 0 ? '未達 R1' : `R${r}`} />
        <Readout label="太陽輻射風暴" value={s === 0 ? '未達 S1' : `S${s}`} />
        <Readout label="地磁暴" value={g === 0 ? '未達 G1' : `G${g}`} note="只由 Kp 決定" />
      </Readouts>
      <table className="sl-table" tabIndex={0}>
        <caption>各領域的定性影響（依目前三個等級；NOAA 等級說明的摘述）</caption>
        <thead><tr><th>領域</th><th>驅動</th><th>目前等級</th><th>可能影響</th></tr></thead>
        <tbody>
          {swScales.IMPACTS.map((i) => {
            const lv = level[i.driver];
            return (
              <tr key={i.domain}>
                <th>{i.label}</th>
                <td>{i.driver}</td>
                <td className="sl-mono">{lv === 0 ? '—' : `${i.driver}${lv}`}</td>
                <td>{lv === 0 ? '未達警戒門檻' : i.byLevel[lv - 1]}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Notice kind="warn">三個滑桿互相獨立：本平台<strong>不</strong>由閃焰等級或 CME 速度推定 Kp／G 等級。磁暴強度主要取決於抵達地球時的 IMF Bz 方向與持續時間，無法由太陽端的量直接決定。</Notice>
      <ModelCard level="approx" title="NOAA 太空天氣等級" sourceIds={['noaaScales']} limits={['等級門檻為 NOAA 公開定義（二手核對）；影響敘述為定性摘述，實際影響依系統設計與地理位置而異。', '滑桿為教學輸入，不是即時或歷史觀測值。']} />
    </Card>
  );
}

function DbmLab() {
  const [v0, setV0] = useState(1200);
  const [w, setW] = useState(450);
  const [g, setG] = useState(0.5);
  const input = { r0Rsun: 20, v0KmS: v0, windKmS: w, gammaPerKm: g * 1e-7 };
  const arr = dbm.dbmArrival(input);
  const hours = arr.transitS / 3600;
  const pts = range(121, (i) => {
    const t = (i / 120) * arr.transitS * 1.15;
    return [t / 3600, dbm.dbmSpeedKmS(input, t)] as const;
  });
  const dist = range(121, (i) => {
    const t = (i / 120) * arr.transitS * 1.15;
    return [t / 3600, dbm.dbmDistanceKm(input, t) / dbm.DBM_UNITS.AU_KM] as const;
  });
  return (
    <Card title="CME 傳播：Drag-Based Model">
      <div className="sl-controls">
        <Slider label="20 R☉ 處初速 v₀" unit="km/s" value={v0} min={300} max={3000} step={10} onChange={setV0} testId="dbm-v0" />
        <Slider label="背景太陽風速 w" unit="km/s" value={w} min={300} max={800} step={10} onChange={setW} />
        <Slider label="阻力參數 γ" unit="×10⁻⁷ km⁻¹" value={g} min={0.1} max={2} step={0.05} onChange={setG} format={(v) => v.toFixed(2)} />
      </div>
      <div className="sl-split">
        <LineChart title="CME 速度" xLabel="出發後時間（小時）" yLabel="速度（km/s）" series={[{ label: 'v(t)', color: '#ff6b6b', points: pts }]} markers={[{ y: w, label: '背景風速 w', color: '#9aa8c4' }, { x: hours, label: '抵達 1 AU' }]} height={220} />
        <LineChart title="日心距離" xLabel="出發後時間（小時）" yLabel="距離（AU）" series={[{ label: 'r(t)', color: '#4cc9f0', points: dist }]} markers={[{ y: 1, label: '1 AU', color: '#4ade80' }, { x: hours, label: '抵達' }]} height={220} />
      </div>
      <Readouts>
        <Readout label="傳播時間（20 R☉ → 1 AU）" value={hours.toFixed(1)} unit="小時" note={`${(hours / 24).toFixed(2)} 天`} />
        <Readout label="抵達速度" value={arr.arrivalSpeedKmS.toFixed(0)} unit="km/s" />
        <Readout label="地磁暴等級" value="無法由本模型得出" note="需要抵達時的 IMF Bz 觀測" />
      </Readouts>
      <Formula caption="Vršnak et al. (2013)；s = sign(v₀ − w)">dv/dt = −γ (v − w)|v − w|　　v(t) = w + (v₀ − w)/(1 + sγ(v₀ − w)t)</Formula>
      <ModelCard level="approx" title="Drag-Based Model" sourceIds={['vrsnak2013']} limits={['一維、γ 與 w 為常數；不含 CME 膨脹、偏轉與多 CME 交互作用。', '實務上到達時間誤差常達 ±10 小時量級；這是教學模型，不是研究級即時預報。', '不含磁場：不能用來推定 Kp、Dst 或 G 等級。']} />
    </Card>
  );
}

function EventsLab() {
  const events = swEvents.SPACE_WEATHER_EVENTS;
  const [id, setId] = useState(events[events.length - 1]!.id);
  const e = swEvents.eventById(id) ?? events[0]!;
  const g = swScales.gScaleFromKp(e.kpMax);
  const flux = e.flareClass ? swScales.flareClassToFlux(e.flareClass) : null;
  const r = swScales.rScaleFromXrayFlux(flux);
  const cls = swScales.dstStormClass(e.dstMinNt);
  const CLS = { quiet: '平靜', weak: '弱', moderate: '中等', intense: '強烈', super: '超級磁暴' } as const;
  return (
    <Card title="歷史事件摘要與指數判讀">
      <div id="exp-indices" className="sl-controls">
        <label className="sl-select">
          事件
          <select value={id} onChange={(ev) => setId(ev.target.value)} data-testid="sw-event">
            {events.map((x) => <option key={x.id} value={x.id}>{x.stormDate}　{x.name}</option>)}
          </select>
        </label>
        <StatusBadge status={e.status} />
      </div>
      <Readouts>
        <Readout label="主要磁暴日期（UTC）" value={e.stormDate} />
        <Readout label="相關最大閃焰" value={e.flareClass ?? NONE} note={e.flareDate ?? undefined} />
        <Readout label="R 等級（由閃焰等級）" value={r === null ? NONE : r === 0 ? '未達 R1' : `R${r}`} />
        <Readout label="Kp 極大" value={e.kpMax === null ? NONE : String(e.kpMax)} />
        <Readout label="G 等級（由 Kp）" value={g === null ? NONE : g === 0 ? '未達 G1' : `G${g}`} />
        <Readout label="Dst 極小" value={e.dstMinNt === null ? NONE : String(e.dstMinNt)} unit={e.dstMinNt === null ? undefined : 'nT'} />
        <Readout label="Dst 分級" value={cls === null ? NONE : CLS[cls]} />
        <Readout label="AE 指數" value={NONE} />
        <Readout label="CME 傳播時間" value={e.transitHours === null ? NONE : `約 ${e.transitHours}`} unit={e.transitHours === null ? undefined : '小時'} />
      </Readouts>
      <ul className="sl-list">{e.impacts.map((i) => <li key={i}>{i}</li>)}</ul>
      <p className="sl-dim">{e.note}</p>
      <Notice kind="warn">這是<strong>事件摘要</strong>，不是觀測資料重播：未收錄逐時 Kp／Dst／AE 序列，數值為廣泛引用的摘要值，本輪未逐筆對照原始資料中心（全部標示「二手來源」）。缺少的欄位顯示「{NONE}」。</Notice>
      <ModelCard level="observed" title="歷史事件摘要值" sourceIds={['historicalEventsSecondary', 'noaaScales']} limits={['層級標為「觀測資料」是指數值的性質；查證狀態為二手來源，尚未對照一手資料。', 'Dst 臨時值與最終值可能不同；1859 年事件早於現代指數，不列數值。', '正式需求的「歷史事件重播」需要逐時觀測序列與授權確認，尚未完成。']} />
    </Card>
  );
}

const DST_CLASS: Record<swScales.DstStormClass, string> = { quiet: '平靜', weak: '弱磁暴', moderate: '中度磁暴', intense: '強烈磁暴', super: '超級磁暴' };

/** 南向 IMF → 環電流 → Dst：經驗注入—衰減模型（approx）。輸入為使用者假設，非觀測。 */
function DstLab() {
  const [speed, setSpeed] = useState(600);
  const [bz, setBz] = useState(-15);
  const [hours, setHours] = useState(8);
  const [density, setDensity] = useState(10);
  const series = useMemo(() => dst.integrateDst(dst.southwardIntervalDriver({ quietSpeedKmS: 400, stormSpeedKmS: speed, bzNt: bz, densityCm3: density, startH: 6, durationH: hours }), 96), [speed, bz, hours, density]);
  const vbs = dst.vbsMvPerM(speed, bz);
  const cls = swScales.dstStormClass(series.minDstNt);
  const pts = useMemo(() => series.timeH.map((t, i) => [t, series.dstNt[i]!] as const), [series]);
  const star = useMemo(() => series.timeH.map((t, i) => [t, series.dstStarNt[i]!] as const), [series]);
  return (
    <Card title="南向磁場與磁暴：Dst 反應模型">
      <div id="exp-dst" className="sl-controls">
        <Slider label="擾動期間太陽風速率" unit="km/s" value={speed} min={300} max={2000} step={10} onChange={setSpeed} testId="dst-speed" />
        <Slider label="IMF B_z（負為南向）" unit="nT" value={bz} min={-50} max={20} step={1} onChange={setBz} testId="dst-bz" />
        <Slider label="持續時間" unit="h" value={hours} min={1} max={36} step={1} onChange={setHours} testId="dst-hours" />
        <Slider label="質子數密度" unit="cm⁻³" value={density} min={1} max={50} step={1} onChange={setDensity} />
      </div>
      <LineChart title="Dst 對假設太陽風的反應（擾動自第 6 小時開始）" xLabel="時間（h）" yLabel="nT" series={[{ label: 'Dst（含動壓修正）', color: '#ff7a45', points: pts }, { label: 'Dst*（環電流）', color: '#4cc9f0', points: star }]} markers={[{ x: series.minDstTimeH, y: series.minDstNt, label: '極小' }]} height={240} />
      <Readouts>
        <Readout label="VBs = v · B_s" value={vbs.toFixed(2)} unit="mV/m" note={vbs > dst.DST_INJECTION_THRESHOLD_MV_PER_M ? '超過注入門檻 0.49' : '低於注入門檻：無注入'} />
        <Readout label="注入率 Q" value={dst.injectionNtPerH(vbs).toFixed(1)} unit="nT/h" />
        <Readout label="衰減時間 τ" value={dst.decayTimeH(vbs).toFixed(1)} unit="h" note={`平靜時 ${dst.decayTimeH(0).toFixed(1)} h`} />
        <Readout label="動壓" value={parker.dynamicPressureNPa(density, speed).toFixed(1)} unit="nPa" />
        <Readout label="模型 Dst 極小" value={series.minDstNt.toFixed(0)} unit="nT" note={`第 ${series.minDstTimeH.toFixed(1)} 小時`} />
        <Readout label="分級（依 Dst 極小）" value={cls ? DST_CLASS[cls] : NONE} />
      </Readouts>
      <Notice kind="info">把 B_z 調成正值（北向）：無論速度多快，環電流都不會增強，Dst 只因動壓上升而略為變正。<strong>磁暴強度取決於南向磁場、速度與持續時間的組合，不能只由 CME 速度推定。</strong></Notice>
      <Formula caption="VBs 單位 mV/m、P 單位 nPa、時間單位小時">dDst*/dt = Q − Dst*/τ　　Q = −4.4 (VBs − 0.49)　　τ = 2.40 e^(9.74/(4.69+VBs))　　Dst = Dst* + 7.26√P − 11</Formula>
      <ModelCard level="approx" title="環電流注入—衰減經驗模型" sourceIds={['obrienMcPherron2000']} limits={['輸入的太陽風是你設定的假設值，不是觀測；輸出是模型反應，不是預報，也不是任何實際事件的重現。', '由逐時資料統計擬合的平均反應；不含次暴、尾電流與磁層預處理，極端事件誤差大。', '南向分量以固定值的方波表示；實際磁雲的 B_z 會旋轉、鞘區會劇烈起伏。', '係數經引用文獻核對，未取得 2000 年原文（來源狀態：二手）。']} />
    </Card>
  );
}
