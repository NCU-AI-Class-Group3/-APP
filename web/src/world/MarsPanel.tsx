import { useAppStore } from '../app/store';
import type { WorldApi } from './install';
import { CLEAR_TAU, currentDust, GROW_DAYS, isDustSeason, marsSeason, PEAK_TAU_LIMITS, RECORD_TAU, STORM_DAYS, sunlight, useMarsDust, windPush } from './marsDust';

/**
 * 火星沙塵暴實驗面板（I；延遲載入）。改強度、開始、暫停、倒轉、拖時間軸都作用在同一個世界時間上，
 * 畫面上的火星、讀值與時間軸永遠是同一刻。
 */
const PHASE = { clear: '平時的天空', growing: '沙塵擴張中', global: '覆蓋全球', decaying: '沙塵沉降中' } as const;
const watt = (x: number): string => (x >= 10 ? x.toFixed(0) : x >= 0.1 ? x.toFixed(1) : x > 0 ? '不到 0.1' : '0');

function Bar({ label, value, max, id }: { label: string; value: number; max: number; id: string }) {
  return (
    <div className="wm-bar" data-testid={id} data-value={value.toFixed(4)}>
      <span>{label}</span>
      <i aria-hidden="true"><b style={{ width: `${Math.min(100, (value / max) * 100).toFixed(1)}%` }} /></i>
      <span>{watt(value)} W/m²</span>
    </div>
  );
}

const CSS = `.wm-bar{display:grid;grid-template-columns:96px 1fr 92px;gap:8px;align-items:center;font-size:12px;margin-top:4px;font-variant-numeric:tabular-nums}
.wm-bar i{height:8px;border-radius:4px;background:#22304d;overflow:hidden}.wm-bar b{display:block;height:100%;background:#ffb703}`;

