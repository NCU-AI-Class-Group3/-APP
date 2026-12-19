import type { BodyId, CelestialBody, StateVector } from '../core/types';
import type { Command, ScaleMode } from './commands';

/**
 * REST API 資料格式（契約負責人：D；後端實作：C）。JSON 一律 camelCase。
 * 後端對應：server/app/schemas.py；完整互動文件：後端啟動後的 /docs（OpenAPI）。
 *
 * | 方法 | 路徑                          | 回應                    | 實作負責 |
 * | GET  | /api/health                   | HealthResponse          | C |
 * | GET  | /api/bodies                   | BodiesResponse          | C |
 * | GET  | /api/ephemeris?body=&jdTdb=   | StateVector             | C |
 * | GET  | /api/knowledge/search?q=&k=   | KnowledgeSearchResponse | C |
 * | GET  | /api/ai/status                | AiStatusResponse        | C |
 * | POST | /api/ai/chat                  | ChatResponse            | C |
 */

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  timeUtc: string;
}

export interface BodiesResponse {
  bodies: ApiCelestialBody[];
  source: string;
}

/** GET /api/bodies DTO: server catalog data may omit the frontend-only display color. */
export type ApiCelestialBody = Omit<CelestialBody, 'color'> & { color?: string };

export type EphemerisResponse = StateVector & { source: string };

/** 知識分類（Phase 2A 契約；與 server/app/schemas.py KnowledgeCategory 相同）。 */
export type KnowledgeCategory =
  | 'physical'
  | 'orbit'
  | 'surface'
  | 'atmosphere'
  | 'moons-rings'
  | 'exploration'
  | 'concept'
  | 'phenomenon'
  | 'other';

export type SourceKind = 'knowledge-base' | 'official-api' | 'catalog' | 'computation';

/** 知識證據類型（Issue #19 C1；與 server/app/schemas.py EvidenceType 相同）。 */
export type EvidenceType = 'measured' | 'catalog' | 'derived' | 'definition' | 'explanation';

/** 知識庫受控授權代碼（Issue #19 C2；unverified 載入時應拒絕收錄）。 */
export type LicenseId =
  | 'us-gov-public-domain'
  | 'jpl-ssd-citation'
  | 'naif-free-use'
  | 'cc-by-4.0'
  | 'own-wording'
  | 'unverified';

export interface KnowledgePassage {
  id: string;
  bodyId: BodyId | null;
  title: string;
  text: string;
  sourceTitle: string;
  sourceUrl: string;
  score: number;
  /** v2 選填 */
  category?: KnowledgeCategory;
  evidence?: EvidenceType;
  retrievedAt?: string;
  license?: string;
  language?: 'zh-TW' | 'en';
  version?: number;
  /** 檢索方法，例：'bm25'、'dense-e5-small'、'hybrid-rrf' */
  retriever?: string;
}

export interface KnowledgeSearchResponse {
  query: string;
  passages: KnowledgePassage[];
  /** 格式為 "{id}@{version}"（Phase 2A C4）或舊版 id */
  source: string;
}

/**
 * 對話請求限制（必須與 server/app/schemas.py 的 CHAT_* 常數相同；契約測試會比對）。
 * - 字數 = Unicode code point（JS 以 Array.from 計算；不是 String.length 的 UTF-16 code unit）。
 * - maxRequestBytes = 完整 JSON 本體的 UTF-8 位元組（後端硬性上限，超過 413）。
 * 超過字數／輪數 → 後端 422；含孤立 surrogate → 422。
 * 前端送出前用 app/sceneContext.ts 的 prepareChatRequest 檢查並裁剪歷史；後端驗證才是安全邊界。
 */
export const CHAT_LIMITS = {
  maxMessageChars: 2000,
  maxHistoryTurns: 10,
  maxHistoryChars: 8000,
  maxBodyIds: 64,
  maxRequestBytes: 32768,
} as const;

/** 前端軟性位元組預算（28 KiB，比後端 32 KiB 保留 4 KiB 餘裕）；只用於使用者體驗，不是安全邊界。 */
export const CHAT_SOFT_REQUEST_BYTES = 28 * 1024;

