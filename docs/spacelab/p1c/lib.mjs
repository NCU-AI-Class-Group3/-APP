// P1C 量測／截圖共用函式。補足 P1B 腳本審查指出的缺陷：
// ① 相機未抵達、renderer 不符、實際渲染解析度不符 → 該輪標 INVALID（不靜默吞掉 waitForFunction 逾時）；
// ② 固定相機方向／距離／科學時間（暫停＋setTime）／視覺時間與種子（佈局為決定性種子，記錄於輸出）。
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';

export const PORT = process.env.PORT || 4173;
export const EXPECT_GPU = process.env.EXPECT_GPU || 'RTX 4050';
/** 固定科學日期（UI 日期欄，UTC 00:00；任意固定值，重現用）＋暫停時間。production build 無 __ASTRO_TEST__，故經 UI 設定。 */
export const FIXED_DATE = '2026-01-04';
export const FIXED_VISUAL_S = 100;
export const VIEWPORT = { width: 1920, height: 1080 };

export function smi() {
  try {
    const [u, m, p, c, t] = execSync('nvidia-smi --query-gpu=utilization.gpu,memory.used,power.draw,clocks.gr,temperature.gpu --format=csv,noheader,nounits').toString().trim().split(',').map(Number);
    return { gpuUtil: u, vramMiB: m, powerW: p, clockMHz: c, tempC: t };
  } catch { return null; }
}

export async function launch(mode = 'vsync') {
  const args = ['--force_high_performance_gpu', '--ignore-gpu-blocklist'];
  if (mode === 'uncapped') args.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
  const browser = await chromium.launch({ channel: 'chrome', headless: false, args });
  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  return { browser, ctx };
}

/** 開啟頁面並飛到太陽、套用畫質、固定時間。回傳 { page, errs, validity }；validity.valid=false 時該輪不得當有效量測。 */
export async function openSun(ctx, quality, { expectAtmosphere = quality !== 'low' } = {}) {
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/502|404/.test(m.text())) errs.push(m.text().slice(0, 300)); });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => !!window.__ASTRO_SCENE__, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const reasons = [];
  await page.click('li[data-id="sun"]');
  await page.click('section[aria-labelledby="ui-info-h"] button');
  const arrived = await page.waitForFunction(() => document.querySelector('[data-testid="flight-status"]')?.getAttribute('data-status') === 'arrived', null, { timeout: 60000 }).then(() => true, () => false);
  if (!arrived) reasons.push('camera-not-arrived');
  await page.selectOption('[data-testid="quality-select"]', quality);
  await page.fill('input[type="date"]', FIXED_DATE);
  const pause = page.locator('[data-testid="pause-button"]');
  if ((await pause.getAttribute('aria-label')) === '暫停') await pause.click();
  if ((await pause.getAttribute('aria-label')) !== '播放') reasons.push('time-not-paused');
  await page.evaluate(() => {
    const s = window.__ASTRO_SCENE__;
    s.setAutoResolution(false);
    s.command({ type: 'showLabels', visible: false });
    s.command({ type: 'showOrbits', visible: false });
  });
  // P1C.1：大氣模組改為動態載入，等待載入並套用畫質後再檢查（逾時→INVALID 原因 atmosphere-disabled）
  if (expectAtmosphere) await page.waitForFunction(() => window.__ASTRO_SCENE__.getRenderStats().sunAtmosphere?.enabled === true, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
  const validity = await checkValidity(page, quality, expectAtmosphere, reasons);
  // P1C.1：shader 編譯錯誤或其他 console error → INVALID（P1C 版只記錄、不判定）
  if (errs.length) { validity.valid = false; validity.reasons.push(`console-error:${errs[0].slice(0, 120)}`); }
  return { page, errs, validity };
}

