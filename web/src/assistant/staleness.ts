// 助教回答的時效判定（純函式，不依賴 React）：回答依據的是「發問當時」的場景快照。
// 焦點、頁面、事件改變 → 整則回答的對象已不同；只有模擬日期改變 → 位置、距離等隨時間變的數值已不同。

export interface StampLike {
  readonly jdTdb: number;
  readonly focusId: string;
  readonly page: string;
  readonly eventId?: string | null;
}

export interface NowLike {
  readonly jdTdb: number;
  readonly focusId: string;
  readonly page: string;
  /** 沒有進行中的事件時為空字串 */
  readonly eventId: string;
}

export type Staleness = 'fresh' | 'scene' | 'date';

/** 日期差到多少天才標示：行星日距一天內的變化遠小於顯示的有效位數，避免時間流動時每則回答都閃標記 */
export const DATE_STALE_DAYS = 2;

export function staleness(stamp: StampLike, now: NowLike): Staleness {
  if (stamp.focusId !== now.focusId || stamp.page !== now.page || (stamp.eventId ?? '') !== now.eventId) return 'scene';
  // 事件進行中模擬時間本來就會前進，事件相關回答以事件契約為準，不因日期前進而標示
  if (now.eventId !== '') return 'fresh';
  if (!Number.isFinite(stamp.jdTdb) || !Number.isFinite(now.jdTdb)) return 'fresh';
  return Math.abs(now.jdTdb - stamp.jdTdb) >= DATE_STALE_DAYS ? 'date' : 'fresh';
}
