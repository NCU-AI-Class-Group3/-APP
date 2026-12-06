import { CHAT_LIMITS, CHAT_SOFT_REQUEST_BYTES, type ChatContext, type ChatRequest, type ChatTurn } from '../contracts/api';
import type { Command } from '../contracts/commands';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { AppState } from './store';

/**
 * AI 場景上下文與對話限制（負責人：A，Phase 2 M0）。
 * D 的 AI 面板送出 /api/ai/chat 時使用 buildChatContext 與 prepareChatRequest，確保後端看到一致的場景狀態，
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

// ---- Unicode：契約字數 = code point（與 Python len() 一致）-------------------------------

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** 把孤立 surrogate（無法編成 UTF-8，後端回 422）換成 U+FFFD；合法的 surrogate pair 不變。 */
const REPLACEMENT_CHAR = String.fromCodePoint(0xfffd);
export const toWellFormed = (text: string): string => text.replace(LONE_SURROGATE, REPLACEMENT_CHAR);

/** Unicode code point 數（emoji、擴充漢字算 1；孤立 surrogate 也算 1，與 Python 相同）。 */
export function codePointLength(text: string): number {
  let n = 0;
  for (const _ of text) n += 1;
  return n;
}

/** 依 code point 截斷（不拆開 surrogate pair），被截斷時以「…」結尾且總長不超過 max。 */
function clipCodePoints(text: string, max: number): string {
  if (codePointLength(text) <= max) return text;
  return `${Array.from(text)
    .slice(0, max - 1)
    .join('')}…`;
}

/** 歷史必須以使用者訊息開頭（避免出現沒有提問的回答）。 */
function dropLeadingAssistant(turns: ChatTurn[]): ChatTurn[] {
  let i = 0;
  while (i < turns.length && turns[i]!.role !== 'user') i += 1;
  return i === 0 ? turns : turns.slice(i);
}

/**
 * 保留最近的對話，符合 CHAT_LIMITS 的輪數與總字數（code point）。策略：
 * 1. 由新到舊保留「整則」訊息，最舊的先丟；空白訊息略過。
 * 2. 單則超過 maxMessageChars 的歷史訊息（通常是長回答）依 code point 截斷並以「…」標示；本次輸入不經過此函式。
 * 3. 孤立 surrogate 換成 U+FFFD。
 * 4. 結果一定以 user 開頭；被截掉提問的回答一併移除。
 */
export function trimHistory(turns: readonly ChatTurn[]): ChatTurn[] {
  const out: ChatTurn[] = [];
  let chars = 0;
  for (let i = turns.length - 1; i >= 0 && out.length < CHAT_LIMITS.maxHistoryTurns; i--) {
    const t = turns[i]!;
    if (t.role !== 'user' && t.role !== 'assistant') continue;
    const content = clipCodePoints(toWellFormed(t.content), CHAT_LIMITS.maxMessageChars);
    if (content.trim() === '') continue;
    const n = codePointLength(content);
    if (chars + n > CHAT_LIMITS.maxHistoryChars) break;
    chars += n;
    out.unshift({ role: t.role, content });
  }
  return dropLeadingAssistant(out);
}

// ---- 完整請求的準備與驗證（D 的 AI 面板送出前呼叫）---------------------------------------

/** 完整 ChatRequest 序列化後的 UTF-8 位元組數（= 實際 HTTP 本體大小）。 */
export const chatRequestBytes = (request: ChatRequest): number =>
  new TextEncoder().encode(JSON.stringify(request)).byteLength;

/** 無法送出的原因（D 以 code 顯示繁體中文提示）。 */
export type ChatRequestIssue =
  | { code: 'empty-message' }
  | { code: 'message-too-long'; length: number; max: number }
  | { code: 'request-too-large'; bytes: number; max: number };

export type PreparedChatRequest =
  | {
      ok: true;
      request: ChatRequest;
      /** 實際送出的 UTF-8 位元組數 */
      bytes: number;
      /** 因字數、輪數或位元組預算而未送出的歷史訊息數 */
      droppedTurns: number;
      /** 本次輸入含孤立 surrogate 並已換成 U+FFFD */
      replacedInvalidChars: boolean;
    }
  | { ok: false; issue: ChatRequestIssue };

export interface ChatRequestDraft {
  message: string;
  context?: ChatContext;
  /** 完整對話紀錄（舊到新，不含本次；不含失敗或已取消的回合） */
  history?: readonly ChatTurn[];
  requestId?: string;
  /** 只能縮減雲端使用（false 時本次不用雲端；後端關閉時 true 不會開啟雲端）。 */
  allowCloud?: boolean;
}

/**
 * 組出符合契約的 ChatRequest。本次輸入不會被截斷：超過 maxMessageChars 回傳 message-too-long。
 * 位元組超過 budgetBytes（預設 28 KiB）時由最舊的歷史開始移除；場景上下文與本次輸入保持不變，
 * 仍然超過則回傳 request-too-large。這只改善使用者體驗；後端（422／413）才是安全邊界。
 */
export function prepareChatRequest(draft: ChatRequestDraft, budgetBytes: number = CHAT_SOFT_REQUEST_BYTES): PreparedChatRequest {
  const max = Math.min(budgetBytes, CHAT_LIMITS.maxRequestBytes);
  const message = toWellFormed(draft.message);
  if (message.trim() === '') return { ok: false, issue: { code: 'empty-message' } };
  const length = codePointLength(message);
  if (length > CHAT_LIMITS.maxMessageChars) {
    return { ok: false, issue: { code: 'message-too-long', length, max: CHAT_LIMITS.maxMessageChars } };
  }

  const build = (history: ChatTurn[]): ChatRequest => {
    const request: ChatRequest = { message };
    if (draft.context) request.context = draft.context;
    if (history.length > 0) request.history = history;
    if (draft.requestId) request.requestId = draft.requestId;
    if (draft.allowCloud !== undefined) request.allowCloud = draft.allowCloud;
    return request;
  };

  const original = draft.history ?? [];
  let history = trimHistory(original);
  let request = build(history);
  let bytes = chatRequestBytes(request);
  while (bytes > max && history.length > 0) {
    history = dropLeadingAssistant(history.slice(1));
    request = build(history);
    bytes = chatRequestBytes(request);
  }
  if (bytes > max) return { ok: false, issue: { code: 'request-too-large', bytes, max } };
  return { ok: true, request, bytes, droppedTurns: original.length - history.length, replacedInvalidChars: message !== draft.message };
}

let counter = 0;
/** 對話請求編號（≤ 64 字元），後端原樣回傳。 */
export const newChatRequestId = (): string => `chat-${Date.now().toString(36)}-${(counter += 1)}`;
