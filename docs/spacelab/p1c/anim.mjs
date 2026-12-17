// P1C 動畫分析＋30 秒錄影：node anim.mjs <outDir> <viewsJson>
// ① 逐視角 150 幀讀回（320x180）：全畫面平均差之外，加入 8x6 局部區塊最大差、R/G/B 單通道剪裁比例、
//    時間連續性（逐幀差的跳變：差值 > 4×中位數且 > 1.0 的幀數）。
// ② 30 秒錄影（MediaRecorder VP9 60 fps），同時記錄每個 rAF 的時間戳；錄完在同頁播放錄影、以
//    requestVideoFrameCallback 取得實際影格 mediaTime，區分「錄影掉幀」（渲染正常但影格缺）與「渲染停頓」（rAF 長間隔）。
import fs from 'node:fs';
import { launch, openSun, setView } from './lib.mjs';

const [OUT, VIEWS] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const V = JSON.parse(fs.readFileSync(VIEWS, 'utf8')).views;
const { browser, ctx } = await launch('vsync');
const { page, errs, validity } = await openSun(ctx, 'high');

const analyze = (frames) => page.evaluate(async (frames) => {
  const cv = document.querySelector('canvas');
  const W = 320, H = 180, GX = 8, GY = 6;
  const c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
  const g = c2.getContext('2d', { willReadFrequently: true });
  let prev = null; const diffs = [], cellMax = [], clipR = [], clipG = [], clipB = [], clipAll = [];
  await new Promise((res) => {
    let n = 0;
    const f = () => {
      g.drawImage(cv, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data;
      let s = 0, cr = 0, cg = 0, cb = 0, ca = 0;
      const cells = new Float64Array(GX * GY);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (d[i] >= 250) cr++; if (d[i + 1] >= 250) cg++; if (d[i + 2] >= 250) cb++;
        if (Math.min(d[i], d[i + 1], d[i + 2]) >= 250) ca++;
        if (prev) {
          const v = (Math.abs(d[i] - prev[i]) + Math.abs(d[i + 1] - prev[i + 1]) + Math.abs(d[i + 2] - prev[i + 2])) / 3;
          s += v; cells[Math.floor(y / (H / GY)) * GX + Math.floor(x / (W / GX))] += v;
        }
      }
      const N = W * H;
      if (prev) { diffs.push(s / N); cellMax.push(Math.max(...cells) / (N / (GX * GY))); }
      clipR.push(cr / N); clipG.push(cg / N); clipB.push(cb / N); clipAll.push(ca / N);
      prev = new Uint8ClampedArray(d);
      if (++n < frames) requestAnimationFrame(f); else res();
    };
    requestAnimationFrame(f);
  });
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const m = med(diffs);
  const jumps = diffs.filter((v, i) => i > 0 && Math.abs(v - diffs[i - 1]) > Math.max(4 * m, 1.0)).length;
  const r4 = (v) => +v.toFixed(4);
  return {
    frames, meanAbsDiff: r4(mean(diffs)), maxAbsDiff: r4(Math.max(...diffs)),
    localCellMeanDiffMax: r4(Math.max(...cellMax)), localCellDiffP95: r4([...cellMax].sort((a, b) => a - b)[Math.floor(cellMax.length * 0.95)]),
    temporalJumps: jumps, clipFracMax: { r: r4(Math.max(...clipR)), g: r4(Math.max(...clipG)), b: r4(Math.max(...clipB)), all: r4(Math.max(...clipAll)) },
  };
}, frames);

const res = { note: '逐幀 320x180 讀回 150 幀；差值為 0–255 尺度的平均絕對差；局部＝8x6 區塊；視覺時鐘 ×6（暫停時 1×dt×6 沸騰）；科學時間暫停於固定日期', validity, views: {} };
for (const n of ['fulldisk', 'limb', 'promClose', 'archClose', 'loopClose', 'orbit90']) {
  if (!V[n]) continue;
  await setView(page, V[n]); await page.waitForTimeout(600);
  res.views[n] = await analyze(150);
  console.log(n, JSON.stringify(res.views[n]));
}

