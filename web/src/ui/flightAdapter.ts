import type { Command } from '../contracts/commands';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { BodyId } from '../core/types';
import { FlightTracker, type FlightRequest, type FlightRequestStatus } from './flightTracker';
import type { SceneBridge } from './sceneBridge';

/**
 * 指令執行層（負責人：D）：把 Command 交給 store，並把「焦點飛行」的結果綁到場景事件。
 *
 * 重點規則：
 * - focus：送出帶 requestId 的 `focus`；只有場景回報**同一個 requestId** 的 `arrived` 才算「已抵達」。
 * - 場景未接線（bridge.isLive() === false）：只切換焦點，結果是 `mock`，文案明說「尚無真實飛行」。
 * - 未知天體：不 dispatch、不猜測、回報失敗。
 */
export type ToolStatus = 'running' | 'succeeded' | 'failed' | 'cancelled' | 'mock';

export interface ToolResult {
  readonly status: Exclude<ToolStatus, 'running'>;
  readonly message: string;
}

export type CommandExecutor = (command: Command) => Promise<ToolResult>;

export interface ExecutorDeps {
  readonly provider: EphemerisProvider;
  readonly dispatch: (command: Command) => void;
  readonly tracker: FlightTracker;
  readonly bridge: SceneBridge;
}

export const FLIGHT_STATUS_LABEL: Record<FlightRequestStatus | 'idle', string> = {
  idle: '尚未開始',
  pending: '等待場景回應…',
  running: '飛行中…',
  arrived: '已抵達',
  cancelled: '飛行已取消',
  failed: '飛行失敗',
  mock: '已切換焦點（Mock：場景未接線，沒有真實飛行）',
};

const REASON_ZH: Record<string, string> = {
  superseded: '被新的飛行指令取代',
  'user-input': '使用者手動操作相機',
  disposed: '場景已卸載',
  'unknown-body': '場景找不到該天體',
  'out-of-range': '超出星曆有效範圍',
  'scale-changed': '切換尺度模式，鏡頭已直接對準目的地',
  reset: '重設相機',
  timeout: '場景未在時限內回應',
};
export const reasonText = (r: string | undefined): string => (r ? (REASON_ZH[r] ?? r) : '原因未提供');

const bodyName = (provider: EphemerisProvider, id: BodyId): string => {
  try {
    return provider.getBody(id).name.zhTW;
  } catch {
    return id;
  }
};

/** 描述一個指令（給人看；天體以中文名顯示）。 */
export function describeCommand(provider: EphemerisProvider, c: Command): string {
  switch (c.type) {
    case 'focus':
      return `飛往 ${bodyName(provider, c.bodyId)}`;
    case 'select':
      return c.bodyId === null ? '取消選取' : `選取 ${bodyName(provider, c.bodyId)}`;
    case 'setScale':
      return c.mode === 'real' ? '切換為真實尺度' : '切換為展示尺度';
    case 'setPaused':
      return c.paused ? '暫停時間' : '繼續時間';
    case 'setTime':
      return '跳到指定時間';
    case 'setTimeRate':
      return '調整時間流速';
  }
}

export function flightResultToTool(provider: EphemerisProvider, r: FlightRequest): ToolResult {
  const name = bodyName(provider, r.bodyId);
  switch (r.status) {
    case 'arrived':
      return { status: 'succeeded', message: `已抵達 ${name}（場景回報 arrived）` };
    case 'mock':
      return { status: 'mock', message: `Mock：已切換焦點到 ${name}，場景未接線，沒有真實飛行` };
    case 'cancelled':
      return { status: 'cancelled', message: `飛往 ${name} 已取消：${reasonText(r.reason)}` };
    case 'failed':
      return { status: 'failed', message: `飛往 ${name} 失敗：${reasonText(r.reason)}` };
    default:
      return { status: 'failed', message: '飛行狀態異常' };
  }
}

/** 開始一次聚焦飛行；回傳 requestId 與完成 Promise。未知天體直接失敗且不 dispatch。 */
export function startFocus(deps: ExecutorDeps, bodyId: BodyId, requestId?: string): { requestId: string | null; done: Promise<ToolResult> } {
  const known = deps.provider.listBodies().some((b) => b.id === bodyId);
  if (!known) return { requestId: null, done: Promise.resolve({ status: 'failed', message: `找不到天體「${bodyId}」，未執行任何指令` }) };
  const rid = requestId ?? deps.tracker.newRequestId();
  deps.tracker.begin(rid, bodyId, deps.bridge.isLive());
  deps.dispatch({ type: 'focus', bodyId, requestId: rid });
  return { requestId: rid, done: deps.tracker.whenSettled(rid).then((r) => flightResultToTool(deps.provider, r)) };
}

export function createCommandExecutor(deps: ExecutorDeps): CommandExecutor {
  const { provider, dispatch } = deps;
  return async (command) => {
    switch (command.type) {
      case 'focus':
        return startFocus(deps, command.bodyId, command.requestId).done;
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
