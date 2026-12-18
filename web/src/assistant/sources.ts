/**
 * 把助教回應中的來源代碼解析成標題與網址（Batch K；來源表本來就在前端，不由後端或模型提供網址）。
 * 代碼種類：science/sources.ts 的 id、教材來源 id、`edu:Mx`（教材模組）、`catalog`（天體目錄）、`ephemeris`（星曆）。
 */
import { SOURCES } from '../science/sources';
import type { EduContent } from '../spacelab/education/content';

export interface ResolvedSource {
  readonly id: string;
  readonly title: string;
  readonly url?: string;
}

const BUILTIN: Readonly<Record<string, string>> = {
  catalog: '本專案天體目錄（shared/catalog；數值來源見各天體條目）',
  ephemeris: '本機星曆（astronomy-engine／克卜勒軌道要素，見「資料來源」頁）',
  scene: '目前的模擬場景狀態',
};

export function resolveSource(id: string, edu: EduContent | null): ResolvedSource {
  const sci = (SOURCES as Readonly<Record<string, { title: string; url?: string }>>)[id];
  if (sci) return { id, title: sci.title, ...(sci.url ? { url: sci.url } : {}) };
  const m = /^edu:(M[1-8])$/.exec(id);
  if (m) {
    const mod = edu?.modules.find((x) => x.id === m[1]);
    return { id, title: `本站教材 ${m[1]}${mod ? `：${mod.title}` : ''}` };
  }
  const es = edu?.sources.find((s) => s.id === id);
  if (es) return { id, title: es.title, ...(es.url && /^https?:\/\//.test(es.url) ? { url: es.url } : {}) };
  return { id, title: BUILTIN[id] ?? id };
}
