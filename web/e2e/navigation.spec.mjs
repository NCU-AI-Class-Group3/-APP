import { test, expect } from './test.mjs';
import { open, waitFrames } from './helpers.mjs';
import { ms } from './timeScale.mjs';

/** E／K：單一有效航程（EL-32）、返回與收藏的確切機位、多步驟計畫、飛行面板不擋畫面中央。後端一律離線。 */
const ready = (page) => page.waitForFunction(() => !!window.__ASTRO_WORLD__ && (window.__ASTRO_DEBUG__?.frames ?? 0) > 2, null, { timeout: ms(25000) });
const nav = (page) => page.getByTestId('nav-status');
const note = (page) => page.locator('[data-testid="assistant-msg"][data-role="note"]');
const plan = (page) => page.locator('[data-testid="assistant-msg"][data-role="plan"]').last();
const focus = (page) => page.evaluate(() => window.__ASTRO_TEST__.state().focusId);
const realErrors = (errors) => errors.filter((e) => !/503|Failed to load resource/.test(e));
const view = (page) => page.evaluate(() => window.__ASTRO_WORLD__.captureView());
const settled = (page, id) => page.waitForFunction((b) => {
  const e = document.querySelector('[data-testid="nav-status"]');
  return (e?.dataset.status === 'arrived' && e.dataset.body === b) || (window.__ASTRO_TEST__.state().focusId === b && window.__ASTRO_WORLD__.captureView() !== null);
}, id, { timeout: ms(20000) });

async function start(page, dock = false) {
  await page.route('**/api/tutor/**', (r) => r.fulfill({ status: 503, body: 'down' }));
  const errors = await open(page);
  await ready(page);
  await page.evaluate(() => window.__ASTRO_TEST__.run({ type: 'setPaused', paused: true }));
  if (dock) await page.getByTestId('assistant-launcher').click();
  return errors;
}
const say = async (page, text) => {
  await page.getByTestId('assistant-input').fill(text);
  await page.getByTestId('assistant-input').press('Enter');
};
const near = (a, b) => {
  expect(b.bodyId).toBe(a.bodyId);
  expect(Math.abs(b.distRadii / a.distRadii - 1)).toBeLessThan(0.01);
  expect(Math.cos(b.yawRad - a.yawRad)).toBeGreaterThan(0.9999);
  expect(Math.abs(b.pitchRad - a.pitchRad)).toBeLessThan(0.01);
};

test.describe('導航', () => {
  test('EL-32：助教帶飛途中從介面改道，舊航程標示已取消，助教與導航列是同一段航程', async ({ page }) => {
    const errors = await start(page, true);
    await say(page, '飛到木衛二');
    await page.evaluate(() => window.__ASTRO_WORLD__.flyTo('mars'));
    await expect(note(page).last()).toContainText('飛往歐羅巴（木衛二）的航程已取消：途中改飛往火星');
    await expect(nav(page)).toHaveAttribute('data-body', 'mars');
    await expect(nav(page)).toHaveAttribute('data-status', 'arrived', { timeout: ms(20000) });
    await expect(note(page).filter({ hasText: '已抵達歐羅巴' })).toHaveCount(0);
    expect(realErrors(errors)).toEqual([]);
  });

  test('停在這裡：標示已取消、不宣稱抵達；返回上一個位置回到同一角度與距離', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(() => {
      const rig = window.__ASTRO_WORLD__.controller.getCameraRig();
      rig.rotate(0.8, 0.25);
      rig.zoom(2.2);
    });
    await waitFrames(page, 3);
    const a = await view(page);
    await page.evaluate(() => window.__ASTRO_WORLD__.flyTo('saturn'));
    await page.getByTestId('nav-cancel').click();
    await expect(nav(page)).toHaveAttribute('data-status', 'cancelled');
    await expect(nav(page)).not.toContainText('已抵達');
    await page.getByTestId('nav-back').click();
    await expect(nav(page)).toHaveAttribute('data-status', 'arrived', { timeout: ms(20000) });
    near(a, await view(page));
    expect(errors).toEqual([]);
  });

  test('自由飛行視角的收藏：換天體、重新整理後仍回到同一位置、視線與滾轉', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(() => {
      const w = window.__ASTRO_WORLD__;
      w.setCameraMode('free');
      const { fly } = w.controller.getCameraRig();
      fly.look(0.4, -0.15);
      fly.roll(0.6);
    });
    await waitFrames(page, 3);
    const a = await view(page);
    await page.evaluate(() => window.__ASTRO_WORLD__.saveBookmark('斜著看'));
    await page.reload();
    await ready(page);
    await page.evaluate(() => {
      window.__ASTRO_TEST__.run({ type: 'setPaused', paused: true });
      window.__ASTRO_WORLD__.flyTo('mars');
    });
    await settled(page, 'mars');
    await page.evaluate(() => window.__ASTRO_WORLD__.gotoBookmark(window.__ASTRO_WORLD__.bookmarks()[0], 'then'));
    await settled(page, 'earth');
    await expect.poll(() => page.evaluate(() => window.__ASTRO_WORLD__.cameraMode()), { timeout: ms(15000) }).toBe('free');
    const b = await view(page);
    near(a, b);
    for (const k of ['yawRad', 'pitchRad', 'rollRad']) expect(Math.abs(b.free[k] - a.free[k])).toBeLessThan(1e-3);
    await expect(page.getByTestId('flight-pad')).toBeVisible();
    expect(errors).toEqual([]);
  });

  for (const [width, height] of [[1280, 720], [1000, 640], [1440, 900]]) {
    test(`自由飛行面板不蓋住畫面中央（${width}×${height}）`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await start(page);
      await page.evaluate(() => window.__ASTRO_WORLD__.setCameraMode('free'));
      const pad = page.getByTestId('flight-pad');
      await expect(pad).toBeVisible();
      const box = await pad.boundingBox();
      const canvas = await page.locator('canvas').first().boundingBox();
      expect(box.y).toBeGreaterThan(canvas.y + canvas.height / 2 + 24);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
    });
  }
});

