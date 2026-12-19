/**
 * 評量批改的前端資料層（Batch K2）。
 * 題庫答案只在後端（`/api/assessment/*`）；前端只有題幹。後端不可用時所有函式回傳 null／不可用，
 * 介面退回「自我檢核」模式。批改紀錄只存在本機瀏覽器（localStorage），不上傳。
 */
const API_BASE: string = import.meta.env.VITE_API_BASE ?? '/api';
const KEY = 'spacelab.grades.v1';

export type GradeResult = 'correct' | 'incorrect' | 'needs_review' | 'unit_missing' | 'unit_mismatch' | 'unparseable';
const RESULTS: readonly GradeResult[] = ['correct', 'incorrect', 'needs_review', 'unit_missing', 'unit_mismatch', 'unparseable'];

export const RESULT_LABEL: Record<GradeResult, string> = {
  correct: '正確',
  incorrect: '不正確',
  needs_review: '需人工／自我評量',
  unit_missing: '缺少單位',
  unit_mismatch: '單位不符',
  unparseable: '無法判讀',
};

export interface GradeResponse {
  readonly questionId: string;
  readonly result: GradeResult;
  readonly score: number;
  readonly maxScore: number;
  readonly feedback: string;
  readonly explanation: string;
  readonly expectedUnit: string | null;
  readonly rubric: readonly string[];
}

export interface AssessmentStatus {
  readonly available: boolean;
  readonly questionCount: number;
  readonly reason: string | null;
}

/** 本機保存的批改紀錄（每題只留最近一次與嘗試次數）。 */
export interface GradeRecord {
  readonly result: GradeResult;
  readonly score: number;
  readonly maxScore: number;
  readonly attempts: number;
  readonly atMs: number;
}
export type GradeBook = Readonly<Record<string, GradeRecord>>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isResult = (v: unknown): v is GradeResult => typeof v === 'string' && (RESULTS as readonly string[]).includes(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function parseGradeResponse(v: unknown): GradeResponse | null {
  if (!isObj(v) || typeof v.questionId !== 'string' || !isResult(v.result) || !num(v.score) || !num(v.maxScore)) return null;
  return {
    questionId: v.questionId,
    result: v.result,
    score: v.score,
    maxScore: v.maxScore,
    feedback: typeof v.feedback === 'string' ? v.feedback : '',
    explanation: typeof v.explanation === 'string' ? v.explanation : '',
    expectedUnit: typeof v.expectedUnit === 'string' ? v.expectedUnit : null,
    rubric: Array.isArray(v.rubric) ? v.rubric.filter((x): x is string => typeof x === 'string') : [],
  };
}

async function getJson(path: string, init?: RequestInit): Promise<unknown> {
  try {
    const res = await fetch(`${API_BASE}${path}`, init);
    return res.ok ? ((await res.json()) as unknown) : null;
  } catch {
    return null;
  }
}

export async function fetchAssessmentStatus(signal?: AbortSignal): Promise<AssessmentStatus> {
  const v = await getJson('/assessment/status', { signal });
  if (!isObj(v) || typeof v.available !== 'boolean') return { available: false, questionCount: 0, reason: '後端未連線' };
  return { available: v.available, questionCount: num(v.questionCount) ? v.questionCount : 0, reason: typeof v.reason === 'string' ? v.reason : null };
}

export async function fetchOptions(questionId: string, signal?: AbortSignal): Promise<readonly string[]> {
  const v = await getJson(`/assessment/options/${encodeURIComponent(questionId)}`, { signal });
  return isObj(v) && Array.isArray(v.options) ? v.options.filter((x): x is string => typeof x === 'string') : [];
}

export async function postGrade(questionId: string, answer: string, asChoice: boolean): Promise<GradeResponse | null> {
  const v = await getJson('/assessment/grade', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questionId, answer: answer.slice(0, 500), asChoice }),
  });
  return parseGradeResponse(v);
}

export function loadGradeBook(): GradeBook {
  try {
    const p: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const out: Record<string, GradeRecord> = {};
    if (isObj(p)) {
      for (const [id, r] of Object.entries(p)) {
        if (isObj(r) && isResult(r.result) && num(r.score) && num(r.maxScore) && num(r.attempts) && num(r.atMs)) {
          out[id] = { result: r.result, score: r.score, maxScore: r.maxScore, attempts: r.attempts, atMs: r.atMs };
        }
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveGradeBook(book: GradeBook): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(book));
  } catch {
    /* 儲存空間不可用時只保留在記憶體 */
  }
}

/** 無法判讀（沒有實際批改）不計入紀錄。 */
export function recordGrade(book: GradeBook, g: GradeResponse, nowMs: number): GradeBook {
  if (g.result === 'unparseable') return book;
  const prev = book[g.questionId];
  return { ...book, [g.questionId]: { result: g.result, score: g.score, maxScore: g.maxScore, attempts: (prev?.attempts ?? 0) + 1, atMs: nowMs } };
}

export interface ProgressSummary {
  readonly total: number;
  readonly attempted: number;
  readonly correct: number;
  /** 需要再練習：不正確、缺單位、單位不符 */
  readonly wrongIds: readonly string[];
  readonly reviewIds: readonly string[];
  /** 只計自動批改題（correct／wrong）；沒有任何自動批改題時為 null */
  readonly autoAccuracy: number | null;
}

export function summarize(book: GradeBook, questionIds: readonly string[]): ProgressSummary {
  const wrongIds: string[] = [];
  const reviewIds: string[] = [];
  let attempted = 0;
  let correct = 0;
  for (const id of questionIds) {
    const r = book[id];
    if (!r) continue;
    attempted += 1;
    if (r.result === 'correct') correct += 1;
    else if (r.result === 'needs_review') reviewIds.push(id);
    else wrongIds.push(id);
  }
  const auto = correct + wrongIds.length;
  return { total: questionIds.length, attempted, correct, wrongIds, reviewIds, autoAccuracy: auto > 0 ? correct / auto : null };
}
