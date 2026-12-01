/**
 * 輸入防護（B）：場景的鍵盤操作（WASD／QE／F／O）不得干擾 D 的 UI 輸入框。
 * 純函式，便於單元測試；不依賴 DOM 實體（以結構型別接收事件目標）。
 */
export interface EventTargetLike {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
}

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/** 事件目標是否為可輸入元素（輸入框、文字區、下拉、contentEditable）。 */
export function isEditableTarget(target: EventTargetLike | null | undefined): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  return typeof target.tagName === 'string' && EDITABLE_TAGS.has(target.tagName.toUpperCase());
}

export interface KeyEventLike {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly target?: EventTargetLike | null;
}

/** 是否應由場景處理此按鍵：輸入框聚焦或帶 Ctrl／Meta／Alt 修飾時不處理。 */
export function sceneShouldHandleKey(e: KeyEventLike): boolean {
  return !isEditableTarget(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey;
}
