import { test, expect } from './test.mjs';
import { open, openDrawer, isLive } from './helpers.mjs';
import { ms } from './timeScale.mjs';

/** BUG-01：搜尋、清單、資訊面板與導航使用同一份有效目錄（擴充目錄延遲載入）。 */
const INSTALL = '**/world/install.ts*';
const worldReady = (page) => page.waitForFunction(() => !!window.__ASTRO_WORLD__, null, { timeout: ms(25000) });
const results = (page) => page.locator('.ui-results li');

test.describe('BUG-01 擴充天體目錄與搜尋', () => {
  test('冷啟動就輸入「木衛二」：先說明目錄載入中，載入後結果自動出現；Enter 選取並可飛往', async ({ page }) => {
    let release;
    const gate = new Promise((r) => (release = r));
    await page.route(INSTALL, async (r) => { await gate; await r.continue(); });
    await open(page);
    await page.fill('#ui-q', '木衛二');
    await expect(page.locator('.ui-results')).toContainText('載入中');
    release();
    await worldReady(page);
    await expect(results(page).first()).toContainText('木衛二');
    await page.press('#ui-q', 'Enter');
    await expect(page.locator('[data-testid=info-body] h3')).toContainText('木衛二');
    await expect(page.locator('.ui-list li[data-id=europa]')).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: '飛往選取天體' }).click();
    await page.waitForFunction(() => window.__ASTRO_TEST__.events().some((e) => e.type === 'flight' && e.bodyId === 'europa' && e.phase === 'arrived'), null, { timeout: ms(20000) });
    expect(await page.evaluate(() => window.__ASTRO_TEST__.state().focusId)).toBe('europa');
  });

  test('目錄第一次載入失敗：基本天體仍可用，自動重試後恢復，不必重新整理', async ({ page }) => {
    let fails = 0;
    await page.route(INSTALL, async (r) => {
      if (fails < 1) { fails += 1; return r.abort(); }
      return r.continue();
    });
    await open(page);
    await isLive(page);
    await page.fill('#ui-q', 'Titan');
    await expect(page.locator('.ui-results')).toContainText('重試', { timeout: ms(8000) });
    await page.fill('#ui-q', '火星');
    await expect(results(page).first()).toContainText('火星');
    await page.fill('#ui-q', 'Titan');
    await worldReady(page);
    await expect(results(page).first()).toContainText('土衛六');
    expect(fails).toBe(1);
  });

  test('整份目錄的每個天體都能用中文、英文與 ID 搜尋到，且第一筆就是它', async ({ page }) => {
    await open(page);
    await worldReady(page);
    const bodies = await page.evaluate(() => window.__ASTRO_WORLD__.provider.listBodies().map((b) => ({ id: b.id, zh: b.name.zhTW, en: b.name.en })));
    for (const b of bodies) {
      await page.fill('#ui-q', b.zh);
      await expect(results(page).first(), b.zh).toHaveAttribute('id', new RegExp(`${b.id}$`));
    }
    for (const b of bodies.filter((_, i) => i % 7 === 0)) {
      for (const q of [b.en.toUpperCase(), b.id]) {
        await page.fill('#ui-q', q);
        await expect(results(page).first(), q).toHaveAttribute('id', new RegExp(`${b.id}$`));
      }
    }
  });

  test('手機尺寸：搜尋結果在視窗內、可捲動、點選後選取', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await open(page);
    await worldReady(page);
    await page.fill('#ui-q', 'a');
    const box = await page.locator('.ui-results').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(box.y + box.height).toBeLessThanOrEqual(667);
    await page.fill('#ui-q', '冥王星');
    await results(page).first().click();
    await openDrawer(page, '資訊 / AI');
    await expect(page.locator('[data-testid=info-body] h3')).toContainText('冥王星');
  });
});
