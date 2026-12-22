import { installSunRuntime, type WorldSunApi } from './sunRuntime';
import { useSunObserve } from './sunObserveState';
import { setFlightPadCollapsed } from './FlightPad';
import { installEventRuntime, type WorldEventApi } from './eventRuntime';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useAppStore } from '../app/store';
import type { ExtensibleProvider } from '../ephemeris/extensible';
import type { RenderSceneController } from '../render/sceneController';
import { SCALE_CONFIGS } from '../render/renderSpace';
import { ease, shotAt, TOURS, GRAND_TOUR_ORDER, type Shot } from './tours';
import { WorldVisuals, type DisplayMode } from './visuals/worldVisuals';
import { findWorldBody, makeWorldProvider } from './worldCatalog';
import { installNavigation, newNavRequestId, useNavigation, type SavedView } from './navigation';
import { useWorldEvent, type EventSource, type WorldEventParams } from './worldEvent';
import { registerWorldRuntime, WORLD_STATE_SCHEMA } from './worldState';
import { WorldHud } from './WorldHud';

/**
 * 統一世界的安裝入口（Batch E；由 App 動態載入）。
 * 一個世界狀態：時間、焦點、選取、尺度仍在既有的 app store（唯一來源）；相機仍是既有的相機控制器；
 * 這裡只加上擴充目錄、視覺圖層、顯示模式與運鏡，不建立第二套場景或時鐘。
 */
export interface Bookmark {
  readonly name: string;
  readonly focusId: string;
  readonly scale: 'real' | 'display';
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly distRadii: number;
  readonly jdTdb: number;
  /** 以下為 v2 新增（舊收藏沒有這些欄位，仍可恢復觀察位置）。 */
  readonly schema?: number;
  readonly savedAtIso?: string;
  /** 收藏當時進行中的日地事件（參數與時間軸位置）；沒有事件則省略。 */
  /** v3：完整姿態（含平移與自由飛行的位置、視線、滾轉）；舊收藏沒有，改用上面的環繞角度與距離。 */
  readonly view?: SavedView;
  readonly event?: { readonly id: string; readonly tS: number; readonly params: WorldEventParams; readonly startJdTdb: number | null; readonly source?: EventSource | null; readonly earthDistanceRsun?: number | null };
}

/** 恢復收藏的方式：`now`＝只回到觀察位置、保留現在的世界時間；`then`＝連同當時的時間與日地事件一起恢復。 */
export type BookmarkRestore = 'now' | 'then';

export interface WorldApi {
  readonly visuals: WorldVisuals;
  readonly provider: ExtensibleProvider;
  mode(): DisplayMode;
  setMode(m: DisplayMode): void;
  playTour(id: string): void;
  stopTour(): void;
  tourState(): { id: string; title: string; caption: string; progress: number } | null;
  flyTo(bodyId: string): void;
  /** 返回上一個停穩的觀察位置（同一焦點、角度、距離；自由飛行含位置與滾轉）；沒有紀錄回傳 false。 */
  goBack(): boolean;
  canGoBack(): boolean;
  /** 目前停穩的觀察姿態（飛行途中為 null）與回到某個姿態（助教的「回到原本的位置」）。 */
  captureView(): SavedView | null;
  goToView(v: SavedView): boolean;
  /** 中止進行中的航程，相機停在目前位置。 */
  cancelFlight(): void;
  saveBookmark(name: string): Bookmark;
  bookmarks(): Bookmark[];
  gotoBookmark(b: Bookmark, how?: BookmarkRestore): void;
  /** 相機模式（orbit／free）；切換自由飛行。 */
  cameraMode(): 'orbit' | 'free';
  setCameraMode(m: 'orbit' | 'free'): void;
  readonly controller: RenderSceneController;
  /** 日地事件在主世界的操作（啟動、移動時間、跟隨前緣、讀值）。 */
  readonly event: WorldEventApi;
  /** 主世界的太陽觀測（白光／Hα／EUV 合成外觀、內部剖面、活動區）。 */
  readonly sun: WorldSunApi;
  removeBookmark(name: string): void;
  subscribe(fn: () => void): () => void;
}

declare global {
  interface Window {
    __ASTRO_WORLD__?: WorldApi;
  }
}

