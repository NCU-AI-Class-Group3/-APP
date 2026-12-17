// P1C 固定視角截圖：node shots.mjs <outDir> <tag> [quality=high] [only=a,b] [atmo=on|off]
// 視角由日冕環／日珥的世界方向計算（決定性佈局＋固定科學時間），寫入 <outDir>/views.json。
// 每張圖前檢查有效性（renderer／解析度／相機距離），無效者檔名加 -INVALID 並記錄原因。
import fs from 'node:fs';
import { launch, openSun, setView, cameraCheck, toYP, norm, cross } from './lib.mjs';

const [OUT, TAG, Q = 'high', ONLY = '', ATMO = 'on'] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const { browser, ctx } = await launch('vsync');
const { page, errs, validity } = await openSun(ctx, Q, { expectAtmosphere: ATMO === 'on' && Q !== 'low' });
if (ATMO === 'off') await page.evaluate(() => window.__ASTRO_SCENE__.setSunAtmosphereVisible(false));

const arcs = await page.evaluate(() => window.__ASTRO_SCENE__.getSunArcDirs());
const spots = await page.evaluate(() => window.__ASTRO_SCENE__.getSunSpotDirs());
const up = [0, 1, 0];
const perpView = (P, flip = 1) => norm(cross(up, P).map((x) => x * flip));
const hedge = arcs.filter((a) => a.kind === 'hedgerow').sort((a, b) => b.chord - a.chord)[0];
const arch = arcs.filter((a) => a.kind === 'arch').sort((a, b) => b.apexHeight - a.apexHeight)[0];
const loop = arcs.filter((a) => a.kind === 'loop').sort((a, b) => b.chord - a.chord)[0];
const lead = spots.filter((s) => s.role === 'leading').sort((a, b) => b.penumbraRadius - a.penumbraRadius)[0];
const views = {};
views.fulldisk = { d: 4, ...toYP(lead.dir) };
// 正面觀看弧平面且位於臨邊：相機方向 ⟂ 頂點方向且 ⟂ 弦方向
const faceOn = (a) => norm(cross(a.apexDir, a.chordDir));
views.limb = { d: 2.3, ...toYP(faceOn(hedge)) };
views.promClose = { d: 0.42, ...toYP(faceOn(hedge)), pan: hedge.apexDir.map((x) => x * 1.03) };
views.promEdge = { d: 0.42, ...toYP(perpView(hedge.apexDir)), pan: hedge.apexDir.map((x) => x * 1.03) };
views.archClose = { d: 0.42, ...toYP(faceOn(arch)), pan: arch.apexDir.map((x) => x * 1.04) };
views.loopClose = { d: 0.5, ...toYP(faceOn(loop)), pan: loop.apexDir.map((x) => x * 1.04) };
views.loopOblique = { d: 1.45, ...toYP(norm(loop.apexDir.map((x, i) => x + 0.7 * perpView(loop.apexDir)[i]))) };
for (let k = 0; k < 8; k++) views[`orbit${k * 45}`] = { d: 3.2, yaw: (k * Math.PI) / 4, pitch: 0.25 };
for (const d of [60, 20, 6, 2, 1.15]) views[`zoom${d}`] = { d, ...toYP(lead.dir) };
fs.writeFileSync(`${OUT}/views.json`, JSON.stringify({ quality: Q, validity, views, arcs: { hedge, arch, loop } }, null, 1));

const only = ONLY ? ONLY.split(',') : null;
const log = [];
for (const [name, v] of Object.entries(views)) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  await setView(page, v);
  await page.waitForTimeout(600);
  await setView(page, v); // 再次固定視覺時間（等待期間時鐘前進）
  await page.waitForTimeout(150);
  const cam = await cameraCheck(page);
  const expect = Math.hypot(...(v.pan ?? [0, 0, 0]).map((x, i) => x + v.d * [Math.cos(v.pitch) * Math.sin(v.yaw), Math.sin(v.pitch), Math.cos(v.pitch) * Math.cos(v.yaw)][i]));
  const ok = validity.valid && errs.length === 0 && Math.abs(cam.distR - expect) / expect < 0.02;
  const file = `${OUT}/${TAG}-${name}${ok ? '' : '-INVALID'}.png`;
  await page.screenshot({ path: file, clip: { x: 280, y: 57, width: 1300, height: 960 } });
  log.push({ name, file, ok, camDistR: +cam.distR.toFixed(4), expectDistR: +expect.toFixed(4) });
}
fs.writeFileSync(`${OUT}/shots-log.json`, JSON.stringify({ validity, log, errors: errs }, null, 1));
console.log(JSON.stringify({ valid: validity.valid, reasons: validity.reasons, n: log.length, invalid: log.filter((l) => !l.ok).map((l) => l.name), errors: errs.slice(0, 5) }));
await browser.close();
