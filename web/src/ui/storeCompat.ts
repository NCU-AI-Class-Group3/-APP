/**
 * 讀取 A 的 store 在 Phase 1 新增的 `timeLimit`（'start' | 'end' | null）。
 * 以結構方式讀取：舊版 store 沒有此欄位時回傳 null，因此本分支可在 #15 合併前後都編譯與執行。
 * （#15 合併後 store 一定有此欄位，行為由 timeLimit 決定，不再依賴「外推」。）
 */
export type TimeLimit = 'start' | 'end';

export function selectTimeLimit(state: object): TimeLimit | null {
  const v = (state as { timeLimit?: unknown }).timeLimit;
  return v === 'start' || v === 'end' ? v : null;
}
