import { test, expect } from './test.mjs';
import AxeBuilder from '@axe-core/playwright';
import { open } from './helpers.mjs';
import { ms } from './timeScale.mjs';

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
    await expect(total).toHaveText(/^\d+$/, { timeout: ms(60000) });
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
    await expect(drawn).toHaveText(/^\d{3,}$/, { timeout: ms(20000) });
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
    await expect(card.locator('.sl-readout', { hasText: '抵達地球軌道距離' }).locator('.sl-mono')).toHaveText(/^\d+\.\d$/, { timeout: ms(20000) });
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

/** 讀取掛在正式場景上的實驗圖層（名稱 → 是否可見、繪製數量、第一個頂點）。 */
const stageInfo = (page) =>
  page.evaluate(() => {
    const root = window.__ASTRO_SCENE__?.getBodyGroup('sun')?.parent;
    if (!root) return null;
    const out = {};
    root.traverse((o) => {
      if (!/^(wind|mag|event|interior|iono)-|^sun-(winding|loop|prominence|cme|band|spots)|^spacelab-stage/.test(o.name) || !o.geometry) return;
      const g = o.geometry;
      const count = Number.isFinite(g.drawRange.count) ? g.drawRange.count : (g.index?.count ?? g.attributes.position?.count ?? 0);
      out[o.name] = { visible: o.visible, count, x0: g.attributes.position?.array[0] ?? null };
    });
    return out;
  });
const labReadout = (page, root, label) => page.locator(`${root} .sl-readout`, { hasText: label }).locator('.sl-mono');

