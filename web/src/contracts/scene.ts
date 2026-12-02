import type { BodyId } from '../core/types';
import type { ScaleMode } from './commands';
import type { EphemerisProvider } from './ephemeris';

/**
 * 3D 場景介面（負責人：介面 A／實作 B）。v1.1（Phase 1 整合：加入 B 的 scale-changed／reset 原因與 showLabels）。
 *
 * 架構（Phase 0 決議，採納 B 的「純 3D 核心」）：
 * - 3D 核心是不依賴 React 的 `SceneController`（純 TypeScript + Three.js），自己持有
 *   renderer／scene／camera 與渲染迴圈；不 import React、不 import 任何 store。
 * - 科學運算不在場景內：位置一律來自 `EphemerisProvider`，經 `render/renderSpace.ts` 轉換。
 * - 全域狀態（時間、焦點、選取、尺度）只從 `update()` 進來；場景內的使用者操作以 `SceneEvent` 回報，
 *   由 App 決定是否轉成全域 `Command`。純相機狀態（自由飛行、速度、軌道線顯示）用 `SceneCommand`。
 * - React Three Fiber 的 `SceneCanvas` 是過渡期宿主，B 完成 controller 後移除。
 *
 * 生命週期：create → mount(canvas) → update()* / resize()* / command()* → dispose()。
 * dispose 後的實例不可重用；React Strict Mode 的「卸載再掛載」必須重新 create。
 */

/** 每次狀態變化（或每幀）由 App 傳給場景的輸入。純資料；相同輸入必須冪等。 */
export interface SceneFrameInput {
  readonly jdTdb: number;
  readonly focusId: BodyId;
  /** 觸發目前焦點的 focus 指令 requestId；會原樣出現在 flight 事件。 */
  readonly focusRequestId: string | null;
  readonly selectedId: BodyId | null;
  readonly scaleMode: ScaleMode;
  /** true = 停用自動動畫與飛行補間（立即到位），來源：UI 偏好或系統 prefers-reduced-motion。 */
  readonly reducedMotion: boolean;
}

export type SceneLoadState = 'loading' | 'ready' | 'error';

export type FlightPhase = 'started' | 'arrived' | 'cancelled' | 'failed';

/**
 * cancelled／failed 的原因（v1.1 加入 B 實作的 scale-changed、reset）。
 * - superseded：新的 focus 取代；user-input：使用者縮放、平移或切換自由飛行（拖曳旋轉**不**取消飛行）；
 * - scale-changed：切換尺度時直接對焦；reset：resetCamera；disposed：場景銷毀；
 * - unknown-body：未知天體；out-of-range：星曆超出有效範圍。
 */
export type FlightReason =
  | 'superseded'
  | 'user-input'
  | 'scale-changed'
  | 'reset'
  | 'disposed'
  | 'unknown-body'
  | 'out-of-range';

export type CameraMode = 'orbit' | 'free';

/** 場景 → App 的事件。 */
export type SceneEvent =
  /** 使用者在 3D 中點選天體（點空白處不發出）。 */
  | { readonly type: 'select'; readonly bodyId: BodyId }
  | { readonly type: 'loadState'; readonly state: SceneLoadState; readonly message?: string }
  /**
   * 鏡頭飛行。每次焦點改變都會先 started，再以 arrived／cancelled／failed 之一結束。
   * arrived 定義：與目標距離誤差 < 1%（reducedMotion 時立即 arrived）。
   * 新的 focus 取代進行中的飛行 → 舊飛行 cancelled(superseded)；使用者手動拖曳／縮放 → cancelled(user-input)。
   */
  | {
      readonly type: 'flight';
      readonly bodyId: BodyId;
      readonly requestId: string | null;
      readonly phase: FlightPhase;
      readonly reason?: FlightReason;
    }
  /** 相機狀態（節流 ≤ 4 Hz）。距離為「到焦點天體表面」的真實距離，不是場景單位。 */
  | {
      readonly type: 'camera';
      readonly mode: CameraMode;
      readonly focusId: BodyId;
      readonly altitudeKm: number;
    };

