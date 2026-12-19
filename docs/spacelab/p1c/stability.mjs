// P1C 10 分鐘穩定性（ROADMAP A4）：node stability.mjs <out.json> <quality> [seconds=600] [view=d1.3] [mode=vsync]
// 每 10 秒記錄：rAF 間隔統計、GPU 計時、nvidia-smi（時脈／功耗／VRAM／溫度）、JS heap、renderer.info（geometries／textures／programs）、
// 大氣 RT 尺寸；全程監聽 webglcontextlost。逐幀原始間隔另存 -raw.json。
import fs from 'node:fs';
import { launch, openSun, setView, cameraCheck, smi, frameStats } from './lib.mjs';
const [OUT, Q, SEC = '600', VIEW = 'd1.3', MODE = 'vsync'] = process.argv.slice(2);
const d = +VIEW.slice(1);
const { browser, ctx } = await launch(MODE);
const { page, errs, validity } = await openSun(ctx, Q);
await setView(page, { d, yaw: 0.6, pitch: 0.3 }, null);
await page.evaluate(() => { window.__ctxLost = 0; document.querySelector('canvas').addEventListener('webglcontextlost', () => window.__ctxLost++); window.__ASTRO_SCENE__.enableGpuTimer(true); });
await page.waitForTimeout(1500);
const cam = await cameraCheck(page);
const reasons = [...validity.reasons];
if (Math.abs(cam.distR - d) / d > 0.02) reasons.push(`camera-distance:${cam.distR.toFixed(3)}`);
const out = { quality: Q, view: VIEW, mode: MODE, seconds: +SEC, valid: reasons.length === 0, reasons, renderer: validity.renderer, start: new Date().toISOString(), samples: [] };
const raw = [];
const diag = [];
let prevIds = new Set();
const windows = Math.round(+SEC / 10);
for (let w = 0; w < windows; w++) {
  const t = await page.evaluate(() => new Promise((res) => { const a = []; let last = performance.now(); const end = last + 10000; const f = (n) => { a.push(+(n - last).toFixed(3)); last = n; if (n < end) requestAnimationFrame(f); else res(a); }; requestAnimationFrame(f); }));
  const g = await page.evaluate(() => { const s = window.__ASTRO_SCENE__.getGpuTimerSummary(); window.__ASTRO_SCENE__.enableGpuTimer(true); return s; });
  const st = await page.evaluate(() => ({ ...window.__ASTRO_SCENE__.getRenderStats(), heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), ctxLost: window.__ctxLost }));
  raw.push(...t);
  // P1C.1 診斷：視錐內物件清單（只記錄變化）、相機、科學時間、整幀 draw calls／triangles
  const dg = await page.evaluate(() => window.__ASTRO_SCENE__.getSceneDiagnostics?.() ?? null);
  if (dg) {
    const ids = new Set(dg.objects.map((o) => o.uuid));
    const added = dg.objects.filter((o) => !prevIds.has(o.uuid));
    const removed = [...prevIds].filter((u) => !ids.has(u));
    diag.push({ tS: (w + 1) * 10, jdTdb: dg.jdTdb, camera: dg.camera, calls: dg.calls, triangles: dg.triangles, memory: dg.memory, objectCount: dg.objects.length, added, removed: removed.length ? removed : undefined, ...(w === 0 ? { objects: dg.objects } : {}) });
    prevIds = ids;
  }
  const row = { tS: (w + 1) * 10, ...frameStats(t), gpuMsAvg: g?.msAvg != null ? +g.msAvg.toFixed(3) : null, gpuMsP95: g?.msP95 != null ? +g.msP95.toFixed(3) : null, smi: smi(), heapMB: st.heapMB, geometries: st.geometries, textures: st.textures, programs: st.programs, atmoTarget: st.sunAtmosphere?.target ?? null, ctxLost: st.ctxLost };
  out.samples.push(row);
  if (w % 6 === 5) console.log(Q, row.tS, 's', JSON.stringify({ p95: row.msP95, gpu: row.gpuMsP95, clk: row.smi?.clockMHz, vram: row.smi?.vramMiB, heap: row.heapMB, tex: row.textures }));
  fs.writeFileSync(OUT, JSON.stringify({ ...out, diagnostics: diag }, null, 1));
}
const S = out.samples, first = S.slice(0, 6), last = S.slice(-6);
const avg = (a, k) => a.reduce((s, x) => s + (x[k] ?? 0), 0) / a.length;
out.summary = {
  frameP95FirstMin: +avg(first, 'msP95').toFixed(3), frameP95LastMin: +avg(last, 'msP95').toFixed(3),
  frameAvgFirstMin: +avg(first, 'msAvg').toFixed(3), frameAvgLastMin: +avg(last, 'msAvg').toFixed(3),
  driftAvgPct: +((avg(last, 'msAvg') / avg(first, 'msAvg') - 1) * 100).toFixed(2),
  gpuP95FirstMin: +avg(first, 'gpuMsP95').toFixed(3), gpuP95LastMin: +avg(last, 'gpuMsP95').toFixed(3),
  gpuDriftPct: +((avg(last, 'gpuMsP95') / avg(first, 'gpuMsP95') - 1) * 100).toFixed(2),
  vramStartMiB: S[0]?.smi?.vramMiB ?? null, vramEndMiB: S.at(-1)?.smi?.vramMiB ?? null, vramMaxMiB: Math.max(...S.map((x) => x.smi?.vramMiB ?? 0)),
  heapStartMB: S[0]?.heapMB, heapEndMB: S.at(-1)?.heapMB, heapMaxMB: Math.max(...S.map((x) => x.heapMB)),
  texturesMinMax: [Math.min(...S.map((x) => x.textures)), Math.max(...S.map((x) => x.textures))],
  geometriesMinMax: [Math.min(...S.map((x) => x.geometries)), Math.max(...S.map((x) => x.geometries))],
  programsMinMax: [Math.min(...S.map((x) => x.programs)), Math.max(...S.map((x) => x.programs))],
  clockMinMaxMHz: [Math.min(...S.map((x) => x.smi?.clockMHz ?? 1e9)), Math.max(...S.map((x) => x.smi?.clockMHz ?? 0))],
  powerMinMaxW: [Math.min(...S.map((x) => x.smi?.powerW ?? 1e9)), Math.max(...S.map((x) => x.smi?.powerW ?? 0))],
  tempMaxC: Math.max(...S.map((x) => x.smi?.tempC ?? 0)),
  contextLost: S.at(-1)?.ctxLost ?? null,
  overall: frameStats(raw),
};
out.diagnostics = diag;
out.errors = errs;
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
fs.writeFileSync(OUT.replace(/\.json$/, '-raw.json'), JSON.stringify(raw));
console.log('SUMMARY', JSON.stringify(out.summary));
await browser.close();
