/**
 * SpaceLab 科學層共用型別（SL-P1D-1）。純型別與小工具，不依賴 three／React／DOM。
 */

/** 內容層級（CURRICULUM §0、TECHNICAL_DESIGN §4.3）；UI 與 AI 回答都必須顯示。 */
export type ScienceLevel = 'concept' | 'approx' | 'observed' | 'simulated';

/**
 * 數值的查證狀態：
 * - `verified`：已直接讀到一手來源（論文／官方頁面）並核對。
 * - `secondary`：只見於二手來源、搜尋摘要或負責人指定，**未讀一手原文**；可使用但須在 UI／報告標明。
 * - `pending`：尚未查證（含沿用先前版本的示意值）；**不得當作事實**，UI 一律顯示「待查證」。
 */
export type VerificationStatus = 'verified' | 'secondary' | 'pending';

export interface SourceRef {
  readonly id: string;
  readonly title: string;
  readonly url?: string;
  /** 取得／查閱日（YYYY-MM-DD）。 */
  readonly accessedOn: string;
  readonly note?: string;
}

/** 帶單位、來源與查證狀態的科學常數。 */
export interface SciValue<T> {
  readonly value: T;
  /** 單位字串；無因次寫 `'1'`。 */
  readonly unit: string;
  readonly status: VerificationStatus;
  /** 對應 `SOURCES` 的 id；`pending` 可為空。 */
  readonly sourceIds: readonly string[];
  readonly note?: string;
}

export function sci<T>(
  value: T,
  unit: string,
  status: VerificationStatus,
  sourceIds: readonly string[],
  note?: string,
): SciValue<T> {
  return note === undefined ? { value, unit, status, sourceIds } : { value, unit, status, sourceIds, note };
}

/** 圖層標示（TECHNICAL_DESIGN §4.3；P1D-4 才接 UI）。 */
export interface LayerMeta {
  readonly id: string;
  readonly level: ScienceLevel;
  readonly source: string;
  readonly retrievedOn?: string;
  readonly assumptions?: readonly string[];
  /** CURRICULUM 的 Requirement ID（如 `SL-M3-01`）。 */
  readonly requirementIds?: readonly string[];
}
