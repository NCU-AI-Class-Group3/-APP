import { test, expect } from './test.mjs';
import AxeBuilder from '@axe-core/playwright';
import { body, open, selectedId, lastTool, toolCount, ask, openDrawer, isLive, focusStatus } from './helpers.mjs';
import { ms } from './timeScale.mjs';

const focusMars = () => ({ reply: '正在前往火星。', commands: [{ type: 'focus', bodyId: 'mars' }], sources: [], engine: 'mock-e2e' });

test.describe('Phase 2A AI 對話（Mock API）', () => {
  test('後端停用雲端時，前端不能允許或啟用雲端服務', async ({ page }) => {
    let requestBody;
    await open(page, {
      chat: (_message, request) => {
        requestBody = request;
        return { reply: 'Mock 規則式回覆', commands: [], sources: [], engine: 'mock-e2e' };
      },
    });
    await expect(page.getByTestId('ai-status')).toContainText('雲端 AI 由後端關閉');
    await page.getByRole('button', { name: '參考資料來源', exact: true }).click();
    const cloud = page.getByTestId('ai-allow-cloud');
    await expect(cloud).toBeDisabled();
    await expect(cloud).not.toBeChecked();
    await expect(page.getByTestId('reference-ai-unavailable')).toHaveCount(0);
    await page.getByRole('button', { name: '關閉參考資料來源' }).click();
    await ask(page, '火星有多大？');
    await expect(page.getByTestId('ai-engine')).toContainText('Mock／規則式，非 LLM');
    expect(requestBody.allowCloud).toBe(false);
  });

  test('關閉參考資料來源後立刻輸入：遲到的 close 事件不得把焦點搶回按鈕（E-05）', async ({ page }) => {
    // 重現 E-05：dialog.close() 之後 close 事件是排入佇列的；原本在事件處理裡無條件把焦點移回「參考資料來源」按鈕，
    // 若使用者（或測試）在事件送達前已經把焦點放進對話輸入框，焦點會被搶走，接著按 Enter 就重新打開對話框、訊息沒有送出。
    await open(page, { chat: () => ({ reply: 'ok', commands: [], sources: [], engine: 'mock-e2e' }) });
    await page.getByRole('button', { name: '參考資料來源', exact: true }).click();
    await expect(page.getByTestId('reference-dialog')).toBeVisible();
    const focused = await page.evaluate(async () => {
      document.querySelector('[aria-label="關閉參考資料來源"]').click();
      document.querySelector('#ui-chat-in').focus(); // 與 close() 同一個 task：close 事件還沒送達
      await new Promise((r) => setTimeout(r, 200));
      return document.activeElement?.id ?? document.activeElement?.tagName;
    });
    expect(focused).toBe('ui-chat-in');
    await expect(page.getByTestId('reference-dialog')).toBeHidden();
    // 沒有其他焦點目標時仍要把焦點還給開啟它的按鈕（鍵盤使用者）
    await page.getByRole('button', { name: '參考資料來源', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('reference-dialog')).toBeHidden();
    await expect(page.getByRole('button', { name: '參考資料來源', exact: true })).toBeFocused();
  });

  test('混合操作回覆不會標示「有資料支持」', async ({ page }) => {
    await open(page, {
      chat: () => ({
        reply: '操作：將暫停時間。\n科學問題（未回答）：目前知識庫沒有足夠資料回答。',
        kind: 'action',
        answerStatus: 'answered',
        commands: [{ type: 'setPaused', paused: true }],
        sources: [],
        engine: 'mock-e2e',
      }),
    });
    await ask(page, '暫停，木星大紅斑多大？');
    const message = page.locator('.ui-msg[data-chat-kind="action"]').last();
    await expect(message.getByTestId('ai-kind')).toHaveText('場景操作');
    await expect(message).toContainText('科學問題（未回答）');
    await expect(message.locator('[data-answer-status]')).toHaveCount(0);
  });

  test('顯示服務狀態、雲端限制、引用中繼資料、多輪歷史、降級與資料不足', async ({ page }) => {
    const requests = [];
    await open(page, {
      aiStatus: {
        cloudEnabled: true,
        providers: [
          { provider: 'gemini', model: 'gemini-test', configured: true, enabled: true, health: 'unknown' },
          { provider: 'ollama', model: 'qwen3:4b', configured: true, enabled: true, health: 'unknown' },
          { provider: 'rules', model: 'mock-e2e', configured: true, enabled: true, health: 'unknown' },
        ],
        knowledgeBase: 'mock-knowledge@2',
        retriever: 'mock-hybrid-rrf',
      },
      chat: (message, request) => {
        requests.push(request);
        if (requests.length === 1) {
          return {
            reply: `Mock 回答：${message}`,
            kind: 'science',
            answerStatus: 'answered',
            commands: [],
            sources: [{
              title: '測試來源',
              url: '',
              id: 'test-source',
              kind: 'knowledge-base',
              evidence: 'derived',
              retrievedAt: '2026-12-06',
              license: 'own-wording',
              version: 3,
            }],
            engine: 'mock-e2e',
            model: { provider: 'ollama', model: 'qwen3:4b', fallback: true, fallbackReason: 'quota-exceeded' },
          };
        }
        return {
          reply: '目前知識庫沒有足夠資料回答。',
          kind: 'science',
          answerStatus: 'insufficient-evidence',
          commands: [{ type: 'focus', bodyId: 'mars' }],
          sources: [],
          engine: 'mock-e2e',
        };
      },
    });

    const status = page.getByTestId('ai-status');
    await expect(status).toContainText('服務狀態已取得');
    await page.getByRole('button', { name: '參考資料來源', exact: true }).click();
    await expect(page.getByTestId('reference-dialog')).toContainText('Gemini · gemini-test');
    await expect(page.getByTestId('reference-kb')).toHaveText('mock-knowledge@2');
    await expect(page.getByTestId('reference-retriever')).toHaveText('mock-hybrid-rrf');
    const cloud = page.getByTestId('ai-allow-cloud');
    await expect(cloud).not.toBeChecked();
    await cloud.check();
    await page.getByRole('button', { name: '關閉參考資料來源' }).click();
    // E-05：曾在 CI 上點擊完成但對話框仍開著，後面的輸入因此沒送出。在這裡就確認已關閉，失敗時錯誤才會指向真正的位置
    await expect(page.getByTestId('reference-dialog')).toBeHidden();

    await ask(page, '火星半徑是多少？');
    const source = page.getByTestId('ai-source');
    await expect(source.getByRole('button', { name: '查看來源 1：測試來源' })).toHaveText('[1]');
    await source.getByRole('button', { name: '查看來源 1：測試來源' }).click();
    const citation = page.getByTestId('reference-focused-source');
    await expect(citation).toContainText('測試來源');
    await expect(citation).toContainText('證據類型');
    await expect(citation).toContainText('推導');
    await expect(citation).toContainText('資料版本');
    await expect(citation).toContainText('3');
    await expect(citation).toContainText('own-wording');
    await expect(citation.locator('a')).toHaveCount(0);
    await page.getByRole('button', { name: '關閉參考資料來源' }).click();
    await expect(page.getByTestId('ai-fallback')).toContainText('額度用盡');

    await ask(page, '它的來源版本呢？');
    await expect(page.locator('[data-answer-status="insufficient-evidence"]')).toContainText('資料不足');
    await expect(page.locator('.ui-evidence-warning')).toContainText('目前資料不足以支持明確回答');
    await expect(page.locator('.ui-tool')).toHaveCount(0);
    expect(requests).toHaveLength(2);
    expect(requests[0].allowCloud).toBe(true);
    expect(requests[1].allowCloud).toBe(false);
    expect(requests[1].history).toEqual([
      { role: 'user', content: '火星半徑是多少？' },
      { role: 'assistant', content: 'Mock 回答：火星半徑是多少？' },
    ]);
  });

  test('雲端授權僅用於下一次請求，並在回覆後刷新狀態；狀態失敗時安全停用', async ({ page }) => {
    const requests = [];
    const externalRequests = [];
    let chatCount = 0;
    page.on('request', (request) => {
      if (!['127.0.0.1', 'localhost'].includes(new URL(request.url()).hostname)) externalRequests.push(request.url());
    });
    await open(page, {
      aiStatus: () => {
        if (chatCount === 0) {
          return {
            cloudEnabled: true,
            providers: [{ provider: 'gemini', model: 'gemini-before', configured: true, enabled: true, health: 'unknown' }],
            knowledgeBase: 'knowledge-before@1',
            retriever: 'keyword-before',
          };
        }
        if (chatCount === 1) {
          return {
            cloudEnabled: true,
            providers: [{ provider: 'ollama', model: 'ollama-after', configured: true, enabled: true, health: 'ok' }],
            knowledgeBase: 'knowledge-after@2',
            retriever: 'hybrid-after',
          };
        }
        return null;
      },
      chat: (_message, request) => {
        requests.push(request);
        chatCount = requests.length;
        return { reply: 'Mock 規則式回覆', commands: [], sources: [], engine: 'mock-e2e' };
      },
    });

    const status = page.getByTestId('ai-status');
    await page.getByRole('button', { name: '參考資料來源', exact: true }).click();
    const cloud = page.getByTestId('ai-allow-cloud');
    await expect(page.getByTestId('reference-dialog')).toContainText('Gemini · gemini-before');
    await cloud.check();
    await page.getByRole('button', { name: '關閉參考資料來源' }).click();
    await ask(page, '第一次請求');
    await expect(status).toContainText('服務狀態已取得');
    await page.getByRole('button', { name: '參考資料來源', exact: true }).click();
    await expect(page.getByTestId('reference-dialog')).toContainText('Ollama · ollama-after');
    await expect(page.getByTestId('reference-kb')).toHaveText('knowledge-after@2');
    await expect(page.getByTestId('reference-retriever')).toHaveText('hybrid-after');
    await expect(cloud).not.toBeChecked();
    await page.getByRole('button', { name: '關閉參考資料來源' }).click();

    await ask(page, '第二次請求');
    await expect(status).toContainText('已安全停用');
    await page.getByRole('button', { name: '參考資料來源', exact: true }).click();
    await expect(page.getByTestId('reference-ai-unavailable')).toBeVisible();
    await expect(cloud).toBeDisabled();
    await expect(cloud).not.toBeChecked();
    expect(requests.map((request) => request.allowCloud)).toEqual([true, false]);
    expect(externalRequests).toEqual([]);
  });

  test('引用來源詳情關閉後保留選取天體、模擬時間與 AI 對話', async ({ page }) => {
    await open(page, {
      chat: () => ({
        reply: '火星半徑約 3,389.5 km。',
        kind: 'science',
        answerStatus: 'answered',
        commands: [],
        sources: [{ title: 'NASA Mars Fact Sheet', url: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html', id: 'mars-facts', kind: 'knowledge-base', evidence: 'catalog', retrievedAt: '2026-12-06', license: 'us-gov-public-domain', version: 1 }],
        engine: 'mock-e2e',
      }),
    });
    await body(page, 'mars').click();
    await page.getByTestId('pause-button').click();
    await ask(page, '火星半徑是多少？');
    const before = await page.evaluate(() => {
      const state = window.__ASTRO_TEST__.state();
      return { selectedId: state.selectedId, simTimeJdTdb: state.simTimeJdTdb, focusId: state.focusId, camera: document.querySelector('.ui-camera').textContent.trim() };
    });
    await page.getByRole('button', { name: '查看來源 1：NASA Mars Fact Sheet' }).click();
    await expect(page.getByTestId('reference-focused-source')).toContainText('us-gov-public-domain');
    const during = await page.evaluate(() => {
      const state = window.__ASTRO_TEST__.state();
      return { selectedId: state.selectedId, simTimeJdTdb: state.simTimeJdTdb, focusId: state.focusId, camera: document.querySelector('.ui-camera').textContent.trim() };
    });
    expect(during).toEqual(before);
    await page.getByRole('button', { name: '關閉參考資料來源' }).click();
    const after = await page.evaluate(() => {
      const state = window.__ASTRO_TEST__.state();
      return { selectedId: state.selectedId, simTimeJdTdb: state.simTimeJdTdb, focusId: state.focusId, camera: document.querySelector('.ui-camera').textContent.trim() };
    });
    expect(after).toEqual(before);
    await expect(page.locator('.ui-chat')).toContainText('火星半徑約 3,389.5 km。');
  });

  test('iPad 橫向尺寸下 AI 輸入可直接操作，詳細來源可在獨立頁捲動', async ({ page }) => {
    await page.setViewportSize({ width: 1194, height: 834 });
    await open(page, {
      chat: () => ({ reply: '火星平均半徑約 3,389.5 km。', kind: 'science', answerStatus: 'answered', commands: [], sources: [{ title: 'NASA Mars Fact Sheet', url: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html', id: 'mars-facts', kind: 'knowledge-base', evidence: 'catalog', version: 1 }], engine: 'mock-e2e' }),
    });
    await body(page, 'mars').click();
    await ask(page, '火星半徑是多少？');
    await expect(page.locator('#ui-chat-in')).toBeVisible();
    const panel = await page.locator('.ui-right').evaluate((element) => ({ scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }));
    expect(panel.scrollHeight - panel.clientHeight).toBeLessThan(20);
    const composer = await page.locator('.ui-chat-form').boundingBox();
    const panelBox = await page.locator('.ui-right').boundingBox();
    expect(composer.y + composer.height).toBeLessThanOrEqual(panelBox.y + panelBox.height);
    await page.getByRole('button', { name: '參考資料來源', exact: true }).click();
    await expect(page.getByTestId('reference-dialog')).toBeVisible();
    const dialog = await page.getByTestId('reference-dialog').evaluate((element) => ({ scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }));
    expect(dialog.scrollHeight).toBeGreaterThan(dialog.clientHeight);
    await expect(page.getByTestId('reference-kb')).toBeVisible();
  });
});

test.describe('基本流程（原 E01–E13）', () => {
  test('E01 載入完成、3D 場景繪製、無 console error', async ({ page }) => {
    const errors = await open(page);
    await expect(page.locator('canvas')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.__ASTRO_DEBUG__?.frames ?? 0), { timeout: ms(15000) }).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
  test('E02 後端離線時 AI 顯示錯誤、前端仍可操作', async ({ page }) => {
    await open(page, { chat: () => null });
    await ask(page, '你好');
    await expect(page.locator('.ui-chat [role=alert]')).toContainText('AI 服務離線');
    expect(await toolCount(page)).toBe(0);
    await body(page, 'earth').click(); // 其餘功能照常
    expect(await selectedId(page)).toBe('earth');
  });
  test('E03 點選列表天體 → 資訊面板', async ({ page }) => {
    await open(page);
    await body(page, 'mars').click();
    await expect(body(page, 'mars')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-testid=info-body] h3')).toContainText('火星');
    await expect(page.locator('[data-testid=info-body]')).toContainText('平均半徑');
  });
  test('E04 未選取空狀態與飛往停用', async ({ page }) => {
    await open(page);
    await expect(page.locator('#ui-info-h').locator('..')).toContainText('尚未選取天體');
    await expect(page.getByRole('button', { name: '飛往選取天體' })).toBeDisabled();
  });
  test('E05 搜尋中英文、↑↓ + Enter', async ({ page }) => {
    await open(page);
    await page.fill('#ui-q', 'mars');
    await expect(page.locator('.ui-results li')).toHaveCount(1);
    // 「火」也出現在火衛的名稱與別名裡：名稱開頭相符者在前，第一筆是火星
    await page.fill('#ui-q', '火');
    await expect(page.locator('.ui-results li').first()).toContainText('火星');
    await page.fill('#ui-q', 'a'); // earth / mars / ...
    await page.press('#ui-q', 'ArrowDown');
    await page.press('#ui-q', 'ArrowDown');
    await expect(page.locator('#ui-q')).toHaveAttribute('aria-activedescendant', /.+/);
    const second = (await page.locator('.ui-results li').nth(1).textContent()).trim().split(' ')[0];
    await page.press('#ui-q', 'Enter');
    await expect(page.locator('[data-testid=info-body] h3')).toContainText(second);
  });
  test('E06 搜尋無結果；清空與 Esc 後 ARIA 重設', async ({ page }) => {
    await open(page);
    await page.fill('#ui-q', 'zzz');
    await expect(page.locator('.ui-results')).toContainText('找不到「zzz」');
    await expect(page.locator('#ui-q')).toHaveAttribute('aria-expanded', 'true');
    await page.fill('#ui-q', '');
    await expect(page.locator('.ui-results')).toBeHidden();
    await expect(page.locator('#ui-q')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#ui-q')).not.toHaveAttribute('aria-activedescendant', /.+/);
    await page.fill('#ui-q', 'a');
    await page.press('#ui-q', 'ArrowDown');
    await page.press('#ui-q', 'Escape');
    await expect(page.locator('#ui-q')).not.toHaveAttribute('aria-activedescendant', /.+/);
    await expect(page.locator('#ui-q')).toHaveValue('');
  });
  test('E07 「/」聚焦搜尋，但不干擾其他輸入元件與對話框', async ({ page }) => {
    await open(page);
    await page.locator('body').click({ position: { x: 700, y: 400 } });
    await page.keyboard.press('/');
    await expect(page.locator('#ui-q')).toBeFocused();
    await page.focus('#ui-chat-in');
    await page.keyboard.type('a/b');
    await expect(page.locator('#ui-chat-in')).toHaveValue('a/b');
    await page.focus('input[type=date]');
    await page.keyboard.press('/');
    await expect(page.locator('#ui-q')).not.toBeFocused();
  });
  test('E07b 文字輸入時按鍵不冒泡到場景（WASD 防護）', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      window.__leaked = [];
      window.addEventListener('keydown', (e) => window.__leaked.push(e.key));
    });
    await page.focus('#ui-chat-in');
    await page.keyboard.type('wasd');
    await page.focus('#ui-q');
    await page.keyboard.type('wasd');
    expect(await page.evaluate(() => window.__leaked)).toEqual([]);
  });
  test('E08 時間狀態、倍率、按鈕文字與 ARIA 同步（store 為單一來源）', async ({ page }) => {
    await open(page);
    const play = page.getByTestId('pause-button'), rate = page.getByTestId('rate-label');
    await expect(rate).toHaveText('即時');
    await expect(play).toHaveAttribute('aria-label', '暫停');
    await play.click();
    await expect(play).toHaveAttribute('aria-label', '播放');
    await expect(play).toHaveText('▶');
    await expect(rate).toHaveText('已暫停（即時）');
    await page.getByRole('button', { name: '加速' }).click();
    await expect(rate).toHaveText('已暫停（1 小時/秒）');
    await play.click();
    await expect(rate).toHaveText('1 小時/秒');
    for (let i = 0; i < 6; i++) if (await page.getByRole('button', { name: '加速' }).isEnabled()) await page.getByRole('button', { name: '加速' }).click();
    await expect(page.getByRole('button', { name: '加速' })).toBeDisabled();
    await expect(rate).toHaveText('365 天/秒');
    for (let i = 0; i < 12; i++) if (await page.getByRole('button', { name: '減速' }).isEnabled()) await page.getByRole('button', { name: '減速' }).click();
    await expect(rate).toHaveText('倒轉 365 天/秒');
    await expect(page.getByRole('button', { name: '減速' })).toBeDisabled();
  });
  test('E08b 日期欄位寫入模擬時間', async ({ page }) => {
    await open(page);
    await page.fill('input[type=date]', '2020-02-29');
    await expect(page.locator('input[type=date]')).toHaveValue('2020-02-29');
  });
  test('E09 尺度切換（real/display）與 ARIA', async ({ page }) => {
    await open(page);
    await expect(page.getByTestId('scale-label')).toHaveText('展示尺度');
    await page.getByTestId('scale-button').click();
    await expect(page.getByTestId('scale-button')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('scale-label')).toHaveText('真實尺度');
    await page.getByTestId('scale-button').click();
    await expect(page.getByTestId('scale-label')).toHaveText('展示尺度');
  });
  test('E10 AI 工具狀態：依場景是否接線顯示 Mock 或真實結果（不提前宣稱抵達）', async ({ page }) => {
    await open(page, { chat: focusMars });
    await body(page, 'earth').click();
    await page.getByRole('button', { name: '帶我去火星' }).click();
    const live = await isLive(page);
    await expect(lastTool(page)).toHaveAttribute('data-status', live ? /succeeded|cancelled/ : 'mock', { timeout: ms(30000) });
    if (!live) {
      await expect(lastTool(page)).toContainText('Mock');
      await expect(lastTool(page)).toContainText('沒有真實飛行');
      await expect(lastTool(page)).not.toContainText('已抵達');
    }
    expect(await selectedId(page)).toBe('mars');
  });
  test('E10b 「飛往選取天體」：未接線為 Mock；已接線依場景事件', async ({ page }) => {
    await open(page);
    await body(page, 'mars').click();
    await page.getByRole('button', { name: '飛往選取天體' }).click();
    const st = page.getByTestId('flight-status');
    if (await isLive(page)) {
      await expect(st).toHaveAttribute('data-status', /arrived|cancelled/, { timeout: ms(30000) });
    } else {
      await expect(st).toHaveAttribute('data-status', 'mock');
      await expect(st).not.toContainText('已抵達');
    }
  });
  test('E11 設定對話框：焦點、Esc、焦點返回、reduced-motion 開關', async ({ page }) => {
    await open(page);
    await page.focus('#ui-settings-btn');
    await page.keyboard.press('Enter');
    await expect(page.locator('dialog[open]')).toBeVisible();
    expect(await page.evaluate(() => !!document.activeElement.closest('dialog'))).toBe(true);
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => { const a = document.activeElement; return !!a.closest('dialog') || a === document.body; })).toBe(true);
    }
    await page.check('.ui-dialog input[type=checkbox]');
    await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', '');
    await page.uncheck('.ui-dialog input[type=checkbox]');
    await expect(page.locator('html')).not.toHaveAttribute('data-reduce-motion', '');
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page.locator('#ui-settings-btn')).toBeFocused();
  });
  test('E11b 設定對話框顯示後端與星曆狀態', async ({ page }) => {
    await open(page);
    await page.click('#ui-reference-btn');
    await expect(page.getByTestId('backend-status')).toContainText('連線');
    await expect(page.getByTestId('provider-id')).not.toBeEmpty();
    await expect(page.getByTestId('scene-wired')).toBeVisible();
  });
  test('E12 Tab 巡覽可達所有主要控制項，且有可見焦點環', async ({ page }) => {
    await open(page);
    await body(page, 'earth').click();
    await page.focus('body');
    const seen = new Set(), noRing = [];
    for (let i = 0; i < 100; i++) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const a = document.activeElement, cs = getComputedStyle(a);
        return { id: a.id || a.dataset.id || a.getAttribute('aria-label') || a.textContent.trim().slice(0, 8) || a.tagName,
          tag: a.tagName,
          ring: (a.type === 'date' && !a.matches(':focus')) || cs.boxShadow !== 'none' || (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) };
      });
      if (info.tag === 'BODY') continue;
      seen.add(info.id);
      if (!info.ring) noRing.push(info.id);
    }
    for (const id of ['ui-q', 'ui-reference-btn', 'ui-settings-btn', 'mars', '減速', '暫停', '加速', '切換尺度模式', '飛往選取天體', 'ui-chat-in']) expect(seen, id).toContain(id);
    expect(noRing).toEqual([]);
  });
  test('E13 星曆來源標示存在且由 provider 決定（非寫死）', async ({ page }) => {
    await open(page);
    await expect(page.getByTestId('provider-badge')).not.toBeEmpty();
    await page.click('#ui-reference-btn');
    await expect(page.locator('.ui-reference-lead')).toContainText(await page.getByTestId('provider-badge').innerText());
  });
});

