import type { BodyId } from '../core/types';
import type { ScaleMode } from './commands';
import type { EphemerisProvider } from './ephemeris';

/**
 * 3D 場景介面（負責人：介面 A／實作 B）。
 *
 * 架構方向（Phase 0 決議，採納 B 的「純 3D 核心」提案）：
 * - 3D 核心是不依賴 React 的 `SceneController`（純 TypeScript + Three.js），
 *   自己持有 renderer／scene／camera 與渲染迴圈；React（或任何 UI）只負責掛載與傳入狀態。
 * - 科學運算不在場景內：位置一律來自 `EphemerisProvider`，經 `render/renderSpace.ts` 轉換。
 * - 場景不直接修改全域 store；使用者在 3D 中的操作以 `SceneEvent` 通知，由 App 轉成 Command。
 * - React Three Fiber 只可作為過渡期的宿主（目前 `render/SceneCanvas.tsx`），B 移植完成後可移除。
 *
 * ⚠️ `SceneController` 為 Phase 0 草案，B 審查後由 A 定稿（Phase 1 啟動條件之一）。
 */

/** 每次狀態變化（或每幀）由 App 傳給場景的輸入。全部是純資料。 */
export interface SceneFrameInput {
  readonly jdTdb: number;
  readonly focusId: BodyId;
  readonly selectedId: BodyId | null;
  readonly scaleMode: ScaleMode;
}

export type SceneLoadState = 'loading' | 'ready' | 'error';

/** 場景 → App 的事件。App 決定是否轉成 Command（例如 select → dispatch select）。 */
export type SceneEvent =
  | { readonly type: 'select'; readonly bodyId: BodyId }
  | { readonly type: 'loadState'; readonly state: SceneLoadState; readonly message?: string }
  | { readonly type: 'flight'; readonly bodyId: BodyId; readonly phase: 'started' | 'arrived' | 'cancelled' };

export interface SceneController {
  /** 綁定 canvas 並開始渲染迴圈；只能呼叫一次。 */
  mount(canvas: HTMLCanvasElement): void;
  /** 套用最新狀態。焦點改變時場景自行處理鏡頭飛行，並發出 flight 事件。 */
  update(input: SceneFrameInput): void;
  /** 畫布尺寸改變（CSS 像素）。 */
  resize(widthPx: number, heightPx: number, devicePixelRatio: number): void;
  /** 訂閱場景事件，回傳取消訂閱函式。 */
  subscribe(listener: (event: SceneEvent) => void): () => void;
  /** 停止迴圈並釋放 GPU 資源。 */
  dispose(): void;
}

export interface SceneControllerOptions {
  readonly provider: EphemerisProvider;
}

export type CreateSceneController = (options: SceneControllerOptions) => SceneController;

/**
 * 過渡期 React 宿主的 props（目前 `render/SceneCanvas.tsx` 以 R3F 實作）。
 * B 完成 SceneController 後，宿主改為：建立 controller → mount → 每次 store 變化呼叫 update。
 */
export interface SceneViewProps {
  readonly provider: EphemerisProvider;
  readonly jdTdb: number;
  readonly focusId: BodyId;
  readonly scaleMode: ScaleMode;
  readonly onSelectBody?: (bodyId: BodyId) => void;
}
