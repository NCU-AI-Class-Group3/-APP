import type { KeyboardEvent } from 'react';

/**
 * 文字輸入元件取得焦點時，阻止按鍵冒泡到場景／全域快捷鍵（例如 B 之後的 WASD 自由飛行）。
 * 僅阻止「冒泡」，不影響輸入本身；Tab／Escape 保留，維持鍵盤導覽與對話框關閉。
 */
export function stopSceneKeys(e: KeyboardEvent<HTMLElement>): void {
  if (e.key === 'Tab' || e.key === 'Escape') return;
  e.stopPropagation();
}
