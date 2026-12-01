import type { CelestialBody } from '../core/types';

/**
 * 天體搜尋（純函式）。比對中文名、英文名與 id（大小寫不拘）。
 * 契約目前沒有別名欄位（見 docs/ui/INTEGRATION_NOTES.md）；日後 C 提供後在此擴充。
 */
export function searchBodies(bodies: readonly CelestialBody[], query: string): CelestialBody[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return bodies.filter((b) => b.name.zhTW.includes(q) || b.name.en.toLowerCase().includes(q) || b.id.toLowerCase().includes(q));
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
