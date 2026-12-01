import type { BodyId } from '../core/types';
import type { ScaleMode } from './commands';
import type { EphemerisProvider } from './ephemeris';

/**
 * 3D 場景元件的輸入（負責人：介面 A／實作 B）。
 * B 的 `render/SceneCanvas.tsx` 必須接受這組 props；App（A）負責組裝。
 * 場景不得直接修改全域狀態，使用者在 3D 中點選天體時呼叫 `onSelectBody`。
 */
export interface SceneViewProps {
  readonly provider: EphemerisProvider;
  readonly jdTdb: number;
  readonly focusId: BodyId;
  readonly scaleMode: ScaleMode;
  readonly onSelectBody?: (bodyId: BodyId) => void;
}