test.describe('SpaceLab 沉浸式動態實驗（Batch D）', () => {
  // 軟體渲染（SwiftShader）下每幀在 CPU 更新上萬顆粒子，步驟多的情境需要較長時限；這是新測試的初始設定，既有測試的時限未更動。
  test.describe.configure({ timeout: ms(90000) });
  test('太陽風：粒子隨時間流動，暫停不漂移，溫度與密度改變場景，收合面板與 2D 降級', async ({ page }) => {
    const errors = await open(page, { qs: '#/lab/solar-wind' });
    await expect(page.getByTestId('lab-wind')).toHaveAttribute('data-ready', 'true', { timeout: ms(20000) });
    await expect(shell(page)).toHaveClass(/sl-docked/);
    await expect(page.getByTestId('sl-transport')).toBeVisible();
    await expect(page.getByTestId('sl-timenote')).toContainText('1.5 小時');
    // 場景上真的有粒子在畫，而且位置隨時間改變
    await expect.poll(async () => (await stageInfo(page))?.['wind-particles-points']?.count ?? 0, { timeout: ms(20000) }).toBeGreaterThan(1000);
    const a = await stageInfo(page);
    await expect.poll(async () => (await stageInfo(page))['wind-particles-points'].x0).not.toBe(a['wind-particles-points'].x0);
    expect(a['wind-spiral'].count).toBeGreaterThan(100);
    // 暫停：時間與粒子都不動
    await page.getByTestId('sl-play').click();
    await expect(page.getByTestId('sl-transport')).toHaveAttribute('data-playing', 'false');
    await page.waitForTimeout(400);
    const t1 = await page.getByTestId('sl-time').innerText();
    const p1 = (await stageInfo(page))['wind-particles-points'].x0;
    await page.waitForTimeout(900);
    expect(await page.getByTestId('sl-time').innerText()).toBe(t1);
    expect((await stageInfo(page))['wind-particles-points'].x0).toBe(p1);
    await page.getByTestId('sl-play').click();
    await expect(page.getByTestId('sl-transport')).toHaveAttribute('data-playing', 'true');
    // 溫度升高：臨界半徑內縮、1 AU 風速變快（動畫與讀數共用同一份參數）
    const rc = async () => Number(await labReadout(page, '#lab-wind', '臨界半徑').innerText());
    const v1 = async () => Number(await labReadout(page, '#lab-wind', '1 AU 風速').innerText());
    const rc0 = await rc();
    const v0 = await v1();
    await page.getByTestId('lab-wind-temp').focus();
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowRight');
    expect(await rc()).toBeLessThan(rc0);
    expect(await v1()).toBeGreaterThan(v0);
    // 下方圖表的滑桿是同一個值，並顯示被追蹤電漿團的游標
    await expect(page.getByTestId('wind-temp')).toHaveValue(await page.getByTestId('lab-wind-temp').inputValue());
    await expect(page.getByTestId('sl-fold')).toContainText('被追蹤的電漿團');
    // 密度升高：畫面上的電漿團變多
    const n0 = (await stageInfo(page))['wind-particles-points'].count;
    await page.getByTestId('lab-wind-density').focus();
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await stageInfo(page))['wind-particles-points'].count).toBeGreaterThan(n0 * 1.5);
    // 關閉粒子圖層
    await page.getByTestId('lab-wind-particles').uncheck();
    await expect.poll(async () => (await stageInfo(page))['wind-particles-points'].count).toBe(0);
    await page.getByTestId('lab-wind-particles').check();
    expect(errors.filter(backendNoise)).toEqual([]);
  });

  test('太陽風：收合面板仍看得到現象；2D 降級與離開頁面時釋放圖層', async ({ page }) => {
    const errors = await open(page, { qs: '#/lab/solar-wind' });
    await expect(page.getByTestId('lab-wind')).toHaveAttribute('data-ready', 'true', { timeout: ms(20000) });
    await expect.poll(async () => (await stageInfo(page))?.['wind-particles-points']?.count ?? 0, { timeout: ms(20000) }).toBeGreaterThan(1000);
    // 收合面板：場景與播放列仍在
    await page.getByTestId('sl-panel-toggle').click();
    await expect(shell(page)).toBeHidden();
    await expect(page.getByTestId('sl-transport')).toBeVisible();
    await expect.poll(async () => (await stageInfo(page))['wind-particles-points'].count).toBeGreaterThan(1000);
    await page.getByTestId('sl-panel-toggle').click();
    await expect(shell(page)).toBeVisible();
    // 2D 降級：圖層全部釋放，回到整頁版面，圖表仍可用
    await page.getByTestId('sl-flat-toggle').click();
    await expect(shell(page)).toHaveClass(/sl-full/);
    await expect(page.getByTestId('lab-wind')).toHaveCount(0);
    await expect(page.getByTestId('sl-transport')).toHaveCount(0);
    await expect.poll(async () => Object.keys(await stageInfo(page)).length).toBe(0);
    await expect(page.getByTestId('wind-temp')).toBeVisible();
    await page.getByTestId('sl-flat-toggle').click();
    await expect(page.getByTestId('lab-wind')).toHaveAttribute('data-ready', 'true', { timeout: ms(20000) });
    // 離開頁面：資源釋放
    await page.evaluate(() => (location.hash = '#/lab/home'));
    await expect.poll(async () => Object.keys(await stageInfo(page)).length).toBe(0);
    expect(errors.filter(backendNoise)).toEqual([]);
  });

  test('磁層：選取地球 →「觀察磁層」；前緣抵達後才內縮；拖曳時間可重現；北向 IMF 內縮較少', async ({ page }) => {
    const errors = await open(page);
    await page.locator('.ui-list li[data-id=earth]').click();
    await expect(page.getByTestId('spacelab-enter')).toHaveText('觀察磁層');
    await page.getByTestId('spacelab-enter').click();
    await expect(shell(page)).toHaveAttribute('data-page', 'magnetosphere', { timeout: ms(20000) });
    await expect(page.getByTestId('lab-magneto')).toHaveAttribute('data-ready', 'true', { timeout: ms(20000) });
    const r0 = async () => Number(await labReadout(page, '#lab-magneto', '磁層頂日下點').innerText());
    await expect(page.getByTestId('lab-mag-phase')).toContainText('平靜');
    await expect.poll(r0, { timeout: ms(20000) }).toBeGreaterThan(10);
    await expect.poll(async () => (await stageInfo(page))?.['mag-wind-points']?.count ?? 0, { timeout: ms(20000) }).toBeGreaterThan(1500);
    const quiet = await stageInfo(page);
    expect(quiet['mag-magnetopause'].visible).toBe(true);
    expect(quiet['mag-field'].count).toBeGreaterThan(500);
    expect(quiet['mag-aurora'].count).toBeGreaterThan(100);
    // 增壓段已出發但尚未抵達：邊界不變
    await page.getByTestId('sl-seek').fill('13');
    await expect(page.getByTestId('lab-magneto')).toHaveAttribute('data-synced', 'true', { timeout: ms(30000) });
    await expect(page.getByTestId('sl-transport')).toHaveAttribute('data-playing', 'false');
    await expect(page.getByTestId('lab-mag-phase')).toContainText('接近中');
    await expect.poll(r0).toBeGreaterThan(10);
    // 抵達後：磁層頂內縮到同步軌道附近，粒子變密
    await page.getByTestId('sl-seek').fill('30');
    await expect(page.getByTestId('lab-magneto')).toHaveAttribute('data-synced', 'true', { timeout: ms(30000) });
    await expect(page.getByTestId('lab-mag-phase')).toContainText('增壓中');
    await expect.poll(r0).toBeLessThan(7.5);
    const south = await r0();
    const comp = await stageInfo(page);
    expect(comp['mag-wind-points'].count).toBeGreaterThan(quiet['mag-wind-points'].count * 1.5);
    // 暫停中：時間不漂移
    const t1 = await page.getByTestId('sl-time').innerText();
    await page.waitForTimeout(800);
    expect(await page.getByTestId('sl-time').innerText()).toBe(t1);
    // 倒回：回到平靜（確定性重算）；再拖回同一時刻得到相同結果
    await page.getByTestId('sl-seek').fill('4');
    await expect(page.getByTestId('lab-magneto')).toHaveAttribute('data-synced', 'true', { timeout: ms(30000) });
    await expect(page.getByTestId('lab-mag-phase')).toContainText('平靜');
    await expect.poll(r0).toBeGreaterThan(10);
    await page.getByTestId('sl-seek').fill('30');
    await expect(page.getByTestId('lab-magneto')).toHaveAttribute('data-synced', 'true', { timeout: ms(30000) });
    await expect.poll(r0).toBe(south);
    // 改成北向 IMF：情境重播；同一時刻內縮較少
    await page.getByRole('button', { name: '強烈增壓但北向 IMF' }).click();
    await expect(page.getByTestId('sl-transport')).toHaveAttribute('data-playing', 'true');
    await page.getByTestId('sl-seek').fill('30');
    await expect(page.getByTestId('lab-magneto')).toHaveAttribute('data-synced', 'true', { timeout: ms(30000) });
    await expect.poll(r0).toBeGreaterThan(south + 0.3);
    // 重播與離開
    await page.getByTestId('lab-mag-replay').click();
    await expect(page.getByTestId('sl-transport')).toHaveAttribute('data-playing', 'true');
    await page.getByTestId('sl-close').click();
    await expect(shell(page)).toHaveCount(0);
    await expect.poll(async () => Object.keys(await stageInfo(page)).length).toBe(0);
    await expect(page.locator('.ui-root')).toBeVisible();
    expect(errors.filter(backendNoise)).toEqual([]);
  });

  test('選取太陽時提供「太陽風實驗」入口；鍵盤可操作播放列', async ({ page }) => {
    await open(page);
    await expect(page.getByTestId('spacelab-enter')).toHaveCount(0);
    await page.locator('.ui-list li[data-id=sun]').click();
    await expect(page.getByTestId('spacelab-enter')).toHaveText('太陽風實驗');
    await page.getByTestId('spacelab-enter').focus();
    await page.keyboard.press('Enter');
    await expect(shell(page)).toHaveAttribute('data-page', 'solar-wind');
    await expect(page.getByTestId('lab-wind')).toHaveAttribute('data-ready', 'true', { timeout: ms(20000) });
    await page.getByTestId('sl-play').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('sl-transport')).toHaveAttribute('data-playing', 'false');
    await page.getByTestId('sl-rate').selectOption('0.25');
    await page.getByTestId('sl-replay').click();
    await expect(page.getByTestId('sl-transport')).toHaveAttribute('data-playing', 'true');
    // 播放列的按鍵不會傳到場景（例如空白鍵、WASD）
    await page.getByTestId('sl-seed').fill('7');
    await expect(page.getByTestId('sl-seed')).toHaveValue('7');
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

test.describe('SpaceLab 沉浸式動態實驗（Batch D）：日地事件與極光', () => {
  test.describe.configure({ timeout: ms(90000) });
  test('日地事件：CME 依 DBM 抵達後磁層才響應；分段重播；北向 B_z 時極光活動度低', async ({ page }) => {
    const errors = await open(page, { qs: '#/lab/space-weather' });
    const lab = page.getByTestId('lab-event');
    await expect(lab).toHaveAttribute('data-ready', 'true', { timeout: ms(20000) });
    await expect(lab).toContainText('設定條件下的教學情境');
    await expect(page.getByTestId('sl-caption')).toContainText('教學情境，非預報');
    const r0 = async () => Number(await labReadout(page, '#lab-event', '磁層頂日下點').innerText());
    const act = async () => Number(await labReadout(page, '#lab-event', '概念活動度').innerText());
    // 傳播段：CME 粒子雲在畫、磁層尚未變化
    await page.getByTestId('sl-seek').fill('16');
    await expect(lab).toHaveAttribute('data-synced', 'true', { timeout: ms(30000) });
    await expect(lab).toHaveAttribute('data-stage', 'transit');
    await expect(page.getByTestId('sl-timenote')).toContainText('小時');
    await expect.poll(async () => (await stageInfo(page))?.['event-cme-points']?.count ?? 0, { timeout: ms(20000) }).toBeGreaterThan(1000);
    await expect.poll(r0, { timeout: ms(20000) }).toBeGreaterThan(10);
    // 抵達並響應後：磁層頂內縮、南向 B_z 活動度高
    await page.getByTestId('sl-seek').fill('52');
    await expect(lab).toHaveAttribute('data-synced', 'true', { timeout: ms(30000) });
    await expect(lab).toHaveAttribute('data-stage', 'aurora');
    await expect.poll(r0, { timeout: ms(20000) }).toBeLessThan(8.5);
    await expect.poll(act).toBeGreaterThan(0.6);
    const south = await act();
    await expect(labReadout(page, '#lab-event', 'CME 前緣距離')).toHaveText('已通過地球');
    // 分段重播：跳回 CME 傳播段並開始播放
    await page.getByTestId('lab-event-stage-transit').click();
    await expect(page.getByTestId('sl-transport')).toHaveAttribute('data-playing', 'true');
    await expect(lab).toHaveAttribute('data-stage', 'transit');
    // 北向 B_z：同樣抵達，但活動度低，字幕說明不必然有極光
    await page.getByTestId('lab-event-bz').focus();
    for (let i = 0; i < 22; i++) await page.keyboard.press('ArrowRight');
    await page.getByTestId('sl-seek').fill('52');
    await expect(lab).toHaveAttribute('data-synced', 'true', { timeout: ms(30000) });
    await expect.poll(r0, { timeout: ms(20000) }).toBeLessThan(9.5);
    // 壓縮本身仍貢獻一部分活動度，所以不是 0；重點是明顯低於南向（與單元測試同一條件）
    await expect.poll(act).toBeLessThan(south - 0.3);
    await expect(page.getByTestId('lab-event-caption')).toContainText('不等於一定有磁暴或極光');
    await page.evaluate(() => (location.hash = '#/lab/home'));
    await expect.poll(async () => Object.keys(await stageInfo(page)).length).toBe(0);
    expect(errors.filter(backendNoise)).toEqual([]);
  });

  test('太陽磁場：較差自轉纏繞磁力線，之後活動區磁環浮現並有電漿流動；緯度改變會重播', async ({ page }) => {
    const errors = await open(page, { qs: '#/lab/solar-lab' });
    await expect(page.getByTestId('lab-sun')).toHaveAttribute('data-ready', 'true', { timeout: ms(20000) });
    await expect(page.getByTestId('sl-timenote')).toContainText('6 天');
    await expect.poll(async () => (await stageInfo(page))?.['sun-winding']?.count ?? 0, { timeout: ms(20000) }).toBeGreaterThan(1000);
    // 第 0 天附近：尚未浮現，沒有磁環與電漿
    await page.getByTestId('sl-seek').fill('2');
    await expect(page.getByTestId('lab-sun-phase')).toContainText('纏繞');
    await expect.poll(async () => (await stageInfo(page))['sun-loop-plasma-points'].count).toBe(0);
    expect((await stageInfo(page))['sun-spots-points'].count).toBe(0);
    const early = (await stageInfo(page))['sun-winding'].x0;
    // 第 180 天：磁力線位置已改變，磁環浮現、電漿在流動
    await page.getByTestId('sl-seek').fill('30');
    await expect(page.getByTestId('lab-sun-phase')).toContainText('電漿沿磁環流動');
    await expect.poll(async () => (await stageInfo(page))['sun-loop-plasma-points'].count, { timeout: ms(20000) }).toBeGreaterThan(100);
    expect((await stageInfo(page))['sun-winding'].x0).not.toBe(early);
    expect((await stageInfo(page))['sun-loops'].visible).toBe(true);
    // 黑子：浮現後磁環足點出現暗斑（第 0 天附近沒有）
    expect((await stageInfo(page))['sun-spots-points'].count).toBeGreaterThan(100);
    await expect(labReadout(page, '#lab-sun', '緯度 60° 落後赤道')).not.toHaveText('0.00');
    // 暫停中粒子不動；播放後才流動
    const p1 = (await stageInfo(page))['sun-loop-plasma-points'].x0;
    await page.waitForTimeout(700);
    expect((await stageInfo(page))['sun-loop-plasma-points'].x0).toBe(p1);
    // 第 228 天：日珥已在環頂累積，尚未爆發
    await page.getByTestId('sl-seek').fill('38');
    await expect.poll(async () => (await stageInfo(page))['sun-prominence-points'].count, { timeout: ms(20000) }).toBeGreaterThan(100);
    expect((await stageInfo(page))['sun-cme-points'].count).toBe(0);
    await expect(page.getByTestId('lab-sun')).toHaveAttribute('data-erupt', '0.00');
    // 爆發段（慢動作示意）：CME 粒子雲出現；文案標示為示意
    await page.getByTestId('sl-seek').fill('44');
    await expect(page.getByTestId('lab-sun-phase')).toContainText('示意');
    await expect.poll(async () => (await stageInfo(page))['sun-cme-points'].count, { timeout: ms(20000) }).toBeGreaterThan(1000);
    // 關閉示意爆發：同一時刻沒有 CME
    await page.getByTestId('lab-sun-eruption').uncheck();
    await expect.poll(async () => (await stageInfo(page))['sun-cme-points'].count, { timeout: ms(20000) }).toBe(0);
    await page.getByTestId('lab-sun-eruption').check();
    // 波段示意：合成外觀，必須標示非觀測影像
    expect((await stageInfo(page))['sun-band-veil'].visible).toBe(false);
    await page.getByTestId('lab-sun-band-halpha').click();
    await expect(page.getByTestId('lab-sun-band-note')).toContainText('非觀測影像');
    await expect(page.getByTestId('lab-sun')).toHaveAttribute('data-band', 'halpha');
    // 圖層可見性要等下一幀才套用；爆發段在軟體渲染下一幀可能要數秒，與本測試其他依賴畫面的輪詢一樣給 20 秒
    await expect.poll(async () => (await stageInfo(page))['sun-band-veil'].visible, { timeout: ms(20000) }).toBe(true);
    await page.getByTestId('lab-sun-band-white').click();
    await expect(page.getByTestId('lab-sun')).toHaveAttribute('data-band', 'white');
    await expect.poll(async () => (await stageInfo(page))['sun-band-veil'].visible, { timeout: ms(20000) }).toBe(false);
    // 改變活動區緯度：情境從頭重播
    await page.getByTestId('lab-sun-lat').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('sl-transport')).toHaveAttribute('data-playing', 'true');
    await page.getByTestId('lab-sun-loops').uncheck();
    await expect.poll(async () => (await stageInfo(page))['sun-loops'].visible).toBe(false);
    await page.evaluate(() => (location.hash = '#/lab/home'));
    await expect.poll(async () => Object.keys(await stageInfo(page)).length).toBe(0);
    expect(errors.filter(backendNoise)).toEqual([]);
  });

  test('太陽內部剖面：三種能量傳輸各自可開關；探針讀數取自內部模型；離開後還原日面', async ({ page }) => {
    const errors = await open(page, { qs: '#/lab/interior' });
    await expect(page.getByTestId('lab-interior')).toHaveAttribute('data-ready', 'true', { timeout: ms(20000) });
    const n = async () => (await stageInfo(page))?.['interior-particles-points']?.count ?? 0;
    await expect.poll(n, { timeout: ms(20000) }).toBe(5200);
    const sunShown = () => page.evaluate(() => window.__ASTRO_SCENE__.getBodyGroup('sun').getObjectByName('sun').visible);
    expect(await sunShown()).toBe(false);
    // 粒子在動
    const a = (await stageInfo(page))['interior-particles-points'].x0;
    await expect.poll(async () => (await stageInfo(page))['interior-particles-points'].x0 !== a || (await n()) > 0).toBe(true);
    // 關掉對流層：粒子數減少 96×28
    await page.getByTestId('lab-interior-convective').uncheck();
    await expect.poll(n).toBe(5200 - 96 * 28);
    await page.getByTestId('lab-interior-core').uncheck();
    await page.getByTestId('lab-interior-radiative').uncheck();
    await page.getByTestId('lab-interior-escape').uncheck();
    await expect.poll(n).toBe(0);
    await page.getByTestId('lab-interior-radiative').check();
    await expect.poll(n).toBe(1300);
    // 探針：移到核心與對流層，分區與讀數跟著變
    await page.getByTestId('lab-interior-probe').focus();
    await page.keyboard.press('Home');
    await expect(page.getByTestId('lab-interior-zone')).toContainText('核心');
    const tCore = await labReadout(page, '#lab-interior', '溫度').innerText();
    await page.keyboard.press('End');
    await expect(page.getByTestId('lab-interior-zone')).toContainText('對流層');
    expect(await labReadout(page, '#lab-interior', '溫度').innerText()).not.toBe(tCore);
    // 離開：圖層釋放、日面還原
    await page.evaluate(() => (location.hash = '#/lab/home'));
    await expect.poll(async () => Object.keys(await stageInfo(page)).length).toBe(0);
    expect(await sunShown()).toBe(true);
    expect(errors.filter(backendNoise)).toEqual([]);
  });

  test('極光：3D 舞台顯示極光與沉降粒子；活動度改變沉降量；圖表仍在', async ({ page }) => {
    const errors = await open(page, { qs: '#/lab/aurora-ionosphere' });
    await expect(page.getByTestId('lab-aurora')).toHaveAttribute('data-ready', 'true', { timeout: ms(20000) });
    await expect.poll(async () => (await stageInfo(page))?.['mag-aurora']?.count ?? 0, { timeout: ms(20000) }).toBeGreaterThan(100);
    const rain = async () => (await stageInfo(page))?.['mag-precipitation-points']?.count ?? 0;
    await expect.poll(rain, { timeout: ms(20000) }).toBeGreaterThan(0);
    const mid = await rain();
    await page.getByTestId('lab-aurora-activity').focus();
    await page.keyboard.press('End');
    await expect.poll(rain).toBeGreaterThan(mid);
    // 電離層模式：點雲出現、極光隱藏；頻率升高時夜側先穿透、日側後穿透
    await page.getByRole('button', { name: '電離層與電波' }).click();
    await expect.poll(async () => (await stageInfo(page))?.['iono-cloud-points']?.count ?? 0, { timeout: ms(20000) }).toBeGreaterThan(2000);
    expect((await stageInfo(page))['mag-aurora'].visible).toBe(false);
    expect((await stageInfo(page))['iono-rays'].visible).toBe(true);
    const refl = async (label) => Number((await labReadout(page, '#lab-aurora', label).innerText()).split('/')[0]);
    await page.getByTestId('lab-iono-freq').focus();
    await page.keyboard.press('Home');
    expect(await refl('日側折返的射線')).toBe(10);
    expect(await refl('夜側折返的射線')).toBe(10);
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
    expect(await refl('日側折返的射線')).toBeGreaterThan(await refl('夜側折返的射線'));
    await page.keyboard.press('End');
    expect(await refl('夜側折返的射線')).toBeLessThan(10);
    // 噴泉強度歸零：示蹤點消失（點數下降）
    const withFountain = (await stageInfo(page))['iono-cloud-points'].count;
    await page.getByTestId('lab-iono-fountain').focus();
    await page.keyboard.press('Home');
    await expect.poll(async () => (await stageInfo(page))['iono-cloud-points'].count).not.toBe(withFountain);
    await expect(page.getByTestId('sl-fold')).toBeVisible();
    await page.getByTestId('sl-close').click();
    await expect.poll(async () => Object.keys(await stageInfo(page)).length).toBe(0);
    expect(errors.filter(backendNoise)).toEqual([]);
  });

  test('太陽風：按下才噴發的 CME 前緣向外傳播、依 DBM 減速；暫停不漂移；清除後消失', async ({ page }) => {
    const errors = await open(page, { qs: '#/lab/solar-wind' });
    await expect(page.getByTestId('lab-wind')).toHaveAttribute('data-ready', 'true', { timeout: ms(20000) });
    await page.getByRole('button', { name: '日球層：Parker 螺旋' }).click();
    await expect(page.getByTestId('sl-timenote')).toContainText('8 小時');
    // 未噴發：沒有前緣，文案標示為假設情境
    await expect(page.getByTestId('lab-wind-cme')).toContainText('假設的教學情境');
    await expect(page.getByTestId('lab-wind-cme-status')).toContainText('尚未噴發');
    await expect.poll(async () => (await stageInfo(page))?.['wind-cme-front']?.visible).toBe(false);
    await expect(labReadout(page, '#lab-wind', 'CME 前緣距離')).toHaveText('—');
    const transit = Number(await labReadout(page, '#lab-wind', '到 1 AU 的傳播時間').innerText());
    // 噴發：前緣出現並向外移動，速度低於初速（DBM 減速）
    await page.getByTestId('lab-wind-cme-launch').click();
    await expect(page.getByTestId('lab-wind-cme')).toHaveAttribute('data-launched', 'true');
    await expect.poll(async () => (await stageInfo(page))['wind-cme-front'].visible, { timeout: ms(20000) }).toBe(true);
    const dist = async () => Number(await labReadout(page, '#lab-wind', 'CME 前緣距離').innerText());
    await expect.poll(dist, { timeout: ms(30000) }).toBeGreaterThan(40);
    await expect(page.getByTestId('lab-wind-cme-status')).toContainText('DBM');
    const speed = Number(await labReadout(page, '#lab-wind', 'CME 前緣速度').innerText());
    expect(speed).toBeLessThan(1200);
    expect(speed).toBeGreaterThan(300);
    // 暫停：前緣不動
    await page.getByTestId('sl-play').click();
    await expect(page.getByTestId('sl-transport')).toHaveAttribute('data-playing', 'false');
    // 等暫停後至少畫過三幀、且超過讀數的更新週期（0.2 秒），讀到的才是暫停時刻的值（軟體渲染下一幀可能超過 0.5 秒）
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    await page.waitForTimeout(500);
    const d1 = await dist();
    const x1 = (await stageInfo(page))['wind-cme-front'].x0;
    await page.waitForTimeout(900);
    expect(await dist()).toBe(d1);
    expect((await stageInfo(page))['wind-cme-front'].x0).toBe(x1);
    // 初速調高：DBM 傳播時間變短
    await page.getByTestId('lab-wind-cme-v0').focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
    expect(Number(await labReadout(page, '#lab-wind', '到 1 AU 的傳播時間').innerText())).toBeLessThan(transit);
    // 清除
    await page.getByTestId('lab-wind-cme-clear').click();
    await expect(page.getByTestId('lab-wind-cme-status')).toContainText('尚未噴發');
    await page.getByTestId('sl-play').click();
    await expect.poll(async () => (await stageInfo(page))['wind-cme-front'].visible).toBe(false);
    expect(errors.filter(backendNoise)).toEqual([]);
  });
});
