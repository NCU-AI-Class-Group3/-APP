import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../app/store';
import { useWorldEvent } from '../../world/worldEvent';
import type { LabScene } from '../scene';
import { CME_CLOUD_CAPACITY, CmeCloud, EVENT_DURATION_S, planEvent, type EventParams, type EventStageId } from '../sim/eventSim';
import { clockMayAdvance, useLabClock } from '../sim/labClock';
import { MAG_DURATION_S, MagnetoSim, PrecipitationSim, type MagnetoPhase } from '../sim/magnetoSim';
import { Card, ModelCard, Notice, Readout, Readouts, Slider } from '../ui';
import { CameraDirector, sideYaw, type Shot } from './director';
import { MagnetoView, defaultTracks } from './magnetoView';
import { useStageUi } from './stageStore';
import { useStage, type Controller } from './useStage';

const AU_RSUN = 215.032;
const PHASE: Readonly<Record<MagnetoPhase, string>> = { quiet: '平靜', approaching: '增壓段接近中', compressed: '被壓縮', recovering: '恢復中' };

interface Live {
  readonly stage: EventStageId;
  readonly frontRsun: number | null;
  readonly speedKmS: number | null;
  readonly standoffRe: number;
  readonly activity: number;
  readonly phase: MagnetoPhase;
  readonly simT: number;
}

function shotFor(c: Controller, stage: EventStageId): Shot {
  switch (stage) {
    case 'flare': return { bodyId: 'sun', distanceRadii: 9, yawRad: sideYaw(c, 'sun', 'earth', 28), pitchRad: 0.22 };
    case 'transit': return { bodyId: 'sun', distanceRadii: 620, yawRad: sideYaw(c, 'sun', 'earth', 0), pitchRad: 1.05 };
    case 'arrival': return { bodyId: 'earth', distanceRadii: 86, yawRad: sideYaw(c, 'earth', 'sun', 12), pitchRad: 0.34 };
    case 'response': return { bodyId: 'earth', distanceRadii: 42, yawRad: sideYaw(c, 'earth', 'sun', 36), pitchRad: 0.24 };
    default: return { bodyId: 'earth', distanceRadii: 4.6, yawRad: sideYaw(c, 'earth', 'sun', -150), pitchRad: 0.95 };
  }
}

/**
 * 跨模組日地事件（D7）：太陽活動 → CME 傳播（DBM）→ 抵達地球 → 磁層響應 → 沉降與極光，一條時間軸連續播放。
 * 鏡頭依階段自動跨尺度切換（之後仍可自行拖曳）；每一段的時間壓縮與字幕顯示在播放列。
 */
