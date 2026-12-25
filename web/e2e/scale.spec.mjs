import { test, expect } from './test.mjs';
import { open, waitFrames } from './helpers.mjs';
import { ms } from './timeScale.mjs';

/** BUG-02：展示尺度 ↔ 真實尺度切換時，相機的觀察對象、方向與構圖。軟體渲染，只驗證幾何與狀態。 */
const ready = (page) => page.waitForFunction(() => !!window.__ASTRO_WORLD__ && (window.__ASTRO_DEBUG__?.frames ?? 0) > 2, null, { timeout: ms(25000) });
const setScale = async (page, mode) => {
  await page.evaluate((m) => window.__ASTRO_TEST__.run({ type: 'setScale', mode: m }), mode);
  await waitFrames(page, 3);
};
/** 焦點相對相機的距離（倍半徑）與相機視線方向。 */
const look = (page, id) => page.evaluate((bodyId) => {
  const c = window.__ASTRO_WORLD__.controller;
  const { camera, bodies } = c.getInternals();
  const g = bodies.get(bodyId).group;
  const p = g.position;
  const d = Math.hypot(p.x, p.y, p.z);
  const e = camera.matrixWorld.elements;
  const st = window.__ASTRO_TEST__.state();
  const R = window.__ASTRO_WORLD__.provider.getBody(bodyId).meanRadiusKm;
  const r = st.scaleMode === 'real' ? R / 1000 : 0.5 + 2 * Math.log10(R / 1000 + 1);
  return { radii: d / r, dir: [-e[8], -e[9], -e[10]], cos: (-e[8] * p.x - e[9] * p.y - e[10] * p.z) / d, finite: Number.isFinite(d + e[0] + e[12]), focus: st.focusId, mode: st.scaleMode };
}, id);
const go = async (page, id) => {
  await page.evaluate((b) => { window.__ASTRO_TEST__.run({ type: 'setPaused', paused: true }); window.__ASTRO_TEST__.run({ type: 'focus', bodyId: b }); }, id);
  await page.waitForFunction((b) => window.__ASTRO_TEST__.events().some((e) => e.type === 'flight' && e.bodyId === b && e.phase === 'arrived'), id, { timeout: ms(20000) });
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test.describe('BUG-02 尺度切換', () => {
  for (const id of ['sun', 'earth', 'europa', 'halley']) {
    test(`${id}：環繞與自由飛行，展示→真實→展示，焦點、方向與距離一致`, async ({ page }) => {
      const errors = await open(page);
      await ready(page);
      await go(page, id);
      for (const mode of ['orbit', 'free']) {
        await page.evaluate((m) => window.__ASTRO_WORLD__.setCameraMode(m), mode);
        await waitFrames(page, 2);
        const a = await look(page, id);
        await setScale(page, 'real');
        const b = await look(page, id);
        await setScale(page, 'display');
        const c = await look(page, id);
        for (const x of [b, c]) {
          expect(x.finite).toBe(true);
          expect(x.focus).toBe(id);
          expect(Math.abs(x.radii / a.radii - 1), `${mode} 倍半徑 ${a.radii} → ${x.radii}`).toBeLessThan(0.02);
          expect(dot(a.dir, x.dir)).toBeGreaterThan(0.9999);
          expect(x.cos).toBeGreaterThan(0.999);
        }
      }
      expect(errors).toEqual([]);
    });
  }

  test('連續切換 30 次不累積漂移；圖形資源不成長', async ({ page }) => {
    await open(page);
    await ready(page);
    await go(page, 'jupiter');
    await setScale(page, 'real');
    await setScale(page, 'display');
    const mem = () => page.evaluate(() => { const m = window.__ASTRO_WORLD__.controller.getInternals().renderer.info; return [m.memory.geometries, m.memory.textures, m.programs.length]; });
    const a = await look(page, 'jupiter');
    const m0 = await mem();
    for (let i = 0; i < 30; i += 1) {
      await page.evaluate((m) => window.__ASTRO_TEST__.run({ type: 'setScale', mode: m }), i % 2 ? 'display' : 'real');
      await waitFrames(page, 1);
    }
    await waitFrames(page, 2);
    const b = await look(page, 'jupiter');
    expect(Math.abs(b.radii / a.radii - 1)).toBeLessThan(0.005);
    expect(dot(a.dir, b.dir)).toBeGreaterThan(0.99999);
    const m1 = await mem();
    m1.forEach((v, i) => expect(v, `資源 ${i}：${m0} → ${m1}`).toBeLessThanOrEqual(m0[i]));
  });

  test('飛行途中切換：這段飛行回報已取消與原因，鏡頭直接對準目的地', async ({ page }) => {
    await open(page);
    await ready(page);
    const r = await page.evaluate(async () => {
      window.__ASTRO_TEST__.run({ type: 'setPaused', paused: true });
      window.__ASTRO_TEST__.run({ type: 'focus', bodyId: 'saturn' });
      const started = () => window.__ASTRO_TEST__.events().some((e) => e.type === 'flight' && e.bodyId === 'saturn' && e.phase === 'started');
      while (!started()) await new Promise((k) => requestAnimationFrame(k));
      window.__ASTRO_TEST__.run({ type: 'setScale', mode: 'real' });
      const end = () => window.__ASTRO_TEST__.events().find((e) => e.type === 'flight' && e.bodyId === 'saturn' && e.phase !== 'started');
      while (!end()) await new Promise((k) => requestAnimationFrame(k));
      return end();
    });
    expect(r).toMatchObject({ phase: 'cancelled', reason: 'scale-changed' });
    await waitFrames(page, 2);
    const v = await look(page, 'saturn');
    expect(v.radii).toBeGreaterThan(3.9);
    expect(v.radii).toBeLessThan(4.1);
    expect(v.cos).toBeGreaterThan(0.999);
  });

  test('CME 事件進行、跟隨前緣時切換：前緣仍在同一方向，日地比例距離不變', async ({ page }) => {
    await open(page);
    await ready(page);
    await page.evaluate(() => { const w = window.__ASTRO_WORLD__; w.event.start(); w.event.seek(16); w.event.follow(true); });
    await waitFrames(page, 4);
    // 相機到太陽／地球的距離，除以日地距離：與尺度無關
    const ratio = () => page.evaluate(() => {
      const { bodies } = window.__ASTRO_WORLD__.controller.getInternals();
      const s = bodies.get('sun').group.position, e = bodies.get('earth').group.position;
      const D = Math.hypot(s.x - e.x, s.y - e.y, s.z - e.z);
      return [Math.hypot(s.x, s.y, s.z) / D, Math.hypot(e.x, e.y, e.z) / D, window.__ASTRO_WORLD__.event.info().following];
    });
    const a = await ratio();
    await setScale(page, 'real');
    const b = await ratio();
    await setScale(page, 'display');
    const c = await ratio();
    for (const x of [b, c]) {
      expect(x[2]).toBe(true);
      expect(Math.abs(x[0] - a[0]), `${a} → ${x}`).toBeLessThan(0.02);
      expect(Math.abs(x[1] - a[1]), `${a} → ${x}`).toBeLessThan(0.02);
    }
  });
});

test('L：整頁蓋住場景時停止繪製、時間照走，關閉後接續；反覆切換後 GPU 資源不成長', async ({ page }) => {
  test.setTimeout(ms(90000));
  const errors = await open(page);
  await ready(page);
  const route = (p) => page.evaluate(async (x) => {
    const r = (await import('/src/spacelab/routeStore.ts')).useRouteStore.getState();
    if (x) r.open(x);
    else r.close();
  }, p);
  const st = () => page.evaluate(() => ({ frames: window.__ASTRO_DEBUG__.frames, jd: window.__ASTRO_TEST__.state().simTimeJdTdb }));
  await page.evaluate(() => { window.__ASTRO_TEST__.run({ type: 'setPaused', paused: false }); window.__ASTRO_TEST__.run({ type: 'setTimeRate', daysPerSecond: 1 }); });
  await route('sources');
  await expect(page.getByTestId('spacelab-shell')).toBeVisible({ timeout: ms(20000) });
  await page.waitForTimeout(300);
  const a = await st();
  await page.waitForTimeout(700);
  const b = await st();
  expect(b.frames).toBe(a.frames);
  expect(b.jd).toBeGreaterThan(a.jd);
  await route(null);
  await expect.poll(async () => (await st()).frames).toBeGreaterThan(b.frames);

  await page.evaluate(() => window.__ASTRO_TEST__.run({ type: 'setPaused', paused: true }));
  const lap = async () => {
    for (const id of ['sun', 'europa', 'saturn', 'halley', 'earth']) for (const mode of ['real', 'display']) {
      await page.evaluate(([i, m]) => { window.__ASTRO_TEST__.run({ type: 'focus', bodyId: i }); window.__ASTRO_TEST__.run({ type: 'setScale', mode: m }); }, [id, mode]);
      await waitFrames(page, 2);
    }
    return page.evaluate(() => {
      const { memory, programs } = window.__ASTRO_WORLD__.controller.getInternals().renderer.info;
      return { ...memory, programs: programs.length };
    });
  };
  const first = await lap();
  await lap();
  expect(await lap()).toEqual(first);
  expect(errors).toEqual([]);
});
