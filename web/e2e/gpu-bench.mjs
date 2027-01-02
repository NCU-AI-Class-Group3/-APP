/**
 * 真實 GPU 量測（在有獨立顯示卡的電腦上手動執行；CI 不跑）。
 *
 *   cd web; npm run dev                                  # 另一個終端機
 *   cd web/e2e; npm ci; node gpu-bench.mjs               # 約 6 分鐘：High 與 Ultra，各場景 20 秒
 *   node gpu-bench.mjs --soak=600 --quality=high         # 另加 10 分鐘持續執行
 *
 * 選項：--url=… --quality=low,medium,high,ultra --seconds=20 --width=1920 --height=1080 --uncapped --soak=秒 --out=檔名
 * 使用本機安裝的 Chrome（有視窗、要求高效能顯示卡）。偵測到軟體渲染就停止，不會把軟體渲染寫成 GPU 結果；
 * 結果檔記下實際的顯示卡名稱、解析度與畫質。某張顯示卡的結果只代表那張顯示卡。
 */
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import os from 'node:os';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const flag = (k) => process.argv.includes(`--${k}`);
const url = arg('url', 'http://127.0.0.1:5173/');
const seconds = Number(arg('seconds', 20));
const soak = Number(arg('soak', 0));
const viewport = { width: Number(arg('width', 1920)), height: Number(arg('height', 1080)) };
const qualities = arg('quality', 'high,ultra').split(',');
const dry = flag('dry-run-software'); // 只檢查腳本本身能不能跑；結果標記為 software，不是 GPU 量測

const launch = { headless: dry, args: ['--force_high_performance_gpu', ...(flag('uncapped') ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), ...(dry ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])] };
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
else if (!dry) launch.channel = 'chrome';
const browser = await chromium.launch(launch);
const page = await browser.newPage({ viewport });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('crash', () => errors.push('page crashed'));
await page.goto(url);
await page.waitForFunction(() => !!window.__ASTRO_WORLD__ && (window.__ASTRO_DEBUG__?.frames ?? 0) > 10, null, { timeout: 60000 });

const gpu = await page.evaluate(() => {
  const gl = window.__ASTRO_WORLD__.controller.getInternals().renderer.getContext();
  const x = gl.getExtension('WEBGL_debug_renderer_info');
  return { renderer: x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), webgl2: gl instanceof WebGL2RenderingContext, dpr: window.devicePixelRatio, drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight] };
});
const software = /swiftshader|llvmpipe|software|basic render/i.test(gpu.renderer);
console.log(`GPU：${gpu.renderer}（WebGL2：${gpu.webgl2}）`);
if (software && !dry) {
  console.error('目前是軟體渲染，不是真實 GPU：停止量測。請確認 Chrome 的硬體加速已開啟，並在 Windows「圖形設定」把 Chrome 設為高效能。');
  await browser.close();
  process.exit(2);
}

const w = (fn, x) => page.evaluate(fn, x);
const run = (c) => w((x) => window.__ASTRO_TEST__.run(x), c);
const fly = async (id) => {
  await w((b) => window.__ASTRO_WORLD__.flyTo(b), id);
  await page.waitForFunction((b) => window.__ASTRO_WORLD__.captureView()?.bodyId === b, id, { timeout: 60000 });
};
/** 每個場景量測期間 `during` 以固定間隔執行（轉動、切換尺度）。 */
const SCENES = [
  { id: 'sun-close', setup: () => fly('sun') },
  { id: 'sun-euv', setup: async () => { await fly('sun'); await w(() => window.__ASTRO_WORLD__.sun.setBand('euv')); } },
  { id: 'saturn-rings', setup: () => fly('saturn') },
  { id: 'earth-atmosphere', setup: () => fly('earth') },
  { id: 'mars-dust', setup: async () => { await fly('mars'); await w(async () => (await import('/src/world/marsDust.ts')).useMarsDust.getState().start(window.__ASTRO_TEST__.state().simTimeJdTdb - 15)).catch(() => undefined); } },
  { id: 'magnetosphere-pole', setup: async () => { await fly('earth'); await w(() => { const e = window.__ASTRO_WORLD__.event; e.start(); e.seek(45, false); e.gotoPole(); }); } },
  { id: 'scale-toggle', setup: () => fly('jupiter'), everyMs: 700, during: () => w(() => { const m = window.__ASTRO_TEST__.state().scaleMode; window.__ASTRO_TEST__.run({ type: 'setScale', mode: m === 'real' ? 'display' : 'real' }); }) },
  { id: 'free-flight-6dof', setup: async () => { await fly('saturn'); await w(() => { const c = window.__ASTRO_WORLD__; c.setCameraMode('free'); for (const k of ['w', 'c']) c.controller.setFlyKey(k, true); }); }, everyMs: 200, during: () => w(() => window.__ASTRO_WORLD__.controller.getCameraRig().rotate(0.02, 0.005)) },
];
const reset = () => w(() => { const a = window.__ASTRO_WORLD__; a.controller.stopFlight(); a.sun.reset(); a.event.clear(); a.setCameraMode('orbit'); window.__ASTRO_TEST__.run({ type: 'setScale', mode: 'display' }); });

