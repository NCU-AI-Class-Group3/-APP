import { Suspense, lazy, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useAppStore } from '../app/store';
import { searchBodies } from '../ui/search';
import { FLIGHT_CSS, FlightPad } from './FlightPad';
import { EVENT_DURATION_S } from '../spacelab/sim/eventSim';
import type { WorldApi } from './install';
import { NAV_CSS, NavStatus } from './NavStatus';
import { useNavigation } from './navigation';
import { LessonChip } from './LessonChip';
import { useMarsDust } from './marsDust';
import { explainScene, sceneFacts } from './sceneExplain';
import { TOURS } from './tours';
import type { DisplayMode } from './visuals/worldVisuals';
import { findWorldBody } from './worldCatalog';
import { sunObserveActive, useSunObserve } from './sunObserveState';

const SunPanel = lazy(() => import('./SunPanel'));
const MarsPanel = lazy(() => import('./MarsPanel'));

/**
 * 探索介面（Batch E3/E4/L）：四種顯示模式、天體搜尋、觀察位置收藏、時間控制、族群密度、電影運鏡。
 * 沉浸／電影模式下收合成一顆小按鈕，並隱藏既有的面板（世界狀態與相機位置不變）。
 */
const MODES: ReadonlyArray<{ id: DisplayMode; label: string; hint: string }> = [
  { id: 'immersive', label: '沉浸', hint: '隱藏面板、標籤、軌道與選取環' },
  { id: 'cinematic', label: '電影', hint: '自動運鏡；任何操作都會交還控制' },
  { id: 'science', label: '科學', hint: '顯示軌道、標籤與資料來源' },
  { id: 'teaching', label: '教學', hint: '顯示目前天體的觀察重點' },
];

const KIND_LABEL: Readonly<Record<string, string>> = { star: '恆星', planet: '行星', 'dwarf-planet': '矮行星', moon: '衛星', asteroid: '小行星', comet: '彗星', spacecraft: '探測器' };

const CSS = `
#world-hud-host{position:fixed;left:12px;bottom:76px;z-index:7;font:13px system-ui,"Microsoft JhengHei",sans-serif;color:#e8eef8;pointer-events:none}
#world-hud-host>*{pointer-events:auto}
.wh-toggle{min-height:40px;padding:8px 14px;border-radius:99px;border:1px solid #4cc9f0;background:#0b101b;color:#e8eef8;font:inherit;font-weight:600;cursor:pointer}
.wh-panel{width:min(340px,calc(100vw - 24px));max-height:min(70vh,640px);overflow:auto;background:rgba(11,16,27,.96);border:1px solid #2a3550;border-radius:12px;padding:12px;margin-bottom:8px}
.wh-panel h2{font-size:13px;letter-spacing:.06em;color:#aebbd0;margin:12px 0 6px}
.wh-panel h2:first-child{margin-top:0}
.wh-row{display:flex;flex-wrap:wrap;gap:6px}
.wh-panel button{min-height:36px;padding:6px 10px;border-radius:8px;border:1px solid #2a3550;background:#141c2e;color:#e8eef8;font:inherit;cursor:pointer}
.wh-panel button[aria-pressed="true"]{background:#4cc9f0;color:#04121a;border-color:#4cc9f0}
.wh-panel button:focus-visible,.wh-toggle:focus-visible,.wh-panel input:focus-visible{outline:2px solid #ffb703;outline-offset:2px}
.wh-panel input{width:100%;min-height:36px;box-sizing:border-box;padding:6px 10px;border-radius:8px;border:1px solid #2a3550;background:#0b101b;color:#e8eef8;font:inherit}
.wh-list{list-style:none;margin:6px 0 0;padding:0;max-height:180px;overflow:auto}
.wh-list li{display:flex;gap:6px;margin-bottom:4px}
.wh-list li button{flex:1;text-align:left}
.wh-explain{margin:6px 0 0;padding-left:18px;color:#d5deee;font-size:12px;line-height:1.55}
.wh-note{color:#aebbd0;font-size:12px;line-height:1.5;margin:6px 0 0}
.wh-tag{display:inline-block;padding:1px 6px;border-radius:4px;background:#22304d;color:#dfe8f6;font-size:11px;margin-right:4px}
.wh-caption{position:fixed;left:50%;bottom:92px;transform:translateX(-50%);width:min(760px,calc(100vw - 32px));background:rgba(5,8,14,.82);border:1px solid #2a3550;border-radius:10px;padding:10px 14px;color:#f2f5fa;font-size:15px;line-height:1.6;text-align:center}
.wh-caption small{display:block;color:#aebbd0;margin-top:4px}
.wh-bar{height:3px;background:#22304d;border-radius:2px;margin-top:8px;overflow:hidden}
.wh-bar i{display:block;height:100%;background:#4cc9f0}
body[data-world-mode="immersive"] .ui-root,body[data-world-mode="cinematic"] .ui-root,body[data-world-mode="immersive"] .sl-launcher,body[data-world-mode="cinematic"] .sl-launcher{display:none}
@media (max-width:640px){#world-hud-host{bottom:120px}}
`;

