import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const OUT = 'p1a';
const smi = () => { try { const [u, m, p, c] = execSync('nvidia-smi --query-gpu=utilization.gpu,memory.used,power.draw,clocks.gr --format=csv,noheader,nounits').toString().trim().split(',').map(Number); return { gpuUtil: u, vramMiB: m, powerW: p, clockMHz: c }; } catch { return null; } };
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--force_high_performance_gpu', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
async function open(q, d) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/502|404/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await page.goto('http://localhost:4173/'); await page.waitForTimeout(2500);
  await page.click('li[data-id="sun"]'); await page.click('section[aria-labelledby="ui-info-h"] button');
  await page.waitForFunction(() => document.querySelector('[data-testid="flight-status"]')?.getAttribute('data-status') === 'arrived', null, { timeout: 60000 }).catch(() => {});
  await page.selectOption('[data-testid="quality-select"]', q);
  await page.evaluate(([d]) => { const s = window.__ASTRO_SCENE__; s.setAutoResolution(false); s.command({ type: 'showLabels', visible: false }); const cam = s.logic.camera; cam.orbit.distanceUnits = d * 6.2; cam.goalDistanceUnits = null; }, [d]);
  await page.waitForTimeout(1500);
  return { page, errs };
}
const frames = (page, ms) => page.evaluate((ms) => new Promise(res => { const t = []; let last = performance.now(); const end = last + ms; const f = (n) => { t.push(n - last); last = n; if (n < end) requestAnimationFrame(f); else res(t); }; requestAnimationFrame(f); }), ms);
const stats = (t) => { const a = t.slice(2).sort((x, y) => x - y); const avg = a.reduce((s, v) => s + v, 0) / a.length; const p = q => a[Math.min(a.length - 1, Math.floor(q * a.length))]; return { frames: a.length, fpsAvg: +(1000 / avg).toFixed(1), msAvg: +avg.toFixed(2), msP50: +p(.5).toFixed(2), msP95: +p(.95).toFixed(2), msP99: +p(.99).toFixed(2), msMax: +a[a.length - 1].toFixed(2) }; };
const rs = (page) => page.evaluate(() => ({ ...window.__ASTRO_SCENE__.getRenderStats(), renderer: window.__ASTRO_DEBUG__.renderer, heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576) }));
const out = { env: { viewport: '1920x1080@1x', vsync: 'disabled (uncapped)', chrome: b.version() }, rounds: [], resourceCycle: null, stability: null };

// 1) 資源釋放：畫質切換循環（建立／釋放後處理管線與 render target）
{
  const { page, errs } = await open('high', 4);
  const before = { ...(await rs(page)), smi: smi() };
  for (let i = 0; i < 20; i++) for (const q of ['low', 'ultra', 'medium', 'high']) { await page.selectOption('[data-testid="quality-select"]', q); await page.waitForTimeout(60); }
  await page.waitForTimeout(1500);
  const after = { ...(await rs(page)), smi: smi() };
  out.resourceCycle = { cycles: '20 x (low,ultra,medium,high)', before, after, errors: errs };
  await page.close();
}
// 2) 效能：每檔位 × 視角，3 輪 × 30 秒（輪間重新載入）
for (const q of ['high', 'ultra']) for (const [vn, d] of [['full-disk d4', 4], ['close d1.3', 1.3]]) for (let r = 1; r <= 3; r++) {
  const { page, errs } = await open(q, d);
  const smi0 = smi(); const t = await frames(page, 30000); const smi1 = smi(); const info = await rs(page);
  out.rounds.push({ quality: q, view: vn, round: r, ...stats(t), stats: info, smiStart: smi0, smiEnd: smi1, errors: errs });
  console.log(q, vn, r, JSON.stringify(stats(t)));
  fs.writeFileSync(`${OUT}/perf-p1a.json`, JSON.stringify(out, null, 1));
  await page.close();
}
// 3) 10 分鐘穩定性（High，全日面）：每 30 秒取 5 秒視窗
{
  const { page, errs } = await open('high', 4); const series = [];
  for (let k = 0; k < 20; k++) { const t = await frames(page, 5000); const s = stats(t); const info = await rs(page); series.push({ tMin: +(k * 30 / 60).toFixed(1), ...s, heapMB: info.heapMB, geometries: info.geometries, textures: info.textures, programs: info.programs, ...smi() }); await page.waitForTimeout(25000); }
  out.stability = { quality: 'high', view: 'full-disk d4', series, errors: errs };
  await page.close();
}
fs.writeFileSync(`${OUT}/perf-p1a.json`, JSON.stringify(out, null, 1));
console.log('DONE');
await b.close();
