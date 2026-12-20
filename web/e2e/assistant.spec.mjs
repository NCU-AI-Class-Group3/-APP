import { test, expect } from './test.mjs';
import AxeBuilder from '@axe-core/playwright';
import { open, waitFrames } from './helpers.mjs';
import { ms } from './timeScale.mjs';

/**
 * 學習助教（Batch K）與六自由度飛行（Batch E2）。
 *
 * E2E 環境沒有後端：
 * - 「離線」測試讓 /api/tutor/* 直接失敗，驗證降級後仍能讀場景、執行允許清單動作、如實說明不能出題。
 * - 「模擬後端」測試以 route 回傳固定結構，驗證面板對回應的處理（過期標示、建議動作驗證、提示階梯、進度）。
 * 後端的回答內容、物理重算與批改由 server/tests/test_tutor.py 驗證；真實模型與真實畫面由 el-tutor.mjs 實跑。
 */
const world = (page) => page.waitForFunction(() => !!window.__ASTRO_WORLD__, null, { timeout: ms(20000) });
const dock = (page) => page.getByTestId('assistant-dock');
const msgs = (page, role) => page.locator(`[data-testid="assistant-msg"][data-role="${role}"]`);
const eventState = (page) =>
  page.evaluate(async () => {
    const m = await import('/src/world/worldEvent.ts');
    const s = m.useWorldEvent.getState();
    return { id: s.id, bz: s.params.bzNt, tS: s.tS, comparison: s.comparison ? { a: s.comparison.a.params.bzNt, b: s.comparison.b.params.bzNt, aId: s.comparison.a.eventId } : null };
  });

async function openDock(page, { offline = true } = {}) {
  if (offline) await page.route('**/api/tutor/**', (r) => r.fulfill({ status: 503, body: 'down' }));
  const errors = await open(page);
  await world(page);
  await page.getByTestId('assistant-launcher').click();
  await expect(dock(page)).toBeVisible();
  return errors;
}

async function say(page, text) {
  await page.getByTestId('assistant-input').fill(text);
  await page.getByTestId('assistant-input').press('Enter');
}

// 後端離線時主控台會出現 503 資源錯誤（瀏覽器自己印的）；其他錯誤都不允許
const realErrors = (errors) => errors.filter((e) => !/503|Failed to load resource/.test(e));

test.describe('學習助教：後端離線時的降級', () => {
  test('離線仍讀得到場景狀態，並明講沒有經過模型、不能出題', async ({ page }) => {
    const errors = await openDock(page);
    await expect(page.getByTestId('assistant-status')).toHaveAttribute('data-state', 'offline');
    await say(page, '它現在離太陽多遠？');
    const bot = msgs(page, 'bot').last();
    await expect(bot).toHaveAttribute('data-mode', 'offline');
    await expect(bot).toContainText('離線模式');
    await expect(bot).toContainText('觀察對象');
    await expect(bot).toContainText('不是現在的真實時間');
    await page.getByTestId('assistant-tab-quiz').click();
    await page.getByTestId('quiz-from-scene').click();
    await expect(page.getByTestId('quiz-error')).toContainText('答案不放在瀏覽器裡');
    await expect(page.getByTestId('quiz-card')).toHaveCount(0);
    expect(realErrors(errors)).toEqual([]);
  });

  test('對照實驗：先預覽、取消不改狀態、確認後保留原情境、可復原；越界被拒絕', async ({ page }) => {
    const errors = await openDock(page);
    const before = await eventState(page);
    await say(page, '只把行星際磁場 Bz 改成北向，其他條件一樣，跟剛才有什麼差別？');
    const preview = msgs(page, 'preview').last();
    await expect(preview).toContainText('原情境 A（保留）');
    await expect(preview).toContainText('+8 nT');
    expect((await eventState(page)).comparison).toBeNull();
    await page.getByTestId('assistant-cancel').click();
    await expect(msgs(page, 'note').last()).toContainText('已取消');
    expect(await eventState(page)).toEqual(before);

    await say(page, '把 Bz 改成北向 6 做對照');
    await page.getByTestId('assistant-confirm').click();
    await expect(msgs(page, 'result').last()).toContainText('已建立對照');
    const after = await eventState(page);
    expect(after.comparison).toEqual({ a: before.bz, b: 6, aId: before.id });
    expect(after.bz).toBe(6);
    expect(after.tS).toBe(before.tS);
    // 離線時自動讀結果也會如實標成離線，而不是編出比較結果
    await expect(msgs(page, 'bot').last()).toHaveAttribute('data-mode', 'offline');
    await expect(msgs(page, 'bot').last()).toContainText('對照實驗');

    await page.getByTestId('assistant-undo').last().click();
    expect(await eventState(page)).toEqual(before);

    await say(page, '把 Bz 改成 99');
    await expect(msgs(page, 'note').last()).toContainText('允許範圍是 -25 到 15');
    expect(await eventState(page)).toEqual(before);
    expect(realErrors(errors)).toEqual([]);
  });

  test('請助教飛往天體：焦點改變、時間不重設、舊回答標示為先前場景、可返回', async ({ page }) => {
    const errors = await openDock(page);
    await say(page, '它現在離太陽多遠？');
    await expect(msgs(page, 'bot')).toHaveCount(1);
    const jd0 = await page.evaluate(() => window.__ASTRO_TEST__.state().simTimeJdTdb);
    const focus0 = await page.evaluate(() => window.__ASTRO_TEST__.state().focusId);
    await say(page, '飛到木衛二');
    await expect(msgs(page, 'result').last()).toContainText('觀察對象已改為');
    await expect.poll(() => page.evaluate(() => window.__ASTRO_TEST__.state().focusId)).toBe('europa');
    expect(await page.evaluate(() => window.__ASTRO_TEST__.state().simTimeJdTdb)).toBeGreaterThanOrEqual(jd0);
    await expect(msgs(page, 'bot').first()).toHaveAttribute('data-stale', 'true');
    await expect(page.getByTestId('assistant-stale').first()).toContainText('先前的場景');
    await say(page, '回到剛才的地方');
    await expect.poll(() => page.evaluate(() => window.__ASTRO_TEST__.state().focusId)).toBe(focus0);
    await say(page, '飛到冥王星的第九顆衛星');
    await expect(msgs(page, 'bot').last()).toBeVisible(); // 找不到天體：不當成指令，交給問答（離線）
    expect(await page.evaluate(() => window.__ASTRO_TEST__.state().focusId)).toBe(focus0);
    expect(realErrors(errors)).toEqual([]);
  });
});

