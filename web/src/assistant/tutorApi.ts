/**
 * 場景感知助教的前端資料層（Batch K；後端 `/api/tutor/*`，定義見 server/app/tutor）。
 * 後端為選用：所有函式在離線、逾時、格式錯誤時回傳帶 `kind` 的失敗結果，介面據此降級為離線規則式。
 * 回應一律先驗證結構才使用；`suggestions` 只是「建議」，執行前還要經 actions.ts 的允許清單驗證。
 */
const API_BASE: string = import.meta.env.VITE_API_BASE ?? '/api';

export interface TutorFact {
  readonly id: string;
  readonly label: string;
  readonly text: string;
  readonly kind: string;
  readonly kindLabel: string;
  readonly sourceId?: string;
}

export interface TutorPassage {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  readonly kind: string;
  readonly sourceIds: readonly string[];
  readonly url?: string;
}

export interface SceneStamp {
  readonly version: number;
  readonly jdTdb: number;
  readonly focusId: string;
  readonly page: string;
  readonly eventId?: string;
  readonly eventTS?: number;
}

export type AskStatus = 'answered' | 'insufficient' | 'no-data' | 'clarify' | 'refused';

export interface AskResponse {
  readonly reply: string;
  readonly status: AskStatus;
  readonly mode: 'llm' | 'rules' | 'offline';
  readonly model: { readonly provider: string; readonly model: string; readonly fallback?: boolean; readonly fallbackReason?: string };
  readonly facts: readonly TutorFact[];
  readonly passages: readonly TutorPassage[];
  readonly usedIds: readonly string[];
  readonly suggestions: readonly unknown[];
  readonly clarifyOptions: readonly unknown[];
  readonly sceneStamp: SceneStamp;
  readonly resolvedBodyId?: string;
  readonly limits: readonly string[];
  readonly latencyMs: number;
}

export type Failure = { readonly ok: false; readonly kind: 'aborted' | 'timeout' | 'offline' | 'http' | 'invalid'; readonly status?: number };
export type Result<T> = { readonly ok: true; readonly data: T } | Failure;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const str = (v: unknown): v is string => typeof v === 'string';
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

