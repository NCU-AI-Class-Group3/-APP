import { useAppStore } from '../app/store';
import type { RenderSceneController } from '../render/sceneController';
import type { FrameModel } from '../render/sceneLogic';
import { interior } from '../science';
import { describeGeometry, regionGeometry, buildRegions, type RegionGeometry, type RegionInfo } from './activeRegions';
import { sunObserveActive, useSunObserve, type SunBand, type SunCutaway } from './sunObserveState';
import type { SunObserve } from './visuals/sunObserve';
import { useWorldEvent, type EventSource } from './worldEvent';

/**
 * 主世界太陽觀測的執行期（E–L 17:00 輪）：把 sunObserveState 的狀態套到既有的太陽上。
 *
 * - 觀測模組（world/visuals/sunObserve.ts）只在需要時動態載入：切到 Hα／EUV、開剖面、選活動區或打開太陽面板。
 *   軟體渲染的最小路徑不載入繪製，但活動區清單、幾何判定與讀值照常可用。
 * - 剖面的切口方向在「開啟的那一刻」決定：有選取活動區就讓該區落在切口邊緣（表面現象與其下方的內部同框），
 *   否則朝向相機。之後相機可自由移動；關閉剖面不移動相機、不改時鐘與觀測模式。
 * - 從活動區啟動 CME：噴發方向＝當下該活動區的徑向；與日地連線夾角小於半張角才會掃過地球（見 activeRegions.ts 的限制）。
 */
export interface RegionView extends RegionInfo, RegionGeometry {
  readonly selected: boolean;
  /** 一句話的幾何說明（給介面與助教）。 */
  readonly summary: string;
}

export interface ProbeReading {
  readonly rOverR: number;
  readonly zone: 'core' | 'radiative' | 'convective';
  readonly zoneLabel: string;
  readonly temperatureK: number;
  readonly densityGCm3: number;
  readonly pressureDynCm2: number;
  /** 這一層主要的能量傳遞方式。 */
  readonly transport: string;
}

export interface WorldSunApi {
  band(): SunBand;
  setBand(b: SunBand): void;
  cutaway(): SunCutaway;
  setCutaway(p: Partial<SunCutaway>): void;
  /** 活動區清單（含此刻相對地球的幾何）；太陽尚未建立時為空。 */
  regions(): RegionView[];
  selectedRegion(): RegionView | null;
  selectRegion(id: string | null): void;
  /** 自由飛行到活動區上空（看向該區）；回傳是否找得到。 */
  gotoRegion(id: string): boolean;
  /** 從指定活動區啟動教學 CME；回傳來源資訊（找不到活動區回傳 null）。 */
  launchFrom(id: string): EventSource | null;
  probe(): ProbeReading;
  /** 還原白光、關閉剖面。 */
  reset(): void;
  /** 繪製狀態（測試與驗收用）：觀測模組是否已載入、疊層與切面是否可見。 */
  stats(): { loaded: boolean; minimal: boolean; band: SunBand; overlayVisible: boolean; cutawayOpen: boolean; cutFaces: number; markersVisible: number; regions: number };
  /** 太陽面板開啟時呼叫：預先載入觀測模組並顯示活動區標示。 */
  setPanelOpen(open: boolean): void;
}

const ZONE_LABEL = { core: '核心', radiative: '輻射層', convective: '對流層' } as const;
const TRANSPORT = { core: '氫融合產生能量；以輻射向外傳遞', radiative: '輻射擴散：光子被吸收、再發射，隨機行走向外（示意）', convective: '對流：熱電漿上升、冷卻後下沉' } as const;

export function probeAt(rOverR: number): ProbeReading {
  const r = Math.min(1, Math.max(0, Number.isFinite(rOverR) ? rOverR : 0));
  const row = interior.interiorAt(r);
  const zone = interior.interiorZone(r);
  return { rOverR: r, zone, zoneLabel: ZONE_LABEL[zone], temperatureK: row.temperatureK, densityGCm3: row.densityGCm3, pressureDynCm2: row.pressureDynCm2, transport: TRANSPORT[zone] };
}

