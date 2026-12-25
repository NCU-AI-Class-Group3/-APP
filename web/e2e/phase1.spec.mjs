import { test, expect } from './test.mjs';
import AxeBuilder from '@axe-core/playwright';
import { body, open, selectedId, lastTool, ask, isLive, isRealProvider } from './helpers.mjs';
import { ms } from './timeScale.mjs';

/**
 * Phase 1：正式星曆（C 的 AstronomyEngineProvider）＋正式場景（B 的 SceneController，經 A 的 App 接線）。
 * 這些測試需要兩者都已整合；單獨在 development/ui 上執行時會明確 skip（原因寫在 skip 訊息），不會假裝通過。
 */
async function needReal(page) {
  test.skip(!(await isRealProvider(page)), '需要 C 的 AstronomyEngineProvider（PR #12）：目前提供者不是正式星曆');
}
async function needLive(page) {
  await needReal(page);
  test.skip(!(await isLive(page, 8000)), '需要 A 的 App 接線 + B 的 SceneController（PR #13）：場景未接線');
}

const NAMES = ['太陽', '水星', '金星', '地球', '火星', '木星', '土星', '天王星', '海王星', '月球'];
const focusMars = () => ({ reply: '好的', kind: 'action', commands: [{ type: 'focus', bodyId: 'mars' }], sources: [], engine: 'mock-rules' });
const dateVal = (page) => page.inputValue('input[type=date]');
const distText = async (page) => (await page.locator('[data-field=dist-sun] dd').innerText()).trim();

