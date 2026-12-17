// 用法：node cmp.mjs <outDir> <variant...>   variant: p1a | A | B | C | final
// 相同相機、視覺時間 100 s、解析度 1920×1080、裁切區域與 P1A shots.mjs 一致；p1a＝不注入（原 shader）
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const CAND = 'C:/Users/user/Desktop/AstroMap-SpaceLab/docs/spacelab/p1a1/candidates';
const [OUT, ...VARS] = process.argv.slice(2); fs.mkdirSync(OUT, { recursive: true });
const Q = process.env.Q || 'high';
const src = (v) => ['common', `surf${v}`, 'main'].map((f) => fs.readFileSync(`${CAND}/${f}.glsl`, 'utf8')).join('\n');
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--force_high_performance_gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 1500)); });
await page.goto(process.env.URL || 'http://localhost:5173/'); await page.waitForTimeout(2500);
await page.click('li[data-id="sun"]'); await page.click('section[aria-labelledby="ui-info-h"] button');
await page.waitForFunction(() => document.querySelector('[data-testid="flight-status"]')?.getAttribute('data-status') === 'arrived', null, { timeout: 60000 }).catch(() => {});
await page.selectOption('[data-testid="quality-select"]', Q);
await page.evaluate(() => { const s = window.__ASTRO_SCENE__; s.setAutoResolution(false); s.command({ type: 'showLabels', visible: false }); s.command({ type: 'showOrbits', visible: false }); });
const R = 6.2;
const VIEWS = [['d16', 16, 0, 0.3], ['d4', 4, 0, 0.3], ['limb', 1.05, 0, 0, [0.995 * R, 0, 0]], ['d1.3', 1.3, 0, 0.3], ['d1.05', 1.05, 0, 0.3], ['d1.02', 1.02, 0, 0.3]];
const setView = (d, yaw, pitch, pan) => page.evaluate(([d, yaw, pitch, pan]) => { const s = window.__ASTRO_SCENE__; const cam = s.logic.camera; cam.orbit.distanceUnits = d * 6.2; cam.orbit.yawRad = yaw; cam.orbit.pitchRad = pitch; cam.goalDistanceUnits = null; cam.panOffsetUnits = { x: pan[0], y: pan[1], z: pan[2] }; s.setSunVisualTime(100); }, [d, yaw, pitch, pan || [0, 0, 0]]);
const frameMs = (n) => page.evaluate((n) => new Promise((res) => { const t = []; let last = performance.now(); const f = (now) => { t.push(now - last); last = now; if (t.length < n) requestAnimationFrame(f); else { t.shift(); t.sort((a, b) => a - b); res({ mean: +(t.reduce((a, b) => a + b, 0) / t.length).toFixed(2), p95: +t[Math.floor(t.length * 0.95)].toFixed(2) }); } }; requestAnimationFrame(f); }), n);
const report = {};
for (const v of VARS) {
  if (v !== 'p1a' && !v.startsWith('final')) {
    const code = src(v === 'final' ? 'C' : v);
    await page.evaluate((code) => { const sun = window.__ASTRO_SCENE__.visuals.get('sun'); const m = sun.material; m.fragmentShader = code; m.uniforms.uGranuleFreq ??= { value: 540 }; m.uniforms.uTeachScale ??= { value: 1 }; m.needsUpdate = true; }, code);
    if (process.env.TEACH) await page.evaluate((t) => { window.__ASTRO_SCENE__.visuals.get('sun').material.uniforms.uTeachScale.value = t; }, +process.env.TEACH);
    if (process.env.GAIN) await page.evaluate((g) => { window.__ASTRO_SCENE__.visuals.get('sun').material.uniforms.uGain.value = g; }, +process.env.GAIN);
  }
  if (v.startsWith('final') && process.env.TEACH) await page.evaluate((t) => window.__ASTRO_SCENE__.setSunTeachingMagnification(t), +process.env.TEACH);
  report[v] = {};
  for (const [name, d, yaw, pitch, pan] of VIEWS) {
    await setView(d, yaw, pitch, pan); await page.waitForTimeout(600);
    await page.evaluate(() => window.__ASTRO_SCENE__.setSunVisualTime(100)); await page.waitForTimeout(150);
    await page.screenshot({ path: `${OUT}/${v}-${name}.png`, clip: { x: 280, y: 57, width: 1300, height: 960 } });
    if (name === 'd4' || name === 'd1.02') report[v][name] = await frameMs(240);
  }
}
console.log(JSON.stringify({ report, errs: errs.slice(0, 4) }, null, 1));
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify({ report, errs }, null, 1));
await b.close();
