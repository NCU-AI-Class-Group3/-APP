import { test, expect } from '@playwright/test';

// 真實前後端 Smoke Test（負責人：A）。
// - 不使用 page.route：所有 /api 請求經 Vite proxy 打到真實 FastAPI（埠 8010）。
// - 後端 AI 為規則式 Mock（engine = 'mock-rules'）：通過只代表 HTTP 連線、格式與 Command 驗證正確，
//   不代表真實 LLM 推論已驗證。
// - 選擇器沿用 D 的 UI（web/src/ui），不修改 D 的檔案。

test.describe('真實前後端 HTTP Smoke', () => {
  test('S1 前端經 Vite proxy 連到真實後端：health、bodies、ephemeris', async ({ request }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    expect((await health.json()).service).toBe('astro-map-api');

    const bodies = await (await request.get('/api/bodies')).json();
    expect(bodies.bodies.map((b) => b.id)).toEqual(['sun', 'earth', 'moon', 'mars']);

    const eph = await request.get('/api/ephemeris?body=earth&jdTdb=2451545');
    expect(eph.status()).toBe(200);
    const s = await eph.json();
    expect([s.frame, s.centerId]).toEqual(['ICRF', 'sun']);
  });

  test('S2 錯誤處理：未知天體 404、空訊息 422', async ({ request }) => {
    expect((await request.get('/api/ephemeris?body=pluto&jdTdb=2451545')).status()).toBe(404);
    expect((await request.post('/api/ai/chat', { data: { message: '' } })).status()).toBe(422);
  });

  test('S3 UI 天體清單與後端 /api/bodies 一致；搜尋、選取同步到資訊面板', async ({ page, request }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto('/');
    await page.locator('.ui-root').waitFor();

    const apiIds = (await (await request.get('/api/bodies')).json()).bodies.map((b) => b.id).sort();
    const uiIds = (await page.locator('.ui-list li[data-id]').evaluateAll((els) => els.map((e) => e.dataset.id))).sort();
    expect(uiIds).toEqual(apiIds);

    await page.fill('#ui-q', '火星');
    await page.press('#ui-q', 'Enter');
    await expect(page.locator('.ui-list li[data-id=mars]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-testid=info-body] h3')).toContainText('火星');
    expect(errors).toEqual([]);
  });

  test('S4 AI：真實後端回傳的 focus 指令經 parseCommand 驗證後執行', async ({ page }) => {
    await page.goto('/');
    await page.locator('.ui-root').waitFor();
    const reply = page.waitForResponse((r) => r.url().endsWith('/api/ai/chat') && r.request().method() === 'POST');
    await page.fill('#ui-chat-in', '帶我去月球');
    await page.press('#ui-chat-in', 'Enter');
    const body = await (await reply).json();
    expect(body.engine).toBe('mock-rules');
    expect(body.commands).toEqual([{ type: 'focus', bodyId: 'moon' }]);

    await expect(page.locator('.ui-chat .ui-msg[data-engine=mock-rules]')).toContainText('月球');
    await expect(page.locator('.ui-chat .ui-tool').last()).toHaveAttribute('data-status', 'succeeded');
    await expect(page.locator('.ui-list li[data-id=moon]')).toHaveAttribute('aria-selected', 'true');
  });

  test('S5 AI：科學問題回傳附來源的回答、不產生指令', async ({ page }) => {
    await page.goto('/');
    await page.locator('.ui-root').waitFor();
    const reply = page.waitForResponse((r) => r.url().endsWith('/api/ai/chat'));
    await page.fill('#ui-chat-in', '火星有多大？');
    await page.press('#ui-chat-in', 'Enter');
    const body = await (await reply).json();
    expect(body.commands).toEqual([]);
    expect(body.sources.length).toBeGreaterThan(0);
    const link = page.locator('.ui-chat .ui-msg[data-engine=mock-rules] a').first();
    await expect(link).toHaveAttribute('href', /^https:\/\//);
    await expect(page.locator('.ui-chat .ui-tool')).toHaveCount(0);
  });
});