export function installSunRuntime(controller: RenderSceneController, opts: { minimal: boolean; low: boolean; enterFree: () => void; notify: () => void; startEvent: (source: EventSource) => void }) {
  const rig = controller.getCameraRig();
  let observe: SunObserve | null = null;
  let loading = false;
  let panelOpen = false;
  let timeS = 0;
  let gotoPending: string | null = null;
  let applied = { band: '' as string, cut: '', region: '' as string | null, markers: false };
  let cutAnchor: { phi: number; edge: boolean } | null = null;
  let last: { sun: { x: number; y: number; z: number }; earth: { x: number; y: number; z: number }; sunRadiusUnits: number } | null = null;
  let regionCache: RegionInfo[] | null = null;
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

  const baseRegions = (): RegionInfo[] => {
    if (regionCache) return regionCache;
    const sun = controller.getSunVisual();
    if (!sun) return [];
    regionCache = buildRegions(sun.spotLayout);
    return regionCache;
  };

  /** 活動區此刻的徑向（場景座標軸）：太陽網格的世界旋轉作用在本體座標的方向上。 */
  const regionDir = (id: string): { x: number; y: number; z: number } | null => {
    const r = baseRegions().find((x) => x.id === id);
    const mesh = controller.getSunVisual()?.mesh;
    if (!r || !mesh) return null;
    const e = mesh.matrixWorld.elements;
    const [x, y, z] = r.dirBody;
    // matrixWorld 的 3×3 部分＝旋轉×等比縮放；取方向後正規化
    const vx = e[0]! * x + e[4]! * y + e[8]! * z;
    const vy = e[1]! * x + e[5]! * y + e[9]! * z;
    const vz = e[2]! * x + e[6]! * y + e[10]! * z;
    const n = Math.hypot(vx, vy, vz);
    return n > 0 ? { x: vx / n, y: vy / n, z: vz / n } : null;
  };

  const sunToEarth = (): { x: number; y: number; z: number } | null => (last ? { x: last.earth.x - last.sun.x, y: last.earth.y - last.sun.y, z: last.earth.z - last.sun.z } : null);

  const view = (r: RegionInfo): RegionView => {
    const half = useWorldEvent.getState().params.halfWidthDeg;
    const d = regionDir(r.id);
    const se = sunToEarth();
    const g: RegionGeometry = d && se ? regionGeometry(d, se, half) : { earthAngleDeg: Number.NaN, visibleFromEarth: false, hitsEarth: false };
    return { ...r, ...g, selected: useSunObserve.getState().regionId === r.id, summary: describeGeometry(g, half) };
  };

  const ensureLoaded = (): void => {
    if (observe || loading || opts.minimal) return;
    const sun = controller.getSunVisual();
    if (!sun?.mesh) return;
    loading = true;
    void import('./visuals/sunObserve').then(
      (m) => {
        loading = false;
        const s = controller.getSunVisual();
        if (!s?.mesh || observe) return;
        observe = new m.SunObserve(s, opts.low);
        observe.setZones(interior.CORE_OUTER_R.value, interior.CONVECTION_ZONE_BASE_R.value);
        applied = { band: '', cut: '', region: '', markers: false };
        opts.notify();
      },
      () => {
        loading = false;
      },
    );
  };

  const api: WorldSunApi = {
    band: () => useSunObserve.getState().band,
    setBand(b) {
      useSunObserve.getState().setBand(b);
      opts.notify();
    },
    cutaway: () => useSunObserve.getState().cutaway,
    setCutaway(p) {
      useSunObserve.getState().setCutaway(p);
      opts.notify();
    },
    regions: () => baseRegions().map(view),
    selectedRegion() {
      const id = useSunObserve.getState().regionId;
      const r = id ? baseRegions().find((x) => x.id === id) : undefined;
      return r ? view(r) : null;
    },
    selectRegion(id) {
      useSunObserve.getState().selectRegion(id && baseRegions().some((r) => r.id === id) ? id : null);
      opts.notify();
    },
    gotoRegion(id) {
      if (!baseRegions().some((r) => r.id === id)) return false;
      useSunObserve.getState().selectRegion(id);
      if (useAppStore.getState().focusId !== 'sun') useAppStore.getState().dispatch({ type: 'focus', bodyId: 'sun' });
      if (controller.getState().mode !== 'free') opts.enterFree();
      gotoPending = id;
      opts.notify();
      return true;
    },
    launchFrom(id) {
      const d = regionDir(id);
      const se = sunToEarth();
      if (!d || !se) return null;
      const g = regionGeometry(d, se, useWorldEvent.getState().params.halfWidthDeg);
      const source: EventSource = { regionId: id, dirScene: [d.x, d.y, d.z], earthAngleDeg: Math.round(g.earthAngleDeg * 10) / 10, hitsEarth: g.hitsEarth };
      useSunObserve.getState().selectRegion(id);
      opts.startEvent(source);
      opts.notify();
      return source;
    },
    probe: () => probeAt(useSunObserve.getState().cutaway.probeR),
    reset() {
      useSunObserve.getState().reset();
      opts.notify();
    },
    stats() {
      const s = observe?.stats();
      return { loaded: observe !== null, minimal: opts.minimal, band: useSunObserve.getState().band, overlayVisible: s?.overlayVisible ?? false, cutawayOpen: s?.cutawayOpen ?? false, cutFaces: s?.cutFaces ?? 0, markersVisible: s?.markersVisible ?? 0, regions: baseRegions().length };
    },
    setPanelOpen(open) {
      panelOpen = open;
      opts.notify();
    },
  };

  const frame = (model: FrameModel, dtS: number): void => {
    const sunB = model.bodies.find((b) => b.body.id === 'sun');
    const earthB = model.bodies.find((b) => b.body.id === 'earth');
    if (sunB && earthB) last = { sun: sunB.renderPosition, earth: earthB.renderPosition, sunRadiusUnits: sunB.radiusUnits };
    const st = useSunObserve.getState();
    const src = useWorldEvent.getState().source;
    if (sunObserveActive(st) || panelOpen || src) ensureLoaded();

    if (gotoPending && model.mode === 'free' && sunB) {
      // 活動區上空 1.3 個太陽半徑、略偏一側：看得到該區與日面邊緣的曲率
      const d = regionDir(gotoPending);
      gotoPending = null;
      if (d) {
        const s = sunB.renderPosition;
        const R = sunB.radiusUnits;
        const sl = Math.hypot(d.z, d.x) || 1;
        const side = { x: -d.z / sl, y: 0, z: d.x / sl };
        const cam = rig.fly.positionUnits;
        const srcW = { x: cam.x + s.x + d.x * R, y: cam.y + s.y + d.y * R, z: cam.z + s.z + d.z * R };
        rig.fly.positionUnits = { x: srcW.x + (d.x * 1.3 + side.x * 0.45) * R, y: srcW.y + (d.y * 1.3 + 0.3) * R, z: srcW.z + (d.z * 1.3 + side.z * 0.45) * R };
        rig.fly.lookToward(srcW);
      }
    }
    if (!observe) return;
    timeS += Math.min(dtS, 0.1);
    if (applied.band !== st.band) {
      observe.setBand(st.band);
      applied.band = st.band;
    }
    const c = st.cutaway;
    const cutKey = `${c.on}|${c.wedgeDeg}|${c.energy}|${c.probeR}`;
    if (applied.cut !== cutKey) {
      if (c.on && !cutAnchor) {
        const phiRegion = st.regionId ? observe.bodyPhiOfRegion(st.regionId) : null;
        // 相機在渲染原點：從太陽指向相機的方向是 −(太陽的渲染位置)
        cutAnchor = phiRegion !== null ? { phi: phiRegion, edge: true } : { phi: sunB ? observe.bodyPhiOfWorldDir({ x: -sunB.renderPosition.x, y: -sunB.renderPosition.y, z: -sunB.renderPosition.z }) : 0, edge: false };
      }
      if (!c.on) cutAnchor = null;
      const w = (c.wedgeDeg * Math.PI) / 180;
      observe.setCutaway(c, cutAnchor ? (cutAnchor.edge ? cutAnchor.phi + w / 2 + 0.07 : cutAnchor.phi) : 0);
      applied.cut = cutKey;
    }
    const wantMarkers = (st.markers && (panelOpen || st.regionId !== null)) || src !== null;
    if (applied.region !== st.regionId || applied.markers !== wantMarkers) {
      observe.setMarkers(st.markers && panelOpen, st.regionId ?? src?.regionId ?? null);
      applied.region = st.regionId;
      applied.markers = wantMarkers;
    }
    observe.update(timeS, reduced);
  };

  return {
    api,
    frame,
    regionDir,
    dispose: () => {
      observe?.dispose();
      observe = null;
    },
  };
}
