import { useEffect } from 'react';
import type { WorldApi } from './install';
import { SUN_BANDS, useSunObserve, type SunBand } from './sunObserveState';

/**
 * 太陽觀測面板（E–L 17:00 輪；延遲載入）：主世界裡切換白光／Hα／EUV 合成外觀、選活動區、展開內部剖面、從活動區啟動教學 CME。
 * 所有操作都作用在同一個世界的同一顆太陽上；面板本身不持有狀態（讀寫 sunObserveState 與世界 API）。
 */
const BANDS: readonly SunBand[] = ['white', 'halpha', 'euv'];
const fmtLat = (d: number): string => `${d >= 0 ? '北' : '南'}緯 ${Math.abs(d).toFixed(0)}°`;
const sci = (x: number, unit: string): string => {
  if (!Number.isFinite(x)) return '—';
  if (x >= 1e4 || x < 1e-2) {
    const e = Math.floor(Math.log10(x));
    return `${(x / 10 ** e).toFixed(2)}×10^${e} ${unit}`;
  }
  return `${x.toFixed(x >= 100 ? 0 : 2)} ${unit}`;
};

export default function SunPanel({ api, onClose }: { api: WorldApi; onClose: () => void }) {
  const band = useSunObserve((s) => s.band);
  const cut = useSunObserve((s) => s.cutaway);
  const regionId = useSunObserve((s) => s.regionId);
  const markers = useSunObserve((s) => s.markers);
  useEffect(() => {
    api.sun.setPanelOpen(true);
    return () => api.sun.setPanelOpen(false);
  }, [api]);
  const regions = api.sun.regions();
  const sel = regions.find((r) => r.id === regionId) ?? null;
  const probe = api.sun.probe();
  const ev = api.event.info();
  const stats = api.sun.stats();
  const info = SUN_BANDS[band];

  return (
    <section className="wh-panel" aria-label="太陽觀測" data-testid="sun-panel" data-band={band} data-cutaway={cut.on} data-region={regionId ?? ''} data-loaded={stats.loaded}>
      <div className="wh-row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>太陽觀測（合成外觀）</h2>
        <button type="button" onClick={onClose} aria-label="收合太陽觀測面板" data-testid="sun-panel-close">收合</button>
      </div>
      <div className="wh-row" role="group" aria-label="觀測模式" style={{ marginTop: 8 }}>
        {BANDS.map((b) => (
          <button key={b} type="button" aria-pressed={band === b} onClick={() => api.sun.setBand(b)} data-testid={`sun-band-${b}`}>{SUN_BANDS[b].label}</button>
        ))}
        <button type="button" onClick={() => api.sun.reset()} disabled={band === 'white' && !cut.on} data-testid="sun-reset">還原</button>
      </div>
      <p className="wh-note" data-testid="sun-band-note">
        <span className="wh-tag">目前：{info.label}</span><span className="wh-tag">{info.layer}</span>
        <br />看得到：{info.shows}。
      </p>
      <ul className="wh-explain" data-testid="sun-legend">{info.legend.map((l) => <li key={l}>{l}</li>)}</ul>
      <p className="wh-note">{info.note}{stats.minimal ? '（目前是軟體渲染的精簡畫面：外觀不會改變，讀值與活動區資料仍可用。）' : ''}</p>

      <h2>活動區（同一組黑子、譜斑與磁環）</h2>
      <div className="wh-row">
        <button type="button" aria-pressed={markers} onClick={() => useSunObserve.getState().setMarkers(!markers)} data-testid="sun-markers">標示活動區</button>
        {sel && <button type="button" onClick={() => api.sun.selectRegion(null)} data-testid="sun-region-clear">取消選取</button>}
      </div>
      <ul className="wh-list" data-testid="sun-regions" style={{ maxHeight: 150 }}>
        {regions.map((r) => (
          <li key={r.id}>
            <button type="button" aria-pressed={r.id === regionId} onClick={() => api.sun.selectRegion(r.id)} data-testid="sun-region" data-region={r.id} data-earth-angle={Number.isFinite(r.earthAngleDeg) ? r.earthAngleDeg.toFixed(1) : ''} data-hits={r.hitsEarth} data-visible={r.visibleFromEarth}>
              {r.id}・{fmtLat(r.latitudeDeg)}・{r.spotCount} 個黑子 <span className="wh-tag">{r.visibleFromEarth ? `離日面中央 ${r.earthAngleDeg.toFixed(0)}°` : '在背面'}</span>
            </button>
          </li>
        ))}
      </ul>
      {sel ? (
        <div data-testid="sun-region-detail" data-region={sel.id}>
          <p className="wh-note">
            <span className="wh-tag">已選取 {sel.id}</span>{fmtLat(sel.latitudeDeg)}、本體經度 {sel.longitudeDeg.toFixed(0)}°；{sel.summary}。
          </p>
          <div className="wh-row">
            <button type="button" onClick={() => api.sun.gotoRegion(sel.id)} data-testid="sun-region-goto">飛到 {sel.id} 上空</button>
            <button type="button" onClick={() => api.sun.launchFrom(sel.id)} data-testid="sun-region-launch">從 {sel.id} 啟動教學 CME（{sel.hitsEarth ? '會掃過地球' : '不會掃過地球'}）</button>
          </div>
        </div>
      ) : (
        <p className="wh-note">選一個活動區：黑子（白光）、譜斑與暗條（Hα）、磁環足點（EUV）都在同一個位置；可以從那裡啟動 CME，再用「回到來源活動區」回來。</p>
      )}
      {ev?.sourceRegionId && (
        <p className="wh-note" data-testid="sun-event-source" data-region={ev.sourceRegionId} data-hits={ev.hitsEarth}>
          <span className="wh-tag">進行中的事件 {ev.id}</span>來源 {ev.sourceRegionId}，噴發方向離日地連線 {ev.earthAngleDeg.toFixed(0)}°、半張角 {ev.params.halfWidthDeg}°：{ev.hitsEarth ? '會掃過地球' : '不會掃過地球（磁層維持平靜）'}。
          <button type="button" onClick={() => api.event.gotoSource()} data-testid="sun-event-return" style={{ marginLeft: 6 }}>回到來源 {ev.sourceRegionId}</button>
        </p>
      )}
      <p className="wh-note">限制：活動區是示意佈局，只隨太陽自轉、不會生成或衰亡；CME 沿噴發當下的徑向直線傳播（不偏轉）。真實事件的方向與是否命中要看日冕儀觀測與模式。</p>

      <h2>內部剖面（Model S 標準太陽模型）</h2>
      <div className="wh-row">
        <button type="button" aria-pressed={cut.on} onClick={() => api.sun.setCutaway({ on: !cut.on })} data-testid="sun-cutaway">{cut.on ? '關閉剖面' : '展開內部剖面'}</button>
        <button type="button" aria-pressed={cut.energy} disabled={!cut.on} onClick={() => api.sun.setCutaway({ energy: !cut.energy })} data-testid="sun-energy">能量傳遞動畫</button>
      </div>
      {cut.on && (
        <div data-testid="sun-cutaway-controls">
          <label className="wh-note" style={{ display: 'block' }}>
            切口角度 {cut.wedgeDeg}°
            <input type="range" min={40} max={180} step={10} value={cut.wedgeDeg} onChange={(e) => api.sun.setCutaway({ wedgeDeg: Number(e.target.value) })} aria-label="切口角度" data-testid="sun-wedge" />
          </label>
          <label className="wh-note" style={{ display: 'block' }}>
            探針位置 r ＝ {probe.rOverR.toFixed(2)} R☉（青色圓弧）
            <input type="range" min={0} max={1} step={0.01} value={cut.probeR} onChange={(e) => api.sun.setCutaway({ probeR: Number(e.target.value) })} aria-label="探針位置" data-testid="sun-probe" />
          </label>
          <p className="wh-note" data-testid="sun-probe-readout" data-zone={probe.zone} data-temperature={probe.temperatureK.toExponential(3)} data-density={probe.densityGCm3.toExponential(3)}>
            <span className="wh-tag">{probe.zoneLabel}</span>溫度 {sci(probe.temperatureK, 'K')}、密度 {sci(probe.densityGCm3, 'g/cm³')}、壓力 {sci(probe.pressureDynCm2, 'dyn/cm²')}。{probe.transport}。
          </p>
          <ul className="wh-explain">
            <li>中心亮白＝核心（r &lt; 0.25 R☉；教學分區，能量產生率沒有銳利邊界）</li>
            <li>橙色＝輻射層；閃動的小點是光子隨機行走的示意（實際上能量要數萬到十萬年才擴散出來）</li>
            <li>亮線＝對流層底（約 0.713 R☉）；外側紅橙色條紋是對流胞的上升與下沉（示意）</li>
          </ul>
          <p className="wh-note">讀值是模型輸出（Christensen-Dalsgaard et al. 1996 Model S 抽樣表內插），不是觀測；切面的顏色與動畫是示意。關閉剖面後相機、時鐘、觀測模式與選取的活動區都不變。</p>
        </div>
      )}
    </section>
  );
}
