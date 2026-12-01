import { create } from 'zustand';

/**
 * UI 專屬偏好狀態（負責人：D）。只放「純介面偏好」，不放應用／模擬狀態（那是 app/store 的責任）。
 * reduceMotion 預設取自系統 prefers-reduced-motion；B 的場景日後可讀取此值決定是否停用自動動畫。
 */
interface UiState {
  readonly reduceMotion: boolean;
  setReduceMotion: (value: boolean) => void;
}

const systemPrefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const useUiStore = create<UiState>()((set) => ({
  reduceMotion: systemPrefersReducedMotion(),
  setReduceMotion: (reduceMotion) => set({ reduceMotion }),
}));