export function EventLab({ scene }: { scene: LabScene }) {
  const c = scene.controller;
  const dispatch = useAppStore((s) => s.dispatch);
  const seed = useLabClock((s) => s.seed);
  const tUi = useLabClock((s) => s.tUi);
  const { handle, failed } = useStage(c, true);
  // 事件參數與時間軸位置存在世界層（world/worldEvent）：離開頁面後回來是同一個事件、同一刻；助手與書籤讀同一份
  const params: EventParams = useWorldEvent((s) => s.params);
  const eventId = useWorldEvent((s) => s.id);
  const comparison = useWorldEvent((s) => s.comparison);
  // 事件契約 v2：事件已有起始時刻的日地距離就沿用（主世界與實驗頁同一個傳播終點）；沒有才用畫面量到的距離
  const [earthR, setEarthR] = useState(() => useWorldEvent.getState().earthDistanceRsun ?? AU_RSUN);
  const [live, setLive] = useState<Live | null>(null);
  const director = useRef<CameraDirector | null>(null);
  const plan = useMemo(() => planEvent(params, earthR), [params, earthR]);
  const sim = useMemo(() => new MagnetoSim(plan.magneto, seed), [plan, seed]);
  const rain = useMemo(() => new PrecipitationSim(900, seed), [seed]);
  const cloud = useMemo(() => new CmeCloud(params.halfWidthDeg, seed), [params.halfWidthDeg, seed]);
  const tracks = useMemo(defaultTracks, []);
  const ref = useRef({ plan, sim, rain, cloud, tracks });
  ref.current = { plan, sim, rain, cloud, tracks };
  const stage = live?.stage ?? 'flare';
  const info = plan.stages.find((s) => s.id === stage)!;

  // 只在事件真的換了（eventId 改變）時才重播；不能用「第一次執行」旗標——開發模式 StrictMode 會重跑 effect，
  // 第二次會被誤判成換事件而把剛接續的時間歸零。
  const seenEventId = useRef(eventId);
  useEffect(() => {
    const ev = useWorldEvent.getState();
    // 回到同一個事件：從離開時的位置接續（離開時是暫停就維持暫停）；第一次開啟則從頭播放
    const resume = ev.startJdTdb !== null && ev.tS > 0;
    useLabClock.getState().configure({ duration: EVENT_DURATION_S, loop: false, playing: resume ? false : true });
    if (resume) useLabClock.getState().seek(ev.tS);
    ev.sync({ active: true, startJdTdb: ev.startJdTdb ?? useAppStore.getState().simTimeJdTdb });
    return () => {
      const c = useLabClock.getState();
      useWorldEvent.getState().sync({ active: false, playing: false, tS: c.t, live: null });
      useStageUi.getState().setTimeNote('');
      useStageUi.getState().setCaption('');
    };
  }, []);
  useEffect(() => {
    if (seenEventId.current === eventId) return;
    seenEventId.current = eventId;
    // 對照實驗（A/B 切換、還原）保留同一個時間點，兩組才能在同一刻比較；手動改參數則從頭重播
    if (useWorldEvent.getState().timePolicy === 'keep') return;
    useLabClock.getState().replay();
  }, [eventId]);
  useEffect(() => {
    useStageUi.getState().setTimeNote(`${info.label}｜${info.timeNote}`);
    useStageUi.getState().setCaption(`${info.caption}（教學情境，非預報）`);
  }, [info]);

  useEffect(() => {
    if (!handle) return undefined;
    const sunA = handle.anchor('sun', 'earth');
    const earthA = handle.anchor('earth', 'sun');
    if (!sunA || !earthA) return undefined;
    const sunG = handle.controller.getBodyGroup('sun');
    const earthG = handle.controller.getBodyGroup('earth');
    const L = handle.layers;
    const cme = handle.stage.add(new L.ParticleLayer(sunA, CME_CLOUD_CAPACITY, 'event-cme', { trails: true, minPx: 2.4, maxPx: 14 }));
    const front = handle.stage.add(new L.RevolvedSurfaceLayer(sunA, 'event-front', 40, 48, [1.0, 0.55, 0.25], { opacity: 0.05, rim: 0.45, flow: 1.5, order: 3 }));
    const view = new MagnetoView(handle, earthA);
    const dir = new CameraDirector(handle.controller);
    director.current = dir;
    let uiClock = 1;
    let lastFront = -1;
    let measured = false;
    handle.stage.onFrame = (dt) => {
      // 模擬還在追趕（拖曳時間軸、改參數後）時，時鐘先等它，否則慢的機器永遠追不上
      if (clockMayAdvance(useLabClock.getState().t, ref.current.sim.time, MAG_DURATION_S)) useLabClock.getState().tick(dt);
      const t = useLabClock.getState().t;
      const s = ref.current;
      if (!measured && useWorldEvent.getState().earthDistanceRsun !== null) measured = true;
      if (!measured && sunG && earthG) {
        // 實際的日地距離（R☉）：讓 CME 前緣剛好在「抵達」時到達畫面上的地球
        const r = sunG.position.distanceTo(earthG.position) / (sunG.getObjectByName('sun')?.scale.x ?? Number.NaN);
        if (Number.isFinite(r) && r > 150 && r < 300) {
          measured = true;
          setEarthR(Math.round(r * 100) / 100);
          useWorldEvent.getState().sync({ earthDistanceRsun: Math.round(r * 100) / 100 });
        }
      }
      const fr = s.plan.frontRsun(t);
      // 前緣掠過地球後繼續向外，但逐漸淡出（之後的畫面重點在磁層）
      const fade = fr === null ? 0 : Math.min(1, Math.max(0, 1 - (fr - earthR - 8) / 40));
      cme.commit(fade > 0 || fr === null ? s.cloud.write(fr, s.plan.flare(t), t, cme) : 0, 0.5 * (fr === null ? 1 : fade));
      if (fr !== null && fade > 0) {
        if (Math.abs(fr - lastFront) > Math.max(0.02, fr * 0.004)) {
          lastFront = fr;
          front.setProfile(() => fr, (s.plan.params.halfWidthDeg * Math.PI) / 180);
        }
        front.time = t;
        front.pulse = 0.4;
      } else {
        front.object.visible = false;
        lastFront = -1;
      }
      const act = view.update(t, dt, { sim: s.sim, rain: s.rain, tracks: s.tracks, showWind: true, showField: true, showBoundaries: true, showTrapped: true, showAurora: true });
      dir.update(dt);
      uiClock += dt;
      if (uiClock > 0.2) {
        uiClock = 0;
        const stageId = s.plan.stageAt(t).id;
        const speed = s.plan.frontSpeedKmS(t);
        setLive({ stage: stageId, frontRsun: fr, speedKmS: speed, standoffRe: s.sim.magnetopause.standoffRe, activity: act, phase: s.sim.phase, simT: s.sim.time });
        useWorldEvent.getState().sync({ tS: t, playing: useLabClock.getState().playing, live: { stage: stageId, frontRsun: fr, speedKmS: speed, standoffRe: s.sim.magnetopause.standoffRe, activity: act, synced: Math.abs(s.sim.time - Math.min(t, EVENT_DURATION_S)) < 0.6 } });
      }
    };
    return () => {
      handle.stage.onFrame = null;
      director.current = null;
    };
    // earthR 只影響淡出門檻；改變時不重建圖層
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle]);

  useEffect(() => {
    if (!handle) return undefined;
    dispatch({ type: 'setScale', mode: 'real' });
    return () => handle.controller.command({ type: 'showOrbits', visible: true });
  }, [handle, dispatch]);

  // 階段切換：聚焦對應天體並自動取景
  useEffect(() => {
    if (!handle || !director.current) return;
    const shot = shotFor(handle.controller, stage);
    dispatch({ type: 'focus', bodyId: shot.bodyId });
    handle.controller.command({ type: 'showOrbits', visible: stage === 'transit' });
    director.current.go(shot);
  }, [handle, stage, dispatch]);

  const passed = stage !== 'flare' && stage !== 'transit';
  const synced = live !== null && Math.abs(live.simT - Math.min(tUi, EVENT_DURATION_S)) < 0.6;
  const jump = (startS: number): void => {
    const clock = useLabClock.getState();
    clock.seek(startS + 0.01);
    clock.play();
  };
  const set = (p: Partial<EventParams>): void => useWorldEvent.getState().setParams(p);
  return (
    <Card title="日地事件情境（3D，跨尺度）">
      <div id="lab-event" data-testid="lab-event" data-ready={handle ? 'true' : 'false'} data-stage={stage} data-synced={synced ? 'true' : 'false'} data-event-id={eventId}>
        {failed && <Notice kind="warn">3D 舞台無法建立，請使用下方的圖表（2D）。</Notice>}
        <Notice kind="warn">這是<strong>設定條件下的教學情境</strong>：閃焰不一定伴隨 CME；CME 不一定朝向地球；抵達也不一定引發磁暴或極光（取決於 B_z 等條件）。密度與 B_z 是你設定的假設值，不是模型預測。</Notice>
        <div className="sl-btnrow">
          <button type="button" className="sl-primary" onClick={() => useLabClock.getState().replay()} data-testid="lab-event-replay">從頭播放整個事件</button>
        </div>
        {comparison && (
          <div className="sl-compare" role="group" aria-label="對照實驗" data-testid="lab-event-compare">
            <strong>對照實驗</strong>：只改了「{comparison.changedKey === 'bzNt' ? 'IMF B_z' : comparison.changedKey}」，其餘條件、時間點與亂數種子相同。
            <div className="sl-btnrow">
              <button type="button" aria-pressed={comparison.active === 'a'} onClick={() => useWorldEvent.getState().showRun('a')} data-testid="lab-event-run-a">A：{comparison.a.label}</button>
              <button type="button" aria-pressed={comparison.active === 'b'} onClick={() => useWorldEvent.getState().showRun('b')} data-testid="lab-event-run-b">B：{comparison.b.label}</button>
              <button type="button" onClick={() => useWorldEvent.getState().restore()} data-testid="lab-event-restore">還原成原情境</button>
            </div>
          </div>
        )}
        <ol className="sl-stagelist" aria-label="事件階段（點選可分段重播）">
          {plan.stages.map((s) => (
            <li key={s.id}>
              <button type="button" aria-current={s.id === stage ? 'step' : undefined} onClick={() => jump(s.startS)} data-testid={`lab-event-stage-${s.id}`}>
                <span>{s.label}</span>
                <small>{s.startS.toFixed(0)}–{s.endS.toFixed(0)} s｜{s.timeNote}</small>
              </button>
            </li>
          ))}
        </ol>
        <p className="sl-phase" role="status" data-testid="lab-event-caption">{info.caption}</p>
        <Slider label="CME 初速（20 R☉ 處）" unit="km/s" value={params.v0KmS} min={500} max={2500} step={50} onChange={(v) => set({ v0KmS: v })} testId="lab-event-v0" />
        <Slider label="背景太陽風速率" unit="km/s" value={params.windKmS} min={300} max={700} step={10} onChange={(v) => set({ windKmS: v })} testId="lab-event-wind" />
        <Slider label="CME 半張角（示意）" unit="°" value={params.halfWidthDeg} min={20} max={60} step={5} onChange={(v) => set({ halfWidthDeg: v })} testId="lab-event-width" />
        <Slider label="假設：抵達時數密度" unit="cm⁻³" value={params.densityCm3} min={5} max={40} step={1} onChange={(v) => set({ densityCm3: v })} testId="lab-event-density" />
        <Slider label="假設：抵達時 IMF B_z" unit="nT" value={params.bzNt} min={-25} max={15} step={1} onChange={(v) => set({ bzNt: v })} testId="lab-event-bz" />
        <Readouts>
          <Readout label="DBM 傳播時間（20 R☉→地球）" value={plan.transitHours.toFixed(1)} unit="h" />
          <Readout label="DBM 到達速度" value={plan.arrivalSpeedKmS.toFixed(0)} unit="km/s" />
          <Readout label="CME 前緣距離" value={passed ? '已通過地球' : live?.frontRsun != null ? (live.frontRsun / AU_RSUN).toFixed(2) : '—'} unit={passed ? undefined : 'AU'} note={!passed && live?.frontRsun != null && live.frontRsun < 20 ? '20 R☉ 以內為示意' : undefined} />
          <Readout label="CME 前緣速度" value={passed ? plan.arrivalSpeedKmS.toFixed(0) : live?.speedKmS != null ? live.speedKmS.toFixed(0) : '—'} unit="km/s" note={passed ? '抵達地球時' : undefined} />
          <Readout label="磁層頂日下點" value={live ? live.standoffRe.toFixed(2) : '—'} unit="R_E" note={live ? PHASE[live.phase] : undefined} />
          <Readout label="概念活動度" value={live ? live.activity.toFixed(2) : '—'} note="教學示意，不是 Kp" />
        </Readouts>
        <Notice kind="info">試試把 B_z 改成北向（正值）再重播：CME 一樣抵達、磁層一樣被壓縮，但極光幾乎不變——這就是「抵達不等於磁暴」。</Notice>
        <ModelCard level="concept" title="日地事件情境" sourceIds={['vrsnak2013', 'shue1998', 'farrisRussell1994']} limits={['閃焰光變與 20 R☉ 以內的 CME 加速是示意動畫，不是模型；CME 粒子雲的內部結構、張角與自相似膨脹都是概念示意。', 'CME 前緣距離與速度由阻力模型（DBM）計算，只代表前緣沿日地連線的運動；DBM 不提供密度、磁場或地磁效應。', '抵達地球時的密度與 B_z 是使用者假設值；磁層響應用 Shue 1998 與一階鬆弛（見磁層實驗的限制）。', '各階段時間壓縮不同（傳播約數十小時、磁層響應約數十分鐘），畫面上的先後順序正確，但長短比例不是真實比例。', '不是太空天氣預報：不輸出 Kp、Dst 或磁暴等級。']} />
      </div>
    </Card>
  );
}
