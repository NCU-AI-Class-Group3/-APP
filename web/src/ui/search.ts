import type { CelestialBody } from '../core/types';

/**
 * 天體搜尋（純函式，不假設只有八大行星）。比對中文名、英文名、id 與 `aliases`（資料存在時），大小寫不拘。
 * 名稱完全相符者排在前面。
 */
export function searchBodies(bodies: readonly CelestialBody[], query: string): CelestialBody[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const names = (b: CelestialBody): string[] => [b.name.zhTW.toLowerCase(), b.name.en.toLowerCase(), b.id.toLowerCase()];
  const aliasesOf = (b: CelestialBody): string[] => (b.aliases ?? []).map((a) => a.toLowerCase());
  const hits = bodies.filter((b) => [...names(b), ...aliasesOf(b)].some((n) => n.includes(q)));
  const exact = (b: CelestialBody) => [...names(b), ...aliasesOf(b)].includes(q);
  return [...hits.filter(exact), ...hits.filter((b) => !exact(b))];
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
