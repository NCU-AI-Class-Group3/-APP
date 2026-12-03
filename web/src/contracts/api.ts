import type { BodyId, CelestialBody, StateVector } from '../core/types';
import type { Command, ScaleMode } from './commands';

/**
 * REST API 資料格式（負責人：A）。JSON 一律 camelCase。
 * 後端對應：server/app/schemas.py；完整互動文件：後端啟動後的 /docs（OpenAPI）。
 *
 * | 方法 | 路徑                          | 回應                | 實作負責 |
 * | GET  | /api/health                   | HealthResponse      | A |
 * | GET  | /api/bodies                   | BodiesResponse      | C |
 * | GET  | /api/ephemeris?body=&jdTdb=   | StateVector         | C |
 * | GET  | /api/knowledge/search?q=&k=   | KnowledgeSearchResponse | C |
 * | POST | /api/ai/chat                  | ChatResponse        | A |
 */

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  timeUtc: string;
}

export interface BodiesResponse {
  bodies: CelestialBody[];
  source: string;
}

export type EphemerisResponse = StateVector & { source: string };

/** 知識分類（Phase 2 契約 v2；與 server/app/schemas.py KnowledgeCategory 相同）。 */
export type KnowledgeCategory = 'physical' | 'orbit' | 'surface' | 'atmosphere' | 'exploration' | 'concept' | 'phenomenon' | 'other';

export type SourceKind = 'knowledge-base' | 'official-api' | 'catalog';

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
  retrievedAt?: string;
  license?: string;
  language?: 'zh-TW' | 'en';
  /** 檢索方法，例：'bm25'、'dense-e5-small'、'hybrid-rrf' */
  retriever?: string;
}

export interface KnowledgeSearchResponse {
  query: string;
  passages: KnowledgePassage[];
  source: string;
}

/**
 * 對話請求限制（必須與 server/app/schemas.py 的 CHAT_* 常數相同；契約測試會比對）。
 * 超過字數／輪數 → 後端 422；超過位元組 → 413。前端送出前用 app/sceneContext.ts 的 trimHistory 截斷。
 */
export const CHAT_LIMITS = {
  maxMessageChars: 2000,
  maxHistoryTurns: 10,
  maxHistoryChars: 8000,
  maxBodyIds: 64,
  maxRequestBytes: 32768,
} as const;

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
}

export interface SourceRef {
  title: string;
  url: string;
  /** v2：對應的知識庫文件 id 或官方 API 名稱 */
  id?: string;
  kind?: SourceKind;
  retrievedAt?: string;
  license?: string;
}

/**
 * 回答狀態（v2）：answered 有依據的回答；insufficient-evidence 檢索不足（明確表示不確定、不附來源）；
 * out-of-scope 非天文問題；refused 拒絕；error 服務錯誤。
 */
export type AnswerStatus = 'answered' | 'insufficient-evidence' | 'out-of-scope' | 'refused' | 'error';

export type LlmProvider = 'gemini' | 'ollama' | 'rules';

/** 實際產生回答的引擎；fallback=true 表示首選引擎失敗後降級。 */
export interface ModelInfo {
  provider: LlmProvider;
  model: string;
  fallback: boolean;
  fallbackReason?: string;
}

export type ChatErrorCode = 'timeout' | 'rate-limited' | 'unavailable' | 'invalid-request' | 'internal';

export interface ChatError {
  code: ChatErrorCode;
  message: string;
  retryable: boolean;
}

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
