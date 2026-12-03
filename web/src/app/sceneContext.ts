import { CHAT_LIMITS, type ChatContext, type ChatTurn } from '../contracts/api';
import type { Command } from '../contracts/commands';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { AppState } from './store';

/**
 * AI 場景上下文與對話限制（負責人：A，Phase 2 M0）。
 * D 的 AI 面板送出 /api/ai/chat 時使用 buildChatContext 與 trimHistory，確保後端看到一致的場景狀態，
 * 且請求不超過 CHAT_LIMITS（後端同樣驗證，超過回 422／413）。
 */

/** AI 可產生的指令種類（= 前端 parseCommand 支援的 Command type）。新增 Command 時必須同步。 */
export const AI_CAPABILITIES: readonly Command['type'][] = ['focus', 'select', 'setTime', 'setTimeRate', 'setPaused', 'setScale'];

type SceneState = Pick<AppState, 'simTimeJdTdb' | 'focusId' | 'selectedId' | 'scaleMode' | 'simTimeRangeJdTdb'>;

export function buildChatContext(state: SceneState, provider: EphemerisProvider): ChatContext {
  const ctx: ChatContext = {
    focusId: state.focusId,
    jdTdb: state.simTimeJdTdb,
    scaleMode: state.scaleMode,
    bodyIds: provider
      .listBodies()
      .map((b) => b.id)
      .slice(0, CHAT_LIMITS.maxBodyIds),
    capabilities: [...AI_CAPABILITIES],
  };
  if (state.selectedId) ctx.selectedId = state.selectedId;
  if (state.simTimeRangeJdTdb) ctx.validRangeJdTdb = { ...state.simTimeRangeJdTdb };
  return ctx;
}

/** 保留最近的對話，同時符合輪數與總字數上限；單則超長訊息截斷到 maxMessageChars。 */
export function trimHistory(turns: readonly ChatTurn[]): ChatTurn[] {
  const out: ChatTurn[] = [];
  let chars = 0;
  for (let i = turns.length - 1; i >= 0 && out.length < CHAT_LIMITS.maxHistoryTurns; i--) {
    const t = turns[i]!;
    const content = t.content.slice(0, CHAT_LIMITS.maxMessageChars);
    if (!content) continue;
    if (chars + content.length > CHAT_LIMITS.maxHistoryChars) break;
    chars += content.length;
    out.unshift({ role: t.role, content });
  }
  return out;
}

let counter = 0;
/** 對話請求編號（≤ 64 字元），後端原樣回傳。 */
export const newChatRequestId = (): string => `chat-${Date.now().toString(36)}-${(counter += 1)}`;
