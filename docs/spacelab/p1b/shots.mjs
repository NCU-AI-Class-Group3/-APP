// P1B 固定視角截圖：node shots.mjs <outDir> <tag> <port> <viewsJson> [quality=high] [only=a,b]
// 視角由新版建置計算（對準黑子方向）後寫入 viewsJson；舊版（P1A.1）以同一份視角重拍作前後對照。
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const [OUT, TAG, PORT, VIEWS, Q = 'high', ONLY = ''] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--force_high_performance_gpu', '--ignore-gpu-blocklist'] });
const page = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/502|404/.test(m.text())) errs.push(m.text().slice(0, 300)); });
await page.goto(`http://localhost:${PORT}/`); await page.waitForTimeout(2500);
await page.click('li[data-id="sun"]'); await page.click('section[aria-labelledby="ui-info-h"] button');
await page.waitForFunction(() => document.querySelector('[data-testid="flight-status"]')?.getAttribute('data-status') === 'arrived', null, { timeout: 60000 }).catch(() => {});
await page.selectOption('[data-testid="quality-select"]', Q);
await page.evaluate(() => { const s = window.__ASTRO_SCENE__; s.setAutoResolution(false); s.command({ type: 'showLabels', visible: false }); s.command({ type: 'showOrbits', visible: false }); });
let views;
if (fs.existsSync(VIEWS)) views = JSON.parse(fs.readFileSync(VIEWS, 'utf8'));
else {
  views = await page.evaluate(() => {
    const spots = window.__ASTRO_SCENE__.getSunSpotDirs(); const lead = spots.filter((s) => s.role === 'leading').sort((a, b) => b.penumbraRadius - a.penumbraRadius);
    const toYP = (d) => ({ yaw: Math.atan2(d[0], d[2]), pitch: Math.asin(Math.max(-1, Math.min(1, d[1]))) });
    const rot = (d, a) => [d[0] * Math.cos(a) + d[2] * Math.sin(a), d[1], -d[0] * Math.sin(a) + d[2] * Math.cos(a)];
    // 黑子最少的方向（米粒特寫）：在經緯網格上找離所有黑子最遠者
    let best = null, bd = -1;
    for (let la = -50; la <= 50; la += 10) for (let lo = -180; lo < 180; lo += 10) { const p = la * Math.PI / 180, l = lo * Math.PI / 180; const d = [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)]; let m = 9; for (const s of spots) m = Math.min(m, Math.acos(Math.min(1, d[0] * s.dir[0] + d[1] * s.dir[1] + d[2] * s.dir[2]))); if (m > bd) { bd = m; best = d; } }
    const main = lead[0]; const ar = main.dir;
    return {
      fulldisk: { d: 4, ...toYP(ar) },
      fulldisk2: { d: 4, yaw: 0, pitch: 0.3 },
      spot: { d: 1.1, ...toYP(main.dir) },
      spotGroup: { d: 1.35, ...toYP(main.dir) },
      granule: { d: 1.05, ...toYP(best) },
      granule2: { d: 1.3, ...toYP(best) },
      limb: { d: 2, ...toYP(rot(main.dir, 1.18)) },
      limbFull: { d: 4, ...toYP(rot(main.dir, 1.2)) },
      mainSpot: main,
    };
  });
  fs.writeFileSync(VIEWS, JSON.stringify(views, null, 1));
}
const only = ONLY ? ONLY.split(',') : null;
for (const [name, v] of Object.entries(views)) {
  if (name === 'mainSpot' || (only && !only.includes(name))) continue;
  await page.evaluate(([d, yaw, pitch]) => { const s = window.__ASTRO_SCENE__; const cam = s.logic.camera; cam.orbit.distanceUnits = d * 6.2; cam.orbit.yawRad = yaw; cam.orbit.pitchRad = pitch; cam.goalDistanceUnits = null; cam.panOffsetUnits = { x: 0, y: 0, z: 0 }; s.setSunVisualTime(100); }, [v.d, v.yaw, v.pitch]);
  await page.waitForTimeout(700);
  await page.evaluate(() => window.__ASTRO_SCENE__.setSunVisualTime(100)); await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/${TAG}-${name}.png`, clip: { x: 280, y: 57, width: 1300, height: 960 } });
}
console.log('errors:', JSON.stringify(errs.slice(0, 5)));
await b.close();
