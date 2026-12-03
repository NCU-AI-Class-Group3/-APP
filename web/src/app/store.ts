import { create } from 'zustand';
import type { Command, ScaleMode } from '../contracts/commands';
import type { JdTdbRange } from '../contracts/ephemeris';
import type { BodyId } from '../core/types';
import { dateToJulianDateTdb, SECONDS_PER_DAY } from '../core/time';

/**
 * 全域應用狀態（負責人：A）。
 * - 讀取：任何模組可用 `useAppStore(selector)`。
 * - 寫入：只能透過 `dispatch(command)`（UI 與 AI 共用）、`tick`（時鐘）或 `setTimeRange`（App 啟動時依星曆設定）。
 */
export interface AppState {
  /** 模擬時間（儒略日 TDB）。永遠位於 simTimeRangeJdTdb 內。 */
  readonly simTimeJdTdb: number;
  /** 模擬時間流速：每真實秒前進幾天（可為負值＝倒轉）。 */
  readonly timeRateDaysPerSecond: number;
  readonly paused: boolean;
  readonly focusId: BodyId;
  /** 最近一次 focus 指令的 requestId（無則 null），由 App 傳給場景以回報飛行結果。 */
  readonly focusRequestId: string | null;
  readonly selectedId: BodyId | null;
  readonly scaleMode: ScaleMode;
  /** 允許的模擬時間範圍（星曆 coverage 的交集）；null = 不限制（例：Mock 星曆）。 */
  readonly simTimeRangeJdTdb: JdTdbRange | null;
  /**
   * 最近一次時間變更是否被範圍限制截斷：'start'／'end' = 已到達邊界（時間播放會自動暫停）；null = 未截斷。
   * UI 用它顯示「已到達星曆有效範圍」提示。
   */
  readonly timeLimit: 'start' | 'end' | null;
}

interface AppActions {
  dispatch: (command: Command) => void;
  /** 由時鐘每幀呼叫；realDeltaSeconds 為真實經過秒數。 */
  tick: (realDeltaSeconds: number) => void;
  /** 設定允許的模擬時間範圍（App 依 EphemerisProvider.coverage 計算）；目前時間超出時立即截斷。 */
  setTimeRange: (range: JdTdbRange | null) => void;
}

export type AppStore = AppState & AppActions;

/** 即時流速：1 真實秒 = 1 模擬秒。 */
export const REAL_TIME_RATE = 1 / SECONDS_PER_DAY;

export const initialAppState = (now: Date = new Date()): AppState => ({
  simTimeJdTdb: dateToJulianDateTdb(now),
  timeRateDaysPerSecond: REAL_TIME_RATE,
  paused: false,
  focusId: 'earth',
  focusRequestId: null,
  selectedId: null,
  scaleMode: 'display',
  simTimeRangeJdTdb: null,
  timeLimit: null,
});

/** 把時間限制在範圍內，回傳新時間與是否截斷。 */
export function clampTime(jdTdb: number, range: JdTdbRange | null): { jdTdb: number; limit: AppState['timeLimit'] } {
  if (!range) return { jdTdb, limit: null };
  if (jdTdb < range.fromJdTdb) return { jdTdb: range.fromJdTdb, limit: 'start' };
  if (jdTdb > range.toJdTdb) return { jdTdb: range.toJdTdb, limit: 'end' };
  return { jdTdb, limit: null };
}

export function reduce(state: AppState, command: Command): AppState {
  switch (command.type) {
    case 'focus':
      return { ...state, focusId: command.bodyId, focusRequestId: command.requestId ?? null, selectedId: command.bodyId };
    case 'select':
      return { ...state, selectedId: command.bodyId };
    case 'setTime': {
      const c = clampTime(command.jdTdb, state.simTimeRangeJdTdb);
      return { ...state, simTimeJdTdb: c.jdTdb, timeLimit: c.limit };
    }
    case 'setTimeRate':
      return { ...state, timeRateDaysPerSecond: command.daysPerSecond };
    case 'setPaused':
      return { ...state, paused: command.paused };
    case 'setScale':
      return { ...state, scaleMode: command.mode };
  }
}

/** 時鐘推進：到達範圍邊界時截斷並自動暫停（不外推、不讓渲染迴圈以超出範圍的時間呼叫星曆）。 */
export function advance(state: AppState, realDeltaSeconds: number): Partial<AppState> | null {
  if (state.paused || realDeltaSeconds <= 0) return null;
  const c = clampTime(state.simTimeJdTdb + realDeltaSeconds * state.timeRateDaysPerSecond, state.simTimeRangeJdTdb);
  if (c.limit) return { simTimeJdTdb: c.jdTdb, timeLimit: c.limit, paused: true };
  return state.timeLimit === null ? { simTimeJdTdb: c.jdTdb } : { simTimeJdTdb: c.jdTdb, timeLimit: null };
}

export const useAppStore = create<AppStore>()((set) => ({
  ...initialAppState(),
  dispatch: (command) => set((s) => reduce(s, command)),
  tick: (dt) => set((s) => advance(s, dt) ?? s),
  setTimeRange: (range) =>
    set((s) => {
      const c = clampTime(s.simTimeJdTdb, range);
      return { simTimeRangeJdTdb: range, simTimeJdTdb: c.jdTdb, timeLimit: c.limit };
    }),
}));
