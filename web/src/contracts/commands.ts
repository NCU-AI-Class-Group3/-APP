import type { BodyId } from '../core/types';

/**
 * Command API（負責人：A）。
 *
 * UI 按鈕（D）與 AI Agent（A，後端 /api/ai/chat 回傳）共用同一組純資料指令；
 * 所有狀態變更都必須透過 `useAppStore.getState().dispatch(command)`。
 * 後端對應定義：server/app/schemas.py 的 `Command`（兩邊必須同步修改）。
 */
export type ScaleMode = 'real' | 'display';

export type Command =
  | { readonly type: 'focus'; readonly bodyId: BodyId }
  | { readonly type: 'select'; readonly bodyId: BodyId | null }
  | { readonly type: 'setTime'; readonly jdTdb: number }
  | { readonly type: 'setTimeRate'; readonly daysPerSecond: number }
  | { readonly type: 'setPaused'; readonly paused: boolean }
  | { readonly type: 'setScale'; readonly mode: ScaleMode };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 驗證外部輸入（AI 回應、URL、測試資料）；不合法回傳 null。 */
export function parseCommand(input: unknown): Command | null {
  if (!isObj(input)) return null;
  switch (input.type) {
    case 'focus':
      return typeof input.bodyId === 'string' && input.bodyId ? { type: 'focus', bodyId: input.bodyId } : null;
    case 'select':
      return typeof input.bodyId === 'string' || input.bodyId === null
        ? { type: 'select', bodyId: input.bodyId as BodyId | null }
        : null;
    case 'setTime':
      return isFiniteNum(input.jdTdb) ? { type: 'setTime', jdTdb: input.jdTdb } : null;
    case 'setTimeRate':
      return isFiniteNum(input.daysPerSecond) ? { type: 'setTimeRate', daysPerSecond: input.daysPerSecond } : null;
    case 'setPaused':
      return typeof input.paused === 'boolean' ? { type: 'setPaused', paused: input.paused } : null;
    case 'setScale':
      return input.mode === 'real' || input.mode === 'display' ? { type: 'setScale', mode: input.mode } : null;
    default:
      return null;
  }
}
