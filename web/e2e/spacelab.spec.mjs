import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { open } from './helpers.mjs';

const PAGES = ['home', 'solar-lab', 'interior', 'sunspots', 'solar-wind', 'magnetosphere', 'aurora-ionosphere', 'space-weather', 'solar-system', 'courses', 'sources', 'assistant', 'settings'];
const shell = (page) => page.getByTestId('spacelab-shell');
const backendNoise = (e) => !/502|Bad Gateway|Failed to load resource/.test(e);

test.describe('SpaceLab 殼層', () => {
  test('入口按鈕開啟首頁，Esc 關閉並回到天文地圖', async ({ page }) => {
    const errors = await open(page);
    await expect(shell(page)).toHaveCount(0);
    await page.getByTestId('spacelab-launcher').click();
    await expect(shell(page)).toHaveAttribute('data-page', 'home');
    await expect(page).toHaveURL(/#\/lab\/home$/);
    await page.keyboard.press('Escape');
    await expect(shell(page)).toHaveCount(0);
    await expect(page.locator('.ui-root')).toBeVisible();
    expect(errors.filter(backendNoise)).toEqual([]);
  });

  test('13 個頁面皆可由 hash 直接進入，沒有錯誤邊界與 console error', async ({ page }) => {
    const errors = await open(page);
    for (const id of PAGES) {
      await page.evaluate((h) => (location.hash = h), `#/lab/${id}`);
      await expect(shell(page)).toHaveAttribute('data-page', id);
      await expect(page.getByTestId('sl-page-error')).toHaveCount(0);
      await expect(page.locator('.sl-main')).not.toBeEmpty();
    }
    expect(errors.filter(backendNoise)).toEqual([]);
  });

  test('未知頁面與惡意 hash 回到首頁，不注入標記', async ({ page }) => {
    await open(page);
    await page.evaluate(() => (location.hash = '#/lab/<img src=x onerror=window.__xss=1>'));
    await expect(shell(page)).toHaveAttribute('data-page', 'home');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });
});

test.describe('SpaceLab 實驗', () => {
  test('磁層：太陽風增強使磁層頂內縮（Shue 1998）', async ({ page }) => {
    await open(page, { qs: '#/lab/magnetosphere' });
    await expect(shell(page)).toHaveAttribute('data-page', 'magnetosphere');
    const r0 = async () => Number(await page.locator('.sl-readout', { hasText: '磁層頂日下點 r₀' }).locator('.sl-mono').innerText());
    const before = await r0();
    expect(before).toBeGreaterThan(8);
    expect(before).toBeLessThan(13);
    const speed = page.getByTestId('mag-speed');
    await speed.focus();
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowRight');
    expect(await r0()).toBeLessThan(before);
  });

  test('太陽黑子頁：磁力線圖層疊加到 3D 太陽，離開頁面後清除', async ({ page }) => {
    const errors = await open(page, { qs: '#/lab/sunspots' });
    const total = page.locator('.sl-readout', { hasText: '磁力線總數' }).locator('.sl-mono');
    await expect(total).toHaveText(/^\d+$/, { timeout: 60000 });
    expect(Number(await total.innerText())).toBeGreaterThan(10);
    await expect(page.locator('.sl-readout', { hasText: '計算域截斷' })).toContainText('不代表真實開放磁力線');
    await page.evaluate(() => (location.hash = '#/lab/home'));
    await expect(shell(page)).toHaveAttribute('data-page', 'home');
    expect(errors.filter(backendNoise)).toEqual([]);
  });

  test('太陽系探索：磁層 3D 圖層可開關，太陽風增強時磁層頂內縮', async ({ page }) => {
    const errors = await open(page, { qs: '#/lab/solar-system' });
    const card = page.locator('#exp-magnetosphere-3d');
    const drawn = card.locator('.sl-readout', { hasText: '繪製線段' }).locator('.sl-mono');
    await expect(drawn).toHaveText('—');
    await page.getByTestId('mag3d-visible').check();
    await expect(drawn).toHaveText(/^\d{3,}$/, { timeout: 20000 });
    const r0 = async () => Number(await card.locator('.sl-readout', { hasText: '磁層頂日下點' }).locator('.sl-mono').innerText());
    const before = await r0();
    await page.getByTestId('mag3d-speed').focus();
    for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowRight');
    expect(await r0()).toBeLessThan(before);
    // 日側壓縮（鏡像偶極概念）：磁力線改為數值追蹤，線段數改變；關閉後回復
    const plain = Number(await drawn.innerText());
    await page.getByTestId('mag3d-compressed').check();
    await expect.poll(async () => Number(await drawn.innerText())).not.toBe(plain);
    await page.getByTestId('mag3d-compressed').uncheck();
    await expect.poll(async () => Number(await drawn.innerText())).toBe(plain);
    // 捕獲粒子軌跡：積分後線段數增加並顯示漂移方向；清除後回復
    const n0 = Number(await drawn.innerText());
    await page.getByTestId('mag3d-p-launch').click();
    await expect(card.locator('.sl-readout', { hasText: '掃過經度' })).toContainText('向西');
    await expect.poll(async () => Number(await drawn.innerText())).toBeGreaterThan(n0);
    await page.getByTestId('mag3d-p-clear').click();
    await expect.poll(async () => Number(await drawn.innerText())).toBe(n0);
    await page.getByTestId('mag3d-visible').uncheck();
    await expect(drawn).toHaveText('—');
    expect(errors.filter(backendNoise)).toEqual([]);
  });

  test('太陽系探索：CME 圖層發射後隨模擬時間傳播，並聲明不推定磁暴等級', async ({ page }) => {
    const errors = await open(page, { qs: '#/lab/solar-system' });
    const card = page.locator('#exp-cme-3d');
    await expect(card.locator('.sl-readout', { hasText: '狀態' })).toContainText('尚未發射');
    await page.getByTestId('cme3d-launch').click();
    await expect(card.locator('.sl-readout', { hasText: '狀態' })).toContainText('傳播中');
    await expect(card.locator('.sl-readout', { hasText: '抵達地球軌道距離' }).locator('.sl-mono')).toHaveText(/^\d+\.\d$/, { timeout: 20000 });
    await expect(card).toContainText('本圖層不推定磁暴等級');
    await page.getByTestId('cme3d-clear').click();
    await expect(card.locator('.sl-readout', { hasText: '狀態' })).toContainText('尚未發射');
    expect(errors.filter(backendNoise)).toEqual([]);
  });

  test('太空天氣：北向 IMF 不產生磁暴，南向才會（Dst 模型）', async ({ page }) => {
    await open(page, { qs: '#/lab/space-weather' });
    const cls = page.locator('#exp-dst').locator('xpath=..').locator('.sl-readout', { hasText: '分級（依 Dst 極小）' });
    await expect(cls).toContainText('強烈磁暴');
    await page.getByTestId('dst-bz').focus();
    await page.keyboard.press('End');
    await expect(cls).toContainText('平靜');
  });

  test('課程助手：離線回答附來源，無關問題不臆測', async ({ page }) => {
    await open(page, { qs: '#/lab/assistant' });
    const input = page.getByTestId('tutor-input');
    await input.fill('什麼是損失錐？');
    await input.press('Enter');
    await expect(page.locator('.sl-turn').last()).toContainText('損失錐');
    await input.fill('今晚晚餐吃什麼比較好');
    await input.press('Enter');
    await expect(page.locator('.sl-turn').last()).toContainText(/找不到|不提供推測/);
  });
});

test.describe('SpaceLab 無障礙（axe，僅限 SpaceLab 殼層）', () => {
  for (const id of ['home', 'interior', 'solar-wind', 'magnetosphere', 'aurora-ionosphere', 'space-weather', 'courses', 'sources', 'assistant', 'settings']) {
    test(`${id} 無 serious／critical 違規`, async ({ page }) => {
      await open(page, { qs: `#/lab/${id}` });
      await expect(shell(page)).toHaveAttribute('data-page', id);
      const r = await new AxeBuilder({ page }).include('[data-testid=spacelab-shell]').analyze();
      const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(bad.map((v) => `${v.id}: ${v.nodes.length} — ${v.nodes[0]?.target}`)).toEqual([]);
    });
  }
});
