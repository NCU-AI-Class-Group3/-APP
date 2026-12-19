/**
 * 跨模組共用介面（負責人：A）。B／C／D 只能 import，不得修改；
 * 需要變更請開 GitHub Issue（範本：interface-change），由 A 統一處理。
 */
export type {
  BodyId,
  BodyKind,
  CelestialBody,
  DataPrecision,
  DataProvenance,
  DataSource,
  LocalizedName,
  StateVector,
} from '../core/types';
export type { FrameId } from '../core/frames';
export type { Vec3 } from '../core/vector';
export type * from './api';
export { CHAT_DEFAULT_TIMEOUT_MS, CHAT_LIMITS, CHAT_SOFT_REQUEST_BYTES, NON_ANSWER_STATUSES, SCIENCE_TOOL_NAMES } from './api';
export { parseCommand, type Command, type ScaleMode } from './commands';
export { EphemerisRangeError, type EphemerisProvider, type JdTdbRange } from './ephemeris';
export {
  FLY_SPEED_SCALE_MAX,
  FLY_SPEED_SCALE_MIN,
  parseSceneCommand,
  type CameraMode,
  type CreateSceneController,
  type FlightPhase,
  type FlightReason,
  type SceneCommand,
  type SceneController,
  type SceneControllerOptions,
  type SceneDebugInfo,
  type SceneEvent,
  type SceneFrameInput,
  type SceneLoadState,
  type SceneViewProps,
} from './scene';
