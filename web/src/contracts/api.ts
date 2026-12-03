import type { BodyId, CelestialBody, StateVector } from '../core/types';
import type { Command } from './commands';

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

export interface KnowledgePassage {
  id: string;
  bodyId: BodyId | null;
  title: string;
  text: string;
  sourceTitle: string;
  sourceUrl: string;
  score: number;
}

export interface KnowledgeSearchResponse {
  query: string;
  passages: KnowledgePassage[];
  source: string;
}

export interface ChatRequest {
  message: string;
  context?: { focusId?: BodyId; jdTdb?: number };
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
  sources: { title: string; url: string }[];
  /** 例如 'mock-rules'、'ollama:qwen2.5'。 */
  engine: string;
}
