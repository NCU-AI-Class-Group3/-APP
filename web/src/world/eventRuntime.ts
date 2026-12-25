import { useAppStore } from '../app/store';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { RenderSceneController } from '../render/sceneController';
import type { FrameModel } from '../render/sceneLogic';
import { EVENT_DURATION_S, planEvent, type EventPlan } from '../spacelab/sim/eventSim';
import { boundaryTimeline } from '../spacelab/sim/magnetoSim';
import { arrivalHours, eventHours, eventTs } from './eventTime';
import { EventVisual } from './visuals/eventVisual';
import { EARTH_POLE_THREE, MagnetoVisual } from './visuals/magnetoVisual';
import { useWorldEvent, type EventSource, type WorldEventParams } from './worldEvent';

/**
 * 日地事件在主世界的執行期（Batch E1／H）：讓事件成為世界的一部分，而不是只存在實驗頁。
 *
 * - **時間**：事件以 `startJdTdb` 錨定在世界時間上；主世界中事件時間軸位置＝f(世界時間 − 起點)（world/eventTime.ts）。
 *   因此世界的暫停、倒轉、倍率與跳日期都會一致地作用在事件上。實驗頁開啟時改由實驗時鐘驅動（各階段壓縮不同）；
 *   離開實驗頁時把錨點移到「目前世界時間對應目前的事件位置」，事件從同一刻接續（世界時間本身不會被改動）。
 * - **畫面**：前緣球冠由 visuals/eventVisual.ts 繪製，位置用該幀的相機相對座標（不寫入絕對座標）。
 *   事件固定朝向地球（教學情境的簡化）；軟體渲染的最小路徑不畫殼層，但時間與讀值照常運作。
 * - **磁層**：地球附近畫出磁層頂、偶極磁力線與極光橢圓（visuals/magnetoVisual.ts）；日下點距離與活動度取自與實驗頁相同的
 *   邊界計算（`boundaryTimeline`），沒有事件時是平靜太陽風的狀態。
 * - **來源活動區**：事件存在時在日面標出噴發位置（朝向地球的日面中央，教學簡化），可一鍵回到該處。
 * - **跟隨**：自由飛行時可跟著前緣移動（每幀把前緣的位移加到相機位置），使用者仍可自由轉向與推進。
 */
const RSUN_KM = 695_700; // IAU 2015 Resolution B3 標稱太陽半徑
const AU_KM = 149_597_870.7; // IAU 2012 Resolution B2

export interface WorldEventInfo {
  readonly id: string;
  readonly tS: number;
  readonly stageId: string;
  readonly stageLabel: string;
  /** 事件起點至今的物理時間（小時）。 */
  readonly hours: number;
  /** 前緣日心距離（R☉／AU）；尚未噴發為 null。20 R☉ 以內是示意動畫。 */
  readonly frontRsun: number | null;
  readonly frontAu: number | null;
  readonly frontIsModel: boolean;
  readonly speedKmS: number | null;
  readonly earthDistanceRsun: number;
  /** 距離抵達地球還有幾小時（已抵達為負值）。 */
  readonly etaHours: number;
  /** 磁層頂日下點距離（R_E）與極光活動度（0–1）：與實驗頁同一套邊界計算在此刻的值。 */
  readonly standoffRe: number;
  readonly activity: number;
  readonly params: WorldEventParams;
  readonly following: boolean;
  readonly driver: 'world' | 'lab';
  /** 來源活動區（從活動區啟動時）；固定朝向地球的教學事件為 null。 */
  readonly sourceRegionId: string | null;
  /** 噴發方向與日地連線的夾角（度）；固定朝向地球為 0。 */
  readonly earthAngleDeg: number;
  /** 這次 CME 會不會掃過地球；不會時磁層維持平靜、沒有抵達時刻。 */
  readonly hitsEarth: boolean;
}

export interface WorldEventApi {
  /** 以目前世界時間為起點啟動教學事件（保留目前參數）。不給來源＝固定朝向地球；給來源＝沿該活動區的徑向傳播（可能不會掃過地球）。 */
  start(source?: EventSource | null): void;
  clear(): void;
  /** 把世界時間移到事件時間軸的 tS（動畫秒）；預設同時暫停。 */
  seek(tS: number, pause?: boolean): void;
  follow(on: boolean): void;
  /** 自由飛行到事件的來源活動區上空。 */
  gotoSource(): void;
  /** 自由飛行到地球北極區上空（夜側、磁力線匯聚處），可看到極光橢圓；沒有事件時也可用。 */
  gotoPole(): void;
  info(): WorldEventInfo | null;
}


