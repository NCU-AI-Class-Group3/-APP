import { test, expect } from './test.mjs';
import { open } from './helpers.mjs';
import { ms } from './timeScale.mjs';

/**
 * 世界層（Batch E–L）：擴充天體目錄、探索面板、顯示模式、場景解說、運鏡、收藏。
 * 這裡以軟體渲染（SwiftShader）執行，世界層走「最小路徑」（不升級材質）；
 * 因此只驗證功能與狀態，不是視覺或效能驗收。
 */
const world = (page) => page.waitForFunction(() => !!window.__ASTRO_WORLD__, null, { timeout: ms(20000) });
const panel = (page) => page.getByTestId('world-panel');
async function openPanel(page) {
  await world(page);
  await page.getByTestId('world-toggle').click();
  await expect(panel(page)).toBeVisible();
}

test.describe('世界層：統一世界與自由探索', () => {
  test('擴充目錄載入 50 個天體；軟體渲染走最小路徑；天體清單與目錄一致（BUG-01）', async ({ page }) => {
    const errors = await open(page);
    await world(page);
    const info = await page.evaluate(() => {
      const w = window.__ASTRO_WORLD__;
      const bodies = w.provider.listBodies();
      return { n: bodies.length, kinds: [...new Set(bodies.map((b) => b.kind))].sort(), stats: w.visuals.stats, renderer: String(window.__ASTRO_DEBUG__?.renderer ?? '') };
    });
    expect(info.n).toBe(50);
    for (const k of ['star', 'planet', 'moon', 'dwarf-planet', 'asteroid', 'comet']) expect(info.kinds, k).toContain(k);
    if (/swiftshader|llvmpipe/i.test(info.renderer)) {
      expect(info.stats.minimal).toBe(true);
      expect(info.stats.texturesLoaded + info.stats.texturesFailed).toBe(0);
    }
    const ids = await page.evaluate(() => window.__ASTRO_WORLD__.provider.listBodies().map((b) => b.id));
    await expect(page.locator('.ui-list li')).toHaveCount(ids.length);
    expect(await page.locator('.ui-list li').evaluateAll((l) => l.map((x) => x.dataset.id).sort())).toEqual([...ids].sort());
    expect(errors).toEqual([]);
  });

  test('搜尋並前往土衛六：焦點切換，標示軌道來源與科學層級；場景解說由星曆計算', async ({ page }) => {
    const errors = await open(page);
    await openPanel(page);
    await page.getByTestId('world-search').fill('Titan');
    const hit = page.getByTestId('world-results').getByRole('button').first();
    await expect(hit).toContainText('土衛六');
    await hit.click();
    await expect(panel(page).getByRole('heading', { name: /土衛六/ })).toBeVisible();
    const note = page.getByTestId('world-body-note');
    await expect(note).toContainText('JPL 要素＋二體近似');
    await expect(note).toContainText('離心率');
    await page.getByTestId('world-explain').click();
    const out = page.getByTestId('world-explain-out');
    await expect(out).toContainText('AU');
    await expect(out).toContainText('土星半徑');
    await expect(out).toContainText(/展示尺度|真實尺度/);
    // 與星曆一致：土星距太陽 9–10.1 AU
    const au = Number((await out.innerText()).match(/距太陽 ([\d.]+) AU/)?.[1]);
    expect(au).toBeGreaterThan(9);
    expect(au).toBeLessThan(10.1);
    expect(errors).toEqual([]);
  });

  test('沉浸模式隱藏面板、可返回；切換模式不改變焦點與模擬時間', async ({ page }) => {
    const errors = await open(page);
    await openPanel(page);
    await page.getByTestId('world-search').fill('Europa');
    await page.getByTestId('world-results').getByRole('button').first().click();
    const before = await page.evaluate(async () => {
      const { useAppStore } = await import('/src/app/store.ts');
      const s = useAppStore.getState();
      s.dispatch({ type: 'setPaused', paused: true });
      const t = useAppStore.getState();
      return { focus: t.focusId, jd: t.simTimeJdTdb };
    });
    expect(before.focus).toBe('europa');
    await page.getByTestId('world-mode-immersive').click();
    await expect(page.locator('body')).toHaveAttribute('data-world-mode', 'immersive');
    await expect(page.locator('.ui-root')).toBeHidden();
    await expect(panel(page)).toHaveCount(0);
    await expect(page.getByTestId('world-toggle')).toHaveText('顯示介面');
    await page.getByTestId('world-toggle').click();
    await expect(page.locator('body')).toHaveAttribute('data-world-mode', 'science');
    await expect(page.locator('.ui-root')).toBeVisible();
    const after = await page.evaluate(async () => {
      const { useAppStore } = await import('/src/app/store.ts');
      const t = useAppStore.getState();
      return { focus: t.focusId, jd: t.simTimeJdTdb };
    });
    expect(after).toEqual(before);
    expect(errors).toEqual([]);
  });

  test('電影運鏡：顯示字幕與進度，Esc 中止並交還控制', async ({ page }) => {
    const errors = await open(page);
    await openPanel(page);
    await page.getByTestId('world-tour-saturn').click();
    const cap = page.getByTestId('world-caption');
    await expect(cap).toBeVisible();
    await expect(cap).toContainText('土星環');
    expect(await page.evaluate(() => window.__ASTRO_WORLD__.tourState()?.id)).toBe('saturn');
    await page.keyboard.press('Escape');
    await expect(cap).toHaveCount(0);
    expect(await page.evaluate(() => window.__ASTRO_WORLD__.tourState())).toBeNull();
    expect(errors).toEqual([]);
  });

  test('觀察位置收藏：儲存、重新整理後仍在、可刪除', async ({ page }) => {
    const errors = await open(page);
    await openPanel(page);
    const list = page.getByTestId('world-bookmarks').locator('li');
    await expect(list).toHaveCount(0);
    await page.getByTestId('world-bookmark-save').click();
    await expect(list).toHaveCount(1);
    await page.reload();
    await openPanel(page);
    await expect(list).toHaveCount(1);
    await list.first().getByRole('button', { name: /刪除收藏/ }).click();
    await expect(list).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('小行星帶密度切換標示為統計族群', async ({ page }) => {
    const errors = await open(page);
    await openPanel(page);
    await expect(panel(page)).toContainText('統計生成族群（非真實目錄）');
    const btn = page.getByTestId('world-belt');
    const a = await btn.getAttribute('aria-pressed');
    await btn.click();
    await expect(btn).not.toHaveAttribute('aria-pressed', a ?? '');
    expect(errors).toEqual([]);
  });
});