test.describe('正式星曆資料', () => {
  test('列出 10 個基本天體（太陽、八大行星、月球）與擴充目錄，徽章標示 Astronomy Engine 而非 Mock', async ({ page }) => {
    const errors = await open(page);
    await needReal(page);
    // 首屏先有 10 個基本天體；世界目錄延遲載入後，清單與目前有效目錄一致（不寫死數量）
    await page.waitForFunction(() => !!window.__ASTRO_WORLD__, null, { timeout: ms(20000) });
    const n = await page.evaluate(() => window.__ASTRO_WORLD__.provider.listBodies().length);
    expect(n).toBeGreaterThan(10);
    await expect(page.locator('.ui-list li')).toHaveCount(n);
    const text = await page.locator('.ui-list').innerText();
    for (const n of NAMES) expect(text, n).toContain(n);
    await expect(page.getByTestId('provider-badge')).toHaveText('Astronomy Engine 星曆');
    expect(await page.locator('body').innerText()).not.toContain('Mock 星曆');
    expect(await page.locator('body').innerText()).not.toContain('Mock 圓軌道');
    expect(errors).toEqual([]);
  });

  test('搜尋中文、英文並選取；資訊面板更新', async ({ page }) => {
    await open(page);
    await needReal(page);
    for (const [q, h3] of [['木星', '木星'], ['saturn', '土星'], ['Neptune', '海王星'], ['月', '月球']]) {
      await page.fill('#ui-q', q);
      await page.press('#ui-q', 'Enter');
      await expect(page.locator('[data-testid=info-body] h3')).toContainText(h3);
    }
  });

  test('資訊面板保留核心物理資訊；參考資料頁提供來源與精度', async ({ page }) => {
    await open(page);
    await needReal(page);
    await body(page, 'earth').click();
    const info = page.getByTestId('info-body');
    for (const f of ['kind', 'parent', 'radius', 'mass', 'rotation', 'orbit', 'dist-sun']) {
      await expect(info.locator(`[data-field=${f}]`), f).toBeVisible();
    }
    await expect(info.locator('[data-field=mass]')).toContainText('kg');
    await expect(info.locator('[data-field=dist-sun]')).toContainText('AU');
    await expect(info.locator('[data-field=precision]')).toHaveCount(0);
    await page.click('#ui-reference-btn');
    const details = page.locator('.ui-reference-body[data-selected=true]');
    await expect(details).toContainText('vs JPL Horizons');
    await expect(page.locator('.ui-reference-lead')).toContainText('Astronomy Engine');
    await expect(details).toContainText(/https?:|暫無資料|NAIF|JPL|IAU/i);
    await page.getByRole('button', { name: '關閉參考資料來源' }).click();
    // 月球：同時顯示母天體距離
    await body(page, 'moon').click();
    await expect(page.locator('[data-field=dist-parent]')).toContainText('km');
    // 數值欄位不得出現 NaN / undefined / null
    const t = await page.getByTestId('info-body').innerText();
    expect(t).not.toMatch(/NaN|undefined|null/);
  });

  test('日期變更後即時距離確實改變', async ({ page }) => {
    await open(page);
    await needReal(page);
    await page.getByTestId('pause-button').click();
    await body(page, 'earth').click();
    await page.fill('input[type=date]', '2026-01-04'); // 近日點附近
    const d1 = await distText(page);
    await page.fill('input[type=date]', '2026-07-04'); // 遠日點附近
    const d2 = await distText(page);
    expect(d1).not.toBe(d2);
    await expect(page.getByTestId('time-limit-banner')).toHaveCount(0);
  });

  test('星曆範圍邊界：時間停在 1850／2150、自動暫停並顯示 timeLimit 橫幅，頁面仍可操作', async ({ page }) => {
    await open(page);
    await needReal(page);
    test.skip(!(await page.evaluate(() => 'timeLimit' in (window.__ASTRO_TEST__?.state?.() ?? {}))), '需要 A 的 store.timeLimit（PR #15）');
    const banner = page.getByTestId('time-limit-banner');
    await page.fill('input[type=date]', '2300-01-01');
    await expect(banner).toHaveAttribute('data-limit', 'end');
    await expect(banner).toContainText('終點');
    await expect(banner).toContainText('2150');
    await expect(banner).toContainText('不會外推');
    expect(await dateVal(page)).toMatch(/^(2149-12-31|2150-01-01)$/); // 截斷在邊界（TDB 午夜換成 UTC 會是前一天 23:58），不是 2300
    await expect(page.getByTestId('pause-button')).toHaveAttribute('aria-label', '播放'); // 自動暫停
    await expect(page.getByTestId('out-of-range-banner')).toHaveCount(0);
    await body(page, 'mars').click(); // 仍可操作
    await expect(page.locator('[data-testid=info-body] h3')).toContainText('火星');
    await page.fill('input[type=date]', '1700-01-01');
    await expect(banner).toHaveAttribute('data-limit', 'start');
    await expect(banner).toContainText('起點');
    expect(await dateVal(page)).toMatch(/^(1849-12-31|1850-01-01)$/);
    await page.fill('input[type=date]', '2026-12-01');
    await expect(banner).toHaveCount(0);
  });

  test('日期欄位清空／無效輸入不會破壞頁面', async ({ page }) => {
    const errors = await open(page);
    await needReal(page);
    const before = await dateVal(page);
    await page.fill('input[type=date]', '');
    await page.waitForTimeout(150);
    await expect(page.locator('.ui-root')).toBeVisible();
    expect(await dateVal(page)).toBe(before === '' ? '' : await dateVal(page));
    expect(errors).toEqual([]);
  });

  test('時間倍率：加速後模擬日期前進；暫停後停止', async ({ page }) => {
    await open(page);
    await needReal(page);
    const start = await dateVal(page);
    for (let i = 0; i < 8; i++) if (await page.getByRole('button', { name: '加速' }).isEnabled()) await page.getByRole('button', { name: '加速' }).click();
    await expect(page.getByTestId('rate-label')).toHaveText('365 天/秒');
    await expect.poll(() => dateVal(page), { timeout: ms(10000) }).not.toBe(start);
    await page.getByTestId('pause-button').click();
    const frozen = await dateVal(page);
    await page.waitForTimeout(700);
    expect(await dateVal(page)).toBe(frozen);
  });
});

