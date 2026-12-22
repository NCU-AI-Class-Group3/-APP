import { test, expect } from '@playwright/test';

// 真實前後端 Smoke Test（負責人：A）。
// - 不使用 page.route：所有 /api 請求經 Vite proxy 打到真實 FastAPI（埠 8010）。
// - 前端使用正式星曆（astronomy-engine）與正式 SceneController（B）；飛行結果來自場景的真實事件。
// - 後端 AI 為規則式 Mock（engine = 'mock-rules'）：通過只代表 HTTP 連線、格式與 Command 流程正確，
//   不代表真實 LLM 推論已驗證。正式目錄由 shared/catalog/bodyCatalog.json 提供。
// - Phase 1 場景能力以 dev server 的 window.__ASTRO_TEST__（A 的測試介面）驗證，D 的正式 UI 完成前也能測。

const PLANETS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
const CATALOG_BODIES = ['sun', ...PLANETS, 'moon'];
const PHASE0_MOCK_BODIES = ['sun', 'earth', 'moon', 'mars'];

async function openApp(page) {
  const errors = [];
  let aiStatusMissing = false;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource:')) errors.push(m.text());
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.pathname === '/api/ai/status' && response.status() === 404) {
      aiStatusMissing = true;
      return;
    }
    if (!response.ok()) errors.push(`HTTP ${response.status()} ${url.pathname}`);
  });
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText ?? 'Request failed';
    if (failure !== 'net::ERR_ABORTED') errors.push(`${failure} ${request.url()}`);
  });
  await page.goto('/');
  await page.locator('.ui-root').waitFor();
  await page.waitForFunction(() => window.__ASTRO_TEST__?.isSceneLive() === true, null, { timeout: 30_000 });
  return { errors, aiStatusMissing };
}

