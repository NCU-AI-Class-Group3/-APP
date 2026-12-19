import { create } from 'zustand';

/**
 * SpaceLab 統一動畫時鐘（D2）。
 *
 * 三種時間分開：
 * - **動畫時間 t**（秒）：本時鐘管理；播放時依牆鐘 × 倍率前進，暫停時完全不動。
 * - **科學時間**：各實驗以自己的「教學時間壓縮」把 t 換算成物理秒（例如 1 動畫秒＝1 小時），由實驗宣告並顯示在介面上。
 * - **星曆時間**：既有主畫面的模擬時鐘（app/store），本時鐘不碰它。
 *
 * 模擬一律是 (seed, 參數, t) 的確定性函數：重播、拖曳時間軸、固定種子都會得到相同畫面。
 */
export const CLOCK_RATES = [0.1, 0.25, 0.5, 1, 2, 4, 8] as const;

export interface ClockCore {
  readonly t: number;
  readonly playing: boolean;
  readonly rate: number;
  /** 情境長度（秒）；null＝無限循環的穩態實驗。 */
  readonly duration: number | null;
  readonly loop: boolean;
}

/** 純函式：前進 dt 牆鐘秒。暫停或 dt 非正時原樣回傳（不漂移）。 */
export function advanceClock(c: ClockCore, dtWallS: number): ClockCore {
  if (!c.playing || !(dtWallS > 0) || !Number.isFinite(dtWallS)) return c;
  let t = c.t + dtWallS * c.rate;
  let playing = true;
  if (c.duration !== null && t >= c.duration) {
    if (c.loop) t %= c.duration;
    else {
      t = c.duration;
      playing = false;
    }
  }
  return { ...c, t, playing };
}

/** 模擬落後時鐘超過這個秒數時，時鐘先停住等它追上（見 `clockMayAdvance`）。須小於介面判定「已同步」的 0.6 秒。 */
export const CATCH_UP_HOLD_S = 0.5;

/**
 * 固定步長的模擬在拖曳時間軸或改參數後要分幀追上時鐘。若時鐘同時以播放速度前進，
 * 在每一步成本高的機器上（軟體渲染、低階 CPU）追趕速度可能低於播放速度，畫面永遠停在舊的時刻。
 * 落後超過門檻時讓時鐘等一下（類似串流的緩衝）：目標不再後退，追趕必定收斂。
 * 正常播放時落後不超過一個步長，不受影響；時鐘在模擬之前（往回拖曳）時也不擋。
 */
export function clockMayAdvance(clockT: number, simT: number, simDurationS: number): boolean {
  if (!Number.isFinite(clockT) || !Number.isFinite(simT)) return true;
  return Math.min(clockT, simDurationS) - simT <= CATCH_UP_HOLD_S;
}

export function clampTime(t: number, duration: number | null): number {
  if (!Number.isFinite(t) || t < 0) return 0;
  return duration === null ? t : Math.min(t, duration);
}

interface LabClockState extends ClockCore {
  /** 供介面顯示的時間（約 10 Hz 更新，避免每幀重繪面板）。 */
  readonly tUi: number;
  readonly seed: number;
  /** 每次重設／換種子就加一：模擬據此從頭重建。 */
  readonly epoch: number;
  tick: (dtWallS: number) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  setRate: (rate: number) => void;
  seek: (t: number) => void;
  replay: () => void;
  setSeed: (seed: number) => void;
  configure: (c: { duration: number | null; loop: boolean; rate?: number; playing?: boolean }) => void;
}

export const useLabClock = create<LabClockState>()((set, get) => ({
  t: 0,
  tUi: 0,
  playing: true,
  rate: 1,
  duration: null,
  loop: true,
  seed: 20261218,
  epoch: 0,
  tick: (dt) => {
    const s = get();
    const n = advanceClock(s, dt);
    if (n === s) return;
    const ui = Math.abs(n.t - s.tUi) >= 0.1 || n.playing !== s.playing;
    set(ui ? { t: n.t, playing: n.playing, tUi: n.t } : { t: n.t });
  },
  play: () => set((s) => (s.duration !== null && !s.loop && s.t >= s.duration ? { playing: true, t: 0, tUi: 0, epoch: s.epoch + 1 } : { playing: true })),
  pause: () => set({ playing: false }),
  toggle: () => (get().playing ? get().pause() : get().play()),
  setRate: (rate) => set({ rate: (CLOCK_RATES as readonly number[]).includes(rate) ? rate : 1 }),
  seek: (t) => set((s) => ({ t: clampTime(t, s.duration), tUi: clampTime(t, s.duration) })),
  replay: () => set((s) => ({ t: 0, tUi: 0, playing: true, epoch: s.epoch + 1 })),
  setSeed: (seed) => set((s) => ({ seed: Number.isSafeInteger(seed) && seed >= 0 ? seed : s.seed, t: 0, tUi: 0, epoch: s.epoch + 1 })),
  configure: (c) => set((s) => ({ duration: c.duration, loop: c.loop, rate: c.rate ?? 1, playing: c.playing ?? true, t: 0, tUi: 0, epoch: s.epoch + 1 })),
}));

/** 確定性亂數（mulberry32）：同一種子得到同一序列。 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