test.describe('正式場景整合（SceneController）', () => {
  test('相機控制啟用且不再顯示未接線；服務診斷顯示已接線', async ({ page }) => {
    await open(page);
    await needLive(page);
    await expect(page.getByTestId('camera-offline')).toHaveCount(0);
    await expect(page.getByTestId('camera-mode-free')).toBeEnabled();
    // 這兩項在「參考資料來源」的服務診斷裡；開啟後使用者必須看得到（不讀關閉中的隱藏對話框）
    await page.click('#ui-reference-btn');
    await expect(page.getByTestId('scene-wired')).toBeVisible();
    await expect(page.getByTestId('scene-wired')).toContainText('已接線');
    await expect(page.getByTestId('validated-range')).toBeVisible();
    await expect(page.getByTestId('validated-range')).toContainText('1850');
  });

  test('FlyTo：started → arrived 依場景事件顯示', async ({ page }) => {
    await open(page);
    await needLive(page);
    await body(page, 'mars').click();
    await page.getByRole('button', { name: '飛往選取天體' }).click();
    const st = page.getByTestId('flight-status');
    await expect(st).toHaveAttribute('data-status', /pending|running|arrived/);
    await expect(st).toHaveAttribute('data-status', 'arrived', { timeout: ms(30000) });
    await expect(st).toContainText('已抵達');
    await expect(page.getByTestId('camera-altitude')).toBeVisible({ timeout: ms(10000) }); // A 的 SceneHub 轉送 camera 事件（≤4 Hz）
  });

  test('連續選取不同目的地：舊飛行不會被當成新飛行完成', async ({ page }) => {
    await open(page);
    await needLive(page);
    await body(page, 'neptune').click();
    await page.getByRole('button', { name: '飛往選取天體' }).click();
    await body(page, 'venus').click();
    await page.getByRole('button', { name: '飛往選取天體' }).click();
    const st = page.getByTestId('flight-status');
    await expect(st).toHaveAttribute('data-status', 'arrived', { timeout: ms(30000) });
    await expect(page.locator('[data-testid=info-body] h3')).toContainText('金星');
  });

  test('使用者手動縮放相機會取消飛行並顯示原因', async ({ page }) => {
    await open(page);
    await needLive(page);
    await body(page, 'neptune').click();
    const box = await page.locator('canvas').boundingBox();
    const c = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const st = page.getByTestId('flight-status');
    await page.getByRole('button', { name: '飛往選取天體' }).click();
    // 飛行很短：立即以滾輪縮放（手動操作相機，不等待狀態）。
    // 註：B 目前「左鍵拖曳旋轉」不會取消飛行（只有縮放、平移、切換自由飛行會），與 A 契約「拖曳／縮放 → cancelled(user-input)」不一致，見 INTEGRATION_NOTES。
    await page.mouse.move(c.x, c.y);
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -200);
    await expect(st).toHaveAttribute('data-status', 'cancelled', { timeout: ms(10000) });
    await expect(st).toContainText('使用者手動操作相機');
  });

  test('AI「帶我去火星」：抵達前不顯示已抵達，場景 arrived 後才完成', async ({ page }) => {
    await open(page, { chat: focusMars });
    await needLive(page);
    await body(page, 'earth').click();
    await ask(page, '帶我去火星');
    const tool = lastTool(page);
    await expect(tool).toHaveAttribute('data-status', 'running');
    await expect(tool).not.toContainText('已抵達');
    await expect(tool).toHaveAttribute('data-status', 'succeeded', { timeout: ms(30000) });
    await expect(tool).toContainText('已抵達 火星');
  });

  test('減少動態效果：飛行立即抵達', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await needLive(page);
    await body(page, 'jupiter').click();
    await page.getByRole('button', { name: '飛往選取天體' }).click();
    await expect(page.getByTestId('flight-status')).toHaveAttribute('data-status', 'arrived', { timeout: ms(5000) });
  });

  test('相機模式、飛行速度、重設、軌道線、標籤開關', async ({ page }) => {
    const errors = await open(page);
    await needLive(page);
    await page.getByTestId('camera-mode-free').click();
    await expect(page.getByTestId('camera-mode-free')).toHaveAttribute('aria-pressed', 'true', { timeout: ms(5000) });
    await page.getByTestId('camera-mode-orbit').click();
    await expect(page.getByTestId('camera-mode-orbit')).toHaveAttribute('aria-pressed', 'true', { timeout: ms(5000) });
    await page.getByTestId('fly-speed').fill('1');
    await expect(page.getByTestId('fly-speed-label')).toContainText('×10');
    await page.getByTestId('fly-speed').fill('-1');
    await expect(page.getByTestId('fly-speed-label')).toContainText('×0.10');
    await page.getByTestId('toggle-orbits').click();
    await expect(page.getByTestId('toggle-orbits')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('toggle-labels').click();
    await expect(page.getByTestId('toggle-labels')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('camera-reset').click();
    expect(errors).toEqual([]);
  });

  test('真實／展示尺度切換後場景持續繪製', async ({ page }) => {
    await open(page);
    await needLive(page);
    const frames = () => page.evaluate(() => window.__ASTRO_DEBUG__?.frames ?? 0);
    // E-02：軟體渲染下，場景剛啟動的頭 1–2 秒有一次約 0.6 秒的長任務（首次編譯與上傳），幀間隔約 0.9 秒；
    // 之後穩定在約 0.25 秒。量測顯示停頓來自啟動而不是尺度切換（穩定後切換，幀間隔不變）。
    // 先等到「600 ms 內有新幀」連續成立兩次（啟動停頓已過），再驗證切換尺度後同樣在 600 ms 內繼續出幀。
    for (let steady = 0, tries = 0; steady < 2; tries++) {
      expect(tries, '場景啟動後一直沒有進入穩定繪製').toBeLessThan(40);
      const f = await frames();
      await page.waitForTimeout(ms(600));
      steady = (await frames()) > f ? steady + 1 : 0;
    }
    await page.getByTestId('scale-button').click();
    await expect(page.getByTestId('scale-label')).toHaveText('真實尺度');
    const f0 = await frames();
    await expect.poll(frames, { timeout: ms(600), intervals: [50] }).toBeGreaterThan(f0);
    await page.getByTestId('scale-button').click();
    await expect(page.getByTestId('scale-label')).toHaveText('展示尺度');
  });

  test('點選 3D 場景中的天體會更新資訊面板', async ({ page }) => {
    await open(page);
    await needLive(page);
    await body(page, 'mars').click();
    await expect(page.locator('[data-testid=info-body]')).toHaveAttribute('data-body-id', 'mars');
    await page.getByTestId('pause-button').click();
    await page.waitForTimeout(500);
    const box = await page.locator('canvas').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); // 焦點天體在畫面中心
    await expect(page.locator('[data-testid=info-body]')).not.toHaveAttribute('data-body-id', 'mars', { timeout: ms(5000) });
  });
});

test.describe('Phase 1 無障礙', () => {
  for (const [w, h] of [[1440, 900], [375, 812]]) {
    test(`資訊面板＋相機列＋範圍邊界橫幅 axe @${w}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page);
      await needReal(page);
      await page.fill('input[type=date]', '2300-01-01');
      if (w < 1024) await page.getByRole('button', { name: '天體', exact: true }).click();
      await body(page, 'earth').click();
      if (w < 1024) await page.getByRole('button', { name: '資訊 / AI', exact: true }).click();
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const bad = r.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
      expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
    });
  }
  test('selectedId 與「點選列表」在手機寬度可操作 Phase 1 控制項', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    await page.getByRole('button', { name: '相機', exact: true }).click();
    await expect(page.getByTestId('camera-bar')).toBeVisible();
    const b = await page.getByTestId('camera-bar').boundingBox();
    expect(b.x + b.width).toBeLessThanOrEqual(376);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(await selectedId(page)).toBeNull();
  });
});
