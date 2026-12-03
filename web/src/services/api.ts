import type {
  BodiesResponse,
  ChatRequest,
  ChatResponse,
  EphemerisResponse,
  HealthResponse,
  KnowledgeSearchResponse,
} from '../contracts/api';
import { NON_ANSWER_STATUSES } from '../contracts/api';
import { parseCommand, type Command } from '../contracts/commands';

/**
 * 後端 API 客戶端（負責人：A）。格式定義見 contracts/api.ts。
 * 後端為選用服務：網路或伺服器錯誤一律回傳 null，呼叫端需提供降級行為。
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

export const fetchBodies = (signal?: AbortSignal) => request<BodiesResponse>('/bodies', { signal });

export const fetchEphemeris = (bodyId: string, jdTdb: number, signal?: AbortSignal) =>
  request<EphemerisResponse>(`/ephemeris?body=${encodeURIComponent(bodyId)}&jdTdb=${jdTdb}`, { signal });

export const searchKnowledge = (q: string, k = 3, signal?: AbortSignal) =>
  request<KnowledgeSearchResponse>(`/knowledge/search?q=${encodeURIComponent(q)}&k=${k}`, { signal });

/**
 * 呼叫 AI 助手；回傳的 commands 已經過 parseCommand 驗證，不合法的會被丟棄。
 * 防禦式：非正常回答（NON_ANSWER_STATUSES）或帶 error 的回應一律不帶任何指令（後端已強制，此處再保護一次）。
 */
export async function postChat(body: ChatRequest, signal?: AbortSignal): Promise<ChatResponse | null> {
  const data = await request<ChatResponse>('/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!data) return null;
  const inert = (data.answerStatus !== undefined && NON_ANSWER_STATUSES.includes(data.answerStatus)) || data.error != null;
  const valid = (list: unknown): Command[] =>
    inert ? [] : (Array.isArray(list) ? list : []).map(parseCommand).filter((c): c is Command => c !== null);
  return { ...data, commands: valid(data.commands), suggestedCommands: valid(data.suggestedCommands) };
}
