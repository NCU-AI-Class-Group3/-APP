/**
 * 跨模組共用介面（負責人：A）。B／C／D 只能 import，不得修改；
 * 需要變更請開 GitHub Issue（範本：interface-change），由 A 統一處理。
 */
export type { BodyId, BodyKind, CelestialBody, LocalizedName, StateVector } from '../core/types';
export type { FrameId } from '../core/frames';
export type { Vec3 } from '../core/vector';
export type * from './api';
export { parseCommand, type Command, type ScaleMode } from './commands';
export type { EphemerisProvider } from './ephemeris';
export type {
  CreateSceneController,
  SceneController,
  SceneControllerOptions,
  SceneEvent,
  SceneFrameInput,
  SceneLoadState,
  SceneViewProps,
} from './scene';
