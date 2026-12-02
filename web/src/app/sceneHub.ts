import type { SceneCommand, SceneEvent } from '../contracts/scene';

/**
 * 場景事件中樞（負責人：A）。App 把正式 SceneController 的事件與控制器接到這裡，
 * UI（D）、AI 指令執行器、測試介面都從這裡訂閱，因此全部共用同一條「場景回報」。
 *
 * 介面在結構上相容 D 的 `SceneBridge`（isLive／subscribeLive／subscribe／command），
 * D 的 ControlPanel 可直接把它當成 `scene` prop 使用。
 */
export interface SceneCommandTarget {
  command(command: SceneCommand): void;
}

export interface SceneHub {
  /** 正式場景是否已掛載。 */
  isLive(): boolean;
  subscribeLive(listener: () => void): () => void;
  subscribe(listener: (event: SceneEvent) => void): () => void;
  /** 相機層指令；場景未掛載時忽略。外部輸入請先經 parseSceneCommand。 */
  command(command: SceneCommand): void;
  /** 最近一次 camera 事件（尚未收到則 null）。 */
  lastCamera(): Extract<SceneEvent, { type: 'camera' }> | null;
}

export interface SceneHubHost extends SceneHub {
  emit(event: SceneEvent): void;
  attach(controller: SceneCommandTarget | null): void;
}

export function createSceneHub(): SceneHubHost {
  let controller: SceneCommandTarget | null = null;
  let camera: Extract<SceneEvent, { type: 'camera' }> | null = null;
  const listeners = new Set<(e: SceneEvent) => void>();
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
    lastCamera: () => camera,
    emit(e) {
      if (e.type === 'camera') camera = e;
      for (const l of [...listeners]) l(e);
    },
    attach(c) {
      controller = c;
      if (!c) camera = null;
      for (const l of [...liveListeners]) l();
    },
  };
}
