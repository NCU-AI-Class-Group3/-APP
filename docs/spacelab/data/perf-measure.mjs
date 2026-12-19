import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const OUT = process.argv[2];
const W = +process.argv[3] || 1920, H = +process.argv[4] || 1080, DPR = +process.argv[5] || 1, TAG = process.argv[6] || '1080p';
const gpu = () => { try { return execSync('nvidia-smi --query-gpu=utilization.gpu,memory.used,power.draw,clocks.gr --format=csv,noheader,nounits').toString().trim(); } catch { return 'n/a'; } };
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--force_high_performance_gpu','--enable-gpu-rasterization','--ignore-gpu-blocklist','--disable-frame-rate-limit','--disable-gpu-vsync'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
await page.goto('http://localhost:4173/'); await page.waitForTimeout(3000);
const info = await page.evaluate(() => { const d = window.__ASTRO_DEBUG__; const c=document.createElement('canvas'); const gl=c.getContext('webgl2'); const e=gl&&gl.getExtension('WEBGL_debug_renderer_info'); return { dbg: d && {renderer:d.renderer,isWebGL2:d.isWebGL2}, unmasked: e? gl.getParameter(e.UNMASKED_RENDERER_WEBGL):null, dpr: devicePixelRatio, ua: navigator.userAgent }; });
const measure = (ms) => page.evaluate((ms) => new Promise(res => { const t=[]; let last=performance.now(); const end=last+ms; const f=(n)=>{ t.push(n-last); last=n; if(n<end) requestAnimationFrame(f); else res(t); }; requestAnimationFrame(f); }), ms);
const stats = (t) => { const a=t.slice(2).sort((x,y)=>x-y); const avg=a.reduce((s,v)=>s+v,0)/a.length; const p=q=>a[Math.min(a.length-1,Math.floor(q*a.length))]; return { frames:a.length, fpsAvg:+(1000/avg).toFixed(1), msAvg:+avg.toFixed(2), msP50:+p(.5).toFixed(2), msP95:+p(.95).toFixed(2), msP99:+p(.99).toFixed(2), msMax:+a[a.length-1].toFixed(2), fps1pctLow:+(1000/p(.99)).toFixed(1) }; };
const results = { tag: TAG, viewport: `${W}x${H}@${DPR}x`, info, scenarios: {} };
async function scen(name, prep) {
  if (prep) await prep(); await page.waitForTimeout(2500);
  const g0 = gpu(); const t = await measure(8000); const g1 = gpu();
  const heap = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize/1048576) : null);
  const gl = await page.evaluate(() => null);
  results.scenarios[name] = { ...stats(t), gpuSample_util_memMiB_W_MHz: [g0, g1], jsHeapMB: heap };
  await page.screenshot({ path: `${OUT}/${TAG}-${name}.png` });
}
await scen('overview');
async function flyTo(id){ await page.click(`li[data-id="${id}"]`); await page.click('section[aria-labelledby="ui-info-h"] button'); await page.waitForFunction(()=>document.querySelector('[data-testid="flight-status"]')?.getAttribute('data-status')==='arrived',null,{timeout:60000}).catch(()=>{}); results.flight=results.flight||{}; results.flight[id]=await page.getAttribute('[data-testid="flight-status"]','data-status'); results.flight[id+'_alt']=await page.textContent('[data-testid="camera-altitude"]').catch(()=>null); }
await scen('earth-focus', async () => { await flyTo('earth'); });
await scen('sun-focus', async () => { await flyTo('sun'); });
await scen('orbits-off', async () => { await page.click('[data-testid="toggle-orbits"]'); });
results.errors = errors.slice(0,5);
fs.writeFileSync(`${OUT}/${TAG}.json`, JSON.stringify(results,null,2));
console.log(JSON.stringify(results,null,1));
await browser.close();
