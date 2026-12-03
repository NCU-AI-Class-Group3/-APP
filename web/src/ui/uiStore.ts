import { create } from 'zustand';

/**
 * UI 專屬偏好狀態（負責人：D）。只放「純介面／相機層偏好」，不放應用／模擬狀態（那是 app/store 的責任）。
 * - reduceMotion 預設取自系統 prefers-reduced-motion；由 App 傳入場景（場景不讀 UI store）。
 * - 軌道線、名稱標籤、自由飛行速度倍率屬相機層設定，UI 以 SceneCommand 送給場景，不進全域 store。
 */
export const FLY_SPEED_MIN = 0.1;
export const FLY_SPEED_MAX = 10;
export const clampFlySpeed = (v: number): number => Math.min(FLY_SPEED_MAX, Math.max(FLY_SPEED_MIN, Number.isFinite(v) ? v : 1));

interface UiState {
  readonly reduceMotion: boolean;
  readonly showOrbits: boolean;
  readonly showLabels: boolean;
  readonly flySpeedScale: number;
  setReduceMotion: (value: boolean) => void;
  setShowOrbits: (value: boolean) => void;
  setShowLabels: (value: boolean) => void;
  setFlySpeedScale: (value: number) => void;
}

const systemPrefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const useUiStore = create<UiState>()((set) => ({
  reduceMotion: systemPrefersReducedMotion(),
  showOrbits: true,
  showLabels: true,
  flySpeedScale: 1,
  setReduceMotion: (reduceMotion) => set({ reduceMotion }),
  setShowOrbits: (showOrbits) => set({ showOrbits }),
  setShowLabels: (showLabels) => set({ showLabels }),
  setFlySpeedScale: (v) => set({ flySpeedScale: clampFlySpeed(v) }),
}));
