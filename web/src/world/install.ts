import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useAppStore } from '../app/store';
import type { ExtensibleProvider } from '../ephemeris/extensible';
import type { RenderSceneController } from '../render/sceneController';
import { SCALE_CONFIGS } from '../render/renderSpace';
import { ease, shotAt, TOURS, GRAND_TOUR_ORDER, type Shot } from './tours';
import { WorldVisuals, type DisplayMode } from './visuals/worldVisuals';
import { findWorldBody, makeWorldProvider } from './worldCatalog';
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
}

export interface WorldApi {
  readonly visuals: WorldVisuals;
  readonly provider: ExtensibleProvider;
  mode(): DisplayMode;
  setMode(m: DisplayMode): void;
  playTour(id: string): void;
  stopTour(): void;
  tourState(): { id: string; title: string; caption: string; progress: number } | null;
  flyTo(bodyId: string): void;
  saveBookmark(name: string): Bookmark;
  bookmarks(): Bookmark[];
  gotoBookmark(b: Bookmark): void;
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

  const api: WorldApi = {
    visuals,
    provider,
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
      store().dispatch({ type: 'focus', bodyId });
      // 抵達時從受光面看過去（相位角約 35°），避免剛好飛到夜側只看到一片黑
      if (bodyId !== 'sun') pendingLit = { id: bodyId, frames: 2 };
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
      const b: Bookmark = { name, focusId: st.focusId, scale: st.scaleMode, yawRad: rig.orbit.yawRad, pitchRad: rig.orbit.pitchRad, distRadii: rig.orbit.distanceUnits / radiusUnits(st.focusId, st.scaleMode), jdTdb: st.simTimeJdTdb };
      const all = [...api.bookmarks().filter((x) => x.name !== name), b].slice(-20);
      try {
        localStorage.setItem(BOOKMARK_KEY, JSON.stringify(all));
      } catch {
        /* 無法寫入（隱私模式）：收藏只存在本次工作階段的回傳值 */
      }
      notify();
      return b;
    },
    gotoBookmark(b) {
      api.stopTour();
      const st = store();
      if (!provider.listBodies().some((x) => x.id === b.focusId)) return;
      if (st.scaleMode !== b.scale) st.dispatch({ type: 'setScale', mode: b.scale });
      st.dispatch({ type: 'focus', bodyId: b.focusId });
      pendingPose = { yaw: b.yawRad, pitch: b.pitchRad, distRadii: b.distRadii, scale: b.scale, id: b.focusId, frames: 3 };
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

  let pendingPose: { yaw: number; pitch: number; distRadii: number; scale: 'real' | 'display'; id: string; frames: number } | null = null;

  // 運鏡與收藏的相機姿態：在 world 圖層的每幀掛鉤之前執行（包住原掛鉤）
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
          rig.orbit.yawRad = Math.atan2(dx, dz) + 35 * DEG;
          rig.orbit.pitchRad = Math.max(-1.2, Math.min(1.2, Math.asin(dy / d) + 12 * DEG));
        }
      }
      pendingLit = null;
    }
    if (pendingPose && --pendingPose.frames <= 0) {
      rig.zoom(1); // 取消飛行的距離補間，改用收藏的距離
      rig.orbit.yawRad = pendingPose.yaw;
      rig.orbit.pitchRad = pendingPose.pitch;
      rig.orbit.distanceUnits = pendingPose.distRadii * radiusUnits(pendingPose.id, pendingPose.scale);
      pendingPose = null;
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

  return () => {
    canvas?.removeEventListener('pointerdown', cancel);
    canvas?.removeEventListener('wheel', cancel);
    window.removeEventListener('keydown', onKey);
    root.unmount();
    host.remove();
    visuals.dispose();
    controller.frameHook = null;
    provider.impl = provider.base;
    delete document.body.dataset['worldMode'];
    if (window.__ASTRO_WORLD__ === api) delete window.__ASTRO_WORLD__;
  };
}