async function call(path: string, body: unknown | null, timeoutMs: number, signal?: AbortSignal): Promise<Result<unknown>> {
  if (signal?.aborted) return { ok: false, kind: 'aborted' };
  const ctrl = new AbortController();
  let timedOut = false;
  const onAbort = (): void => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, body === null ? { signal: ctrl.signal } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    if (!res.ok) return { ok: false, kind: 'http', status: res.status };
    return { ok: true, data: (await res.json()) as unknown };
  } catch {
    if (signal?.aborted) return { ok: false, kind: 'aborted' };
    return { ok: false, kind: timedOut ? 'timeout' : 'offline' };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

function parseAsk(v: unknown): AskResponse | null {
  if (!isObj(v) || !str(v.reply) || !str(v.status) || !isObj(v.sceneStamp) || !isObj(v.model)) return null;
  const st = v.sceneStamp;
  if (typeof st.version !== 'number' || typeof st.jdTdb !== 'number' || !str(st.focusId) || !str(st.page)) return null;
  const facts: TutorFact[] = [];
  for (const f of arr(v.facts)) if (isObj(f) && str(f.id) && str(f.label) && str(f.text) && str(f.kind)) facts.push({ id: f.id, label: f.label, text: f.text, kind: f.kind, kindLabel: str(f.kindLabel) ? f.kindLabel : f.kind, ...(str(f.sourceId) ? { sourceId: f.sourceId } : {}) });
  const passages: TutorPassage[] = [];
  for (const p of arr(v.passages)) if (isObj(p) && str(p.id) && str(p.title) && str(p.text)) passages.push({ id: p.id, title: p.title, text: p.text, kind: str(p.kind) ? p.kind : 'concept', sourceIds: arr(p.sourceIds).filter(str), ...(str(p.url) && /^https?:\/\//.test(p.url) ? { url: p.url } : {}) });
  const status = (['answered', 'insufficient', 'no-data', 'clarify', 'refused'] as const).find((s) => s === v.status);
  if (!status) return null;
  return {
    reply: v.reply,
    status,
    mode: v.mode === 'llm' ? 'llm' : 'rules',
    model: { provider: str(v.model.provider) ? v.model.provider : 'rules', model: str(v.model.model) ? v.model.model : '', fallback: v.model.fallback === true, ...(str(v.model.fallbackReason) ? { fallbackReason: v.model.fallbackReason } : {}) },
    facts,
    passages,
    usedIds: arr(v.usedIds).filter(str),
    suggestions: arr(v.suggestions),
    clarifyOptions: arr(v.clarifyOptions),
    sceneStamp: { version: st.version, jdTdb: st.jdTdb, focusId: st.focusId, page: st.page, ...(str(st.eventId) ? { eventId: st.eventId } : {}), ...(typeof st.eventTS === 'number' ? { eventTS: st.eventTS } : {}) },
    ...(str(v.resolvedBodyId) ? { resolvedBodyId: v.resolvedBodyId } : {}),
    limits: arr(v.limits).filter(str),
    latencyMs: typeof v.latencyMs === 'number' ? v.latencyMs : 0,
  };
}

export interface HistoryTurn {
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly focusId?: string;
}

export async function askTutor(question: string, scene: Record<string, unknown>, history: readonly HistoryTurn[], opts: { signal?: AbortSignal; useModel?: boolean; requestId?: string; formalOpen?: { questionId: string; prompt: string } | null } = {}): Promise<Result<AskResponse>> {
  const body = { question: question.slice(0, 600), scene, history: history.slice(-8).map((t) => ({ role: t.role, content: t.content.slice(0, 2000), ...(t.focusId ? { focusId: t.focusId } : {}) })), useModel: opts.useModel ?? true, ...(opts.requestId ? { requestId: opts.requestId } : {}), ...(opts.formalOpen ? { formalOpen: { questionId: opts.formalOpen.questionId, prompt: opts.formalOpen.prompt.slice(0, 600) } } : {}) };
  const r = await call('/tutor/ask', body, 26_000, opts.signal);
  if (!r.ok) return r;
  const data = parseAsk(r.data);
  return data ? { ok: true, data } : { ok: false, kind: 'invalid' };
}

export interface TutorStatus {
  readonly modelConfigured: boolean;
  readonly modelName: string;
  readonly modelState: string;
  readonly templates: number;
}

export async function fetchTutorStatus(signal?: AbortSignal): Promise<TutorStatus | null> {
  const r = await call('/tutor/status', null, 4000, signal);
  if (!r.ok || !isObj(r.data)) return null;
  const m = isObj(r.data.localModel) ? r.data.localModel : {};
  return { modelConfigured: m.configured === true, modelName: str(m.model) ? m.model : '', modelState: str(m.state) ? m.state : 'off', templates: typeof r.data.templates === 'number' ? r.data.templates : 0 };
}

export const warmTutor = (): Promise<Result<unknown>> => call('/tutor/warm', {}, 4000);

export interface Quiz {
  readonly token: string;
  readonly templateId: string;
  readonly moduleId: string;
  readonly conceptId: string;
  readonly level: string;
  readonly title: string;
  readonly prompt: string;
  readonly kind: 'numeric' | 'choice';
  readonly unit?: string;
  readonly options: readonly string[];
  readonly hintCount: number;
  readonly page?: string;
  readonly sourceIds: readonly string[];
  readonly sceneBased: boolean;
  /** 變式題：同概念、數字與原實驗不同。 */
  readonly variant: boolean;
  readonly stamp: Record<string, unknown>;
}

function parseQuiz(v: unknown): Quiz | null {
  if (!isObj(v) || !str(v.token) || !str(v.templateId) || !str(v.moduleId) || !str(v.prompt) || (v.kind !== 'numeric' && v.kind !== 'choice')) return null;
  return {
    token: v.token, templateId: v.templateId, moduleId: v.moduleId, conceptId: str(v.conceptId) ? v.conceptId : '', level: str(v.level) ? v.level : 'basic', title: str(v.title) ? v.title : '', prompt: v.prompt, kind: v.kind,
    ...(str(v.unit) ? { unit: v.unit } : {}), options: arr(v.options).filter(str), hintCount: typeof v.hintCount === 'number' ? v.hintCount : 0, ...(str(v.page) ? { page: v.page } : {}),
    sourceIds: arr(v.sourceIds).filter(str), sceneBased: v.sceneBased === true, variant: v.variant === true, stamp: isObj(v.stamp) ? v.stamp : {},
  };
}

export async function fetchQuiz(req: { scene?: Record<string, unknown>; moduleId?: string; conceptId?: string; templateId?: string; level: string; exclude?: readonly string[]; variant?: boolean; seed?: number }): Promise<Result<Quiz>> {
  const r = await call('/tutor/quiz', req, 8000);
  if (!r.ok) return r;
  const q = parseQuiz(r.data);
  return q ? { ok: true, data: q } : { ok: false, kind: 'invalid' };
}

export type QuizResult = 'correct' | 'incorrect' | 'unit_missing' | 'unit_mismatch' | 'unparseable';

export interface QuizGrade {
  readonly submissionId: string;
  readonly templateId: string;
  readonly moduleId: string;
  readonly conceptId: string;
  readonly result: QuizResult;
  readonly feedback: string;
  readonly hint?: string;
  readonly reveal: boolean;
  readonly explanation?: string;
  readonly correctText?: string;
  readonly duplicate: boolean;
}

export async function gradeQuiz(token: string, answer: string, attempt: number, submissionId: string): Promise<Result<QuizGrade>> {
  const r = await call('/tutor/quiz/grade', { token, answer: answer.slice(0, 200), attempt, submissionId }, 8000);
  if (!r.ok) return r;
  const v = r.data;
  const result = isObj(v) ? (['correct', 'incorrect', 'unit_missing', 'unit_mismatch', 'unparseable'] as const).find((x) => x === v.result) : undefined;
  if (!isObj(v) || !result || !str(v.submissionId) || !str(v.templateId)) return { ok: false, kind: 'invalid' };
  return {
    ok: true,
    data: {
      submissionId: v.submissionId, templateId: v.templateId, moduleId: str(v.moduleId) ? v.moduleId : '', conceptId: str(v.conceptId) ? v.conceptId : '', result, feedback: str(v.feedback) ? v.feedback : '',
      ...(str(v.hint) ? { hint: v.hint } : {}), reveal: v.reveal === true, ...(str(v.explanation) ? { explanation: v.explanation } : {}), ...(str(v.correctText) ? { correctText: v.correctText } : {}), duplicate: v.duplicate === true,
    },
  };
}
