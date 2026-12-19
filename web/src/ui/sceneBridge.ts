import type { BodyId } from '../core/types';
import type { CameraMode, FlightPhase, SceneCommand } from '../contracts/scene';

/**
 * UI ↔ 場景橋接（負責人：D）。
 *
 * UI 不 import `render/`，只認這份結構型別；它同時相容 A 的 `SceneEvent`（contracts/scene.ts）
 * 與 B 目前的延伸事件（`flightId`、`cameraMode`）。事件 `requestId` 缺少時由 FlightTracker 退回
 * 以 `flightId`／bodyId 比對，避免把舊飛行的結果當成新飛行。
 */
export type BridgeEvent =
  | { readonly type: 'select'; readonly bodyId: BodyId }
  | { readonly type: 'loadState'; readonly state: 'loading' | 'ready' | 'error'; readonly message?: string }
  | {
      readonly type: 'flight';
      readonly bodyId: BodyId;
      readonly phase: FlightPhase;
      readonly requestId?: string | null;
      readonly flightId?: number;
      /** 契約的 FlightReason，或 B 的延伸原因（scale-changed、reset）；UI 以字串處理。 */
      readonly reason?: string;
    }
  | { readonly type: 'camera'; readonly mode: CameraMode; readonly focusId: BodyId; readonly altitudeKm: number }
  | { readonly type: 'cameraMode'; readonly mode: CameraMode };

/** UI 會送給場景的指令：契約的 SceneCommand ＋ B 的標籤開關（契約尚未收錄，見 docs/ui/A_WIRING.md）。 */
export type BridgeCommand =
  | SceneCommand
  | { readonly type: 'showLabels'; readonly visible: boolean }
  /** SpaceLab P1A：畫質檔位（B 的渲染層延伸，不屬共用契約）。 */
  | { readonly type: 'setQuality'; readonly quality: 'low' | 'medium' | 'high' | 'ultra' };

/** 場景控制器的最小結構（RenderSceneController 與契約的 SceneController 皆滿足）。 */
export interface SceneControllerLike {
  command(command: BridgeCommand): void;
}

export interface SceneBridge {
  /** 是否已接上真實場景（未接線時 UI 以 Mock 模式運作並明確標示）。 */
  isLive(): boolean;
  subscribeLive(listener: () => void): () => void;
  subscribe(listener: (event: BridgeEvent) => void): () => void;
  command(command: BridgeCommand): void;
}

export interface SceneBridgeHost extends SceneBridge {
  /** 場景事件入口：App 把 SceneCanvas 的 `onSceneEvent` 接到這裡。 */
  emit(event: BridgeEvent): void;
  /** App 把 SceneCanvas 的 `onController` 接到這裡；null = 卸載。 */
  attach(controller: SceneControllerLike | null): void;
}

export function createSceneBridge(): SceneBridgeHost {
  let controller: SceneControllerLike | null = null;
  const listeners = new Set<(e: BridgeEvent) => void>();
  const liveListeners = new Set<() => void>();
  return {
    isLive: () => controller !== null,
    subscribeLive(l) {
      liveListeners.add(l);
      return () => liveListeners.delete(l);
    },
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    command(c) {
      controller?.command(c);
    },
    emit(e) {
      for (const l of [...listeners]) l(e);
    },
    attach(c) {
      controller = c;
      for (const l of [...liveListeners]) l();
    },
  };
}

/** 未傳入 `scene` 時使用：永遠 not live，指令被忽略。 */
export const NULL_BRIDGE: SceneBridge = {
  isLive: () => false,
  subscribeLive: () => () => undefined,
  subscribe: () => () => undefined,
  command: () => undefined,
};
