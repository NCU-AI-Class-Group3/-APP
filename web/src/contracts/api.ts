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

export interface ChatResponse {
  reply: string;
  /** 前端需逐一以 parseCommand 驗證後再 dispatch。 */
  commands: Command[];
  sources: { title: string; url: string }[];
  /** 例如 'mock-rules'、'ollama:qwen2.5'。 */
  engine: string;
}