/** 前端預設 AI 請求逾時（25 秒，大於後端整體降級預算約 20 秒，見 PHASE2_PLAN §9 R7）。 */
export const CHAT_DEFAULT_TIMEOUT_MS = 25_000;

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** AI 可看到的場景狀態（v2；全部選填以相容舊後端）。由 app/sceneContext.ts 的 buildChatContext 建立。 */
export interface ChatContext {
  focusId?: BodyId;
  jdTdb?: number;
  selectedId?: BodyId;
  scaleMode?: ScaleMode;
  /** 星曆有效範圍；AI 不得建議超出範圍的日期 */
  validRangeJdTdb?: { fromJdTdb: number; toJdTdb: number };
  /** 目前可操作的天體 id */
  bodyIds?: BodyId[];
  /** 前端支援的 Command type */
  capabilities?: Command['type'][];
}

export interface ChatRequest {
  message: string;
  context?: ChatContext;
  /** v2：最近的對話（舊到新），不含本次 message */
  history?: ChatTurn[];
  /** v2：前端請求編號（1–64 字元），後端原樣回傳；取消以 AbortController 中止 fetch */
  requestId?: string;
  /**
   * 選填：僅能縮減雲端使用（Issue #19 / R5）。
   * false 時本次不使用雲端模型；true 不會開啟後端已關閉的雲端（雲端預設關閉）。
   */
  allowCloud?: boolean;
}

export interface SourceRef {
  title: string;
  /** 公開網址（僅 http(s) 會渲染為連結；官方 API／目錄無網址時可為空字串）。 */
  url: string;
  /** v2：對應的知識庫文件 id 或官方 API 名稱 */
  id?: string;
  kind?: SourceKind;
  evidence?: EvidenceType;
  /** ISO-8601 日期（YYYY-MM-DD）或 UTC 時間 */
  retrievedAt?: string;
  license?: string;
  version?: number;
}

/**
 * 回答狀態（v2）：answered 有依據的回答；insufficient-evidence 檢索不足（明確表示不確定、不附來源）；
 * out-of-scope 非天文問題；refused 拒絕；error 服務錯誤。
 */
export type AnswerStatus = 'answered' | 'insufficient-evidence' | 'out-of-scope' | 'refused' | 'error';

export type LlmProvider = 'gemini' | 'ollama' | 'rules';

/**
 * 降級原因（契約 v2.1，固定列舉；與 server/app/schemas.py FallbackReason 相同）。UI 以代碼對照繁體中文，不顯示後端字串。
 * - 未啟用：cloud-disabled（雲端 AI 未經授權開啟）
 * - 未設定：missing-api-key、no-base-url
 * - 呼叫失敗：unavailable（連線失敗）、timeout（推論逾時）、rate-limited（速率限制）、
 *   quota-exceeded（免費額度用盡）、invalid-response（模型回應不合法）
 * 舊版或更新版後端可能送出未知值，UI 須以通用文案處理。
 */
export type ProviderDisabledReason = 'cloud-disabled' | 'missing-api-key' | 'no-base-url';
export type LlmErrorCode = 'unavailable' | 'timeout' | 'rate-limited' | 'quota-exceeded' | 'invalid-response';
export type FallbackReason =
  | 'cloud-disabled'
  | 'missing-api-key'
  | 'no-base-url'
  | 'unavailable'
  | 'timeout'
  | 'rate-limited'
  | 'quota-exceeded'
  | 'invalid-response';

/** 實際產生回答的引擎；fallback=true 表示首選引擎失敗後降級。 */
export interface ModelInfo {
  provider: LlmProvider;
  model: string;
  fallback: boolean;
  fallbackReason?: FallbackReason;
}

/**
 * API 層錯誤碼（契約 v2.1）。invalid-request＝使用者請求不合法（HTTP 422）；payload-too-large＝超過 32 KiB（HTTP 413）；
 * quota-exceeded 不應自動重試。HTTP 錯誤沒有 ChatResponse 本體，前端依狀態碼對照：
 * 413→payload-too-large、422→invalid-request、429→rate-limited、5xx→internal（見 PHASE2_PLAN R4）。
 */
export type ChatErrorCode =
  | 'timeout'
  | 'rate-limited'
  | 'quota-exceeded'
  | 'unavailable'
  | 'invalid-request'
  | 'payload-too-large'
  | 'internal';

