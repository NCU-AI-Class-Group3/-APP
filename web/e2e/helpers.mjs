export const body = (page, id) => page.locator(`.ui-list li[data-id=${id}]`);
export const selectedId = (page) => page.evaluate(() => document.querySelector('.ui-list li[aria-selected="true"]')?.dataset.id ?? null);
export const lastTool = (page) => page.locator('.ui-chat .ui-tool').last();
export const toolCount = (page) => page.locator('.ui-chat .ui-tool').count();

/** 模擬後端：health 回報線上；chat 由 handler(message) 回傳 ChatResponse 物件，或回傳 null＝服務錯誤。 */
export async function open(page, { chat, qs = '' } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
  await page.route('**/api/health', (r) =>
    r.fulfill({ json: { status: 'ok', service: 'mock-backend', version: '0.0.0', timeUtc: '2000-01-01T00:00:00Z' } }),
  );
  await page.route('**/api/ai/chat', async (r) => {
    const message = r.request().postDataJSON().message;
    const out = chat ? chat(message) : { reply: `（模擬後端）收到：${message}`, commands: [], sources: [], engine: 'mock-e2e' };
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
