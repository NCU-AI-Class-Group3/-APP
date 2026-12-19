// P1B 效能量測：一致條件（解除垂直同步或同步、production build、1920x1080、DPR1、自動降解析度停用），
// 每檔位×視角 3 輪×30 秒、輪間重新載入；記錄 GPU 時脈／功耗／VRAM 與 renderer.info。
// 用法：node perf.mjs <out.json> <uncapped|vsync> <tag> [qualities=high,ultra] [views=d4,d1.3]
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const [OUT, MODE, TAG, Q = 'high,ultra', V = 'd4,d1.3'] = process.argv.slice(2);
const smi = () => { try { const [u, m, p, c] = execSync('nvidia-smi --query-gpu=utilization.gpu,memory.used,power.draw,clocks.gr --format=csv,noheader,nounits').toString().trim().split(',').map(Number); return { gpuUtil: u, vramMiB: m, powerW: p, clockMHz: c }; } catch { return null; } };
const args = ['--force_high_performance_gpu', '--ignore-gpu-blocklist']; if (MODE === 'uncapped') args.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
const b = await chromium.launch({ channel: 'chrome', headless: false, args });
const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
async function open(q, d) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/502|404/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await page.goto(`http://localhost:${process.env.PORT || 4173}/`); await page.waitForTimeout(2500);
  await page.click('li[data-id="sun"]'); await page.click('section[aria-labelledby="ui-info-h"] button');
  await page.waitForFunction(() => document.querySelector('[data-testid="flight-status"]')?.getAttribute('data-status') === 'arrived', null, { timeout: 60000 }).catch(() => {});
  await page.selectOption('[data-testid="quality-select"]', q);
  await page.evaluate(([d]) => { const s = window.__ASTRO_SCENE__; s.setAutoResolution(false); s.command({ type: 'showLabels', visible: false }); const cam = s.logic.camera; cam.orbit.distanceUnits = d * 6.2; cam.goalDistanceUnits = null; }, [d]);
  const timer = await page.evaluate(() => window.__ASTRO_SCENE__.enableGpuTimer ? window.__ASTRO_SCENE__.enableGpuTimer(true) : { supported: false, absent: true });
  await page.waitForTimeout(1500); return { page, errs, timer };
}
const frames = (page, ms) => page.evaluate((ms) => new Promise(res => { const t = []; let last = performance.now(); const end = last + ms; const f = (n) => { t.push(n - last); last = n; if (n < end) requestAnimationFrame(f); else res(t); }; requestAnimationFrame(f); }), ms);
const stats = (t) => { const a = t.slice(2).sort((x, y) => x - y); const avg = a.reduce((s, v) => s + v, 0) / a.length; const p = q => a[Math.min(a.length - 1, Math.floor(q * a.length))]; return { frames: a.length, fpsAvg: +(1000 / avg).toFixed(1), msAvg: +avg.toFixed(2), msP50: +p(.5).toFixed(2), msP95: +p(.95).toFixed(2), msP99: +p(.99).toFixed(2), msMax: +a[a.length - 1].toFixed(2) }; };
const rs = (page) => page.evaluate(() => ({ ...window.__ASTRO_SCENE__.getRenderStats(), renderer: window.__ASTRO_DEBUG__.renderer, heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576) }));
const out = { tag: TAG, env: { viewport: '1920x1080@1x', mode: MODE, chrome: b.version(), date: new Date().toISOString() }, rounds: [] };
for (const q of Q.split(',')) for (const vn of V.split(',')) { const d = +vn.slice(1); for (let r = 1; r <= 3; r++) {
  const { page, errs, timer } = await open(q, d); const s0 = smi(); const t = await frames(page, 30000); const s1 = smi(); const info = await rs(page); const gpuTimer = await page.evaluate(() => window.__ASTRO_SCENE__.getGpuTimerSummary ? window.__ASTRO_SCENE__.getGpuTimerSummary() : null);
  const st = stats(t); out.rounds.push({ quality: q, view: vn, round: r, ...st, timerExt: timer, gpuTimer, stats: info, smiStart: s0, smiEnd: s1, errors: errs });
  console.log(q, vn, r, JSON.stringify(st), JSON.stringify(s1)); fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); await page.close();
} }
console.log('DONE'); await b.close();