/** 檢查 renderer 字串、drawing buffer、內部 RT、大氣 RT 尺寸與科學時間。 */
export async function checkValidity(page, quality, expectAtmosphere, reasons = []) {
  const s = await page.evaluate(() => ({
    stats: window.__ASTRO_SCENE__.getRenderStats(),
    renderer: window.__ASTRO_DEBUG__?.renderer ?? '',
    jdTdb: window.__ASTRO_SCENE__.jdTdbNow,
  }));
  const r = [...reasons];
  if (!s.renderer.includes(EXPECT_GPU)) r.push(`renderer-mismatch:${s.renderer}`);
  const db = s.stats.drawingBuffer;
  if (!db || db.w !== VIEWPORT.width || db.h !== VIEWPORT.height) r.push(`drawing-buffer:${JSON.stringify(db)}`);
  if (s.stats.quality !== quality) r.push(`quality:${s.stats.quality}`);
  if (s.stats.renderScale !== 1) r.push(`renderScale:${s.stats.renderScale}`);
  const it = s.stats.internalTarget;
  if (quality !== 'low' && (!it || Math.round(it.w) !== VIEWPORT.width || Math.round(it.h) !== VIEWPORT.height)) r.push(`internal-target:${JSON.stringify(it)}`);
  if (expectAtmosphere) {
    const a = s.stats.sunAtmosphere;
    if (!a || !a.enabled) r.push('atmosphere-disabled');
  }
  return { valid: r.length === 0, reasons: r, renderer: s.renderer, stats: s.stats, jdTdb: s.jdTdb, date: FIXED_DATE };
}

/** 設定固定視角：d＝相機到目標距離（太陽半徑）、yaw/pitch、pan＝目標偏移（太陽半徑單位，世界座標）。 */
export async function setView(page, v, visualS = FIXED_VISUAL_S) {
  await page.evaluate(([v, vs]) => {
    const s = window.__ASTRO_SCENE__;
    const R = s.visuals.get('sun').mesh.scale.x;
    const cam = s.logic.camera;
    cam.orbit.distanceUnits = v.d * R;
    cam.orbit.yawRad = v.yaw;
    cam.orbit.pitchRad = v.pitch;
    cam.goalDistanceUnits = null;
    const p = v.pan ?? [0, 0, 0];
    cam.panOffsetUnits = { x: p[0] * R, y: p[1] * R, z: p[2] * R };
    if (vs !== null) s.setSunVisualTime(vs);
  }, [v, visualS]);
}

/** 量測相機實際位置（相對太陽中心，太陽半徑單位），確認視角已套用。 */
export async function cameraCheck(page) {
  return page.evaluate(() => {
    const s = window.__ASTRO_SCENE__;
    const m = s.visuals.get('sun').mesh;
    const R = m.scale.x;
    const wp = m.getWorldPosition(m.position.clone());
    const c = s.camera.position;
    return { distR: Math.hypot(c.x - wp.x, c.y - wp.y, c.z - wp.z) / R };
  });
}

export const toYP = (d) => ({ yaw: Math.atan2(d[0], d[2]), pitch: Math.asin(Math.max(-1, Math.min(1, d[1]))) });
export const norm = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function frameStats(t) {
  const a = t.slice(2).sort((x, y) => x - y);
  const avg = a.reduce((s, v) => s + v, 0) / a.length;
  const p = (q) => a[Math.min(a.length - 1, Math.floor(q * a.length))];
  return { frames: a.length, fpsAvg: +(1000 / avg).toFixed(1), msAvg: +avg.toFixed(2), msP50: +p(0.5).toFixed(2), msP95: +p(0.95).toFixed(2), msP99: +p(0.99).toFixed(2), msMax: +a[a.length - 1].toFixed(2) };
}

/** 逐幀 rAF 間隔（原始資料，毫秒）。 */
export const rafIntervals = (page, ms) => page.evaluate((ms) => new Promise((res) => {
  const t = []; let last = performance.now(); const end = last + ms;
  const f = (n) => { t.push(+(n - last).toFixed(3)); last = n; if (n < end) requestAnimationFrame(f); else res(t); };
  requestAnimationFrame(f);
}), ms);