export default function MarsPanel({ api, onClose }: { api: WorldApi; onClose: () => void }) {
  const start = useMarsDust((s) => s.startJdTdb);
  const peak = useMarsDust((s) => s.peakTau);
  const paused = useAppStore((s) => s.paused);
  const rate = useAppStore((s) => s.timeRateDaysPerSecond);
  // 以 0.05 日為單位訂閱，時間流動時不必每幀重繪
  useAppStore((s) => Math.round(s.simTimeJdTdb * 20));
  const { simTimeJdTdb, dispatch } = useAppStore.getState();
  const d = currentDust(simTimeJdTdb);
  const { lsDeg, distanceAu } = marsSeason(api.provider, simTimeJdTdb);
  const clear = sunlight(distanceAu, CLEAR_TAU);
  const now = sunlight(distanceAu, d.tau);
  const wind = windPush(30);
  const play = (sign: 1 | -1): void => {
    dispatch({ type: 'setTimeRate', daysPerSecond: sign * 2 });
    dispatch({ type: 'setPaused', paused: false });
  };

  return (
    <section className="wh-panel" aria-label="火星沙塵暴實驗" data-testid="mars-panel" data-phase={d.phase} data-tau={d.tau.toFixed(3)} data-days={d.days.toFixed(2)}>
      <style>{CSS}</style>
      <div className="wh-row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>火星沙塵暴實驗</h2>
        <button type="button" onClick={onClose} aria-label="收合火星沙塵暴面板" data-testid="mars-close">收合</button>
      </div>
      <p className="wh-note">先預測：沙塵把天空遮住時，地面會變得全黑嗎？30 m/s 的強風吹得倒太空船嗎？</p>
      <label className="wh-note" style={{ display: 'block' }}>
        沙塵暴最強時的光學厚度 τ ＝ {peak.toFixed(1)}（平時約 {CLEAR_TAU}；2018 年機會號量到約 {RECORD_TAU}）
        <input type="range" min={PEAK_TAU_LIMITS.min} max={PEAK_TAU_LIMITS.max} step={0.5} value={peak} onChange={(e) => useMarsDust.getState().setPeak(Number(e.target.value))} aria-label="沙塵暴最強時的光學厚度" data-testid="mars-peak" />
      </label>
      <div className="wh-row" style={{ marginTop: 6 }}>
        {start === null ? (
          <button type="button" onClick={() => { useMarsDust.getState().start(simTimeJdTdb); play(1); }} data-testid="mars-start">開始沙塵暴</button>
        ) : (
          <>
            <button type="button" onClick={() => (paused || rate < 0 ? play(1) : dispatch({ type: 'setPaused', paused: true }))} data-testid="mars-play">{paused || rate < 0 ? '▶ 播放' : '⏸ 暫停'}</button>
            <button type="button" aria-pressed={!paused && rate < 0} onClick={() => play(-1)} data-testid="mars-reverse">⏪ 倒轉</button>
            <button type="button" onClick={() => useMarsDust.getState().stop()} data-testid="mars-stop">結束，恢復晴朗</button>
          </>
        )}
      </div>
      {start !== null && (
        <label className="wh-note" style={{ display: 'block' }}>
          開始後第 {d.days.toFixed(1)} 日（{PHASE[d.phase]}；第 {GROW_DAYS} 日達到最強）
          <input type="range" min={0} max={STORM_DAYS} step={1} value={Math.max(0, Math.min(STORM_DAYS, d.days))} onChange={(e) => { dispatch({ type: 'setPaused', paused: true }); dispatch({ type: 'setTime', jdTdb: start + Number(e.target.value) }); }} aria-label="沙塵暴時間軸" data-testid="mars-seek" />
        </label>
      )}

      <h2>現在的地面日照（太陽在天頂）</h2>
      <p className="wh-note" data-testid="mars-readout"><span className="wh-tag">{PHASE[d.phase]}</span>τ ＝ {d.tau.toFixed(1)}，看得到的直射陽光是大氣頂的 {((now.directWM2 / now.topWM2) * 100).toPrecision(2)}%。</p>
      <Bar id="mars-direct" label="直射光" value={now.directWM2} max={clear.topWM2} />
      <Bar id="mars-total" label="直射＋漫射≤" value={now.totalMaxWM2} max={clear.topWM2} />
      <Bar id="mars-clear" label="平時直射光" value={clear.directWM2} max={clear.topWM2} />
      <ul className="wh-explain">
        <li><b>不會全黑。</b>直射光隨 τ 指數減少，太陽的圓盤會消失；但沙塵主要是把光散射開來，地面仍有昏暗的漫射光。靠太陽能的探測車會嚴重缺電。</li>
        <li><b>吹不倒太空船。</b>火星空氣密度約是地球的 1／60：30 m/s 的風動壓只有 {wind.pressurePa.toFixed(0)} Pa，推力約等於地球上 {wind.earthEquivalentMS.toFixed(1)} m/s 的微風。</li>
        <li>沙塵吸收陽光、加熱高空大氣；地表白天變冷、夜晚變暖，溫差縮小（定性說明，本模組不計算溫度）。</li>
      </ul>
      <p className="wh-note" data-testid="mars-season" data-ls={lsDeg.toFixed(1)}>
        此刻火星季節角 Ls ＝ {lsDeg.toFixed(0)}°、日距 {distanceAu.toFixed(3)} AU（星曆）：{isDustSeason(lsDeg) ? '正值沙塵季，全球沙塵暴多半發生在這段期間。' : '不在沙塵季（Ls 180–330°）；這裡仍可啟動，屬於假想情境。'}
      </p>
      <p className="wh-note">教學模型，不是預報：τ 的漲落（{GROW_DAYS} 日擴張、45 日 e 折沉降）與起點是示意；「直射＋漫射」用只散射、不吸收的二流近似，是上限。資料：NASA Mars／Earth Fact Sheet、NASA/JPL 機會號 2018 年量測。{api.visuals.minimal ? '（目前是軟體渲染的精簡畫面：火星外觀不會改變，讀值仍可用。）' : ''}</p>
    </section>
  );
}
