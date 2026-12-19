// P1B 30 秒連續動畫＋逐幀時間穩定性：node anim.mjs <outDir> <viewsJson>
// 序列：0–6 s 米粒特寫(d1.05) → 6–12 s 平移到黑子特寫(d1.1) → 12–22 s 拉遠到全日面(d4，對準活動區) → 22–30 s 停在全日面
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const [OUT, VIEWS] = process.argv.slice(2); fs.mkdirSync(OUT, { recursive: true });
const V = JSON.parse(fs.readFileSync(VIEWS, 'utf8'));
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/502|404/.test(m.text())) errs.push(m.text().slice(0, 400)); });
await page.goto('http://localhost:4173/'); await page.waitForTimeout(2500);
await page.click('li[data-id="sun"]'); await page.click('section[aria-labelledby="ui-info-h"] button');
await page.waitForFunction(() => document.querySelector('[data-testid="flight-status"]')?.getAttribute('data-status') === 'arrived', null, { timeout: 60000 }).catch(() => {});
await page.selectOption('[data-testid="quality-select"]', 'high');
await page.evaluate(() => { const s = window.__ASTRO_SCENE__; s.setAutoResolution(false); s.command({ type: 'showLabels', visible: false }); s.command({ type: 'showOrbits', visible: false }); });
const setView = (v) => page.evaluate(([d, yaw, pitch]) => { const cam = window.__ASTRO_SCENE__.logic.camera; cam.orbit.distanceUnits = d * 6.2; cam.orbit.yawRad = yaw; cam.orbit.pitchRad = pitch; cam.goalDistanceUnits = null; cam.panOffsetUnits = { x: 0, y: 0, z: 0 }; }, [v.d, v.yaw, v.pitch]);
const analyze = (frames) => page.evaluate(async (frames) => {
  const cv = document.querySelector('canvas'); const c2 = document.createElement('canvas'); c2.width = 320; c2.height = 180; const g = c2.getContext('2d', { willReadFrequently: true });
  let prev = null; const diffs = [], clip = [];
  await new Promise((res) => { let n = 0; const f = () => { g.drawImage(cv, 0, 0, 320, 180); const d = g.getImageData(0, 0, 320, 180).data; let s = 0, cl = 0; for (let i = 0; i < d.length; i += 4) { if (Math.min(d[i], d[i + 1], d[i + 2]) >= 250) cl++; if (prev) s += Math.abs(d[i] - prev[i]) + Math.abs(d[i + 1] - prev[i + 1]) + Math.abs(d[i + 2] - prev[i + 2]); } if (prev) diffs.push(s / (d.length / 4 * 3)); clip.push(cl / (d.length / 4)); prev = new Uint8ClampedArray(d); if (++n < frames) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  return { frames, meanAbsDiff: +mean(diffs).toFixed(3), maxAbsDiff: +Math.max(...diffs).toFixed(3), clippedFracMax: +Math.max(...clip).toFixed(4) };
}, frames);
const res = { note: '逐幀 320x180 讀回，150 幀；差值為 0–255 尺度的平均絕對差（視覺時鐘 ×6、暫停時間）' };
for (const n of ['fulldisk', 'spotGroup', 'spot', 'granule', 'granule2', 'limb']) { await setView(V[n]); await page.waitForTimeout(600); res[n] = await analyze(150); }
await setView(V.granule); await page.waitForTimeout(500);
const b64 = await page.evaluate(async ([G, S, F]) => {
  const cv = document.querySelector('canvas'); const st = cv.captureStream(30);
  const mr = new MediaRecorder(st, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 12e6 }); const chunks = []; mr.ondataavailable = (e) => chunks.push(e.data); const done = new Promise((r) => (mr.onstop = r));
  const cam = window.__ASTRO_SCENE__.logic.camera; const t0 = performance.now(); mr.start();
  const sm = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
  const lerp = (a, b, k) => a + (b - a) * k; const lg = (a, b, k) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * k);
  await new Promise((res) => { const f = () => { const t = (performance.now() - t0) / 1000; let d, yaw, pitch;
    if (t < 6) { d = G.d; yaw = G.yaw; pitch = G.pitch; }
    else if (t < 12) { const k = sm((t - 6) / 6); d = lg(G.d, S.d, k); yaw = lerp(G.yaw, S.yaw, k); pitch = lerp(G.pitch, S.pitch, k); }
    else { const k = sm((t - 12) / 10); d = lg(S.d, F.d, k); yaw = lerp(S.yaw, F.yaw, k); pitch = lerp(S.pitch, F.pitch, k); }
    cam.orbit.distanceUnits = d * 6.2; cam.orbit.yawRad = yaw; cam.orbit.pitchRad = pitch; if (t < 30) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  mr.stop(); await done; const buf = new Uint8Array(await new Blob(chunks).arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode(...buf.subarray(i, i + 32768)); return btoa(s);
}, [V.granule, V.spot, V.fulldisk]);
fs.writeFileSync(`${OUT}/p1b-sun-30s.webm`, Buffer.from(b64, 'base64'));
res.errors = errs; fs.writeFileSync(`${OUT}/anim-metrics.json`, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res));
await b.close();
