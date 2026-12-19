import { useAppStore } from '../app/store';
import type { EphemerisProvider } from '../contracts/ephemeris';
import { julianDateTdbToDate } from '../core/time';
import type { CelestialBody } from '../core/types';
import type { RenderSceneController } from '../render/sceneController';
import { SCALE_CONFIGS } from '../render/renderSpace';
import { useLabStore } from '../spacelab/labStore';
import { useRouteStore } from '../spacelab/routeStore';
import { useWorldEvent, type WorldEventParams } from './worldEvent';

/**
 * 世界狀態快照（Batch E1；不依賴 three）。
 *
 * 世界只有一份狀態，分散在既有的幾個來源：app store（時間、焦點、尺度）、相機控制器、SpaceLab 路由、
 * 世界事件（world/worldEvent）、顯示模式。這裡把它們讀成一份**精簡、可序列化**的快照，給助手、書籤與測試使用。
 * - 只在呼叫時組裝（助手送出問題、存書籤時），不是每幀建立。
 * - `version` 只在「有意義的狀態」改變時遞增（焦點、頁面、事件、對照、模式、尺度）；時間流動不算，
 *   所以連續播放時助手的回答不會因為時鐘前進而被判定過期，快照另外帶 `jdTdb` 時間戳。
 * - 快照描述的是狀態，不是畫面像素。
 */
export const WORLD_STATE_SCHEMA = 2;

export interface WorldSnapshot {
  readonly schema: number;
  readonly version: number;
  /** SpaceLab 頁面 id；主畫面為 'world'。 */
  readonly page: string;
  readonly mode: string | null;
  readonly jdTdb: number;
  readonly utcIso: string;
  readonly daysPerSecond: number;
  readonly paused: boolean;
  readonly focusId: string;
  readonly focusName: string;
  readonly parentId: string | null;
  readonly selectedId: string | null;
  readonly previousFocusIds: readonly string[];
  readonly scaleMode: 'real' | 'display';
  readonly frame: 'ICRF';
  readonly centerId: 'sun';
  readonly focusSunDistanceKm: number | null;
  readonly focusParentDistanceKm: number | null;
  readonly camera: { readonly mode: 'orbit' | 'free'; readonly altitudeKm: number | null; readonly nearestId: string | null; readonly nearestDistanceKm: number | null; readonly rollDeg: number | null } | null;
  readonly event: {
    readonly id: string;
    readonly tS: number;
    readonly playing: boolean;
    readonly params: WorldEventParams;
    readonly startJdTdb: number | null;
    readonly earthDistanceRsun: number | null;
    readonly sourceRegionId: string | null;
    readonly earthAngleDeg: number | null;
    readonly hitsEarth: boolean;
    readonly clientStandoffRe: number | null;
    readonly clientStage: string | null;
    readonly synced: boolean | null;
  } | null;
  readonly comparison: { readonly changedKey: string; readonly tS: number; readonly active: 'a' | 'b'; readonly aEventId: string; readonly bEventId: string; readonly a: { readonly label: string; readonly params: WorldEventParams }; readonly b: { readonly label: string; readonly params: WorldEventParams } } | null;
  /** 日心 ICRF 位置（km）：焦點、母體、選取、最近觀察過與呼叫端指定的天體；助教後端用來算任意兩者的物理距離。 */
  readonly positionsKm: Readonly<Record<string, readonly [number, number, number]>>;
  readonly layers: readonly string[];
  readonly sunBand: string | null;
  /** 主世界太陽觀測：剖面是否開啟、探針讀值（Model S 內插）、選取的活動區與它相對地球的幾何。 */
  readonly sun: SunSceneState | null;
  readonly learningLevel: 'basic' | 'advanced' | 'derivation';
  readonly moduleId: string | null;
}