const STAMP = { version: 1, jdTdb: 2461393, focusId: 'earth', page: 'world' };
function mockTutor(page, { ask, grade } = {}) {
  let submissions = 0;
  return page.route('**/api/tutor/**', async (r) => {
    const url = r.request().url();
    if (url.endsWith('/status')) return r.fulfill({ json: { localModel: { provider: 'ollama', model: 'mock-model', configured: true, state: 'ready' }, cloud: false, templates: 12 } });
    if (url.endsWith('/warm')) return r.fulfill({ json: { state: 'ready' } });
    if (url.endsWith('/ask')) {
      const req = r.request().postDataJSON();
      const stamp = { ...STAMP, focusId: req.scene.focusId, page: req.scene.page, version: req.scene.version };
      return r.fulfill({ json: { reply: '（模擬）', status: 'answered', mode: 'llm', model: { provider: 'ollama', model: 'mock-model' }, facts: [], passages: [], usedIds: [], suggestions: [], clarifyOptions: [], sceneStamp: stamp, limits: [], latencyMs: 12, ...(ask ? ask(req) : {}) } });
    }
    if (url.endsWith('/quiz')) return r.fulfill({ json: { token: 'tok-12345678', templateId: 'm5-pressure', moduleId: 'M5', conceptId: 'pressure', level: 'basic', title: '太陽風動壓', prompt: '（模擬題）動壓是多少 nPa？', kind: 'numeric', unit: 'nPa', options: [], hintCount: 2, page: 'magnetosphere', sourceIds: ['shue1998'], sceneBased: false, stamp: {} } });
    if (url.endsWith('/quiz/grade')) {
      const req = r.request().postDataJSON();
      submissions += 1;
      const out = grade ? grade(req, submissions) : {};
      return r.fulfill({ json: { submissionId: req.submissionId, templateId: 'm5-pressure', moduleId: 'M5', conceptId: 'pressure', result: 'incorrect', feedback: '數值超出容許誤差。', reveal: false, duplicate: false, ...out } });
    }
    return r.fulfill({ status: 404, body: '' });
  });
}