/** 純相機層指令（不進全域 store）。外部輸入須先經 `parseSceneCommand` 驗證。 */
export type SceneCommand =
  | { readonly type: 'setCameraMode'; readonly mode: CameraMode }
  /** 自由飛行速度倍率，0.1–10，預設 1。 */
  | { readonly type: 'setFlySpeedScale'; readonly scale: number }
  | { readonly type: 'showOrbits'; readonly visible: boolean }
  /** v1.1：天體名稱標籤顯示（B 已實作）。 */
  | { readonly type: 'showLabels'; readonly visible: boolean }
  | { readonly type: 'resetCamera' };

export const FLY_SPEED_SCALE_MIN = 0.1;
export const FLY_SPEED_SCALE_MAX = 10;

export function parseSceneCommand(input: unknown): SceneCommand | null {
  if (typeof input !== 'object' || input === null) return null;
  const c = input as Record<string, unknown>;
  switch (c.type) {
    case 'setCameraMode':
      return c.mode === 'orbit' || c.mode === 'free' ? { type: 'setCameraMode', mode: c.mode } : null;
    case 'setFlySpeedScale':
      return typeof c.scale === 'number' && c.scale >= FLY_SPEED_SCALE_MIN && c.scale <= FLY_SPEED_SCALE_MAX
        ? { type: 'setFlySpeedScale', scale: c.scale }
        : null;
    case 'showOrbits':
      return typeof c.visible === 'boolean' ? { type: 'showOrbits', visible: c.visible } : null;
    case 'showLabels':
      return typeof c.visible === 'boolean' ? { type: 'showLabels', visible: c.visible } : null;
    case 'resetCamera':
      return { type: 'resetCamera' };
    default:
      return null;
  }
}

export interface SceneController {
  /** 綁定 canvas 並開始渲染迴圈；每個實例只能呼叫一次。 */
  mount(canvas: HTMLCanvasElement): void;
  /** 套用最新狀態；可高頻呼叫（每幀），內部以 jdTdb 為唯一時間來源。 */
  update(input: SceneFrameInput): void;
  /** 畫布尺寸（CSS 像素）；實作內部 DPR 上限 2。 */
  resize(widthPx: number, heightPx: number, devicePixelRatio: number): void;
  /** 相機層指令。 */
  command(command: SceneCommand): void;
  /** 訂閱場景事件，回傳取消訂閱函式。 */
  subscribe(listener: (event: SceneEvent) => void): () => void;
  /** 停止迴圈、移除輸入監聽（SceneInput）並釋放 GPU 資源；進行中的飛行發出 cancelled(disposed)。 */
  dispose(): void;
}

export interface SceneControllerOptions {
  readonly provider: EphemerisProvider;
}

export type CreateSceneController = (options: SceneControllerOptions) => SceneController;

/**
 * 過渡期 React 宿主的 props（目前 `render/SceneCanvas.tsx` 以 R3F 實作）。
 * B 完成 SceneController 後，宿主改為：create → mount → 每次 store 變化呼叫 update → cleanup 時 dispose。
 */
export interface SceneViewProps {
  readonly provider: EphemerisProvider;
  readonly jdTdb: number;
  readonly focusId: BodyId;
  readonly scaleMode: ScaleMode;
  readonly onSelectBody?: (bodyId: BodyId) => void;
}

/**
 * 除錯資訊（`window.__ASTRO_DEBUG__`）。frames／renderer／isWebGL2 必須提供；
 * 其餘為選填、僅供測試（不得作為 UI 或 AI 的資料來源）。
 */
export interface SceneDebugInfo {
  frames: number;
  renderer: string;
  isWebGL2: boolean;
  scene?: unknown;
  lastPickId?: BodyId | null;
}
