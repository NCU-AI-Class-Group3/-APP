import { test, expect } from './test.mjs';
import { open, waitFrames } from './helpers.mjs';
import { ms } from './timeScale.mjs';

/** H／J：事件時間軸與課程視角共用同一個事件；I：火星沙塵暴模組。軟體渲染，只驗證狀態與讀值（另有 worldLow 的 shader 編譯檢查）。 */
const ready = (page) => page.waitForFunction(() => !!window.__ASTRO_WORLD__ && (window.__ASTRO_DEBUG__?.frames ?? 0) > 2, null, { timeout: ms(25000) });
const run = (page, c) => page.evaluate((x) => window.__ASTRO_TEST__.run(x), c);
const ev = (page) => page.evaluate(() => window.__ASTRO_WORLD__.event.info());
const setRange = (loc, v) => loc.evaluate((el, value) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(value));
  el.dispatchEvent(new Event('input', { bubbles: true }));
}, v);

test('日地事件：時間軸拖曳暫停、播放、倒轉，都是同一個事件', async ({ page }) => {
  const errors = await open(page);
  await ready(page);
  await page.getByTestId('world-toggle').click();
  await page.getByTestId('world-event-start').click();
  const { id } = await ev(page);
  await setRange(page.getByTestId('world-event-seek'), 20);
  await expect.poll(async () => (await ev(page)).tS).toBeCloseTo(20, 1);
  expect(await page.evaluate(() => window.__ASTRO_TEST__.state().paused)).toBe(true);
  await page.getByTestId('world-event-play').click();
  await expect.poll(async () => (await ev(page)).tS, { timeout: ms(8000) }).toBeGreaterThan(20.2);
  await page.getByTestId('world-event-reverse').click();
  await expect.poll(async () => (await ev(page)).tS, { timeout: ms(15000) }).toBeLessThan(19.8);
  expect((await ev(page)).id).toBe(id);
  expect(errors).toEqual([]);
});

test('課程實驗帶到主世界的事件階段，回來時步驟與預測還在', async ({ page }) => {
  const errors = await open(page);
  await ready(page);
  await page.evaluate(async () => {
    const g = (await import('/src/spacelab/education/guideStore.ts')).useExperimentGuide.getState();
    g.start('EXP-M8-impact');
    g.setStep(1);
    g.setPrediction('磁層會被壓扁');
    (await import('/src/spacelab/routeStore.ts')).useRouteStore.getState().open('space-weather');
  });
  await expect(page.getByTestId('exp-guide')).toBeVisible({ timeout: ms(30000) });
  await page.getByTestId('exp-guide-world').click();
  await expect(page.getByTestId('exp-guide')).toHaveCount(0);
  await expect.poll(async () => (await ev(page))?.tS ?? -1, { timeout: ms(15000) }).toBeCloseTo(26, 0);
  const { id } = await ev(page);
  expect(await page.evaluate(() => window.__ASTRO_TEST__.state().focusId)).toBe('earth');
  await page.getByTestId('lesson-return').click();
  await expect(page.getByTestId('exp-guide')).toHaveAttribute('data-step', '1', { timeout: ms(30000) });
  await expect(page.getByTestId('exp-guide-prediction')).toHaveValue('磁層會被壓扁');
  await page.evaluate(async () => (await import('/src/spacelab/routeStore.ts')).useRouteStore.getState().close());
  await expect.poll(async () => (await ev(page)).id).toBe(id);
  expect(errors).toEqual([]);
});

test('火星沙塵暴：開始、定位、讀值、倒轉、結束', async ({ page }) => {
  const errors = await open(page);
  await ready(page);
  await run(page, { type: 'focus', bodyId: 'mars' });
  await page.getByTestId('mars-toggle').click();
  const panel = page.getByTestId('mars-panel');
  await expect(panel).toHaveAttribute('data-phase', 'clear');
  const clear = Number(await page.getByTestId('mars-direct').getAttribute('data-value'));
  await setRange(page.getByTestId('mars-peak'), 10);
  await page.getByTestId('mars-start').click();
  await expect(panel).toHaveAttribute('data-phase', 'growing', { timeout: ms(10000) });
  await setRange(page.getByTestId('mars-seek'), 20);
  await expect(panel).toHaveAttribute('data-phase', 'global');
  await expect.poll(async () => Number(await panel.getAttribute('data-tau'))).toBeCloseTo(10, 0);
  expect(Number(await page.getByTestId('mars-direct').getAttribute('data-value'))).toBeLessThan(clear * 1e-3);
  expect(Number(await page.getByTestId('mars-total').getAttribute('data-value'))).toBeGreaterThan(50);
  await waitFrames(page, 5);
  await expect(panel).toHaveAttribute('data-days', '20.00');
  await page.getByTestId('mars-reverse').click();
  await expect.poll(async () => Number(await panel.getAttribute('data-days')), { timeout: ms(10000) }).toBeLessThan(18);
  await page.getByTestId('mars-stop').click();
  await expect(panel).toHaveAttribute('data-phase', 'clear');
  await run(page, { type: 'focus', bodyId: 'earth' });
  await expect(panel).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('火星沙塵暴：shader 在低階視覺路徑能編譯，火星外觀隨沙塵改變', async ({ page }) => {
  test.setTimeout(ms(90000));
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/?worldLow');
  await ready(page);
  await run(page, { type: 'setPaused', paused: true });
  await page.evaluate(() => window.__ASTRO_WORLD__.flyTo('mars'));
  await page.waitForFunction(() => window.__ASTRO_WORLD__.captureView()?.bodyId === 'mars', null, { timeout: ms(40000) });
  await page.waitForFunction(() => window.__ASTRO_WORLD__.visuals.stats.texturesLoaded > 0, null, { timeout: ms(40000) });
  const centre = () => page.evaluate(() => new Promise((resolve) => {
    // 同一幀內讀回畫面中央的平均顏色與對比
    const c = window.__ASTRO_WORLD__.controller;
    const hook = c.frameHook;
    c.frameHook = (m, dt) => {
      hook(m, dt);
      c.frameHook = hook;
      requestAnimationFrame(() => {
        const src = c.getInternals().renderer.domElement;
        createImageBitmap(src).then((b) => {
          const k = document.createElement('canvas');
          k.width = 64;
          k.height = 64;
          const g = k.getContext('2d');
          g.drawImage(b, src.width / 2 - 60, src.height / 2 - 60, 120, 120, 0, 0, 64, 64);
          const d = g.getImageData(0, 0, 64, 64).data;
          let s = 0;
          let ss = 0;
          for (let i = 0; i < d.length; i += 4) {
            const v = d[i] + d[i + 1] + d[i + 2];
            s += v;
            ss += v * v;
          }
          const n = d.length / 4;
          resolve({ mean: s / n, sd: Math.sqrt(Math.max(0, ss / n - (s / n) ** 2)) });
        });
      });
    };
  }));
  const a = await centre();
  await page.evaluate(async () => {
    const m = await import('/src/world/marsDust.ts');
    m.useMarsDust.getState().setPeak(10);
    m.useMarsDust.getState().start(window.__ASTRO_TEST__.state().simTimeJdTdb - 20);
  });
  await waitFrames(page, 3);
  const b = await centre();
  test.info().annotations.push({ type: 'pixels', description: JSON.stringify({ a, b }) });
  // 全球沙塵遮住地表：明暗特徵的對比下降、整體變亮
  expect(b.sd).toBeLessThan(a.sd * 0.8);
  expect(b.mean).toBeGreaterThan(a.mean * 1.1);
  expect(errors.filter((e) => /shader|THREE|WebGL/i.test(e))).toEqual([]);
});
