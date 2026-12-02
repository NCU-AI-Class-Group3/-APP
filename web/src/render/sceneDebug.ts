import type { BodyId } from '../core/types';
import type { ScaleMode } from './renderSpace';
import type { RenderSceneController } from './sceneController';

export interface SceneDebugInfo {
  mode: 'orbit' | 'free';
  focusId: BodyId;
  selectedId: BodyId | null;
  scaleMode: ScaleMode;
  orbitDistanceUnits: number;
  orbitYawRad: number;
  orbitPitchRad: number;
  panOffsetUnits: readonly number[];
  flyPositionUnits: readonly number[];
  flySpeedScale: number;
  activeFlight: { readonly flightId: number; readonly bodyId: BodyId } | null;
  bodyCount: number;
  orbitLineCount: number;
  labelCount: number;
  renderPositionsUnits: Record<string, readonly number[] | null>;
}

export interface RenderDebugInfo {
  frames: number;
  renderer: string;
  isWebGL2: boolean;
  /** B 新增（選填，向後相容）：場景與相機狀態，供瀏覽器驗證使用。 */
  scene?: SceneDebugInfo;
  /** B 新增（選填）：最近一次點選的結果（null＝點在空白處）。 */
  lastPickId?: string | null;
}

declare global {
  interface Window {
    __ASTRO_DEBUG__?: RenderDebugInfo;
    /** B 新增（除錯／E2E 用）：目前掛載中的場景控制器。 */
    __ASTRO_SCENE__?: RenderSceneController;
  }
}
