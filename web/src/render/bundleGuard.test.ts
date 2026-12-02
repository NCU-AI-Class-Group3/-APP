import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Production bundle 防護：從 App 實際使用的場景入口（SceneCanvas.tsx）出發，沿著相對 import 走完整個依賴圖，
 * 確認研究用程式碼、Horizons fixtures、測試、獨立測試畫面、歷史文件都不會被打包。
 * （靜態分析；與 `vite build` 輸出的實際檢查互相印證，見 docs/HANDOFF.md。）
 */
const RENDER = resolve(__dirname);
const ENTRY = join(RENDER, 'SceneCanvas.tsx');

function resolveImport(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec);
  for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}.json`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (existsSync(c) && !c.endsWith(sep)) {
      try {
        readFileSync(c);
        return c;
      } catch {
        /* 目錄：繼續找 */
      }
    }
  }
  return null;
}

function closure(entry: string): Set<string> {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length) {
    const f = stack.pop() as string;
    if (seen.has(f)) continue;
    seen.add(f);
    if (f.endsWith('.json')) continue;
    const src = readFileSync(f, 'utf8');
    const re = /(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g;
    for (const m of src.matchAll(re)) {
      const spec = m[1] ?? m[2] ?? m[3];
      if (!spec || !spec.startsWith('.')) continue;
      if (/^import\s+type\b/.test(m[0])) continue; // 只有型別，不進 bundle
      const r = resolveImport(f, spec);
      if (r) stack.push(r);
    }
  }
  return seen;
}

const rel = (p: string) => relative(RENDER, p).split(sep).join('/');

describe('production bundle import graph (from SceneCanvas.tsx)', () => {
  const files = [...closure(ENTRY)].map(rel);

  it('never pulls in tests, the dev harness, Horizons fixtures, error metrics, the reference provider or fetch tools', () => {
    const forbidden = files.filter((f) => /\.test\.tsx?$/.test(f) || f.startsWith('dev/') || f.includes('fixtures/') || f.includes('tools/') || /horizonsFixture|errorMetrics|keplerProvider/.test(f) || f.startsWith('docs/'));
    expect(forbidden).toEqual([]);
  });

  it('the only research module in the bundle is kepler.ts + the official Table 1 JSON (used for orbit periods)', () => {
    const research = files.filter((f) => f.startsWith('ephemerisReference/')).sort();
    expect(research).toEqual(['ephemerisReference/data/jplTable1.json', 'ephemerisReference/kepler.ts']);
  });

  it('includes the runtime modules it should (sanity check that the walker works)', () => {
    for (const f of ['sceneModel.ts', 'sceneInput.ts', 'camera/cameraController.ts', 'renderSpace.ts', 'pick.ts']) expect(files).toContain(f);
  });
});