export interface SunSceneState {
  readonly cutaway: boolean;
  readonly probe: { readonly rOverR: number; readonly zone: string; readonly temperatureK: number; readonly densityGCm3: number } | null;
  readonly region: { readonly id: string; readonly latitudeDeg: number; readonly longitudeDeg: number; readonly earthAngleDeg: number; readonly visibleFromEarth: boolean; readonly hitsEarth: boolean } | null;
}

interface Runtime {
  readonly provider: EphemerisProvider;
  readonly controller: RenderSceneController | null;
  readonly mode: () => string;
  readonly layers: () => string[];
  readonly sunBand: () => string | null;
  readonly sun?: () => SunSceneState;
}

let runtime: Runtime | null = null;
let version = 0;
let lastKey = '';
const previous: string[] = [];
let lastFocus: string | null = null;
let unsub: (() => void) | null = null;

/** 由世界層安裝時註冊（同一個 provider 與正式控制器）；回傳解除函式。 */
export function registerWorldRuntime(r: Runtime): () => void {
  runtime = r;
  lastFocus = useAppStore.getState().focusId;
  unsub?.();
  unsub = useAppStore.subscribe((s) => {
    if (s.focusId !== lastFocus) {
      if (lastFocus) {
        const i = previous.indexOf(lastFocus);
        if (i >= 0) previous.splice(i, 1);
        previous.unshift(lastFocus);
        previous.length = Math.min(previous.length, 6);
      }
      lastFocus = s.focusId;
    }
  });
  return () => {
    unsub?.();
    unsub = null;
    if (runtime === r) runtime = null;
  };
}

/** 最近觀察過的天體（不含目前焦點），新到舊。 */
export const previousFocusIds = (): readonly string[] => previous.filter((id) => id !== useAppStore.getState().focusId);

const PAGE_MODULE: Readonly<Record<string, string>> = { interior: 'M1', 'solar-lab': 'M2', sunspots: 'M3', 'solar-wind': 'M4', magnetosphere: 'M5', 'space-weather': 'M8', 'aurora-ionosphere': 'M7' };

const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function stateKm(provider: EphemerisProvider, id: string, jdTdb: number): { x: number; y: number; z: number } | null {
  try {
    return provider.getState(id, jdTdb).positionKm;
  } catch {
    return null;
  }
}

/** 相機附近最近的天體與距離（km；以場景單位換算，展示尺度下只供參考）。 */
export function nearestBody(): { id: string; name: string; surfaceKm: number; centreKm: number } | null {
  const r = runtime;
  const c = r?.controller;
  if (!r || !c) return null;
  const { camera, bodies } = c.getInternals();
  if (!camera) return null;
  const st = useAppStore.getState();
  const cfg = SCALE_CONFIGS[st.scaleMode];
  let best: { id: string; name: string; surfaceKm: number; centreKm: number } | null = null;
  for (const [id, o] of bodies) {
    // 相機永遠在渲染原點：天體節點的位置長度就是到相機的距離
    const d = o.group.position.length();
    let body: CelestialBody | undefined;
    try {
      body = r.provider.getBody(id);
    } catch {
      body = undefined;
    }
    if (!body) continue;
    const surface = Math.max(0, d - cfg.radiusToUnits(body)) * cfg.kmPerUnit;
    if (!best || surface < best.surfaceKm) best = { id, name: body.name.zhTW, surfaceKm: surface, centreKm: d * cfg.kmPerUnit };
  }
  return best;
}

