import { create } from 'zustand';
import { useAppStore } from '../app/store';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { FlightReason } from '../contracts/scene';
import { convertRadii, SCALE_CONFIGS } from '../render/renderSpace';
import type { RenderSceneController } from '../render/sceneController';
import type { ViewPose } from '../render/camera/cameraController';

/**
 * 導航狀態的唯一來源（E 主線；修正 EL-32「被取代的舊航程沒有標示已取消」）。
 *
 * - 狀態只由場景的 flight 事件推進：started → running，arrived／cancelled／failed 是終點。沒有收到 arrived 就不是抵達。
 * - 任何時刻最多一段有效航程（`trip`）；新的航程開始時，舊的已經以 cancelled(superseded) 結束並記在 `ended`。
 * - 主畫面的導航列與助教都讀這裡，不各自推測，所以不會同時出現兩個矛盾的航程。
 * - `history`：出發前「停穩的」觀察姿態；返回時回到同一個焦點、角度、距離（或自由飛行的位置與滾轉），不只是換焦點。
 */
export type TripStatus = 'running' | 'arrived' | 'cancelled' | 'failed';

export interface Trip {
  readonly id: number;
  readonly bodyId: string;
  readonly name: string;
  readonly status: TripStatus;
  readonly reason?: FlightReason;
}

/** 與尺度無關的觀察姿態（距離以焦點半徑計）。 */
export interface SavedView {
  readonly bodyId: string;
  readonly scale: 'real' | 'display';
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly distRadii: number;
  readonly panRadii?: readonly [number, number, number];
  readonly free?: { readonly yawRad: number; readonly pitchRad: number; readonly rollRad: number };
}

interface NavState {
  readonly trip: Trip | null;
  /** 最近結束的航程（新到舊，最多 8 筆）。 */
  readonly ended: readonly Trip[];
  /** 可以返回的觀察位置（舊到新，最多 12 筆）。 */
  readonly history: readonly SavedView[];
}

export const useNavigation = create<NavState>(() => ({ trip: null, ended: [], history: [] }));

const REASON: Readonly<Record<FlightReason, string>> = {
  superseded: '改飛往別的目標',
  'user-input': '你手動操作了相機',
  'scale-changed': '切換了尺度，鏡頭已直接對準目的地',
  reset: '相機已重設',
  disposed: '場景已關閉',
  'unknown-body': '場景找不到這個天體',
  'out-of-range': '超出星曆有效範圍',
};

/** 給人看的一句話；沒有航程回傳 null。`next`：取代它的新目標名稱。 */
export function tripText(t: Trip, next?: string): string {
  switch (t.status) {
    case 'running':
      return `飛往${t.name}…`;
    case 'arrived':
      return `已抵達${t.name}`;
    case 'cancelled':
      return `飛往${t.name}的航程已取消：${t.reason === 'superseded' && next ? `途中改飛往${next}` : t.reason ? REASON[t.reason] : '原因未提供'}`;
    case 'failed':
      return `無法飛往${t.name}：${t.reason ? REASON[t.reason] : '原因未提供'}`;
  }
}

/**
 * 等某段航程結束。只看 `afterId` 之後開始、目標相符的航程；期間先開始了別的航程就視為被取代（`next` 是新目標）。
 * 逾時（場景沒有在跑、一直沒有結果）回傳 null——呼叫端不得當成抵達。
 */
export function whenTripEnds(target: { readonly bodyId: string; readonly name: string }, afterId: number, cb: (t: Trip | null, next?: string) => void, timeoutMs = 45000): () => void {
  const { bodyId, name } = target;
  let mine: number | null = null;
  let done = false;
  const finish = (t: Trip | null, next?: string): void => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    off();
    cb(t, next);
  };
  const check = (): void => {
    if (done) return;
    const { trip, ended } = useNavigation.getState();
    const all = [...[...ended].reverse(), ...(trip ? [trip] : [])].filter((t) => t.id > afterId);
    mine ??= all.find((t) => t.bodyId === bodyId)?.id ?? null;
    const me = all.find((t) => t.id === mine);
    const later = all.find((t) => (me ? t.id > me.id : t.bodyId !== bodyId));
    if (me && me.status !== 'running') {
      // 被取代的那一刻新的航程還沒開始：等到知道新目標再回報，訊息才講得出改去哪裡
      if (me.status === 'cancelled' && me.reason === 'superseded' && !later) return;
      finish(me, later?.name);
    } else if (!me && later) finish({ id: later.id, bodyId, name, status: 'cancelled', reason: 'superseded' }, later.name);
  };
  const off = useNavigation.subscribe(check);
  const timer = setTimeout(() => finish(null), timeoutMs);
  queueMicrotask(check); // 呼叫端要先拿到解除函式，結果一律非同步回報
  return () => {
    done = true;
    clearTimeout(timer);
    off();
  };
}

