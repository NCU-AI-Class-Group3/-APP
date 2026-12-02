import { parseCommand, type Command } from '../contracts/commands';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { FlightReason } from '../contracts/scene';
import type { BodyId } from '../core/types';
import type { SceneHub } from './sceneHub';

/**
 * 共用指令執行流程（負責人：A）。UI 按鈕、AI 回傳的指令、測試介面都走這裡：
 *   parseCommand → 天體存在檢查 → dispatch →（focus）等待同一 requestId 的場景 flight 事件。
 *
 * 規則（INTERFACES §5、§6.1）：
 * - focus 只有收到真實的 `flight arrived` 才回報 `arrived`；場景未掛載時回報 `unverified`，不得視為完成。
 * - 新的 focus 會讓前一個未完成的請求收到場景的 `cancelled(superseded)`。
 * - 場景在 startTimeoutMs 內沒有回報 started → `failed(timeout)`。
 */
export type FlyStatus = 'arrived' | 'cancelled' | 'failed' | 'unverified';

export interface FlyResult {
  readonly status: FlyStatus;
  readonly requestId: string;
  readonly bodyId: BodyId;
  readonly reason?: FlightReason | 'timeout' | 'aborted' | 'scene-not-mounted';
}

export type RunResult =
  | { readonly status: 'succeeded'; readonly command: Command }
  | { readonly status: 'rejected'; readonly reason: 'invalid-command' | 'unknown-body'; readonly input: unknown }
  | ({ readonly command: Command } & FlyResult);

export interface CommandRunnerOptions {
  readonly provider: EphemerisProvider;
  readonly dispatch: (command: Command) => void;
  readonly scene: SceneHub;
  readonly startTimeoutMs?: number;
}

export interface CommandRunner {
  /** 執行任意來源的指令（先驗證）。 */
  run(input: unknown, signal?: AbortSignal): Promise<RunResult>;
  /** 聚焦並等待真實飛行結果。 */
  fly(bodyId: BodyId, signal?: AbortSignal): Promise<FlyResult>;
}

let counter = 0;
export const newRequestId = (): string => `req-${Date.now().toString(36)}-${(counter += 1)}`;

export function createCommandRunner({ provider, dispatch, scene, startTimeoutMs = 5000 }: CommandRunnerOptions): CommandRunner {
  const known = (id: BodyId) => provider.listBodies().some((b) => b.id === id);

  function fly(bodyId: BodyId, signal?: AbortSignal, requestId = newRequestId()): Promise<FlyResult> {
    if (!known(bodyId)) return Promise.resolve({ status: 'failed', requestId, bodyId, reason: 'unknown-body' });
    if (signal?.aborted) return Promise.resolve({ status: 'cancelled', requestId, bodyId, reason: 'aborted' });
    if (!scene.isLive()) {
      dispatch({ type: 'focus', bodyId, requestId });
      return Promise.resolve({ status: 'unverified', requestId, bodyId, reason: 'scene-not-mounted' });
    }
    return new Promise<FlyResult>((resolve) => {
      let started = false;
      const finish = (r: FlyResult) => {
        clearTimeout(timer);
        unsubscribe();
        signal?.removeEventListener('abort', onAbort);
        resolve(r);
      };
      const unsubscribe = scene.subscribe((e) => {
        if (e.type !== 'flight' || e.requestId !== requestId) return;
        if (e.phase === 'started') {
          started = true;
          return;
        }
        finish(e.reason === undefined ? { status: e.phase, requestId, bodyId } : { status: e.phase, requestId, bodyId, reason: e.reason });
      });
      const timer = setTimeout(() => {
        if (!started) finish({ status: 'failed', requestId, bodyId, reason: 'timeout' });
      }, startTimeoutMs);
      const onAbort = () => finish({ status: 'cancelled', requestId, bodyId, reason: 'aborted' });
      signal?.addEventListener('abort', onAbort);
      dispatch({ type: 'focus', bodyId, requestId });
    });
  }

  return {
    fly: (bodyId, signal) => fly(bodyId, signal),
    async run(input, signal) {
      const command = parseCommand(input);
      if (!command) return { status: 'rejected', reason: 'invalid-command', input };
      if ((command.type === 'focus' || command.type === 'select') && command.bodyId !== null && !known(command.bodyId)) {
        return { status: 'rejected', reason: 'unknown-body', input };
      }
      if (command.type === 'focus') return { command, ...(await fly(command.bodyId, signal, command.requestId ?? newRequestId())) };
      dispatch(command);
      return { status: 'succeeded', command };
    },
  };
}
