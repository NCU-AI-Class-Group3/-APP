// P1C 資源釋放回歸：node resource.mjs <out.json> [cycles=60]
// ① 畫質切換循環（low→ultra→medium→high），每 10 循環記錄 geometries／textures／programs／heap／VRAM 與大氣 RT 狀態；
// ② Low 時大氣 RT 必須為 null（已釋放）、High 時重建；③ 頁面內 SceneController dispose→重新 mount 由 React 重新載入頁面驗證（reload 循環 5 次）。
import fs from 'node:fs';
import { launch, openSun, smi } from './lib.mjs';
const [OUT, CYC = '60'] = process.argv.slice(2);
const { browser, ctx } = await launch('vsync');
const { page, errs, validity } = await openSun(ctx, 'high');
const snap = () => page.evaluate(() => { const s = window.__ASTRO_SCENE__.getRenderStats(); return { geometries: s.geometries, textures: s.textures, programs: s.programs, atmo: s.sunAtmosphere, heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576) }; });
const series = [{ cycle: 0, ...(await snap()), vramMiB: smi()?.vramMiB }];
const lowChecks = [];
for (let i = 1; i <= +CYC; i++) {
  for (const q of ['low', 'ultra', 'medium', 'high']) {
    await page.selectOption('[data-testid="quality-select"]', q);
    await page.waitForTimeout(60);
    if (q === 'low' && i % 10 === 0) lowChecks.push({ cycle: i, ...(await snap()) });
  }
  if (i % 10 === 0) { await page.waitForTimeout(800); series.push({ cycle: i, ...(await snap()), vramMiB: smi()?.vramMiB }); }
}
const reloads = [];
for (let k = 0; k < 5; k++) { await page.reload(); await page.waitForFunction(() => !!window.__ASTRO_SCENE__); await page.waitForTimeout(2500); reloads.push({ k, ...(await snap()), vramMiB: smi()?.vramMiB }); }
const out = { cycles: +CYC, validity: { valid: validity.valid, reasons: validity.reasons, renderer: validity.renderer }, series, lowChecks, reloads, errors: errs };
fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); console.log(JSON.stringify({ series: series.map((s) => [s.cycle, s.geometries, s.textures, s.programs, s.heapMB, s.vramMiB, s.atmo?.target]), low: lowChecks.map((l) => l.atmo?.target ?? null), reloads: reloads.map((r) => [r.textures, r.vramMiB]) }));
await browser.close();
