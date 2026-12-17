// 30 秒連續動畫（實際 build、無注入）＋逐幀時間穩定性指標；前 3 段縮放順序與 P1A anim.mjs 相同的相機
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const OUT = process.argv[2]; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/502|404/.test(m.text())) errs.push(m.text().slice(0, 400)); });
await page.goto('http://localhost:4173/'); await page.waitForTimeout(2500);
await page.click('li[data-id="sun"]'); await page.click('section[aria-labelledby="ui-info-h"] button');
await page.waitForFunction(() => document.querySelector('[data-testid="flight-status"]')?.getAttribute('data-status') === 'arrived', null, { timeout: 60000 }).catch(() => {});
await page.selectOption('[data-testid="quality-select"]', 'high');
await page.evaluate(() => { const s = window.__ASTRO_SCENE__; s.setAutoResolution(false); s.command({ type: 'showLabels', visible: false }); s.command({ type: 'showOrbits', visible: false }); });
const setView = (d, yaw, pitch) => page.evaluate(([d, yaw, pitch]) => { const cam = window.__ASTRO_SCENE__.logic.camera; cam.orbit.distanceUnits = d * 6.2; cam.orbit.yawRad = yaw; cam.orbit.pitchRad = pitch; cam.goalDistanceUnits = null; cam.panOffsetUnits = { x: 0, y: 0, z: 0 }; }, [d, yaw, pitch]);
const analyze = (frames) => page.evaluate(async (frames) => {
  const cv = document.querySelector('canvas'); const c2 = document.createElement('canvas'); c2.width = 320; c2.height = 180; const g = c2.getContext('2d', { willReadFrequently: true });
  let prev = null; const diffs = [], clip = [];
  await new Promise((res) => { let n = 0; const f = () => { g.drawImage(cv, 0, 0, 320, 180); const d = g.getImageData(0, 0, 320, 180).data; let s = 0, cl = 0; for (let i = 0; i < d.length; i += 4) { if (Math.min(d[i], d[i + 1], d[i + 2]) >= 250) cl++; if (prev) s += Math.abs(d[i] - prev[i]) + Math.abs(d[i + 1] - prev[i + 1]) + Math.abs(d[i + 2] - prev[i + 2]); } if (prev) diffs.push(s / (d.length / 4 * 3)); clip.push(cl / (d.length / 4)); prev = new Uint8ClampedArray(d); if (++n < frames) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  return { frames, meanAbsDiff: +mean(diffs).toFixed(3), maxAbsDiff: +Math.max(...diffs).toFixed(3), clippedFracMax: +Math.max(...clip).toFixed(4) };
}, frames);
const res = {};
for (const [n, d] of [['d16', 16], ['d4', 4], ['d1.3', 1.3], ['d1.05', 1.05], ['d1.02', 1.02]]) { await setView(d, 0, 0.3); await page.waitForTimeout(600); res[n] = await analyze(150); }
// 30 秒：前 10 秒 d1.05 → 中 10 秒緩慢拉遠到 d4 → 後 10 秒 d4（連續錄製，視覺時鐘照常流動）
await setView(1.05, 0, 0.3); await page.waitForTimeout(500);
const b64 = await page.evaluate(async () => {
  const cv = document.querySelector('canvas'); const st = cv.captureStream(30);
  const mr = new MediaRecorder(st, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 12e6 }); const chunks = []; mr.ondataavailable = (e) => chunks.push(e.data); const done = new Promise((r) => (mr.onstop = r));
  const cam = window.__ASTRO_SCENE__.logic.camera; const t0 = performance.now(); mr.start();
  await new Promise((res) => { const f = () => { const t = (performance.now() - t0) / 1000; const k = Math.min(1, Math.max(0, (t - 10) / 10)); cam.orbit.distanceUnits = 6.2 * Math.exp(Math.log(1.05) + (Math.log(4) - Math.log(1.05)) * k * k * (3 - 2 * k)); if (t < 30) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  mr.stop(); await done; const buf = new Uint8Array(await new Blob(chunks).arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode(...buf.subarray(i, i + 32768)); return btoa(s);
});
fs.writeFileSync(`${OUT}/p1a1-sun-30s.webm`, Buffer.from(b64, 'base64'));
res.errors = errs; fs.writeFileSync(`${OUT}/anim-metrics.json`, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res));
await b.close();
