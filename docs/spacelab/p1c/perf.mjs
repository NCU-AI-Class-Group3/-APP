// P1C 效能協定（ROADMAP §3.4）：每檔位×視角 3 輪×30 秒、輪間重新載入；production build、1920x1080、DPR1、自動降解析度停用。
// 每輪：有效性檢查（renderer／解析度／相機距離／時間暫停；無效者標 INVALID、不納入統計）、逐幀原始 rAF 間隔、
// GPU 計時（EXT_disjoint_timer_query_webgl2）、nvidia-smi（開始／結束）、renderer.info、大氣 RT 尺寸。
// 用法：node perf.mjs <out.json> <vsync|uncapped> [qualities=high,ultra] [views=d4,d2.3,d1.3]
import fs from 'node:fs';
import { launch, openSun, setView, cameraCheck, smi, frameStats, rafIntervals } from './lib.mjs';
const [OUT, MODE, Q = 'high,ultra', V = 'd4,d2.3,d1.3'] = process.argv.slice(2);
const { browser, ctx } = await launch(MODE);
const out = { protocol: 'ROADMAP §3.4：3 輪×30 s、輪間重載；視角 yaw=0.6 pitch=0.3（固定）', env: { viewport: '1920x1080@1x', mode: MODE, chrome: browser.version(), date: new Date().toISOString() }, rounds: [] };
const raw = {};
for (const q of Q.split(',')) for (const vn of V.split(',')) {
  const d = +vn.slice(1);
  for (let r = 1; r <= 3; r++) {
    const { page, errs, validity } = await openSun(ctx, q);
    await setView(page, { d, yaw: 0.6, pitch: 0.3 }, null);
    const timer = await page.evaluate(() => window.__ASTRO_SCENE__.enableGpuTimer(true));
    await page.waitForTimeout(1500);
    const cam = await cameraCheck(page);
    const reasons = [...validity.reasons];
    if (Math.abs(cam.distR - d) / d > 0.02) reasons.push(`camera-distance:${cam.distR.toFixed(3)}`);
    await page.evaluate(() => window.__ASTRO_SCENE__.enableGpuTimer(true)); // 重設樣本
    const s0 = smi();
    const t = await rafIntervals(page, 30000);
    const s1 = smi();
    const g = await page.evaluate(() => window.__ASTRO_SCENE__.getGpuTimerSummary());
    const st = await page.evaluate(() => ({ ...window.__ASTRO_SCENE__.getRenderStats(), heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576) }));
    const row = { quality: q, view: vn, round: r, valid: reasons.length === 0, reasons, ...frameStats(t), timerSupported: timer.supported, gpuTimer: g, camDistR: +cam.distR.toFixed(4),
      stats: { calls: st.calls, triangles: st.triangles, geometries: st.geometries, textures: st.textures, programs: st.programs, heapMB: st.heapMB, drawingBuffer: st.drawingBuffer, internalTarget: st.internalTarget, atmosphere: st.sunAtmosphere },
      renderer: validity.renderer, smiStart: s0, smiEnd: s1, errors: errs };
    out.rounds.push(row);
    raw[`${q}-${vn}-r${r}`] = t;
    console.log(q, vn, r, row.valid ? 'VALID' : 'INVALID ' + reasons.join(';'), JSON.stringify(frameStats(t)), 'gpu', g && g.msP95 != null ? g.msP95.toFixed(2) : g);
    fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT.replace(/\.json$/, '-raw.json'), JSON.stringify(raw));
    await page.close();
  }
}
console.log('DONE'); await browser.close();
