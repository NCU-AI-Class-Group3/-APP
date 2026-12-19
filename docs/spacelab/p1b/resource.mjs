// 資源管理回歸：畫質切換循環 N 次，記錄 geometries／textures／programs／JS heap／VRAM 是否收斂。node resource.mjs <out.json> [cycles=60] [port=4173]
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const [OUT, CYC = '60', PORT = '4173'] = process.argv.slice(2);
const smi = () => { try { return +execSync('nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits').toString().trim(); } catch { return null; } };
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/502|404/.test(m.text())) errs.push(m.text().slice(0, 300)); });
await page.goto(`http://localhost:${PORT}/`); await page.waitForTimeout(2500);
await page.click('li[data-id="sun"]'); await page.click('section[aria-labelledby="ui-info-h"] button');
await page.waitForFunction(() => document.querySelector('[data-testid="flight-status"]')?.getAttribute('data-status') === 'arrived', null, { timeout: 60000 }).catch(() => {});
await page.evaluate(() => { const s = window.__ASTRO_SCENE__; s.setAutoResolution(false); s.enableGpuTimer?.(true); });
const snap = () => page.evaluate(() => { const s = window.__ASTRO_SCENE__.getRenderStats(); return { geometries: s.geometries, textures: s.textures, programs: s.programs, heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576) }; });
const series = []; series.push({ cycle: 0, ...(await snap()), vramMiB: smi() });
for (let i = 1; i <= +CYC; i++) { for (const q of ['low', 'ultra', 'medium', 'high']) { await page.selectOption('[data-testid="quality-select"]', q); await page.waitForTimeout(40); } if (i % 10 === 0) { await page.waitForTimeout(800); series.push({ cycle: i, ...(await snap()), vramMiB: smi() }); } }
const out = { cycles: +CYC, series, errors: errs }; fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); console.log(JSON.stringify(series)); await b.close();