test.describe('安全性回歸：DOM XSS（React）', () => {
  const payloads = ['<img src=x onerror="window.__xss=1">', '<script>window.__xss=1</script>', '"><svg onload="window.__xss=1">'];
  for (const p of payloads) {
    test(`搜尋、AI 輸入／回覆／來源／指令僅顯示為文字：${p.slice(0, 20)}`, async ({ page }) => {
      await open(page, {
        chat: (m) => ({
          reply: `回覆：${m}`,
          commands: [{ type: 'focus', bodyId: p }],
          sources: [{ title: p, url: 'javascript:window.__xss=1' }],
          engine: p,
        }),
      });
      await page.fill('#ui-q', p);
      await expect(page.locator('.ui-results')).toContainText(p.trim());
      expect(await page.locator('.ui-results img, .ui-results svg, .ui-results script').count()).toBe(0);
      await page.fill('#ui-q', '');
      await ask(page, p);
      await expect(lastTool(page)).toHaveAttribute('data-status', 'failed');
      await expect(page.locator('.ui-chat')).toContainText(p.trim());
      expect(await page.locator('.ui-chat img, .ui-chat svg, .ui-chat script, .ui-chat [onerror], .ui-chat [onload]').count()).toBe(0);
      expect(await page.locator('.ui-chat a').count()).toBe(0); // javascript: 不得成為連結
      expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    });
  }
  test('http(s) 來源允許為連結並加 noopener', async ({ page }) => {
    await open(page, { chat: () => ({ reply: 'ok', commands: [], sources: [{ title: 'NASA', url: 'https://science.nasa.gov/' }], engine: 'mock-e2e' }) });
    await ask(page, '火星');
    await page.getByRole('button', { name: '查看來源 1：NASA' }).click();
    const a = page.getByTestId('reference-focused-source').locator('a');
    await expect(a).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(a).toHaveAttribute('href', 'https://science.nasa.gov/');
  });
});

