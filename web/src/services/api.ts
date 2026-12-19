import type {
  AiStatusResponse,
  BodiesResponse,
  ChatErrorCode,
  ChatRequest,
  ChatResponse,
  ChatResult,
  EphemerisResponse,
  HealthResponse,
  KnowledgeSearchResponse,
} from '../contracts/api';
import { CHAT_DEFAULT_TIMEOUT_MS, NON_ANSWER_STATUSES } from '../contracts/api';
import { parseCommand, type Command } from '../contracts/commands';

/**
 * 後端 API 客戶端（負責人：D）。格式定義見 contracts/api.ts。
 * 後端為選用服務：既有便利函式失敗時回傳 null；AI 對話可使用 postChatResult 區分中止／逾時／離線／HTTP／後端錯誤。
 */
const API_BASE: string = import.meta.env.VITE_API_BASE ?? '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(`${API_BASE}${path}`, init);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse | null> {
  const data = await request<HealthResponse>('/health', { signal });
  return data?.status === 'ok' ? data : null;
}

export async function fetchAiStatus(signal?: AbortSignal): Promise<AiStatusResponse | null> {
  const data = await request<AiStatusResponse>('/ai/status', { signal });
  if (!data || typeof data.cloudEnabled !== 'boolean' || !Array.isArray(data.providers)) return null;
  return data;
}

export const fetchBodies = (signal?: AbortSignal) => request<BodiesResponse>('/bodies', { signal });

export const fetchEphemeris = (bodyId: string, jdTdb: number, signal?: AbortSignal) =>
  request<EphemerisResponse>(`/ephemeris?body=${encodeURIComponent(bodyId)}&jdTdb=${jdTdb}`, { signal });

export const searchKnowledge = (q: string, k = 3, signal?: AbortSignal) =>
  request<KnowledgeSearchResponse>(`/knowledge/search?q=${encodeURIComponent(q)}&k=${k}`, { signal });

export interface PostChatOptions {
  signal?: AbortSignal;
  /** 等待逾時（毫秒），預設 CHAT_DEFAULT_TIMEOUT_MS（25s）。 */
  timeoutMs?: number;
}

function sanitizeChatResponse(data: ChatResponse): ChatResponse {
  const inert = (data.answerStatus !== undefined && NON_ANSWER_STATUSES.includes(data.answerStatus)) || data.error != null;
  const valid = (list: unknown): Command[] =>
    inert ? [] : (Array.isArray(list) ? list : []).map(parseCommand).filter((c): c is Command => c !== null);
  return { ...data, commands: valid(data.commands), suggestedCommands: valid(data.suggestedCommands) };
}

function mapHttpStatus(status: number): { code: ChatErrorCode; retryable: boolean } {
  if (status === 413) return { code: 'payload-too-large', retryable: false };
  if (status === 422) return { code: 'invalid-request', retryable: false };
  if (status === 408) return { code: 'timeout', retryable: true };
  if (status === 429) return { code: 'rate-limited', retryable: true };
  if (status >= 500) return { code: 'internal', retryable: true };
  return { code: 'invalid-request', retryable: false };
}

/**
 * 具型別的 AI 對話請求（PHASE2_PLAN §9 R4、R7）：
 * 區分使用者中止（aborted）、前端逾時（timeout）、離線（offline）、HTTP 錯誤（http）與後端錯誤（backend）。
 * 註：前端 abort 只停止等待，後端同步端點仍可能執行完該次模型呼叫（最多 ASTRO_LLM_TIMEOUT_S）。
 */
export async function postChatResult(body: ChatRequest, options: PostChatOptions = {}): Promise<ChatResult> {
  const { signal, timeoutMs = CHAT_DEFAULT_TIMEOUT_MS } = options;
  if (signal?.aborted) return { ok: false, kind: 'aborted', retryable: false };

  const ctrl = new AbortController();
  let timedOut = false;
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer =
    Number.isFinite(timeoutMs) && timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          ctrl.abort();
        }, timeoutMs)
      : null;

  try {
    const res = await fetch(`${API_BASE}/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const mapped = mapHttpStatus(res.status);
      return { ok: false, kind: 'http', status: res.status, code: mapped.code, retryable: mapped.retryable };
    }
    let raw: unknown;
    try {
      raw = await res.json();
    } catch {
      if (signal?.aborted) return { ok: false, kind: 'aborted', retryable: false };
      if (timedOut) return { ok: false, kind: 'timeout', code: 'timeout', retryable: true };
      return { ok: false, kind: 'backend', status: res.status, code: 'internal', retryable: true };
    }
    if (!raw || typeof raw !== 'object' || typeof (raw as ChatResponse).reply !== 'string') {
      return { ok: false, kind: 'backend', status: res.status, code: 'internal', retryable: true };
    }
    const data = sanitizeChatResponse(raw as ChatResponse);
    if (data.answerStatus === 'error' || data.error != null) {
      return {
        ok: false,
        kind: 'backend',
        status: res.status,
        code: data.error?.code ?? 'internal',
        retryable: data.error?.retryable ?? false,
        ...(data.error ? { error: data.error } : {}),
        data,
      };
    }
    return { ok: true, data };
  } catch {
    if (signal?.aborted) return { ok: false, kind: 'aborted', retryable: false };
    if (timedOut) return { ok: false, kind: 'timeout', code: 'timeout', retryable: true };
    return { ok: false, kind: 'offline', code: 'unavailable', retryable: true };
  } finally {
    if (timer !== null) clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * 呼叫 AI 助手（保留相容）；回傳的 commands 已經過 parseCommand 驗證，不合法的會被丟棄。
 * 防禦式：非正常回答（NON_ANSWER_STATUSES）或帶 error 的回應一律不帶任何指令（後端已強制，此處再保護一次）。
 */
export async function postChat(body: ChatRequest, signal?: AbortSignal): Promise<ChatResponse | null> {
  const result = await postChatResult(body, signal ? { signal } : {});
  if (result.ok) return result.data;
  if (result.kind === 'backend' && result.data) return result.data;
  return null;
}