function useApi(api: WorldApi): number {
  const [n, setN] = useState(0);
  useEffect(() => api.subscribe(() => setN((x) => x + 1)), [api]);
  return n;
}

export function WorldHud({ api }: { api: WorldApi }) {
  useApi(api);
  const [open, setOpen] = useState(false);
  const [sunOpen, setSunOpen] = useState(false);
  const [marsOpen, setMarsOpen] = useState(false);
  const dustOn = useMarsDust((s) => s.startJdTdb !== null);
  const sunActive = useSunObserve((s) => sunObserveActive(s));
  const [query, setQuery] = useState('');
  const [, force] = useState(0);
  const [explained, setExplained] = useState<{ id: string; lines: string[] } | null>(null);
  const focusId = useAppStore((s) => s.focusId);
  const scaleMode = useAppStore((s) => s.scaleMode);
  const paused = useAppStore((s) => s.paused);
  const rate = useAppStore((s) => s.timeRateDaysPerSecond);
  const dispatch = useAppStore((s) => s.dispatch);
  const canBack = useNavigation((s) => s.history.length > 0);
  const mode = api.mode();
  // 相機模式（F 鍵或其他面板切換）：每 300 ms 檢查一次，變了才重繪
  useSyncExternalStore(
    (cb) => {
      const t = window.setInterval(cb, 300);
      return () => window.clearInterval(t);
    },
    () => api.cameraMode(),
  );
  const tour = api.tourState();
  // 運鏡進度：播放時每 0.5 秒更新一次（不訂閱每幀）
  const tick = useSyncExternalStore(
    (cb) => {
      const t = window.setInterval(cb, 500);
      return () => window.clearInterval(t);
    },
    () => (api.tourState() ? Math.round(api.tourState()!.progress * 200) : -1),
  );
  void tick;

  const bodies = api.provider.listBodies();
  const results = useMemo(() => searchBodies(bodies, query).slice(0, 12), [query, bodies]);

  const focus = bodies.find((b) => b.id === focusId);
  const wb = focus ? findWorldBody(focus.id) : undefined;
  const desc = focus ? api.visuals.describe(focus.id) : null;
  const s = api.visuals.settings;
  const set = (fn: () => void) => {
    fn();
    force((x) => x + 1);
  };
  const clean = mode === 'immersive' || mode === 'cinematic';
  const free = api.cameraMode() === 'free';
  const ev = api.event.info();
  // 太陽觀測入口：正在觀察太陽、有非預設的觀測狀態、或事件有來源活動區時出現；與探索面板互斥展開
  const sunEntry = !clean && (focusId === 'sun' || sunActive || Boolean(ev?.sourceRegionId));

  const marsEntry = !clean && focusId === 'mars';

  return (
    <>
      <style>{CSS}{FLIGHT_CSS}{NAV_CSS}</style>
      {tour && (
        <div className="wh-caption" role="status" aria-live="polite" data-testid="world-caption">
          {tour.caption}
          <small>{tour.title}・按 Esc 或拖曳畫面即可中止</small>
          <div className="wh-bar" aria-hidden="true"><i style={{ width: `${Math.round(tour.progress * 100)}%` }} /></div>
        </div>
      )}
      {!tour && !clean && <NavStatus api={api} />}
      {free && <FlightPad api={api} />}
      {sunOpen && sunEntry && (
        <Suspense fallback={<section className="wh-panel" role="status">載入太陽觀測…</section>}>
          <SunPanel api={api} onClose={() => setSunOpen(false)} />
        </Suspense>
      )}
      {marsOpen && marsEntry && (
        <Suspense fallback={<section className="wh-panel" role="status">載入火星實驗…</section>}>
          <MarsPanel api={api} onClose={() => setMarsOpen(false)} />
        </Suspense>
      )}
      {open && (
        <section className="wh-panel" aria-label="世界探索" data-testid="world-panel">
          <h2>顯示模式</h2>
          <div className="wh-row" role="group" aria-label="顯示模式">
            {MODES.map((m) => (
              <button key={m.id} type="button" aria-pressed={mode === m.id} title={m.hint} data-testid={`world-mode-${m.id}`} onClick={() => { api.setMode(m.id); if (m.id === 'immersive') setOpen(false); }}>{m.label}</button>
            ))}
          </div>
          <p className="wh-note">{MODES.find((m) => m.id === mode)?.hint}</p>

          <h2>前往天體</h2>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜尋：木衛二、Titan、哈雷、Ceres…" aria-label="搜尋天體" data-testid="world-search" />
          {results.length > 0 && (
            <ul className="wh-list" data-testid="world-results">
              {results.map((b) => (
                <li key={b.id}><button type="button" onClick={() => { api.flyTo(b.id); setQuery(''); }}>{b.name.zhTW} <span className="wh-tag">{KIND_LABEL[b.kind] ?? b.kind}</span></button></li>
              ))}
            </ul>
          )}
          <div className="wh-row" style={{ marginTop: 6 }}>
            <button type="button" aria-pressed={scaleMode === 'real'} onClick={() => dispatch({ type: 'setScale', mode: scaleMode === 'real' ? 'display' : 'real' })} data-testid="world-scale">{scaleMode === 'real' ? '真實尺度' : '展示尺度'}</button>
            <button type="button" onClick={() => dispatch({ type: 'setPaused', paused: !paused })}>{paused ? '▶ 播放' : '⏸ 暫停'}</button>
            <button type="button" onClick={() => dispatch({ type: 'setTimeRate', daysPerSecond: -Math.abs(rate) })} aria-pressed={rate < 0}>⏪ 倒轉</button>
            <button type="button" onClick={() => dispatch({ type: 'setTimeRate', daysPerSecond: Math.abs(rate) * 4 * Math.sign(rate || 1) })}>×4</button>
            <button type="button" onClick={() => dispatch({ type: 'setTimeRate', daysPerSecond: 1 / 86400 })}>即時</button>
            <button type="button" aria-pressed={free} data-testid="world-free-flight" onClick={() => api.setCameraMode(free ? 'orbit' : 'free')}>{free ? '退出自由飛行' : '✈ 自由飛行'}</button>
          </div>

          <div className="wh-row" style={{ marginTop: 6 }}>
            <button type="button" disabled={!canBack} onClick={() => api.goBack()} data-testid="world-back" title="回到出發前的同一個觀察角度與距離">↩ 返回上一個位置</button>
          </div>

          <h2>日地事件（教學情境）</h2>
          {ev ? (
            <div data-testid="world-event" data-event-id={ev.id} data-stage={ev.stageId} data-ts={ev.tS.toFixed(2)} data-following={ev.following}>
              <p className="wh-note" data-testid="world-event-readout">
                <span className="wh-tag">{ev.stageLabel}</span>
                {ev.frontRsun === null ? 'CME 尚未噴發。' : `CME 前緣距太陽 ${ev.frontRsun.toFixed(1)} R☉（${(ev.frontAu ?? 0).toFixed(3)} AU）${ev.frontIsModel ? '' : '〔20 R☉ 以內為示意〕'}`}
                {ev.speedKmS !== null && `，速度 ${Math.round(ev.speedKmS)} km/s`}
                {!ev.hitsEarth ? '；這次噴發不會掃過地球，沒有抵達時刻。' : ev.etaHours > 0 ? `；依 DBM 約 ${ev.etaHours.toFixed(1)} 小時後抵達地球。` : `；已抵達地球 ${(-ev.etaHours).toFixed(1)} 小時。`}
                <br />
                事件開始後 {ev.hours.toFixed(1)} 小時・假設：初速 {ev.params.v0KmS} km/s、Bz {ev.params.bzNt > 0 ? '+' : ''}{ev.params.bzNt} nT、密度 {ev.params.densityCm3} cm⁻³・{ev.sourceRegionId ? `來源 ${ev.sourceRegionId}（離日地連線 ${ev.earthAngleDeg.toFixed(0)}°，${ev.hitsEarth ? '會' : '不會'}掃過地球）` : '固定朝向地球（未指定來源活動區）'}・{scaleMode === 'real' ? '真實比例' : '展示比例（距離已壓縮，殼層位置依日地距離比例示意）'}
              </p>
              <label className="wh-note" style={{ display: 'block' }}>
                事件時間軸（拖曳會暫停）
                <input type="range" min={0} max={EVENT_DURATION_S} step={0.5} value={ev.tS} onChange={(e) => api.event.seek(Number(e.target.value))} aria-label="事件時間軸" aria-valuetext={`${ev.stageLabel}，事件開始後 ${ev.hours.toFixed(1)} 小時`} data-testid="world-event-seek" />
              </label>
              <div className="wh-row" style={{ marginTop: 6 }}>
                <button type="button" onClick={() => { if (paused || rate <= 0) { dispatch({ type: 'setTimeRate', daysPerSecond: 1 / 24 }); dispatch({ type: 'setPaused', paused: false }); } else dispatch({ type: 'setPaused', paused: true }); }} data-testid="world-event-play">{paused || rate <= 0 ? '▶ 播放事件' : '⏸ 暫停事件'}</button>
                <button type="button" aria-pressed={!paused && rate < 0} onClick={() => { dispatch({ type: 'setTimeRate', daysPerSecond: -1 / 24 }); dispatch({ type: 'setPaused', paused: false }); }} data-testid="world-event-reverse">⏪ 倒轉事件</button>
                <button type="button" aria-pressed={ev.following} onClick={() => api.event.follow(!ev.following)} data-testid="world-event-follow">{ev.following ? '停止跟隨' : '跟隨 CME 前緣'}</button>
                <button type="button" onClick={() => api.event.seek(26)} data-testid="world-event-before">移到抵達前並暫停</button>
                <button type="button" onClick={() => api.event.gotoSource()} data-testid="world-event-source">回到來源活動區</button>
                <button type="button" onClick={() => api.event.gotoPole()} data-testid="world-event-pole">飛到地球極區上空</button>
                <button type="button" onClick={() => dispatch({ type: 'setTimeRate', daysPerSecond: 1 / 24 })} data-testid="world-event-rate">1 秒＝1 小時</button>
                <button type="button" onClick={() => api.event.clear()} data-testid="world-event-clear">結束事件</button>
              </div>
              <p className="wh-note" data-testid="world-event-magneto" data-standoff={ev.standoffRe.toFixed(2)} data-activity={ev.activity.toFixed(2)}>
                地球磁層：磁層頂日下點 {ev.standoffRe.toFixed(2)} R_E、極光活動度 {ev.activity.toFixed(2)}（0–1）。飛近地球可看到磁層頂、磁力線與南北極光橢圓；沿磁力線飛向極區就是帶電粒子進入高層大氣的路徑。
              </p>
              <p className="wh-note">不是預報：DBM 一維阻力模型＋使用者假設的密度與 Bz；磁層頂形狀為 Shue (1998)、磁力線為偶極近似、極光橢圓為示意。粒子尺度的響應可到 SpaceLab「太空天氣」頁觀察，事件會從同一刻接續。</p>
            </div>
          ) : (
            <div className="wh-row">
              <button type="button" onClick={() => api.event.start()} data-testid="world-event-start">從太陽啟動朝向地球的教學 CME</button>
              <button type="button" onClick={() => { api.flyTo('sun'); setOpen(false); setSunOpen(true); }} data-testid="world-sun-open">到太陽選活動區、看三種波段與內部</button>
            </div>
          )}

          {focus && (mode === 'science' || mode === 'teaching') && (
            <>
              <h2>{focus.name.zhTW}</h2>
              <p className="wh-note" data-testid="world-body-note">
                <span className="wh-tag">{KIND_LABEL[focus.kind] ?? focus.kind}</span>
                {desc && <span className="wh-tag">{desc.tier === 'textured' ? '實測影像貼圖' : '程序化示意'}</span>}
                {wb && <span className="wh-tag">軌道：JPL 要素＋二體近似</span>}
                {wb?.radiusIsPlaceholder && <span className="wh-tag">半徑：無資料（示意尺寸）</span>}
                <br />
                {desc?.note}
                {wb && <><br />半長軸 {(wb.elements.semiMajorAxisKm).toExponential(3)} km・離心率 {wb.elements.eccentricity.toFixed(4)}・週期 {wb.elements.periodDays.toFixed(3)} 日（曆元 JD {wb.elements.epochJdTdb} TDB）</>}
              </p>
              <button type="button" data-testid="world-explain" onClick={() => {
                const st = useAppStore.getState();
                const parent = focus.parentId ? bodies.find((b) => b.id === focus.parentId) : undefined;
                setExplained({ id: focus.id, lines: explainScene({ body: focus, parentName: parent && parent.id !== 'sun' ? parent.name.zhTW : undefined, facts: sceneFacts(api.provider, focus, st.simTimeJdTdb), scaleMode: st.scaleMode, timeRateDaysPerSecond: st.timeRateDaysPerSecond, paused: st.paused }) });
              }}>解說目前場景（離線計算）</button>
              {explained?.id === focus.id && (
                <ul className="wh-explain" data-testid="world-explain-out" aria-live="polite">{explained.lines.map((l) => <li key={l}>{l}</li>)}</ul>
              )}
            </>
          )}

          <h2>圖層</h2>
          <div className="wh-row">
            <button type="button" aria-pressed={s.beltMode === 'teaching'} data-testid="world-belt" onClick={() => set(() => (s.beltMode = s.beltMode === 'teaching' ? 'real' : 'teaching'))}>{s.beltMode === 'teaching' ? '族群：教學密度' : '族群：真實稀疏'}</button>
            <button type="button" aria-pressed={s.moonOrbits} onClick={() => set(() => (s.moonOrbits = !s.moonOrbits))}>衛星軌道</button>
            <button type="button" aria-pressed={s.venusSurface} onClick={() => set(() => (s.venusSurface = !s.venusSurface))}>金星地表</button>
          </div>
          <p className="wh-note">小行星帶、特洛伊群、古柏帶的點是統計生成族群（非真實目錄）；「真實稀疏」只留下目錄中的真實天體。</p>

          <h2>電影運鏡</h2>
          <div className="wh-row">
            <button type="button" data-testid="world-tour-grand" onClick={() => { api.playTour('grand'); setOpen(false); }}>▶ 完整導覽</button>
            {TOURS.map((t) => (
              <button key={t.id} type="button" data-testid={`world-tour-${t.id}`} onClick={() => { api.playTour(t.id); setOpen(false); }}>{t.title}</button>
            ))}
            {tour && <button type="button" onClick={() => api.stopTour()}>■ 停止</button>}
          </div>

          <h2>觀察位置收藏</h2>
          <div className="wh-row">
            <button type="button" data-testid="world-bookmark-save" onClick={() => api.saveBookmark(`${focus?.name.zhTW ?? focusId} ${new Date().toLocaleTimeString('zh-TW', { hour12: false })}`)}>＋ 收藏目前視角</button>
          </div>
          <ul className="wh-list" data-testid="world-bookmarks">
            {api.bookmarks().map((b) => (
              <li key={b.name}>
                <button type="button" onClick={() => api.gotoBookmark(b, 'now')} title="回到這個觀察位置，保留現在的世界時間" data-testid="world-bookmark-now">{b.name}</button>
                <button type="button" style={{ flex: '0 0 auto' }} onClick={() => api.gotoBookmark(b, 'then')} title={`連同當時的時間${b.event ? '與日地事件' : ''}一起恢復（JD ${b.jdTdb.toFixed(2)}）`} aria-label={`恢復 ${b.name} 當時的時間${b.event ? '與實驗' : ''}`} data-testid="world-bookmark-then">⟲ 當時</button>
                <button type="button" aria-label={`刪除收藏 ${b.name}`} style={{ flex: '0 0 auto' }} onClick={() => api.removeBookmark(b.name)}>✕</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!clean && <LessonChip />}
      {marsEntry && !marsOpen && (
        <button type="button" className="wh-toggle" style={{ marginRight: 8 }} aria-expanded={false} data-testid="mars-toggle" onClick={() => { setOpen(false); setSunOpen(false); setMarsOpen(true); }}>
          火星沙塵暴實驗{dustOn ? '（進行中）' : ''}
        </button>
      )}
      {sunEntry && !sunOpen && (
        <button type="button" className="wh-toggle" style={{ marginRight: 8 }} aria-expanded={false} data-testid="sun-toggle" onClick={() => { setOpen(false); setMarsOpen(false); setSunOpen(true); }}>
          ☀ 太陽觀測{sunActive ? '（使用中）' : ''}
        </button>
      )}
      <button type="button" className="wh-toggle" aria-expanded={open} data-testid="world-toggle" onClick={() => { if (clean && !open) api.setMode('science'); else { setSunOpen(false); setMarsOpen(false); setOpen((o) => !o); } }}>
        {clean && !open ? '顯示介面' : open ? '收合探索面板' : '🌌 探索世界'}
      </button>
    </>
  );
}
