import { create } from 'zustand';
import type { Command, ScaleMode } from '../contracts/commands';
import type { BodyId } from '../core/types';
import { dateToJulianDateTdb, SECONDS_PER_DAY } from '../core/time';

/**
 * 全域應用狀態（負責人：A）。
 * - 讀取：任何模組可用 `useAppStore(selector)`。
 * - 寫入：只能透過 `dispatch(command)`（UI 與 AI 共用）或 `tick`（時鐘）。
 */
export interface AppState {
  /** 模擬時間（儒略日 TDB）。 */
  readonly simTimeJdTdb: number;
  /** 模擬時間流速：每真實秒前進幾天（可為負值＝倒轉）。 */
  readonly timeRateDaysPerSecond: number;
  readonly paused: boolean;
  readonly focusId: BodyId;
  /** 最近一次 focus 指令的 requestId（無則 null），由 App 傳給場景以回報飛行結果。 */
  readonly focusRequestId: string | null;
  readonly selectedId: BodyId | null;
  readonly scaleMode: ScaleMode;
}

interface AppActions {
  dispatch: (command: Command) => void;
  /** 由時鐘每幀呼叫；realDeltaSeconds 為真實經過秒數。 */
  tick: (realDeltaSeconds: number) => void;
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
});

export function reduce(state: AppState, command: Command): AppState {
  switch (command.type) {
    case 'focus':
      return { ...state, focusId: command.bodyId, focusRequestId: command.requestId ?? null, selectedId: command.bodyId };
    case 'select':
      return { ...state, selectedId: command.bodyId };
    case 'setTime':
      return { ...state, simTimeJdTdb: command.jdTdb };
    case 'setTimeRate':
      return { ...state, timeRateDaysPerSecond: command.daysPerSecond };
    case 'setPaused':
      return { ...state, paused: command.paused };
    case 'setScale':
      return { ...state, scaleMode: command.mode };
  }
}

export const useAppStore = create<AppStore>()((set) => ({
  ...initialAppState(),
  dispatch: (command) => set((s) => reduce(s, command)),
  tick: (dt) =>
    set((s) => (s.paused || dt <= 0 ? s : { simTimeJdTdb: s.simTimeJdTdb + dt * s.timeRateDaysPerSecond })),
}));