test.describe('真實前後端 HTTP Smoke', () => {
  test('S1 前端經 Vite proxy 連到真實後端：health、bodies、ephemeris', async ({ request }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    expect((await health.json()).service).toBe('astro-map-api');
    const bodies = await (await request.get('/api/bodies')).json();
    expect(['mock-static-j2000', 'shared-catalog']).toContain(bodies.source);
    const expectedBodies = bodies.source === 'shared-catalog' ? CATALOG_BODIES : PHASE0_MOCK_BODIES;
    expect(bodies.bodies.map((b) => b.id)).toEqual(expectedBodies);
    const s = await (await request.get('/api/ephemeris?body=earth&jdTdb=2451545')).json();
    expect([s.frame, s.centerId]).toEqual(['ICRF', 'sun']);
  });

  test('S2 錯誤處理：未知天體 404、空訊息 422', async ({ request }) => {
    expect((await request.get('/api/ephemeris?body=pluto&jdTdb=2451545')).status()).toBe(404);
    expect((await request.post('/api/ai/chat', { data: { message: '' } })).status()).toBe(422);
  });

  test('S3 正式星曆：UI 列出太陽、八大行星與月球（含正式目錄的全部天體）；搜尋選取同步', async ({ page, request }) => {
    const { errors, aiStatusMissing } = await openApp(page);
    await page.getByRole('button', { name: '參考資料來源', exact: true }).click();
    const reference = page.getByTestId('reference-dialog');
    await expect(reference).toBeVisible();
    if (aiStatusMissing) await expect(page.getByTestId('reference-ai-unavailable')).toBeVisible();
    await expect(reference).toContainText('Astronomy Engine 星曆');
    await expect(page.getByTestId('provider-id')).toHaveText('astronomy-engine');
    await expect(page.getByTestId('validated-range')).not.toBeEmpty();
    const sourceDoc = await request.get('/DATA_SOURCES.md');
    expect(sourceDoc.status()).toBe(200);
    const sourceDocText = await sourceDoc.text();
    expect(sourceDocText).toContain('資料來源');
    expect(sourceDocText).toContain('並非 NASA 即時觀測資料');
    await expect(reference.getByRole('link', { name: '專案資料來源、驗證與授權確認紀錄' })).toHaveAttribute('href', '/DATA_SOURCES.md');
    await page.getByRole('button', { name: '關閉參考資料來源' }).click();
    const uiIds = await page.locator('.ui-list li[data-id]').evaluateAll((els) => els.map((e) => e.dataset.id));
    // 基本天體一定在；擴充目錄（矮行星、衛星、小行星、彗星）延遲載入後會加入同一份清單
    for (const id of ['sun', ...PLANETS, 'moon']) expect(uiIds, id).toContain(id);
    expect(new Set(uiIds).size).toBe(uiIds.length);
    const apiBodies = (await (await request.get('/api/bodies')).json()).bodies;
    const apiIds = apiBodies.map((b) => b.id);
    for (const id of apiIds) expect(uiIds).toContain(id);
    await page.fill('#ui-q', '土星');
    await page.press('#ui-q', 'Enter');
    await expect(page.locator('.ui-list li[data-id=saturn]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-testid=info-body]')).toContainText('土星');
    await expect(page.locator('[data-field=radius]')).toContainText('58,232 km');
    expect(errors).toEqual([]);
  });

  test('S4 AI 指令與 UI 共用執行流程：真實後端 focus → 場景真實飛行 → 抵達後才顯示完成', async ({ page }) => {
    await openApp(page);
    // 每一幀檢查：UI 只要顯示 succeeded，事件中就必須已有 moon 的 arrived；記錄實際飛行時間（不用固定 sleep）。
    await page.evaluate(() => {
      const w = window;
      w.__s4 = { violation: null, t0: performance.now(), startedAt: null, arrivedAt: null, succeededAt: null };
      const tick = () => {
        const flights = w.__ASTRO_TEST__.events().filter((e) => e.type === 'flight' && e.bodyId === 'moon');
        const now = performance.now() - w.__s4.t0;
        if (w.__s4.startedAt === null && flights.some((f) => f.phase === 'started')) w.__s4.startedAt = now;
        if (w.__s4.arrivedAt === null && flights.some((f) => f.phase === 'arrived')) w.__s4.arrivedAt = now;
        const ok = document.querySelector('.ui-chat .ui-tool[data-status=succeeded]');
        if (ok && w.__s4.succeededAt === null) w.__s4.succeededAt = now;
        if (ok && w.__s4.arrivedAt === null) w.__s4.violation = 'succeeded shown before arrived';
        if (w.__s4.succeededAt === null) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const reply = page.waitForResponse((r) => r.url().endsWith('/api/ai/chat') && r.request().method() === 'POST');
    await page.fill('#ui-chat-in', '帶我去月球');
    await page.press('#ui-chat-in', 'Enter');
    const body = await (await reply).json();
    expect([body.engine, body.kind]).toEqual(['mock-rules', 'action']);
    expect(body.commands).toEqual([{ type: 'focus', bodyId: 'moon' }]);
    const tool = page.locator('.ui-chat .ui-tool').last();
    await expect(tool).toHaveAttribute('data-status', 'succeeded', { timeout: 20_000 });
    await expect(tool).toContainText('已抵達');
    const s4 = await page.evaluate(() => window.__s4);
    expect(s4.violation).toBeNull();
    expect(s4.arrivedAt).not.toBeNull();
    expect(s4.succeededAt).toBeGreaterThanOrEqual(s4.arrivedAt);
    // 5 秒逾時只針對「started」（場景收到 focus 後立即送出），不是整段飛行
    expect(s4.startedAt).toBeLessThan(5_000);
    test.info().annotations.push({ type: 'flight-ms', description: `started ${Math.round(s4.startedAt)} ms, arrived ${Math.round(s4.arrivedAt)} ms` });
    const flights = await page.evaluate(() => window.__ASTRO_TEST__.events().filter((e) => e.type === 'flight' && e.bodyId === 'moon'));
    expect(flights.map((f) => f.phase)).toEqual(['started', 'arrived']);
    expect(flights[0].requestId).toBeTruthy();
    expect(flights[1].requestId).toBe(flights[0].requestId);
  });

  test('S5 AI：科學問題回傳附來源的回答、不產生指令', async ({ page }) => {
    await openApp(page);
    const reply = page.waitForResponse((r) => r.url().endsWith('/api/ai/chat'));
    await page.fill('#ui-chat-in', '火星有多大？');
    await page.press('#ui-chat-in', 'Enter');
    const body = await (await reply).json();
    expect([body.kind, body.commands]).toEqual(['science', []]);
    expect(body.sources.length).toBeGreaterThan(0);
    const sourceIndex = body.sources.findIndex((item) => /^https:\/\//.test(item.url));
    expect(sourceIndex).toBeGreaterThanOrEqual(0);
    const source = body.sources[sourceIndex];
    await page.getByRole('button', { name: `查看來源 ${sourceIndex + 1}：${source.title}`, exact: true }).click();
    const detail = page.getByTestId('reference-focused-source');
    await expect(detail).toContainText(source.title);
    await expect(detail.getByRole('link', { name: source.url })).toHaveAttribute('href', source.url);
    if (source.id) await expect(detail).toContainText(source.id);
    if (source.evidence) {
      const evidenceLabels = { measured: '實測', catalog: '目錄資料', derived: '推導', definition: '定義', explanation: '科普說明' };
      await expect(detail).toContainText(evidenceLabels[source.evidence]);
    }
    await expect(page.locator('.ui-chat .ui-tool')).toHaveCount(0);
  });
});

test.describe('Phase 1 場景能力（A 的測試介面，正式 SceneController）', () => {
  test('S6 FlyTo：started → arrived，requestId 一致', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => window.__ASTRO_TEST__.fly('jupiter'));
    expect(r).toMatchObject({ status: 'arrived', bodyId: 'jupiter' });
    const st = await page.evaluate(() => window.__ASTRO_TEST__.state());
    expect([st.focusId, st.selectedId, st.focusRequestId]).toEqual(['jupiter', 'jupiter', r.requestId]);
  });

  test('S7 飛行取消（被新目的地取代）與失敗（未知天體被拒）', async ({ page }) => {
    await openApp(page);
    const [first, second] = await page.evaluate(async () => {
      const t = window.__ASTRO_TEST__;
      const a = t.fly('neptune');
      await new Promise((res) => setTimeout(res, 50));
      const b = t.fly('mercury');
      return Promise.all([a, b]);
    });
    expect(first).toMatchObject({ status: 'cancelled', reason: 'superseded' });
    expect(second).toMatchObject({ status: 'arrived', bodyId: 'mercury' });
    // Batch E–L：冥王星已加入擴充目錄，不再是「未知天體」；改用目錄中不存在的 id（斷言不變）
    const bad = await page.evaluate(() => window.__ASTRO_TEST__.run({ type: 'focus', bodyId: 'vulcan-not-a-body' }));
    expect(bad).toMatchObject({ status: 'rejected', reason: 'unknown-body' });
  });

  test('S8 時間倍率與星曆有效範圍：超出 1850–2150 被截斷並暫停，不外推', async ({ page }) => {
    const { errors } = await openApp(page);
    await page.evaluate(() => window.__ASTRO_TEST__.run({ type: 'setTime', jdTdb: 2_600_000 }));
    let st = await page.evaluate(() => window.__ASTRO_TEST__.state());
    expect([st.simTimeJdTdb, st.timeLimit]).toEqual([2_506_331.5, 'end']);
    await page.evaluate(async () => {
      const t = window.__ASTRO_TEST__;
      await t.run({ type: 'setTime', jdTdb: 2_506_331.5 - 2 });
      await t.run({ type: 'setTimeRate', daysPerSecond: 30 });
      await t.run({ type: 'setPaused', paused: false });
    });
    await page.waitForFunction(() => window.__ASTRO_TEST__.state().timeLimit === 'end', null, { timeout: 10_000 });
    st = await page.evaluate(() => window.__ASTRO_TEST__.state());
    expect([st.paused, st.simTimeJdTdb]).toEqual([true, 2_506_331.5]);
    expect(errors).toEqual([]);
  });

  test('S9 尺度切換與相機指令：camera 事件、切換自由飛行', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => window.__ASTRO_TEST__.run({ type: 'setScale', mode: 'real' }));
    await page.evaluate(() => window.__ASTRO_TEST__.sceneCommand({ type: 'setCameraMode', mode: 'free' }));
    await page.waitForFunction(() => window.__ASTRO_TEST__.events().some((e) => e.type === 'camera' && e.mode === 'free'), null, { timeout: 5_000 });
    const cam = await page.evaluate(() => window.__ASTRO_TEST__.events().filter((e) => e.type === 'camera').at(-1));
    expect(cam.altitudeKm).toBeGreaterThanOrEqual(0);
    expect((await page.evaluate(() => window.__ASTRO_TEST__.state())).scaleMode).toBe('real');
    await expect.poll(() => page.evaluate(() => window.__ASTRO_DEBUG__?.frames ?? 0)).toBeGreaterThan(10);
  });
});
