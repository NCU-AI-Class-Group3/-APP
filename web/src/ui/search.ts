import type { CelestialBody } from '../core/types';

/** 比對用正規化：全半形、大小寫、重音符號、空白與連接號（含「－」「·」）一律視為相同。 */
const norm = (s: string): string => s.normalize('NFKD').replace(/[\s\p{M}\p{Pd}·・]/gu, '').toLowerCase();

/**
 * 天體搜尋（純函式，不假設只有八大行星）；主搜尋列與探索面板共用。
 * 比對中文名、英文名、id 與 `aliases` 的任一部分。排序：完全相符 → 開頭相符 → 部分相符，同級維持目錄順序。
 * 「泰坦（土衛六）」這種名稱，括號內外各自都算完整名稱。
 */
export function searchBodies(bodies: readonly CelestialBody[], query: string): CelestialBody[] {
  const q = norm(query);
  if (!q) return [];
  const rank = (b: CelestialBody): number => {
    let best = 3;
    for (const raw of [b.id, b.name.zhTW, b.name.en, ...(b.aliases ?? [])]) {
      for (const n of [raw, ...raw.split(/[（）()/]/)].map(norm)) {
        if (n) best = Math.min(best, n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3);
      }
    }
    return best;
  };
  const hits = bodies.map((b) => [rank(b), b] as const).filter(([r]) => r < 3);
  return hits.sort((a, b) => a[0] - b[0]).map(([, b]) => b);
}

/** 只允許 http(s) 連結；來源 URL 屬於不可信輸入，其餘協定（javascript:、data: 等）一律不當成連結。 */
export function safeHttpUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}