export function installEventRuntime(provider: EphemerisProvider, controller: RenderSceneController, opts: { minimal: boolean; enterFree: () => void; notify: () => void; regionDir?: (regionId: string) => { x: number; y: number; z: number } | null }) {
  const visual = opts.minimal ? null : new EventVisual(controller.getInternals().scene);
  const magneto = opts.minimal ? null : new MagnetoVisual(controller.getInternals().scene);
  let sourcePending = false;
  let polePending = false;
  let boundary: { plan: EventPlan; rows: ReturnType<typeof boundaryTimeline> } | null = null;
  const rig = controller.getCameraRig();
  let planKey: { params: WorldEventParams; dist: number } | null = null;
  let plan: EventPlan | null = null;
  let prevActive = false;
  let following = false;
  let placePending = false;
  let prevFront: { x: number; y: number; z: number } | null = null;
  let prevFocus: { id: string; p: { x: number; y: number; z: number } } | null = null;
  /** 上一幀相機相對前緣的偏移與日地距離（場景單位）：尺度切換時依日地距離等比換算。 */
  let prevRel: { scale: string; d: number; v: { x: number; y: number; z: number } } | null = null;
  let timeS = 0;
  let lastNotify = '';
  let seekLock: { jd: number; tS: number; start: number; plan: EventPlan } | null = null;

  const earthDistanceRsun = (jd: number): number => {
    try {
      const e = provider.getState('earth', jd).positionKm;
      const s = provider.getState('sun', jd).positionKm;
      return Math.hypot(e.x - s.x, e.y - s.y, e.z - s.z) / RSUN_KM;
    } catch {
      return AU_KM / RSUN_KM;
    }
  };

  const currentPlan = (): EventPlan => {
    const ev = useWorldEvent.getState();
    const dist = Math.min(299, Math.max(151, ev.earthDistanceRsun ?? AU_KM / RSUN_KM));
    if (!plan || !planKey || planKey.params !== ev.params || planKey.dist !== dist) {
      plan = planEvent(ev.params, dist);
      planKey = { params: ev.params, dist };
    }
    return plan;
  };

  /** 磁層邊界在事件時間 tS 的狀態（線性內插；時間線每個事件只算一次）。 */
  const boundaryAt = (p: EventPlan, tS: number): { standoffRe: number; activity: number } => {
    if (!boundary || boundary.plan !== p) boundary = { plan: p, rows: boundaryTimeline(p.magneto) };
    const rows = boundary.rows;
    const x = Math.min(rows.length - 1, Math.max(0, tS / 0.5));
    const a = rows[Math.floor(x)]!;
    const b = rows[Math.min(rows.length - 1, Math.floor(x) + 1)]!;
    const f = x - Math.floor(x);
    return { standoffRe: a.standoffRe + (b.standoffRe - a.standoffRe) * f, activity: a.activity + (b.activity - a.activity) * f };
  };

  const info = (): WorldEventInfo | null => {
    const ev = useWorldEvent.getState();
    if (ev.startJdTdb === null) return null;
    const p = currentPlan();
    const stage = p.stageAt(ev.tS);
    const fr = p.frontRsun(ev.tS);
    const hours = eventHours(ev.tS, p);
    const hits = ev.source?.hitsEarth ?? true;
    const missed = !hits && stage.id !== 'flare' && stage.id !== 'transit';
    return {
      id: ev.id, tS: ev.tS, stageId: stage.id, stageLabel: missed ? '前緣已越過地球軌道距離（沒有掃過地球）' : stage.label, hours,
      frontRsun: fr, frontAu: fr === null ? null : (fr * RSUN_KM) / AU_KM, frontIsModel: fr !== null && fr >= 20,
      speedKmS: p.frontSpeedKmS(ev.tS), earthDistanceRsun: planKey?.dist ?? AU_KM / RSUN_KM, etaHours: arrivalHours(p) - hours,
      ...boundaryAt(p, hits ? ev.tS : 0),
      params: ev.params, following, driver: ev.active ? 'lab' : 'world',
      sourceRegionId: ev.source?.regionId ?? null, earthAngleDeg: ev.source?.earthAngleDeg ?? 0, hitsEarth: hits,
    };
  };

  const api: WorldEventApi = {
    start(source = null) {
      const app = useAppStore.getState();
      const ev = useWorldEvent.getState();
      seekLock = null;
      ev.sync({ startJdTdb: app.simTimeJdTdb, tS: 0, playing: !app.paused, live: null, source, earthDistanceRsun: Math.round(earthDistanceRsun(app.simTimeJdTdb) * 100) / 100 });
      opts.notify();
    },
    clear() {
      following = false;
      seekLock = null;
      useWorldEvent.getState().sync({ startJdTdb: null, tS: 0, playing: false, live: null, source: null });
      visual?.hide();
      opts.notify();
    },
    seek(tS, pause = true) {
      const app = useAppStore.getState();
      const ev = useWorldEvent.getState();
      if (ev.startJdTdb === null) ev.sync({ startJdTdb: app.simTimeJdTdb, earthDistanceRsun: Math.round(earthDistanceRsun(app.simTimeJdTdb) * 100) / 100 });
      const start = useWorldEvent.getState().startJdTdb ?? app.simTimeJdTdb;
      const t = Math.min(EVENT_DURATION_S, Math.max(0, Number.isFinite(tS) ? tS : 0));
      // 先暫停、再定位：兩個動作之間世界時鐘不會多走；事件位置直接寫成目標值（不是由世界時間換算回來的近似值）
      if (pause) app.dispatch({ type: 'setPaused', paused: true });
      const jd = start + eventHours(t, currentPlan()) / 24;
      app.dispatch({ type: 'setTime', jdTdb: jd });
      // 暫停期間鎖住這次定位：JD 是 float64（解析度約 40 µs），反算回事件時間會差到 1e-3 動畫秒；世界時間沒被別人改動前維持精確的目標值
      seekLock = pause ? { jd: useAppStore.getState().simTimeJdTdb, tS: t, start, plan: currentPlan() } : null;
      useWorldEvent.getState().sync({ tS: t, playing: !pause });
      opts.notify();
    },
    follow(on) {
      if (on && useWorldEvent.getState().startJdTdb === null) return;
      following = on;
      prevFront = null;
      prevRel = null;
      prevFocus = null;
      if (on) {
        if (controller.getState().mode !== 'free') opts.enterFree();
        placePending = true;
      }
      opts.notify();
    },
    gotoPole() {
      following = false;
      if (controller.getState().mode !== 'free') opts.enterFree();
      polePending = true;
      opts.notify();
    },
    gotoSource() {
      if (useWorldEvent.getState().startJdTdb === null) return;
      following = false;
      if (controller.getState().mode !== 'free') opts.enterFree();
      sourcePending = true;
      opts.notify();
    },
    info,
  };

  const frame = (model: FrameModel, dtS: number): void => {
    const ev = useWorldEvent.getState();
    const app = useAppStore.getState();
    // 離開實驗頁：把錨點移到「現在的世界時間＝目前的事件位置」，事件從同一刻接續
    if (prevActive && !ev.active && ev.startJdTdb !== null) ev.sync({ startJdTdb: app.simTimeJdTdb - eventHours(ev.tS, currentPlan()) / 24 });
    prevActive = ev.active;
    const sunB = model.bodies.find((b) => b.body.id === 'sun');
    const earthB = model.bodies.find((b) => b.body.id === 'earth');
    if (magneto) {
      // 沒有事件時是平靜太陽風（時間線起點）；實驗頁開啟時主世界被舞台蓋住，不必畫
      if (!sunB || !earthB || ev.active) magneto.hide();
      else {
        const m = boundaryAt(currentPlan(), ev.startJdTdb === null || ev.source?.hitsEarth === false ? 0 : ev.tS);
        magneto.update(earthB.renderPosition, sunB.renderPosition, earthB.radiusUnits, m.standoffRe, m.activity, timeS);
      }
    }
    if (polePending && model.mode === 'free' && sunB && earthB) {
      // 北極上空 2.2 R_E、偏向夜側 1.6 R_E：磁力線在這裡匯聚，極光橢圓的夜側最亮
      polePending = false;
      const e = earthB.renderPosition;
      const s = sunB.renderPosition;
      const P = EARTH_POLE_THREE;
      const D = Math.hypot(s.x - e.x, s.y - e.y, s.z - e.z) || 1;
      const sd = { x: (s.x - e.x) / D, y: (s.y - e.y) / D, z: (s.z - e.z) / D };
      const k = sd.x * P.x + sd.y * P.y + sd.z * P.z;
      const nx = -(sd.x - k * P.x);
      const ny = -(sd.y - k * P.y);
      const nz = -(sd.z - k * P.z);
      const nl = Math.hypot(nx, ny, nz) || 1;
      const R = earthB.radiusUnits;
      const cam = rig.fly.positionUnits;
      const earthW = { x: cam.x + e.x, y: cam.y + e.y, z: cam.z + e.z };
      rig.fly.positionUnits = { x: earthW.x + (P.x * 2.2 + (nx / nl) * 1.6) * R, y: earthW.y + (P.y * 2.2 + (ny / nl) * 1.6) * R, z: earthW.z + (P.z * 2.2 + (nz / nl) * 1.6) * R };
      rig.fly.lookToward(earthW);
    }
    if (ev.startJdTdb === null) {
      visual?.hide();
      if (following) {
        following = false;
        opts.notify();
      }
      return;
    }
    timeS += Math.min(dtS, 0.1);
    if (!ev.active) {
      // 事件契約 v2：傳播終點的日地距離在事件起始時刻取樣一次，事件期間固定。
      // 以前每 2 秒依「目前世界時間」重新取樣——定位到抵達後，日距變了 0.03 R☉，傳播時間跟著變 50 秒，
      // 抵達後 1 動畫秒只有 30 秒，事件位置就漂了 2 動畫秒以上（EL-16：seek(45) 讀回 47.4）。
      if (ev.earthDistanceRsun === null) ev.sync({ earthDistanceRsun: Math.round(earthDistanceRsun(ev.startJdTdb) * 100) / 100 });
      const p = currentPlan();
      if (seekLock && (seekLock.jd !== app.simTimeJdTdb || seekLock.start !== ev.startJdTdb || seekLock.plan !== p)) seekLock = null;
      const t = seekLock ? seekLock.tS : eventTs((app.simTimeJdTdb - ev.startJdTdb) * 24, p);
      const playing = !app.paused && t > 0 && t < EVENT_DURATION_S;
      if (Math.abs(t - ev.tS) > 0.02 || playing !== ev.playing) ev.sync({ tS: t, playing });
    }
    const st = useWorldEvent.getState();
    const p = currentPlan();
    const fr = p.frontRsun(st.tS);
    const dist = planKey?.dist ?? AU_KM / RSUN_KM;
    const sun = model.bodies.find((b) => b.body.id === 'sun');
    const earthBody = model.bodies.find((b) => b.body.id === 'earth');
    if (!sun || !earthBody) return;
    // 瞄準點：固定朝向地球的事件就是地球；從活動區啟動的事件是「噴發方向上、與地球同日距」的一點（方向在慣性系固定）
    const src = st.source;
    const sp = sun.renderPosition;
    const ep = earthBody.renderPosition;
    const De = Math.hypot(ep.x - sp.x, ep.y - sp.y, ep.z - sp.z);
    const earth = { renderPosition: src ? { x: sp.x + src.dirScene[0] * De, y: sp.y + src.dirScene[1] * De, z: sp.z + src.dirScene[2] * De } : ep };
    const hits = src?.hitsEarth ?? true;
    const fraction = (fr ?? 0) / dist;
    // 實驗頁開啟時主世界被舞台蓋住，不必畫
    if (visual) {
      if (st.active || fr === null) visual.hide();
      else visual.update(sun.renderPosition, earth.renderPosition, fraction, st.params.halfWidthDeg, timeS);
      if (!st.active) visual.updateSource(sun.renderPosition, earth.renderPosition, sun.radiusUnits, p.flare(st.tS), src ? (opts.regionDir?.(src.regionId) ?? null) : null);
    }
    if (sourcePending && model.mode === 'free') {
      // 來源活動區上空：沿日地方向離日面約 1.6 個太陽半徑，略偏一側，看向活動區
      sourcePending = false;
      const s = sun.renderPosition;
      const e = earth.renderPosition;
      const D = Math.hypot(e.x - s.x, e.y - s.y, e.z - s.z) || 1;
      // 來源活動區此刻的位置（跟著太陽自轉）；沒有指定來源時是日面上朝向地球的那一點
      const now = src ? (opts.regionDir?.(src.regionId) ?? null) : null;
      const u = now ?? { x: (e.x - s.x) / D, y: (e.y - s.y) / D, z: (e.z - s.z) / D };
      const sl = Math.hypot(u.z, u.x) || 1;
      const side = { x: -u.z / sl, y: 0, z: u.x / sl };
      const R = sun.radiusUnits;
      const cam = rig.fly.positionUnits;
      const srcW = { x: cam.x + s.x + u.x * R, y: cam.y + s.y + u.y * R, z: cam.z + s.z + u.z * R };
      rig.fly.positionUnits = { x: srcW.x + u.x * 1.6 * R + side.x * 0.7 * R, y: srcW.y + u.y * 1.6 * R + 0.35 * R, z: srcW.z + u.z * 1.6 * R + side.z * 0.7 * R };
      rig.fly.lookToward(srcW);
    }

    if (following) {
      if (model.mode !== 'free') {
        if (!placePending) {
          following = false;
          opts.notify();
        }
      } else {
        const f = Math.max(fraction, 0.02);
        const s = sun.renderPosition;
        const e = earth.renderPosition;
        const frontR = { x: s.x + (e.x - s.x) * f, y: s.y + (e.y - s.y) * f, z: s.z + (e.z - s.z) * f };
        const cam = rig.fly.positionUnits;
        // 相機姿態與渲染位置同為 Three.js 軸向的場景單位；渲染位置＝世界位置−相機位置，所以世界位置＝相機＋渲染位置
        const frontW = { x: cam.x + frontR.x, y: cam.y + frontR.y, z: cam.z + frontR.z };
        const focusBody = model.bodies.find((b) => b.body.id === model.focusId);
        const fo = focusBody ? focusBody.renderPosition : null;
        const focusW = fo ? { x: cam.x + fo.x, y: cam.y + fo.y, z: cam.z + fo.z } : null;
        if (placePending) {
          // 從殼層外側（側前方、略高於黃道面）看向前緣頂點：看得到殼層的曲面，太陽在一側、地球在另一側。
          // 不放在殼層內側，否則整個視野都隔著殼層。
          placePending = false;
          const d = { x: e.x - s.x, y: e.y - s.y, z: e.z - s.z };
          const D = Math.hypot(d.x, d.y, d.z) || 1;
          const u = { x: d.x / D, y: d.y / D, z: d.z / D };
          // 黃道面內垂直於日地連線的方向（Three.js 軸向的 +Y 是黃北）：side = u × Y
          const sl = Math.hypot(u.z, u.x) || 1;
          const side = { x: -u.z / sl, y: 0, z: u.x / sl };
          const reach = Math.max(0.12 * D, 0.55 * f * D);
          rig.fly.positionUnits = { x: frontW.x + side.x * reach + u.x * 0.25 * reach, y: frontW.y + 0.28 * reach, z: frontW.z + side.z * reach + u.z * 0.25 * reach };
          rig.fly.lookToward(frontW);
        } else if (prevRel && prevRel.scale !== model.scaleMode) {
          // 尺度切換：前緣與相機的相對構圖以日地距離為比例保留（控制器以附近天體為錨點的換算不適用於行星際空間的前緣）
          const k = Math.hypot(e.x - s.x, e.y - s.y, e.z - s.z) / prevRel.d;
          rig.fly.positionUnits = { x: frontW.x + prevRel.v.x * k, y: frontW.y + prevRel.v.y * k, z: frontW.z + prevRel.v.z * k };
        } else if (prevFront) {
          // 控制器已經讓相機跟著焦點天體平移；這裡補上「前緣相對於焦點」的位移
          const df = prevFocus && focusW && prevFocus.id === model.focusId ? { x: focusW.x - prevFocus.p.x, y: focusW.y - prevFocus.p.y, z: focusW.z - prevFocus.p.z } : { x: 0, y: 0, z: 0 };
          const dx = frontW.x - prevFront.x - df.x;
          const dy = frontW.y - prevFront.y - df.y;
          const dz = frontW.z - prevFront.z - df.z;
          if (Number.isFinite(dx + dy + dz)) rig.fly.positionUnits = { x: cam.x + dx, y: cam.y + dy, z: cam.z + dz };
        }
        // frontW／focusW 是世界座標（與相機位置無關）：留給下一幀取位移
        prevFront = frontW;
        const now = rig.fly.positionUnits;
        prevRel = { scale: model.scaleMode, d: Math.hypot(e.x - s.x, e.y - s.y, e.z - s.z) || 1, v: { x: now.x - frontW.x, y: now.y - frontW.y, z: now.z - frontW.z } };
        prevFocus = focusW ? { id: model.focusId, p: focusW } : null;
      }
    }
    // 介面讀值：階段或跟隨狀態改變、或每 0.25 動畫秒通知一次
    const key = `${st.id}|${p.stageAt(st.tS).id}|${following}|${Math.round(st.tS * 4)}`;
    if (key !== lastNotify) {
      lastNotify = key;
      // 主世界的畫面讀值（助教的場景快照會帶上）：與 HUD 顯示的是同一組數字
      if (!st.active) st.sync({ live: { stage: p.stageAt(st.tS).id, frontRsun: fr, speedKmS: p.frontSpeedKmS(st.tS), ...boundaryAt(p, hits ? st.tS : 0), synced: true } });
      opts.notify();
    }
  };

  return { api, frame, dispose: () => { visual?.dispose(); magneto?.dispose(); } };
}