test.describe('助教多步驟計畫（離線、規則式）', () => {
  const SENTENCE = '帶我去木衛二，告訴我它繞誰運行，再帶我去母行星，最後回到原本的位置。';

  test('預覽 → 開始 → 抵達才回答 → 繼續 → 木星 → 回到確切機位', async ({ page }) => {
    const errors = await start(page, true);
    await page.evaluate(() => window.__ASTRO_WORLD__.controller.getCameraRig().rotate(0.6, 0.2));
    await waitFrames(page, 3);
    const a = await view(page);
    await say(page, SENTENCE);
    await expect(plan(page)).toHaveAttribute('data-state', 'preview');
    await expect(plan(page).locator('li')).toHaveCount(4);
    expect(await focus(page)).toBe('earth');
    await page.getByTestId('plan-next').click();
    await expect(plan(page)).toHaveAttribute('data-state', 'paused', { timeout: ms(25000) });
    await expect(page.locator('[data-testid="assistant-msg"][data-role="bot"]').last()).toContainText('歐羅巴（木衛二）繞木星運行');
    expect(await focus(page)).toBe('europa');
    await expect(page.getByTestId('plan-next')).toContainText('前往木星');
    await page.getByTestId('plan-next').click();
    await expect.poll(() => focus(page)).toBe('jupiter');
    await expect(plan(page)).toHaveAttribute('data-state', 'done', { timeout: ms(40000) });
    near(a, await view(page));
    expect(realErrors(errors)).toEqual([]);
  });

  test('等待繼續時自己改看別的天體：計畫失效；取消後可復原到出發位置', async ({ page }) => {
    const errors = await start(page, true);
    await say(page, SENTENCE);
    await page.getByTestId('plan-next').click();
    await expect(plan(page)).toHaveAttribute('data-state', 'paused', { timeout: ms(25000) });
    await page.evaluate(() => window.__ASTRO_WORLD__.flyTo('saturn'));
    await expect(plan(page)).toHaveAttribute('data-state', 'invalid');
    await expect(page.getByTestId('plan-next')).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(await focus(page)).toBe('saturn');
    await page.getByTestId('plan-undo').click();
    await expect.poll(() => focus(page)).toBe('earth');
    expect(realErrors(errors)).toEqual([]);
  });

  test('預測題不更動實驗；尺度題回答物理距離沒有改變', async ({ page }) => {
    const errors = await start(page, true);
    const bot = page.locator('[data-testid="assistant-msg"][data-role="bot"]').last();
    const params = () => page.evaluate(async () => JSON.stringify((await import('/src/world/worldEvent.ts')).useWorldEvent.getState().params));
    const p0 = await params();
    await say(page, '先不要改實驗，請預測如果 IMF Bz 由北向改成南向，磁層可能如何變化。');
    await expect(bot).toContainText('沒有更動實驗');
    await expect(bot).toContainText('Bz 轉為南向');
    expect(await params()).toBe(p0);
    await expect(page.locator('[data-role="preview"]')).toHaveCount(0);
    await page.evaluate(() => window.__ASTRO_TEST__.run({ type: 'setScale', mode: 'real' }));
    await say(page, '我剛剛切換了真實尺度，現在的物理日地距離有改變嗎？');
    await expect(bot).toContainText('沒有改變');
    await expect(bot).toContainText('地球此刻');
    expect(realErrors(errors)).toEqual([]);
  });
});