export function worldSnapshot(extraIds: readonly string[] = []): WorldSnapshot {
  const app = useAppStore.getState();
  const page = useRouteStore.getState().page ?? 'world';
  const ev = useWorldEvent.getState();
  const r = runtime;
  let body: CelestialBody | undefined;
  try {
    body = r?.provider.getBody(app.focusId);
  } catch {
    body = undefined;
  }
  const parentId = body?.parentId ?? null;
  const pos = r ? stateKm(r.provider, app.focusId, app.simTimeJdTdb) : null;
  const sun = r ? stateKm(r.provider, 'sun', app.simTimeJdTdb) : null;
  const par = r && parentId ? stateKm(r.provider, parentId, app.simTimeJdTdb) : null;
  const mode = r?.mode() ?? null;
  const camState = r?.controller?.getState();
  const flight = r?.controller?.getFlightState() ?? null;
  const near = nearestBody();
  // 事件只在「曾經開啟過」之後才算世界的一部分
  const hasEvent = ev.startJdTdb !== null;
  const key = [app.focusId, page, hasEvent ? ev.id : '', ev.comparison ? `${ev.comparison.a.eventId}|${ev.comparison.b.eventId}` : '', mode, app.scaleMode].join('~');
  if (key !== lastKey) {
    lastKey = key;
    version += 1;
  }
  const positionsKm: Record<string, readonly [number, number, number]> = {};
  if (r && sun) {
    for (const id of [app.focusId, parentId, app.selectedId, ...previousFocusIds(), ...extraIds, 'earth']) {
      if (!id || id === 'sun' || positionsKm[id] || Object.keys(positionsKm).length >= 20 || !/^[a-z0-9-]{1,32}$/.test(id)) continue;
      const p = stateKm(r.provider, id, app.simTimeJdTdb);
      if (p && Number.isFinite(p.x + p.y + p.z)) positionsKm[id] = [p.x - sun.x, p.y - sun.y, p.z - sun.z];
    }
  }
  let utcIso = '';
  try {
    utcIso = julianDateTdbToDate(app.simTimeJdTdb).toISOString().slice(0, 19);
  } catch {
    utcIso = '';
  }
  return {
    schema: WORLD_STATE_SCHEMA,
    version,
    page,
    mode,
    jdTdb: app.simTimeJdTdb,
    utcIso,
    daysPerSecond: app.timeRateDaysPerSecond,
    paused: app.paused,
    focusId: app.focusId,
    focusName: body?.name.zhTW ?? app.focusId,
    parentId,
    selectedId: app.selectedId,
    previousFocusIds: previousFocusIds(),
    scaleMode: app.scaleMode,
    frame: 'ICRF',
    centerId: 'sun',
    focusSunDistanceKm: pos && sun && app.focusId !== 'sun' ? dist(pos, sun) : null,
    focusParentDistanceKm: pos && par && parentId !== 'sun' ? dist(pos, par) : null,
    camera: camState ? { mode: camState.mode, altitudeKm: near && near.id === app.focusId ? near.surfaceKm : null, nearestId: near?.id ?? null, nearestDistanceKm: near?.surfaceKm ?? null, rollDeg: flight ? Math.round(flight.rollDeg * 10) / 10 : null } : null,
    event: hasEvent
      ? { id: ev.id, tS: Math.round(ev.tS * 100) / 100, playing: ev.playing, params: ev.params, startJdTdb: ev.startJdTdb, earthDistanceRsun: ev.earthDistanceRsun, sourceRegionId: ev.source?.regionId ?? null, earthAngleDeg: ev.source?.earthAngleDeg ?? null, hitsEarth: ev.source?.hitsEarth ?? true, clientStandoffRe: ev.live?.standoffRe ?? null, clientStage: ev.live?.stage ?? null, synced: ev.live?.synced ?? null }
      : null,
    comparison: ev.comparison ? { changedKey: ev.comparison.changedKey, tS: Math.round(ev.tS * 100) / 100, active: ev.comparison.active, aEventId: ev.comparison.a.eventId, bEventId: ev.comparison.b.eventId, a: { label: ev.comparison.a.label, params: ev.comparison.a.params }, b: { label: ev.comparison.b.label, params: ev.comparison.b.params } } : null,
    positionsKm,
    layers: r?.layers() ?? [],
    sunBand: r?.sunBand() ?? null,
    sun: r?.sun?.() ?? null,
    learningLevel: useLabStore.getState().learningLevel,
    moduleId: PAGE_MODULE[page] ?? null,
  };
}