export interface ChatError {
  code: ChatErrorCode;
  /** 後端固定的安全文字（不含例外細節）；UI 應以 code 顯示繁體中文提示 */
  message: string;
  retryable: boolean;
}

/** 非正常回答：commands、suggestedCommands 必為空（後端強制，前端 postChat 再防禦一次）。 */
export const NON_ANSWER_STATUSES: readonly AnswerStatus[] = ['insufficient-evidence', 'out-of-scope', 'refused', 'error'];

/**
 * AI 回覆類型：chat 一般對話／science 依知識庫回答（應附來源）／action 使用者要求的操作／error 服務錯誤。
 */
export type ChatKind = 'chat' | 'science' | 'action' | 'error';

export interface ChatResponse {
  reply: string;
  /** 舊版後端可能沒有此欄位，前端視為 'chat'。 */
  kind?: ChatKind;
  /** 使用者明確要求的操作；前端逐一以 parseCommand 驗證後 dispatch。reply 不代表已完成。 */
  commands: Command[];
  /** 只顯示為建議按鈕，使用者點擊才執行；同樣需經 parseCommand。 */
  suggestedCommands?: Command[];
  sources: SourceRef[];
  /** 相容 v1 的引擎字串，例如 'mock-rules'、'gemini:gemini-3.1-flash-lite'；新 UI 改讀 model。 */
  engine: string;
  /** v2 選填 */
  answerStatus?: AnswerStatus;
  model?: ModelInfo;
  requestId?: string;
  error?: ChatError;
}

/** Phase 2B 預留的唯讀科學工具（M0 只定義名稱；不得執行任意程式碼）。 */
export const SCIENCE_TOOL_NAMES = ['getBodyInfo', 'getDistance', 'compareBodies', 'getSceneContext'] as const;
export type ScienceToolName = (typeof SCIENCE_TOOL_NAMES)[number];

export interface ToolCall {
  name: ScienceToolName;
  arguments: Record<string, string | number | boolean | null>;
}

/** GET /api/ai/status 契約（Issue #19 / PHASE2_PLAN §9 R5）。只反映既有狀態，不主動探測雲端，絕不回傳金鑰。 */
export type AiProviderHealth = 'unknown' | 'ok' | 'down';

export interface AiProviderStatus {
  provider: LlmProvider;
  model: string;
  /** 設定齊全（有金鑰或 base URL），不代表可用 */
  configured: boolean;
  /** 依目前後端設定是否會被嘗試 */
  enabled: boolean;
  reason?: ProviderDisabledReason;
  health: AiProviderHealth;
  lastError?: LlmErrorCode;
}

export interface AiStatusResponse {
  cloudEnabled: boolean;
  /** 依嘗試順序排列；最後一筆永遠是 rules */
  providers: AiProviderStatus[];
  /** "{id}@{version}" */
  knowledgeBase: string;
  retriever: string;
}

/**
 * 前端 AI 請求結果契約（PHASE2_PLAN §9 R4、R7）：
 * - aborted：使用者中止等待（前端停止等待，後端同步端點仍可能跑完當前呼叫，最多受 ASTRO_LLM_TIMEOUT_S 限制）
 * - timeout：前端等待逾時（預設 CHAT_DEFAULT_TIMEOUT_MS = 25s）
 * - offline：網路無法連線
 * - http：非 2xx 回應（413／422／429／5xx）
 * - backend：200 回應但 answerStatus==='error'、帶有 ChatError 或回應格式異常
 */
export type ChatFailureKind = 'aborted' | 'timeout' | 'offline' | 'http' | 'backend';

export type ChatResult =
  | { ok: true; data: ChatResponse }
  | {
      ok: false;
      kind: ChatFailureKind;
      status?: number;
      code?: ChatErrorCode;
      retryable: boolean;
      error?: ChatError;
      data?: ChatResponse;
    };

/** 評估集格式（shared/eval/qa.jsonl，Issue #19 #6；結構由 D 管理、資料由 C 維護）。 */
export interface EvalQuestion {
  id: string;
  question: string;
  language: 'zh-TW' | 'en';
  split: 'dev' | 'test';
  bodyId: BodyId | null;
  expectedFacts: string[];
  acceptableSourceIds: string[];
  answerable: boolean;
  history?: ChatTurn[];
  trap?: string;
}