test.describe('AI 指令 UI 行為（目的地解析在後端；此處驗證 UI 對回應的處理）', () => {
  test('選取地球，後端回 focus 火星 → 以回應為準，不沿用選取', async ({ page }) => {
    await open(page, { chat: focusMars });
    await body(page, 'earth').click();
    await ask(page, '帶我飛到火星');
    await expect(lastTool(page)).toHaveAttribute('data-status', await focusStatus(page), { timeout: ms(30000) });
    expect(await selectedId(page)).toBe('mars');
  });
  test('未知天體 id → 失敗，選取不變', async ({ page }) => {
    await open(page, { chat: () => ({ reply: 'x', commands: [{ type: 'focus', bodyId: 'andromeda' }], sources: [], engine: 'mock-e2e' }) });
    await body(page, 'earth').click();
    await ask(page, '帶我飛到仙女座');
    await expect(lastTool(page)).toHaveAttribute('data-status', 'failed');
    await expect(lastTool(page)).toContainText('找不到天體');
    expect(await selectedId(page)).toBe('earth');
  });
  test('無指令（未指定目的地）→ 不出現工具、選取不變', async ({ page }) => {
    await open(page);
    await body(page, 'earth').click();
    await ask(page, '帶我飛');
    await expect(page.locator('.ui-chat')).toContainText('收到');
    expect(await toolCount(page)).toBe(0);
    expect(await selectedId(page)).toBe('earth');
  });
  test('不合法指令被 parseCommand 丟棄', async ({ page }) => {
    await open(page, { chat: () => ({ reply: 'x', commands: [{ type: 'rm -rf' }, { type: 'setScale', mode: 'huge' }], sources: [], engine: 'mock-e2e' }) });
    await ask(page, 'hack');
    await expect(page.locator('.ui-chat')).toContainText('x');
    expect(await toolCount(page)).toBe(0);
  });
  test('其他指令（尺度、暫停）會同步 store 與時間列', async ({ page }) => {
    await open(page, { chat: () => ({ reply: 'ok', commands: [{ type: 'setScale', mode: 'real' }, { type: 'setPaused', paused: true }], sources: [], engine: 'mock-e2e' }) });
    await ask(page, 'x');
    await expect(page.getByTestId('scale-label')).toHaveText('真實尺度');
    await expect(page.getByTestId('rate-label')).toContainText('已暫停');
    expect(await toolCount(page)).toBe(2);
  });
});

