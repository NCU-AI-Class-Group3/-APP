export const body = (page, id) => page.locator(`.ui-list li[data-id=${id}]`);
export const selectedId = (page) => page.evaluate(() => document.querySelector('.ui-list li[aria-selected="true"]')?.dataset.id ?? null);
export const lastTool = (page) => page.locator('.ui-chat .ui-tool').last();
export const toolCount = (page) => page.locator('.ui-chat .ui-tool').count();

/** 模擬後端：status 與 chat 都可注入；chat handler 可讀取完整請求。 */
export async function open(page, { chat, aiStatus, qs = '' } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
  await page.route('**/api/health', (r) =>
    r.fulfill({ json: { status: 'ok', service: 'mock-backend', version: '0.0.0', timeUtc: '2000-01-01T00:00:00Z' } }),
  );
  await page.route('**/api/ai/status', async (r) => {
    const value = typeof aiStatus === 'function' ? await aiStatus(r) : aiStatus;
    if (value === null) return r.fulfill({ status: 503, body: 'status unavailable' });
    return r.fulfill({
      json: value ?? {
        cloudEnabled: false,
        providers: [{ provider: 'rules', model: 'mock-e2e', configured: true, enabled: true, health: 'unknown' }],
        knowledgeBase: 'mock-e2e@1',
        retriever: 'mock-keyword',
      },
    });
  });
  await page.route('**/api/ai/chat', async (r) => {
    const request = r.request().postDataJSON();
    const out = chat ? await chat(request.message, request, r.request()) : { reply: `（模擬後端）收到：${request.message}`, commands: [], sources: [], engine: 'mock-e2e' };
    if (out === null) return r.fulfill({ status: 503, body: 'down' });
    return r.fulfill({ json: out });
  });
  await page.goto('/' + qs);
  await page.locator('.ui-root').waitFor();
  return errors;
}

export async function ask(page, text) {
  await page.fill('#ui-chat-in', text);
  await page.press('#ui-chat-in', 'Enter');
}

/** 手機／平板（<1024）側欄為抽屜；先開啟再操作。 */
export async function openDrawer(page, name) {
  if ((page.viewportSize()?.width ?? 1440) < 1024) {
    const btn = page.getByRole('button', { name, exact: true });
    if ((await btn.getAttribute('aria-pressed')) !== 'true') await btn.click();
  }
}

/** 場景是否已接上真實 SceneController（A 的 App 接線 + B 的 controller）。 */
export const isLive = async (page, waitMs = 2000) => {
  // controller 在場景掛載後才 attach；短暫等待，未接線時逾時後回傳 false。
  await page.waitForFunction(() => document.querySelector('[data-testid=camera-bar]')?.getAttribute('data-live') === 'true', null, { timeout: waitMs }).catch(() => {});
  return (await page.getByTestId('camera-bar').getAttribute('data-live')) === 'true';
};
/** 無法在場景抵達前就確定 arrived；未接線 = mock，已接線 = succeeded（飛行抵達）。 */
export const focusStatus = async (page) => ((await isLive(page)) ? 'succeeded' : 'mock');
/** 星曆提供者是否為正式 Astronomy Engine（C 的 PR #12）。 */
export const isRealProvider = async (page) => ((await page.getByTestId('provider-badge').innerText()).includes('Astronomy Engine'));

/**
 * 等場景再畫出 n 幀。用在「做了一個要靠下一幀才生效的操作」之後：固定等幾百毫秒在軟體渲染下不保證有新幀
 * （E-07：CI 上按住按鍵 500 ms 期間一幀都沒有，讀到的滾轉角是 0）。
 */
export async function waitFrames(page, n = 2, timeoutMs = 20000) {
  const scale = Number(process.env.E2E_TIME_SCALE ?? 1) || 1;
  const target = (await page.evaluate(() => window.__ASTRO_DEBUG__?.frames ?? 0)) + n;
  await page.waitForFunction((t) => (window.__ASTRO_DEBUG__?.frames ?? 0) >= t, target, { timeout: timeoutMs * scale });
}