const BOOKMARK_KEY = 'astro.world.bookmarks.v1';
const DEG = Math.PI / 180;

export function installWorld(provider: ExtensibleProvider, controller: RenderSceneController): () => void {
  provider.impl = makeWorldProvider(provider.base);
  const visuals = new WorldVisuals(controller, provider, import.meta.env.BASE_URL);
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  const store = () => useAppStore.getState();
  const rig = controller.getCameraRig();
  const radiusUnits = (id: string, scale: 'real' | 'display') => SCALE_CONFIGS[scale].radiusToUnits(provider.getBody(id));

  let tour: { id: string; title: string; shots: readonly Shot[]; t: number; shot: number; settle: number } | null = null;
  let before: { orbits: boolean; labels: boolean } | null = null;

  const applyMode = (m: DisplayMode) => {
    const clean = m === 'immersive' || m === 'cinematic';
    if (clean && !before) {
      const s = controller.getState();
      before = { orbits: s.orbitsVisible, labels: s.labelsVisible };
      controller.command({ type: 'showOrbits', visible: false });
      controller.command({ type: 'showLabels', visible: false });
    } else if (!clean && before) {
      controller.command({ type: 'showOrbits', visible: m === 'science' ? true : before.orbits });
      controller.command({ type: 'showLabels', visible: m === 'science' ? true : before.labels });
      before = null;
    }
    document.body.dataset['worldMode'] = m;
  };

  const startShot = (s: Shot) => {
    const st = store();
    if (st.scaleMode !== s.scale) st.dispatch({ type: 'setScale', mode: s.scale });
    if (s.timeAtPeriapsisOffsetDays !== undefined) {
      const wb = findWorldBody(s.bodyId);
      if (wb) st.dispatch({ type: 'setTime', jdTdb: wb.periapsisJdTdb + s.timeAtPeriapsisOffsetDays });
    }
    if (s.daysPerSecond !== undefined) st.dispatch({ type: 'setTimeRate', daysPerSecond: s.daysPerSecond });
    st.dispatch({ type: 'setPaused', paused: false });
    st.dispatch({ type: 'focus', bodyId: s.bodyId });
  };

  const guidedFree = (): void => {
    // 由程式帶著飛：飛行面板收成一列，不擋住正在看的東西
    setFlightPadCollapsed(true);
    api.setCameraMode('free');
  };
  const nav = installNavigation(provider, controller, () => tour !== null);
  const sunRt = installSunRuntime(controller, { minimal: visuals.minimal, low: visuals.low, enterFree: guidedFree, notify, startEvent: (source) => eventRt.api.start(source) });
  const eventRt = installEventRuntime(provider, controller, { minimal: visuals.minimal, enterFree: guidedFree, notify, regionDir: sunRt.regionDir });
  const api: WorldApi = {
    visuals,
    provider,
    controller,
    event: eventRt.api,
    sun: sunRt.api,
    cameraMode: () => controller.getState().mode,
    setCameraMode(m) {
      api.stopTour();
      controller.command({ type: 'setCameraMode', mode: m });
      notify();
    },
    mode: () => visuals.settings.mode,
    setMode(m) {
      if (m !== 'cinematic') api.stopTour();
      visuals.settings.mode = m;
      applyMode(m);
      notify();
    },
    playTour(id) {
      const shots = id === 'grand' ? GRAND_TOUR_ORDER.flatMap((t) => TOURS.find((x) => x.id === t)?.shots ?? []) : TOURS.find((x) => x.id === id)?.shots;
      if (!shots?.length) return;
      if (!tour) nav.mark();
      visuals.settings.mode = 'cinematic';
      applyMode('cinematic');
      tour = { id, title: id === 'grand' ? '10 分鐘完整導覽' : (TOURS.find((x) => x.id === id)?.title ?? id), shots, t: 0, shot: -1, settle: 0 };
      notify();
    },
    stopTour() {
      if (!tour) return;
      tour = null;
      notify();
    },
    tourState() {
      if (!tour) return null;
      const total = tour.shots.reduce((a, s) => a + s.seconds, 0);
      return { id: tour.id, title: tour.title, caption: tour.shots[Math.max(0, tour.shot)]?.caption ?? '', progress: Math.min(1, tour.t / total) };
    },
    flyTo(bodyId) {
      api.stopTour();
      store().dispatch({ type: 'focus', bodyId, requestId: newNavRequestId() });
      // 抵達時從受光面看過去（相位角約 35°），避免剛好飛到夜側只看到一片黑
      if (bodyId !== 'sun') pendingLit = { id: bodyId, frames: 2 };
    },
    goBack() {
      api.stopTour();
      return nav.back() !== null;
    },
    canGoBack: () => useNavigation.getState().history.length > 0,
    captureView: () => (rig.activeFlight ? null : nav.capture()),
    goToView(v) {
      api.stopTour();
      return nav.goTo(v);
    },
    cancelFlight() {
      if (rig.activeFlight) rig.zoom(1);
    },
    bookmarks() {
      try {
        const raw = JSON.parse(localStorage.getItem(BOOKMARK_KEY) ?? '[]') as unknown;
        return Array.isArray(raw) ? (raw as Bookmark[]).filter((b) => typeof b?.name === 'string' && typeof b?.focusId === 'string') : [];
      } catch {
        return [];
      }
    },
    saveBookmark(name) {
      const st = store();
      const ev = useWorldEvent.getState();
      const view = nav.capture();
      const b: Bookmark = {
        name, focusId: st.focusId, scale: st.scaleMode, yawRad: view?.yawRad ?? rig.orbit.yawRad, pitchRad: view?.pitchRad ?? rig.orbit.pitchRad, distRadii: view?.distRadii ?? rig.orbit.distanceUnits / radiusUnits(st.focusId, st.scaleMode), jdTdb: st.simTimeJdTdb,
        ...(view && view.bodyId === st.focusId ? { view } : {}), schema: WORLD_STATE_SCHEMA, savedAtIso: new Date().toISOString(),
        ...(ev.startJdTdb !== null ? { event: { id: ev.id, tS: ev.tS, params: ev.params, startJdTdb: ev.startJdTdb, source: ev.source, earthDistanceRsun: ev.earthDistanceRsun } } : {}),
      };
      const all = [...api.bookmarks().filter((x) => x.name !== name), b].slice(-20);
      try {
        localStorage.setItem(BOOKMARK_KEY, JSON.stringify(all));
      } catch {
        /* 無法寫入（隱私模式）：收藏只存在本次工作階段的回傳值 */
      }
      notify();
      return b;
    },
    gotoBookmark(b, how = 'now') {
      api.stopTour();
      const st = store();
      // 舊收藏或資產缺失：天體不在目前目錄時不動作（安全恢復）
      if (!provider.listBodies().some((x) => x.id === b.focusId)) return;
      if (how === 'then') {
        if (Number.isFinite(b.jdTdb)) {
          st.dispatch({ type: 'setPaused', paused: true });
          st.dispatch({ type: 'setTime', jdTdb: b.jdTdb });
        }
        if (b.event) {
          const ev = useWorldEvent.getState();
          ev.setParams(b.event.params);
          ev.sync({ tS: b.event.tS, startJdTdb: b.event.startJdTdb ?? b.jdTdb, playing: false, source: b.event.source ?? null, ...(typeof b.event.earthDistanceRsun === 'number' ? { earthDistanceRsun: b.event.earthDistanceRsun } : {}) });
        }
      }
      nav.goTo(b.view?.bodyId === b.focusId ? b.view : { bodyId: b.focusId, scale: b.scale === 'real' ? 'real' : 'display', yawRad: b.yawRad, pitchRad: b.pitchRad, distRadii: b.distRadii }, true);
    },
    removeBookmark(name) {
      try {
        localStorage.setItem(BOOKMARK_KEY, JSON.stringify(api.bookmarks().filter((x) => x.name !== name)));
      } catch {
        /* 同上 */
      }
      notify();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };

  // 運鏡與抵達角度：在 world 圖層的每幀掛鉤之前執行（包住原掛鉤）
  const visualHook = controller.frameHook;
  let pendingLit: { id: string; frames: number } | null = null;
  controller.frameHook = (model, dt) => {
    if (pendingLit && model.focusId === pendingLit.id && --pendingLit.frames <= 0) {
      const body = model.bodies.find((x) => x.body.id === pendingLit!.id);
      const sun = model.bodies.find((x) => x.body.id === 'sun');
      if (body && sun) {
        const dx = sun.renderPosition.x - body.renderPosition.x;
        const dy = sun.renderPosition.y - body.renderPosition.y;
        const dz = sun.renderPosition.z - body.renderPosition.z;
        const d = Math.hypot(dx, dy, dz);
        if (d > 0) {
          rig.steerFlight(Math.atan2(dx, dz) + 35 * DEG, Math.max(-1.2, Math.min(1.2, Math.asin(dy / d) + 12 * DEG)));
        }
      }
      pendingLit = null;
    }
    if (tour) {
      tour.t += Math.min(dt, 0.1);
      const at = shotAt(tour.shots, tour.t);
      if (!at) {
        tour = null;
        notify();
      } else {
        const s = tour.shots[at.index] as Shot;
        if (at.index !== tour.shot) {
          tour.shot = at.index;
          tour.settle = 2;
          startShot(s);
          notify();
        } else if (tour.settle > 0) tour.settle -= 1;
        else {
          const k = ease(at.progress);
          rig.zoom(1);
          rig.orbit.yawRad = (s.yawDeg[0] + (s.yawDeg[1] - s.yawDeg[0]) * k) * DEG;
          rig.orbit.pitchRad = (s.pitchDeg[0] + (s.pitchDeg[1] - s.pitchDeg[0]) * k) * DEG;
          const r = radiusUnits(s.bodyId, s.scale);
          const target = r * Math.exp(Math.log(s.distRadii[0]) + (Math.log(s.distRadii[1]) - Math.log(s.distRadii[0])) * k);
          // 鏡頭切換時距離以指數趨近，避免瞬間跳動
          rig.orbit.distanceUnits += (target - rig.orbit.distanceUnits) * Math.min(1, dt * 2.5 + (at.progress > 0.25 ? 1 : 0));
        }
      }
    }
    sunRt.frame(model, dt);
    eventRt.frame(model, dt);
    visualHook?.(model, dt);
  };

  // 使用者輸入立即中止運鏡（保留自由控制）
  const canvas = controller.getInternals().renderer?.domElement;
  const cancel = () => api.stopTour();
  canvas?.addEventListener('pointerdown', cancel);
  canvas?.addEventListener('wheel', cancel, { passive: true });
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') api.stopTour();
  };
  window.addEventListener('keydown', onKey);

  const host = document.createElement('div');
  host.id = 'world-hud-host';
  document.body.appendChild(host);
  const root = createRoot(host);
  root.render(createElement(WorldHud, { api }));
  applyMode(visuals.settings.mode);
  window.__ASTRO_WORLD__ = api;
  const offRuntime = registerWorldRuntime({
    provider,
    controller,
    mode: () => visuals.settings.mode,
    layers: () => [visuals.settings.beltMode === 'teaching' ? 'belts-teaching' : 'belts-real', ...(visuals.settings.moonOrbits ? ['moon-orbits'] : []), ...(controller.getState().orbitsVisible ? ['orbits'] : []), ...(controller.getState().labelsVisible ? ['labels'] : [])],
    sunBand: () => useSunObserve.getState().band,
    sun: () => {
      const st = useSunObserve.getState();
      const r = sunRt.api.selectedRegion();
      const p = sunRt.api.probe();
      return {
        cutaway: st.cutaway.on,
        probe: st.cutaway.on ? { rOverR: p.rOverR, zone: p.zone, temperatureK: p.temperatureK, densityGCm3: p.densityGCm3 } : null,
        region: r ? { id: r.id, latitudeDeg: r.latitudeDeg, longitudeDeg: r.longitudeDeg, earthAngleDeg: r.earthAngleDeg, visibleFromEarth: r.visibleFromEarth, hitsEarth: r.hitsEarth } : null,
      };
    },
  });

  return () => {
    canvas?.removeEventListener('pointerdown', cancel);
    canvas?.removeEventListener('wheel', cancel);
    window.removeEventListener('keydown', onKey);
    offRuntime();
    root.unmount();
    host.remove();
    nav.dispose();
    eventRt.dispose();
    sunRt.dispose();
    visuals.dispose();
    controller.frameHook = null;
    provider.impl = provider.base;
    delete document.body.dataset['worldMode'];
    if (window.__ASTRO_WORLD__ === api) delete window.__ASTRO_WORLD__;
  };
}