/** 送給後端助教的精簡欄位（去掉 null；欄位名稱與 server/app/tutor/scene.py 相同）。 */
export function sceneForTutor(s: WorldSnapshot = worldSnapshot()): Record<string, unknown> {
  const out: Record<string, unknown> = {
    version: s.version,
    page: s.page,
    jdTdb: s.jdTdb,
    utcIso: s.utcIso || undefined,
    daysPerSecond: Math.max(-4000, Math.min(4000, s.daysPerSecond)),
    paused: s.paused,
    focusId: s.focusId,
    previousFocusIds: s.previousFocusIds.slice(0, 6),
    scaleMode: s.scaleMode,
    layers: s.layers.slice(0, 24),
    learningLevel: s.learningLevel,
  };
  if (s.mode) out.mode = s.mode;
  if (s.selectedId) out.selectedId = s.selectedId;
  if (s.focusSunDistanceKm !== null) out.focusSunDistanceKm = s.focusSunDistanceKm;
  if (s.focusParentDistanceKm !== null) out.focusParentDistanceKm = s.focusParentDistanceKm;
  if (s.camera) {
    const c: Record<string, unknown> = { mode: s.camera.mode };
    if (s.camera.nearestDistanceKm !== null) c.altitudeKm = s.camera.nearestDistanceKm;
    if (s.camera.nearestId) c.nearestId = s.camera.nearestId;
    if (s.camera.rollDeg !== null) c.rollDeg = s.camera.rollDeg;
    out.camera = c;
  }
  if (s.event) {
    const e: Record<string, unknown> = { id: s.event.id, tS: s.event.tS, playing: s.event.playing, params: s.event.params };
    if (s.event.startJdTdb !== null) e.startJdTdb = s.event.startJdTdb;
    if (s.event.earthDistanceRsun !== null) e.earthDistanceRsun = s.event.earthDistanceRsun;
    if (s.event.clientStandoffRe !== null) e.clientStandoffRe = s.event.clientStandoffRe;
    if (s.event.clientStage) e.clientStage = s.event.clientStage;
    if (s.event.synced !== null) e.synced = s.event.synced;
    if (s.event.sourceRegionId) e.sourceRegionId = s.event.sourceRegionId;
    if (s.event.earthAngleDeg !== null) e.earthAngleDeg = s.event.earthAngleDeg;
    if (!s.event.hitsEarth) e.hitsEarth = false;
    out.event = e;
  }
  if (s.comparison) out.comparison = s.comparison;
  if (Object.keys(s.positionsKm).length > 0) out.positionsKm = s.positionsKm;
  if (s.sunBand && (s.focusId === 'sun' || s.sunBand !== 'white' || s.sun?.cutaway || s.sun?.region)) out.sunBand = s.sunBand;
  if (s.sun && (s.sun.cutaway || s.sun.region)) {
    const sun: Record<string, unknown> = { cutaway: s.sun.cutaway };
    if (s.sun.probe) sun.probe = s.sun.probe;
    if (s.sun.region && Number.isFinite(s.sun.region.earthAngleDeg)) sun.region = s.sun.region;
    out.sun = sun;
  }
  if (s.moduleId) out.moduleId = s.moduleId;
  return out;
}

/** 依量級選擇合適的距離單位。 */
export function formatDistanceKm(km: number): string {
  if (!Number.isFinite(km)) return '—';
  const au = km / 1.495978707e8;
  if (au >= 0.01) return `${au.toFixed(au >= 10 ? 1 : 3)} AU`;
  if (km >= 1e6) return `${(km / 1e6).toFixed(2)} 百萬 km`;
  if (km >= 100) return `${Math.round(km).toLocaleString('en-US')} km`;
  return `${km.toFixed(1)} km`;
}
