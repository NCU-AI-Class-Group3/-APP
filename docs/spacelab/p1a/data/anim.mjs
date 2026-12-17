import { chromium } from 'playwright-core';
import fs from 'node:fs';
const OUT = 'p1a';
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('http://localhost:4173/'); await page.waitForTimeout(2500);
await page.click('li[data-id="sun"]'); await page.click('section[aria-labelledby="ui-info-h"] button');
await page.waitForFunction(() => document.querySelector('[data-testid="flight-status"]')?.getAttribute('data-status') === 'arrived', null, { timeout: 60000 }).catch(() => {});
await page.evaluate(() => { const s = window.__ASTRO_SCENE__; s.setAutoResolution(false); s.command({type:'showLabels',visible:false}); s.command({type:'showOrbits',visible:false}); });
const setView = (d, yaw, pitch) => page.evaluate(([d, yaw, pitch]) => { const cam = window.__ASTRO_SCENE__.logic.camera; cam.orbit.distanceUnits = d * 6.2; cam.orbit.yawRad = yaw; cam.orbit.pitchRad = pitch; cam.goalDistanceUnits = null; }, [d, yaw, pitch]);
const analyze = (frames) => page.evaluate(async (frames) => {
  const cv = document.querySelector('canvas'); const c2 = document.createElement('canvas'); c2.width = 320; c2.height = 180; const g = c2.getContext('2d', { willReadFrequently: true });
  let prev = null; const diffs = [], lum = [], clip = [];
  await new Promise(res => { let n = 0; const f = () => { g.drawImage(cv, 0, 0, 320, 180); const d = g.getImageData(0, 0, 320, 180).data; let s = 0, cl = 0, l = 0; for (let i = 0; i < d.length; i += 4) { l += (d[i] + d[i+1] + d[i+2]) / 3; if (Math.min(d[i], d[i+1], d[i+2]) >= 250) cl++; if (prev) s += Math.abs(d[i] - prev[i]) + Math.abs(d[i+1] - prev[i+1]) + Math.abs(d[i+2] - prev[i+2]); } if (prev) diffs.push(s / (d.length / 4 * 3)); lum.push(l / (d.length / 4)); clip.push(cl / (d.length / 4)); prev = new Uint8ClampedArray(d); if (++n < frames) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  const mx = a => Math.max(...a), mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  return { frames, meanAbsDiff: +mean(diffs).toFixed(3), maxAbsDiff: +mx(diffs).toFixed(3), lumMean: +mean(lum).toFixed(1), lumMinMax: [+Math.min(...lum).toFixed(1), +mx(lum).toFixed(1)], clippedFracMax: +mx(clip).toFixed(4) };
}, frames);
const rec = (name, ms) => page.evaluate(async ([ms]) => { const cv = document.querySelector('canvas'); const st = cv.captureStream(30); const mr = new MediaRecorder(st, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 8e6 }); const chunks = []; mr.ondataavailable = e => chunks.push(e.data); const done = new Promise(r => mr.onstop = r); mr.start(); await new Promise(r => setTimeout(r, ms)); mr.stop(); await done; const blob = new Blob(chunks); const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode(...buf.subarray(i, i + 32768)); return btoa(s); }, [ms]).then(b64 => fs.writeFileSync(`${OUT}/${name}.webm`, Buffer.from(b64, 'base64')));
const res = {};
for (const q of ['high', 'ultra']) {
  await page.selectOption('[data-testid="quality-select"]', q);
  for (const [n, d, yaw, pitch] of [['d16', 16, 0, 0.3], ['d4', 4, 0, 0.3], ['d1.3', 1.3, 0, 0.3], ['d1.02', 1.02, 0, 0.3]]) {
    await setView(d, yaw, pitch); await page.waitForTimeout(600);
    res[`${q}-${n}`] = await analyze(150);
  }
  // 360° 環繞：每 45° 的亮度與剪裁（檢查接縫／穿模造成的突變）
  const orbit = [];
  for (let k = 0; k < 8; k++) { await setView(1.5, k * Math.PI / 4, 0.3); await page.waitForTimeout(400); orbit.push(await analyze(10)); await page.screenshot({ path: `${OUT}/${q}-orbit${k * 45}.png`, clip: { x: 280, y: 57, width: 1300, height: 960 } }); }
  res[`${q}-orbit360`] = orbit.map(o => ({ lum: o.lumMean, clip: o.clippedFracMax }));
}
await page.selectOption('[data-testid="quality-select"]', 'high');
await setView(4, 0, 0.3); await rec('anim-high-d4', 6000);
await setView(1.3, 0.5, 0.3); await rec('anim-high-d1.3', 6000);
// 跨尺度縮放序列（連續縮放 60→1.02 半徑）
const zoom = []; for (const d of [60, 20, 8, 3, 1.5, 1.1, 1.02]) { await setView(d, 0.3, 0.3); await page.waitForTimeout(500); zoom.push([d, (await analyze(20)).meanAbsDiff]); await page.screenshot({ path: `${OUT}/zoom-${d}.png`, clip: { x: 280, y: 57, width: 1300, height: 960 } }); }
res.zoomSeq = zoom; res.errors = errs.slice(0, 5);
fs.writeFileSync(`${OUT}/anim-metrics.json`, JSON.stringify(res, null, 1));
console.log(JSON.stringify(res));
await b.close();
