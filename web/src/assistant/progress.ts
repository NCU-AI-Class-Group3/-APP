/**
 * 練習紀錄、錯題本與掌握度（Batch K5；只存在本機 localStorage，不含任何答案或解析）。
 *
 * 每次批改結果（去除重複送出）記一筆；掌握度由紀錄推算，不另外儲存，因此清除紀錄就等於重設。
 * 這是練習用的學習紀錄，不是正式評量成績（正式評量走 /api/assessment，由教師題庫批改）。
 */
export const PROGRESS_KEY = 'astro.tutor.progress.v1';
const MAX_ATTEMPTS = 400;

export interface Attempt {
  readonly submissionId: string;
  readonly templateId: string;
  readonly moduleId: string;
  readonly conceptId: string;
  readonly title: string;
  readonly result: 'correct' | 'incorrect' | 'unit_missing' | 'unit_mismatch';
  /** 這一題的第幾次作答（1 起算）。 */
  readonly attempt: number;
  readonly hintsSeen: number;
  readonly revealed: boolean;
  readonly atIso: string;
}

export interface ConceptMastery {
  readonly conceptId: string;
  readonly moduleId: string;
  readonly title: string;
  readonly tries: number;
  readonly correct: number;
  /** 0–1：最近五題的加權得分（第一次就答對 1、看過提示才對 0.6、看了解析 0）。 */
  readonly mastery: number;
  readonly lastIso: string;
}

export interface WrongItem {
  readonly templateId: string;
  readonly moduleId: string;
  readonly conceptId: string;
  readonly title: string;
  readonly wrongCount: number;
  readonly lastIso: string;
  /** 之後是否已經答對（已訂正）。 */
  readonly corrected: boolean;
}

const isAttempt = (v: unknown): v is Attempt => {
  if (typeof v !== 'object' || v === null) return false;
  const a = v as Record<string, unknown>;
  return typeof a.submissionId === 'string' && typeof a.templateId === 'string' && typeof a.moduleId === 'string' && typeof a.conceptId === 'string' && typeof a.result === 'string' && typeof a.attempt === 'number' && typeof a.atIso === 'string';
};

export function loadAttempts(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Attempt[] {
  try {
    const raw = storage?.getItem(PROGRESS_KEY);
    if (!raw) return [];
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null || !Array.isArray((v as { attempts?: unknown }).attempts)) return [];
    return (v as { attempts: unknown[] }).attempts.filter(isAttempt);
  } catch {
    return [];
  }
}

/** 記一筆（同一個 submissionId 不重複記）；回傳新的完整紀錄。 */
export function recordAttempt(a: Attempt, storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage): Attempt[] {
  const all = loadAttempts(storage);
  if (all.some((x) => x.submissionId === a.submissionId)) return all;
  const next = [...all, a].slice(-MAX_ATTEMPTS);
  try {
    storage?.setItem(PROGRESS_KEY, JSON.stringify({ schema: 1, attempts: next }));
  } catch {
    // 儲存空間不可用時只保留在記憶體（由呼叫端的狀態持有）
  }
  return next;
}

export function clearAttempts(storage: Pick<Storage, 'removeItem'> | undefined = globalThis.localStorage): void {
  try {
    storage?.removeItem(PROGRESS_KEY);
  } catch {
    // 同上
  }
}

/** 把同一題（templateId＋連續作答）收成「一題的結局」：第一次就對、提示後才對、未答對。 */
function episodes(attempts: readonly Attempt[]): { a: Attempt; score: number }[] {
  const out: { a: Attempt; score: number }[] = [];
  for (const a of attempts) {
    // 少寫或寫錯單位是格式提醒，不是概念答錯：不開新的一題，也不改變掌握度
    if (a.result === 'unit_missing' || a.result === 'unit_mismatch') continue;
    // attempt===1 開新的一題；之後的作答更新同一題的結局
    const last = out[out.length - 1];
    const score = a.result === 'correct' ? (a.attempt === 1 && a.hintsSeen === 0 ? 1 : 0.6) : 0;
    if (a.attempt > 1 && last && last.a.templateId === a.templateId) out[out.length - 1] = { a, score: a.revealed && a.result !== 'correct' ? 0 : score };
    else out.push({ a, score });
  }
  return out;
}

export function masteryByConcept(attempts: readonly Attempt[]): ConceptMastery[] {
  const by = new Map<string, { a: Attempt; score: number }[]>();
  for (const e of episodes(attempts)) by.set(e.a.conceptId, [...(by.get(e.a.conceptId) ?? []), e]);
  const out: ConceptMastery[] = [];
  for (const [conceptId, list] of by) {
    const recent = list.slice(-5);
    const last = list[list.length - 1]!.a;
    out.push({ conceptId, moduleId: last.moduleId, title: last.title, tries: list.length, correct: list.filter((e) => e.score > 0).length, mastery: recent.reduce((s, e) => s + e.score, 0) / recent.length, lastIso: last.atIso });
  }
  return out.sort((a, b) => a.moduleId.localeCompare(b.moduleId) || a.conceptId.localeCompare(b.conceptId));
}

export function wrongBook(attempts: readonly Attempt[]): WrongItem[] {
  const by = new Map<string, WrongItem>();
  for (const a of attempts) {
    const cur = by.get(a.templateId);
    if (a.result === 'correct') {
      // 第一次作答就答對的新一題才算「已訂正」
      if (cur && a.attempt === 1) by.set(a.templateId, { ...cur, corrected: true });
      continue;
    }
    // 只有「答錯」進錯題本；少寫單位、單位不符是格式提醒
    if (a.result !== 'incorrect') continue;
    by.set(a.templateId, { templateId: a.templateId, moduleId: a.moduleId, conceptId: a.conceptId, title: a.title, wrongCount: (cur?.wrongCount ?? 0) + 1, lastIso: a.atIso, corrected: false });
  }
  return [...by.values()].sort((a, b) => Number(a.corrected) - Number(b.corrected) || b.lastIso.localeCompare(a.lastIso));
}

/** 下一步建議：最弱且尚未訂正的概念。 */
export function nextRecommendation(attempts: readonly Attempt[]): { templateId: string; title: string; reason: string } | null {
  const wrong = wrongBook(attempts).find((w) => !w.corrected);
  if (wrong) return { templateId: wrong.templateId, title: wrong.title, reason: `這一題答錯過 ${wrong.wrongCount} 次，還沒有訂正` };
  const weak = masteryByConcept(attempts).filter((m) => m.mastery < 0.8).sort((a, b) => a.mastery - b.mastery)[0];
  if (!weak) return null;
  const tpl = [...attempts].reverse().find((a) => a.conceptId === weak.conceptId);
  return tpl ? { templateId: tpl.templateId, title: weak.title, reason: `掌握度 ${Math.round(weak.mastery * 100)}%` } : null;
}