test.describe('場景互動（B 擁有場景；此處僅驗證 UI 不遮蔽場景）', () => {
  test('畫面中央區域的事件落在 3D canvas，而非 UI 覆蓋層', async ({ page }) => {
    await open(page);
    await expect(page.locator('canvas')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.tagName)).toBe('CANVAS');
  });
  test('場景可被拖曳／縮放而 UI 面板保持穩定（無 console error）', async ({ page }) => {
    const errors = await open(page);
    const c = { x: 720, y: 450 };
    await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x + 80, c.y + 20, { steps: 6 }); await page.mouse.up();
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(300);
    expect(errors).toEqual([]);
  });
  test('系統 prefers-reduced-motion 生效（UI 層；場景動畫由 B 負責）', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', '');
    await page.click('#ui-settings-btn');
    await expect(page.locator('.ui-dialog input[type=checkbox]')).toBeChecked();
  });
});

test.describe('焦點保留', () => {
  test('天體列表選取後焦點仍在同一元素，方向鍵移動', async ({ page }) => {
    await open(page);
    const li = body(page, 'mars');
    await li.focus();
    await page.keyboard.press('Enter');
    await expect(li).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.ui-list li:focus')).toHaveCount(1);
    await expect(li).not.toBeFocused();
    await page.keyboard.press('Space');
    await expect(page.locator('.ui-list li[aria-selected=true]')).toHaveCount(1);
  });
});