// ── 30 秒錄影 ──
const path = { zoomFrom: { d: 20, yaw: V.orbit0.yaw, pitch: 0.25 }, orbit: V.orbit0, prom: V.promClose, loop: V.loopClose };
const rec = await page.evaluate(async (P) => {
  const s = window.__ASTRO_SCENE__;
  const R = s.visuals.get('sun').mesh.scale.x;
  const cam = s.logic.camera;
  const cv = document.querySelector('canvas');
  const st = cv.captureStream(60);
  const mr = new MediaRecorder(st, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 16e6 });
  const chunks = []; mr.ondataavailable = (e) => chunks.push(e.data);
  const done = new Promise((r) => (mr.onstop = r));
  const sm = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
  const lerp = (a, b, k) => a + (b - a) * k;
  const lg = (a, b, k) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * k);
  const pan0 = [0, 0, 0];
  const set = (d, yaw, pitch, pan) => { cam.orbit.distanceUnits = d * R; cam.orbit.yawRad = yaw; cam.orbit.pitchRad = pitch; cam.goalDistanceUnits = null; cam.panOffsetUnits = { x: pan[0] * R, y: pan[1] * R, z: pan[2] * R }; };
  const raf = [];
  const t0 = performance.now(); mr.start(100);
  await new Promise((res) => {
    const f = (now) => {
      raf.push(+(now - t0).toFixed(2));
      const t = (now - t0) / 1000;
      const O = P.orbit, Z = P.zoomFrom, Pr = P.prom, L = P.loop;
      if (t < 6) { const k = sm(t / 6); set(lg(Z.d, O.d, k), Z.yaw, lerp(Z.pitch, O.pitch, k), pan0); }
      else if (t < 16) { const k = sm((t - 6) / 10); set(O.d, O.yaw + k * Math.PI * 2, O.pitch, pan0); }
      else if (t < 22) { const k = sm((t - 16) / 6); set(lg(O.d, Pr.d, k), lerp(O.yaw, Pr.yaw, k), lerp(O.pitch, Pr.pitch, k), Pr.pan.map((x) => x * k)); }
      else if (t < 26) { set(Pr.d, Pr.yaw, Pr.pitch, Pr.pan); }
      else { const k = sm((t - 26) / 3); set(lg(Pr.d, L.d, k), lerp(Pr.yaw, L.yaw, k), lerp(Pr.pitch, L.pitch, k), Pr.pan.map((x, i) => lerp(x, L.pan[i], k))); }
      if (t < 30) requestAnimationFrame(f); else res();
    };
    requestAnimationFrame(f);
  });
  mr.stop(); await done;
  const blob = new Blob(chunks, { type: 'video/webm' });
  // 播放錄影並取得實際影格時間戳
  const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(blob);
  document.body.appendChild(v);
  const media = [];
  await new Promise((res) => {
    const cb = (_n, md) => { media.push(+md.mediaTime.toFixed(4)); if (!v.ended) v.requestVideoFrameCallback(cb); };
    v.requestVideoFrameCallback(cb); v.onended = () => res(); v.onerror = () => res();
    v.play().catch(() => res());
    setTimeout(res, 45000);
  });
  v.remove();
  const buf = new Uint8Array(await blob.arrayBuffer()); let str = '';
  for (let i = 0; i < buf.length; i += 32768) str += String.fromCharCode(...buf.subarray(i, i + 32768));
  return { b64: btoa(str), raf, media };
}, path);
fs.writeFileSync(`${OUT}/p1c-sun-30s.webm`, Buffer.from(rec.b64, 'base64'));
const gaps = (a, scale) => a.slice(1).map((x, i) => (x - a[i]) * scale);
const rafGaps = gaps(rec.raf, 1);
const mediaGaps = gaps(rec.media, 1000);
const q = (a, p) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))];
res.recording = {
  bytes: Buffer.from(rec.b64, 'base64').length,
  render: { frames: rec.raf.length, intervalP50: +q(rafGaps, 0.5).toFixed(2), intervalP99: +q(rafGaps, 0.99).toFixed(2), intervalMax: +Math.max(...rafGaps).toFixed(2), stallsOver50ms: rafGaps.filter((g) => g > 50).length },
  video: { frames: rec.media.length, durationS: rec.media.length ? +(rec.media.at(-1) - rec.media[0]).toFixed(3) : 0, gapP50: rec.media.length > 1 ? +q(mediaGaps, 0.5).toFixed(2) : null, gapMax: rec.media.length > 1 ? +Math.max(...mediaGaps).toFixed(2) : null, gapsOver100ms: mediaGaps.filter((g) => g > 100).length },
  note: '播放端 requestVideoFrameCallback 在播放卡頓時可能跳過影格；video.gapMax 大而 render.intervalMax 小 → 錄影／編碼掉幀，而非渲染停頓。',
};
fs.writeFileSync(`${OUT}/recording-timestamps.json`, JSON.stringify({ raf: rec.raf, media: rec.media }));
res.errors = errs;
fs.writeFileSync(`${OUT}/anim-metrics.json`, JSON.stringify(res, null, 1));
console.log(JSON.stringify(res.recording));
await browser.close();