const measure = async (secs, during, everyMs = 1000) => {
  await w(() => {
    const s = (window.__bench = { dt: [], on: true });
    let last = performance.now();
    const f = (t) => {
      if (!s.on) return;
      s.dt.push(t - last);
      last = t;
      requestAnimationFrame(f);
    };
    requestAnimationFrame((t) => { last = t; requestAnimationFrame(f); });
  });
  const end = Date.now() + secs * 1000;
  while (Date.now() < end) {
    if (during) await during();
    await page.waitForTimeout(Math.min(everyMs, Math.max(0, end - Date.now())));
  }
  return w(() => {
    const s = window.__bench;
    s.on = false;
    const a = [...s.dt].sort((x, y) => x - y);
    const q = (p) => +(a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0).toFixed(2);
    const sum = a.reduce((x, y) => x + y, 0);
    const info = window.__ASTRO_WORLD__.controller.getInternals().renderer.info;
    const d = window.__ASTRO_DEBUG__;
    return { frames: a.length, fps: +((a.length * 1000) / sum).toFixed(1), p50Ms: q(0.5), p95Ms: q(0.95), p99Ms: q(0.99), maxMs: +(a.at(-1) ?? 0).toFixed(1), over33Ms: a.filter((x) => x > 33.4).length, over50Ms: a.filter((x) => x > 50).length, geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs.length, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1e6).toFixed(1) : null, renderScale: d?.renderScale ?? null };
  });
};

const results = [];
for (const quality of qualities) {
  await w((q) => window.__ASTRO_WORLD__.controller.command({ type: 'setQuality', quality: q }), quality);
  for (const s of SCENES) {
    await reset();
    await run({ type: 'setPaused', paused: false });
    await s.setup();
    await page.waitForTimeout(2000); // 材質與貼圖就緒後才開始量
    const r = { quality, scene: s.id, seconds, ...(await measure(seconds, s.during, s.everyMs)) };
    results.push(r);
    console.log(`${quality} ${s.id}：${r.fps} FPS，P95 ${r.p95Ms} ms，P99 ${r.p99Ms} ms，>50 ms ${r.over50Ms} 次`);
  }
}
if (soak > 0) {
  await reset();
  await fly('sun');
  for (let m = 0; m * 60 < soak; m += 1) {
    const r = { quality: qualities.at(-1), scene: `soak-sun-minute-${m + 1}`, ...(await measure(Math.min(60, soak - m * 60))) };
    results.push(r);
    console.log(`持續 ${m + 1} 分：${r.fps} FPS，P99 ${r.p99Ms} ms，heap ${r.heapMB} MB，貼圖 ${r.textures}`);
  }
}
const file = arg('out', `gpu-bench-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`);
writeFileSync(file, JSON.stringify({ measuredAt: new Date().toISOString(), kind: software ? 'software-dry-run（不是 GPU 結果）' : 'gpu', gpu, viewport, uncapped: flag('uncapped'), os: `${os.type()} ${os.release()}`, cpu: os.cpus()[0]?.model, browser: browser.version(), errors, results }, null, 2));
console.log(`已寫入 ${file}${errors.length ? `；頁面錯誤 ${errors.length} 個` : ''}`);
await browser.close();
