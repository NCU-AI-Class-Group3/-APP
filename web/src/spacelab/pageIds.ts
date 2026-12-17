/** SpaceLab 頁面 id（首屏 chunk 只需要這份清單；頁面標題與實驗對照在動態載入的 registry）。 */
export const PAGE_IDS = ['home', 'solar-system', 'solar-lab', 'interior', 'sunspots', 'solar-wind', 'magnetosphere', 'aurora-ionosphere', 'space-weather', 'courses', 'sources', 'assistant', 'settings'] as const;

export type PageId = (typeof PAGE_IDS)[number];

export function isPageId(v: string): v is PageId {
  return (PAGE_IDS as readonly string[]).includes(v);
}