export interface NavigationApi {
  /** 記下目前的觀察位置（運鏡開始前）。 */
  mark(): void;
  /** 目前的觀察姿態。 */
  capture(): SavedView | null;
  /** 飛回一個觀察姿態（保留目前的尺度；`exactScale`＝連尺度一起恢復）。天體不在目錄時回傳 false、不動作。 */
  goTo(v: SavedView, exactScale?: boolean): boolean;
  /** 返回上一個停穩的觀察位置。 */
  back(): SavedView | null;
  dispose(): void;
}

let seq = 0;
/** 目前最新的航程編號；配合 `whenTripEnds(…, afterId)` 只等之後開始的航程。 */
export const lastTripId = (): number => seq;
/** 產生新的導航請求編號（每次「前往」都是新的請求，即使目的地相同）。 */
export const newNavRequestId = (): string => `nav-${(seq += 1)}`;

export function installNavigation(provider: EphemerisProvider, controller: RenderSceneController, guided: () => boolean): NavigationApi {
  const rig = controller.getCameraRig();
  const app = () => useAppStore.getState();
  const body = (id: string) => provider.listBodies().find((b) => b.id === id);
  let returning = false;
  let ids = new Map<number | string, number>();
  const set = useNavigation.setState;

  const capture = (): SavedView | null => {
    const p = rig.capturePose();
    const b = p ? body(p.bodyId) : undefined;
    const scale = controller.getState().scaleMode;
    if (!p || !b || !scale) return null;
    const r = SCALE_CONFIGS[scale].radiusToUnits(b);
    return {
      bodyId: p.bodyId, scale, yawRad: p.yawRad, pitchRad: p.pitchRad, distRadii: p.distanceUnits / r,
      ...(p.panUnits && Math.hypot(p.panUnits.x, p.panUnits.y, p.panUnits.z) > 0 ? { panRadii: [p.panUnits.x / r, p.panUnits.y / r, p.panUnits.z / r] as const } : {}),
      ...(p.free ? { free: p.free } : {}),
    };
  };

  const goTo = (v: SavedView, exactScale = false): boolean => {
    const b = body(v.bodyId);
    if (!b || ![v.yawRad, v.pitchRad, v.distRadii].every(Number.isFinite) || v.distRadii <= 0) return false;
    if (exactScale && app().scaleMode !== v.scale) app().dispatch({ type: 'setScale', mode: v.scale });
    const to = app().scaleMode;
    const r = SCALE_CONFIGS[to].radiusToUnits(b);
    const k = to === v.scale ? 1 : (b.kind === 'star' || v.free ? convertRadii(v.distRadii, b, to) / v.distRadii : 1);
    const pose: ViewPose = {
      bodyId: v.bodyId, yawRad: v.yawRad, pitchRad: v.pitchRad, distanceUnits: Math.max(1.05, v.distRadii * k) * r,
      ...(v.panRadii ? { panUnits: { x: v.panRadii[0] * k * r, y: v.panRadii[1] * k * r, z: v.panRadii[2] * k * r } } : {}),
      ...(v.free ? { free: v.free } : {}),
    };
    rig.aimNextFlight(pose);
    app().dispatch({ type: 'focus', bodyId: v.bodyId, requestId: newNavRequestId() });
    return true;
  };

  // 出發前的姿態：dispatch 是同步的，此時場景還停在舊位置。飛行途中改道不記錄半路的位置。
  const mark = (bodyId: string): void => {
    const v = capture();
    if (v && v.bodyId === bodyId) set((n) => ({ history: [...n.history, v].slice(-12) }));
  };
  const offStore = useAppStore.subscribe((s, prev) => {
    if (s.focusId === prev.focusId && s.focusRequestId === prev.focusRequestId) return;
    if (returning || guided() || rig.activeFlight) return;
    mark(prev.focusId);
  });

  const offScene = controller.subscribeAll((e) => {
    if (e.type !== 'flight') return;
    const key = e.flightId ?? `r:${e.requestId ?? e.bodyId}`;
    // 電影運鏡每個鏡頭自己控制相機，不是使用者的航程
    if (guided() && !ids.has(key)) return;
    if (e.phase === 'started') {
      const id = (seq += 1);
      ids.set(key, id);
      set({ trip: { id, bodyId: e.bodyId, name: body(e.bodyId)?.name.zhTW ?? e.bodyId, status: 'running' } });
      return;
    }
    const id = ids.get(key) ?? (seq += 1);
    ids.delete(key);
    if (ids.size > 50) ids = new Map();
    const t: Trip = { id, bodyId: e.bodyId, name: body(e.bodyId)?.name.zhTW ?? e.bodyId, status: e.phase, ...(e.reason ? { reason: e.reason as FlightReason } : {}) };
    set((n) => ({ trip: n.trip === null || n.trip.id === id ? t : n.trip, ended: [t, ...n.ended].slice(0, 8) }));
  });

  return {
    mark: () => mark(app().focusId),
    capture,
    goTo,
    back() {
      const { history } = useNavigation.getState();
      const v = history[history.length - 1];
      if (!v) return null;
      set({ history: history.slice(0, -1) });
      returning = true;
      try {
        return goTo(v) ? v : null;
      } finally {
        returning = false;
      }
    },
    dispose() {
      offStore();
      offScene();
      set({ trip: null, ended: [], history: [] });
    },
  };
}
