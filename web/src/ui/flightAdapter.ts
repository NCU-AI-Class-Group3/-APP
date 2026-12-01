import type { Command } from '../contracts/commands';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { BodyId } from '../core/types';

/**
 * 飛行／聚焦轉接層（負責人：D）。
 *
 * 現況：正式契約沒有 `flyTo` 指令，也沒有場景事件（見 docs/ui/INTEGRATION_NOTES.md）。
 * 因此預設實作只會 dispatch `focus`（立即切換焦點，無鏡頭補間），回報 `mock-applied`——
 * 刻意與 `arrived`（真實飛行抵達）分開，避免把 Mock 顯示成已完成的 3D 飛行。
 * B／A 提供真實 flyTo 後，只需新增一個回報 arrived／cancelled／failed 的實作。
 */
export type FlightStatus = 'idle' | 'running' | 'arrived' | 'cancelled' | 'failed' | 'mock-applied';

export interface FlightResult {
  readonly status: Exclude<FlightStatus, 'idle' | 'running'>;
  readonly message: string;
}

export interface FlightAdapter {
  readonly kind: 'focus-only-mock' | 'scene';
  fly(bodyId: BodyId, signal?: AbortSignal): Promise<FlightResult>;
}

export function createFocusOnlyAdapter(provider: EphemerisProvider, dispatch: (c: Command) => void): FlightAdapter {
  return {
    kind: 'focus-only-mock',
    async fly(bodyId, signal) {
      if (signal?.aborted) return { status: 'cancelled', message: '已取消' };
      const known = provider.listBodies().some((b) => b.id === bodyId);
      if (!known) return { status: 'failed', message: `找不到天體「${bodyId}」` };
      dispatch({ type: 'focus', bodyId });
      return { status: 'mock-applied', message: '已切換焦點（Mock：尚無鏡頭飛行動畫）' };
    },
  };
}

export const FLIGHT_LABEL: Record<FlightStatus, string> = {
  idle: '尚未開始',
  running: '執行中…',
  arrived: '已抵達',
  cancelled: '已取消',
  failed: '執行失敗',
  'mock-applied': '已切換焦點（Mock：尚無鏡頭飛行動畫）',
};

/** AI 回傳指令的執行結果。 */
export type ToolStatus = 'running' | 'succeeded' | 'failed';
export interface ToolResult {
  readonly status: Exclude<ToolStatus, 'running'>;
  readonly message: string;
}
export type CommandExecutor = (command: Command) => Promise<ToolResult>;

/**
 * 預設指令執行器：焦點／選取指令先檢查天體存在（不存在即失敗，不猜測、不沿用目前選取），
 * 其餘指令直接 dispatch。所有指令皆已先經 postChat 內的 parseCommand 驗證。
 */
export function createCommandExecutor(
  provider: EphemerisProvider,
  dispatch: (c: Command) => void,
  flight: FlightAdapter,
): CommandExecutor {
  return async (command) => {
    switch (command.type) {
      case 'focus': {
        const r = await flight.fly(command.bodyId);
        return { status: r.status === 'failed' || r.status === 'cancelled' ? 'failed' : 'succeeded', message: r.message };
      }
      case 'select':
        if (command.bodyId !== null && !provider.listBodies().some((b) => b.id === command.bodyId)) {
          return { status: 'failed', message: `找不到天體「${command.bodyId}」` };
        }
        dispatch(command);
        return { status: 'succeeded', message: '已選取' };
      case 'setScale':
        dispatch(command);
        return { status: 'succeeded', message: command.mode === 'real' ? '已切換為真實尺度' : '已切換為展示尺度' };
      case 'setPaused':
        dispatch(command);
        return { status: 'succeeded', message: command.paused ? '時間已暫停' : '時間繼續' };
      case 'setTime':
      case 'setTimeRate':
        dispatch(command);
        return { status: 'succeeded', message: '已套用' };
    }
  };
}