test.describe('學習助教：回應處理（模擬後端）', () => {
  test('顯示模型、事實種類與來源連結；請求附上目前場景；不在允許清單的建議不會出現', async ({ page }) => {
    let seen = null;
    await mockTutor(page, {
      ask: (req) => {
        seen = req;
        return {
          reply: '月球此刻距地球約 38 萬公里。',
          facts: [{ id: 'B2', label: '與母天體的距離', text: '384,400 km', kind: 'model', kindLabel: '模型計算', sourceId: 'shue1998' }],
          usedIds: ['B2'],
          suggestions: [
            { type: 'focus', label: '飛往月球', bodyId: 'moon' },
            { type: 'runScript', label: '執行程式', code: 'alert(1)' },
            { type: 'focus', label: '飛往不存在的天體', bodyId: 'nibiru' },
            { type: 'compare', label: '把 Bz 改成 500', key: 'bzNt', value: 500 },
          ],
        };
      },
    });
    const errors = await openDock(page, { offline: false });
    await expect(page.getByTestId('assistant-status')).toHaveAttribute('data-state', 'ready');
    await say(page, '月球離地球多遠？');
    const bot = msgs(page, 'bot').last();
    await expect(bot.getByTestId('assistant-mode')).toContainText('本機模型 mock-model');
    expect(seen.scene.focusId).toBe(await page.evaluate(() => window.__ASTRO_TEST__.state().focusId));
    expect(seen.scene.jdTdb).toBeGreaterThan(2400000);
    expect(seen.scene.page).toBe('world');
    await bot.getByTestId('assistant-facts').locator('summary').click();
    await expect(bot.locator('.as-kind')).toHaveText('模型計算');
    await expect(bot.locator('.as-src a')).toHaveAttribute('href', /^https?:\/\//);
    const sugg = bot.getByTestId('assistant-suggestion');
    await expect(sugg).toHaveCount(1);
    await expect(sugg).toHaveText('飛往月球');
    await sugg.click();
    await expect.poll(() => page.evaluate(() => window.__ASTRO_TEST__.state().focusId)).toBe('moon');
    expect(errors).toEqual([]);
  });

  test('練習題：答錯逐步給提示、用完才顯示解析；進度與錯題本保存到重新整理後', async ({ page }) => {
    await mockTutor(page, {
      grade: (req, n) => (n === 1 ? { hint: '提示一：P = ρv²' } : n === 2 ? { hint: '提示二：注意單位換算' } : { reveal: true, explanation: '（模擬解析）', correctText: '7.7 nPa' }),
    });
    const errors = await openDock(page, { offline: false });
    await say(page, '出一題考考我');
    const card = page.getByTestId('quiz-card');
    await expect(card).toBeVisible();
    await expect(page.getByTestId('quiz-explanation')).toHaveCount(0);
    for (const [i, hints] of [[1, 1], [2, 2]]) {
      await page.getByTestId('quiz-answer').fill(`${i} nPa`);
      await page.getByTestId('quiz-submit').click();
      await expect(page.getByTestId('quiz-hint')).toHaveCount(hints);
      await expect(page.getByTestId('quiz-explanation')).toHaveCount(0);
      await expect(card).toHaveAttribute('data-done', 'false');
    }
    await page.getByTestId('quiz-answer').fill('3 nPa');
    await page.getByTestId('quiz-submit').click();
    await expect(page.getByTestId('quiz-explanation')).toContainText('7.7 nPa');
    await expect(card).toHaveAttribute('data-done', 'true');
    await expect(page.getByTestId('quiz-variant')).toBeVisible();

    await page.getByTestId('assistant-tab-progress').click();
    await expect(page.getByTestId('progress-wrong').locator('li')).toHaveCount(1);
    await expect(page.getByTestId('progress-mastery').locator('li')).toHaveAttribute('data-mastery', '0.00');
    await expect(page.getByTestId('progress-recommend')).toContainText('太陽風動壓');
    const stored = await page.evaluate(() => localStorage.getItem('astro.tutor.progress.v1'));
    expect(JSON.parse(stored).attempts).toHaveLength(3);
    expect(stored).not.toMatch(/模擬解析|7\.7 nPa|tok-/);

    await page.reload();
    await world(page);
    await page.getByTestId('assistant-launcher').click();
    await page.getByTestId('assistant-tab-progress').click();
    await expect(page.getByTestId('progress-wrong').locator('li')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('無障礙：面板可用鍵盤操作、axe 無違規；窄螢幕不超出視窗', async ({ page }) => {
    await mockTutor(page);
    const errors = await openDock(page, { offline: false });
    await say(page, '測試');
    await expect(msgs(page, 'bot')).toHaveCount(1);
    // CI 曾在面板淡入的低透明度幀上量到 1.26～1.43:1。重播實際 CSS 動畫並固定起始／中間幀，
    // 確保可見內容從第一幀就不會因群組透明度失去對比；保留原本的 axe 驗收。
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const entryOpacities = await dock(page).evaluate((el) => {
      el.style.animation = 'none';
      void el.offsetWidth;
      el.style.removeProperty('animation');
      void el.offsetWidth;
      const animation = el.getAnimations().find((a) => a.animationName === 'as-in');
      if (!animation) throw new Error('找不到助教進場動畫');
      animation.pause();
      const duration = Number(animation.effect.getTiming().duration);
      try {
        return [0, duration / 2, duration].map((t) => {
          animation.currentTime = t;
          return Number(getComputedStyle(el).opacity);
        });
      } finally {
        animation.finish();
      }
    });
    expect(entryOpacities).toEqual([1, 1, 1]);
    const r = await new AxeBuilder({ page }).include('[data-testid=assistant-dock]').include('[data-testid=assistant-launcher]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    // 鍵盤：輸入框 Enter 送出、Tab 可到送出鈕；在輸入框打 W/A/S/D 不會移動相機
    const cam0 = await page.evaluate(() => JSON.stringify(window.__ASTRO_WORLD__.controller.getState()));
    await page.getByTestId('assistant-input').focus();
    await page.keyboard.type('wasd qe zc');
    await expect(page.getByTestId('assistant-input')).toHaveValue('wasd qe zc');
    expect(await page.evaluate(() => JSON.stringify(window.__ASTRO_WORLD__.controller.getState()))).toBe(cam0);
    await page.setViewportSize({ width: 390, height: 780 });
    const box = await dock(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390.5);
    expect(box.y).toBeGreaterThanOrEqual(0);
    await page.getByTestId('assistant-close').click();
    await expect(dock(page)).toHaveCount(0);
    await expect(page.getByTestId('assistant-launcher')).toHaveAttribute('aria-expanded', 'false');
    expect(errors).toEqual([]);
  });
});

test.describe('六自由度自由飛行（Batch E2）', () => {
  const rig = (page) =>
    page.evaluate(() => {
      const c = window.__ASTRO_WORLD__.controller;
      const f = c.getFlightState();
      const r = c.getCameraRig();
      return { mode: r.mode, roll: f?.rollDeg ?? null, pos: { ...r.fly.positionUnits }, focus: c.getState().focusId };
    });

  test('進入自由飛行、螢幕按鈕前進、滾轉、水平復位、煞停、Esc 回到環繞', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await open(page);
    await world(page);
    await page.getByTestId('world-toggle').click();
    await page.getByTestId('world-free-flight').click();
    await expect(page.getByTestId('flight-pad')).toBeVisible();
    expect((await rig(page)).mode).toBe('free');
    const p0 = (await rig(page)).pos;

    // 螢幕按鈕（觸控／滑鼠使用者）：按住前進
    const fb = await page.getByTestId('flight-key-w').boundingBox();
    await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await waitFrames(page); // 按住期間至少要有幀，位移才會累積
    await page.mouse.up();
    const p1 = (await rig(page)).pos;
    expect(Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z)).toBeGreaterThan(0);

    // 鍵盤滾轉與水平復位
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await page.keyboard.down('c');
    await page.waitForTimeout(500);
    // 按住直到滾轉角超過 5°（本機 500 ms 內就會達到；慢速環境幀數少，繼續按住而不是提早放開）
    await expect.poll(async () => Math.abs((await rig(page)).roll), { timeout: ms(5000) }).toBeGreaterThan(5);
    await page.keyboard.up('c');
    await page.getByTestId('flight-level').click();
    await expect.poll(async () => Math.abs((await rig(page)).roll), { timeout: ms(5000) }).toBeLessThan(0.5);

    // 煞停後不漂移
    await page.getByTestId('flight-stop').click();
    const s0 = (await rig(page)).pos;
    await page.waitForTimeout(500);
    const s1 = (await rig(page)).pos;
    expect(Math.hypot(s1.x - s0.x, s1.y - s0.y, s1.z - s0.z)).toBeLessThan(1e-3);

    await page.keyboard.press('Escape');
    await expect.poll(async () => (await rig(page)).mode).toBe('orbit');
    await expect(page.getByTestId('flight-pad')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe('日地事件在主世界（Batch E1）', () => {
  const info = (page) => page.evaluate(() => window.__ASTRO_WORLD__.event.info());
  const app = (page) => page.evaluate(() => { const s = window.__ASTRO_TEST__.state(); return { jd: s.simTimeJdTdb, paused: s.paused, focus: s.focusId }; });

  test('事件由世界時間驅動：啟動、暫停、倒轉、移到抵達前；進出實驗頁從同一刻接續', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await open(page);
    await world(page);
    await page.getByTestId('world-toggle').click();
    expect(await info(page)).toBeNull();
    const a0 = await app(page);
    await page.getByTestId('world-event-start').click();
    await expect(page.getByTestId('world-event')).toBeVisible();
    const i0 = await info(page);
    expect(i0.driver).toBe('world');

    // 世界時間往前 10 小時 → 事件跟著前進；往回 → 事件跟著倒退（同一個事件）
    await page.evaluate((jd) => window.__ASTRO_TEST__.run({ type: 'setPaused', paused: true }) && window.__ASTRO_TEST__.run({ type: 'setTime', jdTdb: jd + 10 / 24 }), a0.jd);
    await expect.poll(async () => (await info(page)).hours).toBeGreaterThan(9.9);
    const i1 = await info(page);
    expect(i1.id).toBe(i0.id);
    expect(i1.frontRsun).toBeGreaterThan(20);
    expect(i1.etaHours).toBeGreaterThan(40);
    await page.evaluate((jd) => window.__ASTRO_TEST__.run({ type: 'setTime', jdTdb: jd + 4 / 24 }), a0.jd);
    await expect.poll(async () => (await info(page)).hours).toBeLessThan(4.1);
    expect((await info(page)).frontRsun).toBeLessThan(i1.frontRsun);

    // 移到抵達前並暫停：世界時間移動、事件與焦點不變
    await page.getByTestId('world-event-before').click();
    await expect.poll(async () => (await info(page)).tS).toBeCloseTo(26, 1);
    const a1 = await app(page);
    expect(a1.paused).toBe(true);
    expect(a1.focus).toBe(a0.focus);
    expect(a1.jd).toBeGreaterThan(a0.jd + 1.5);
    await expect(page.getByTestId('world-event-readout')).toContainText('後抵達地球');
    // 抵達前磁層是平靜狀態；讀值與場景快照（助教看到的）一致
    const quiet = await info(page);
    expect(quiet.standoffRe).toBeGreaterThan(9.5);
    expect(quiet.activity).toBeLessThan(0.3);
    await expect(page.getByTestId('world-event-magneto')).toHaveAttribute('data-standoff', quiet.standoffRe.toFixed(2));
    await expect.poll(async () => page.evaluate(async () => (await import('/src/world/worldEvent.ts')).useWorldEvent.getState().live?.standoffRe ?? null)).toBeCloseTo(quiet.standoffRe, 2);
    // 回到來源活動區：切到自由飛行、事件不變
    await page.getByTestId('world-event-source').click();
    await expect.poll(async () => page.evaluate(() => window.__ASTRO_WORLD__.cameraMode())).toBe('free');
    expect((await info(page)).id).toBe(i0.id);

    // 進實驗頁：從 t≈26 接續；在實驗頁移到 40；回主世界仍是 40，世界時間沒有被改動
    await page.evaluate(() => (location.hash = '#/lab/space-weather'));
    await page.getByTestId('lab-event-replay').waitFor({ timeout: ms(60000) });
    const lab = () => page.evaluate(async () => { const m = await import('/src/world/worldEvent.ts'); const c = await import('/src/spacelab/sim/labClock.ts'); return { active: m.useWorldEvent.getState().active, t: c.useLabClock.getState().t, id: m.useWorldEvent.getState().id }; });
    await expect.poll(async () => (await lab()).active).toBe(true);
    const l0 = await lab();
    expect(l0.t).toBeCloseTo(26, 0);
    expect(l0.id).toBe(i0.id);
    await page.evaluate(async () => { const c = await import('/src/spacelab/sim/labClock.ts'); c.useLabClock.getState().pause(); c.useLabClock.getState().seek(40); });
    await page.waitForTimeout(600);
    await waitFrames(page); // 實驗頁要畫過一幀才會把 40 秒寫回世界事件
    await page.evaluate(() => (location.hash = ''));
    await expect.poll(async () => (await info(page))?.driver).toBe('world');
    await page.waitForTimeout(400);
    await waitFrames(page);
    const i2 = await info(page);
    expect(i2.tS).toBeCloseTo(40, 0);
    expect(i2.etaHours).toBeLessThan(0);
    // 抵達後（南向 Bz）：磁層頂內縮、活動度上升
    expect(i2.standoffRe).toBeLessThan(quiet.standoffRe - 1);
    expect(i2.activity).toBeGreaterThan(quiet.activity + 0.3);
    expect((await app(page)).jd).toBeCloseTo(a1.jd, 6);

    await page.getByTestId('world-event-clear').click();
    expect(await info(page)).toBeNull();
    expect(errors).toEqual([]);
  });
});
