// P1C 原型 GPU 成本：同一視角下大氣開／關的 GPU pass 時間差（EXT_disjoint_timer_query_webgl2）。
// node gpucost.mjs <out.json> [qualities=high,ultra] [seconds=8]
import fs from 'node:fs';
import { launch, openSun, setView, smi } from './lib.mjs';

const [OUT, Q = 'high,ultra', SEC = '8'] = process.argv.slice(2);
const { browser, ctx } = await launch('vsync');
const views = { d4: { d: 4, yaw: 0.6, pitch: 0.3 }, d2_3: { d: 2.3, yaw: 0.6, pitch: 0.3 }, d1_3: { d: 1.3, yaw: 0.6, pitch: 0.3 }, d1_05: { d: 1.05, yaw: 0.6, pitch: 0.3 } };
const out = { note: 'GPU 計時＝整幀 GPU 時間（含大氣 ray march、主場景、Bloom、輸出）。vsync 開啟。', rounds: [] };
for (const q of Q.split(',')) {
  const { page, errs, validity } = await openSun(ctx, q);
  const timer = await page.evaluate(() => window.__ASTRO_SCENE__.enableGpuTimer(true));
  for (const [vn, v] of Object.entries(views)) for (const atmo of [true, false]) {
    await page.evaluate((on) => window.__ASTRO_SCENE__.setSunAtmosphereVisible(on), atmo);
    await setView(page, v, null);
    await page.waitForTimeout(800);
    await page.evaluate(() => window.__ASTRO_SCENE__.enableGpuTimer(true));
    await page.waitForTimeout(+SEC * 1000);
    const g = await page.evaluate(() => window.__ASTRO_SCENE__.getGpuTimerSummary());
    const st = await page.evaluate(() => window.__ASTRO_SCENE__.getRenderStats());
    const row = { quality: q, view: vn, atmosphere: atmo, valid: validity.valid, reasons: validity.reasons, timerSupported: timer.supported, gpu: g, calls: st.calls, triangles: st.triangles, atmoTarget: st.sunAtmosphere?.target ?? null, smi: smi() };
    out.rounds.push(row);
    console.log(q, vn, atmo ? 'on ' : 'off', JSON.stringify(g));
  }
  out.errors = errs;
  await page.close();
}
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
await browser.close();