const viewports = [[1440, 900], [1024, 768], [768, 1024], [375, 812], [320, 568]];
test.describe('響應式（實際視窗量測）', () => {
  for (const [w, h] of viewports) {
    test(`${w}x${h}：無水平溢出、控制項可見可操作、場景仍可見`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      for (const sel of ['#ui-q', '#ui-settings-btn', 'canvas', '[data-testid=pause-button]', '[data-testid=scale-button]']) {
        const b = await page.locator(sel).boundingBox();
        expect(b, sel).not.toBeNull();
        expect(b.x, sel + ' 左側').toBeGreaterThanOrEqual(-1);
        expect(b.x + b.width, sel + ' 右側').toBeLessThanOrEqual(w + 1);
        expect(b.y + b.height, sel + ' 下側').toBeLessThanOrEqual(h + 1);
      }
      for (const sel of ['#ui-settings-btn', '[data-testid=pause-button]', '[data-testid=scale-button]']) {
        const b = await page.locator(sel).boundingBox();
        expect(b.height, sel + ' 觸控高度').toBeGreaterThanOrEqual(44);
        expect(b.width, sel + ' 觸控寬度').toBeGreaterThanOrEqual(44);
      }
      // 場景可見面積（未被面板遮蔽）至少佔視窗 20%
      const visible = await page.evaluate(() => {
        const w = innerWidth, h = innerHeight; let hit = 0, n = 0;
        for (let x = 4; x < w; x += Math.max(8, w / 40)) for (let y = 4; y < h; y += Math.max(8, h / 40)) { n++; if (document.elementFromPoint(x, y)?.tagName === 'CANVAS') hit++; }
        return hit / n;
      });
      expect(visible, '場景可見比例').toBeGreaterThan(0.2);
      await page.getByTestId('pause-button').click();
      await expect(page.getByTestId('pause-button')).toHaveAttribute('aria-label', '播放');
      await openDrawer(page, '天體');
      await body(page, 'mars').click();
      await openDrawer(page, '資訊 / AI');
      await expect(page.locator('[data-testid=info-body] h3')).toContainText('火星');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe('無障礙掃描（axe-core）', () => {
  const states = {
    初始: async () => {},
    '已選取+AI對話': async (page) => { await openDrawer(page, '天體'); await body(page, 'mars').click(); await openDrawer(page, '資訊 / AI'); await ask(page, '帶我飛到木星'); await page.waitForTimeout(300); },
    搜尋結果展開: async (page) => { await page.fill('#ui-q', 'a'); },
    設定對話框: async (page) => { await page.click('#ui-settings-btn'); },
  };
  for (const [name, setup] of Object.entries(states)) {
    for (const [w, h] of [[1440, 900], [375, 812]]) {
      test(`${name} @${w}`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        await open(page, { chat: () => ({ reply: '好', commands: [{ type: 'focus', bodyId: 'jupiter' }], sources: [{ title: 'NASA', url: 'https://science.nasa.gov/' }], engine: 'mock-e2e' }) });
        await setup(page);
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        const bad = r.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
        expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
      });
    }
  }
  test('參考資料來源 @iPad 橫向', async ({ page }) => {
    await page.setViewportSize({ width: 1194, height: 834 });
    await open(page);
    await page.getByRole('button', { name: '參考資料來源', exact: true }).click();
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    const bad = r.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  });
});
