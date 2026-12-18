import { test, expect } from '@playwright/test';
import { open } from './helpers.mjs';

/**
 * 評量批改介面（Batch K2）。後端以 route 模擬（測試不含任何教師題庫內容）；
 * 另驗證沒有後端時維持「只有題幹、自我檢核」。
 */
const quiz = (page) => page.locator('.sl-quiz > li');

test.describe('課程評量', () => {
  test('沒有批改後端：只有題幹與本機作答，沒有批改按鈕，也不顯示答案', async ({ page }) => {
    await page.route('**/api/assessment/**', (r) => r.fulfill({ status: 503, body: 'unavailable' }));
    await open(page, { qs: '#/lab/courses' });
    await expect(quiz(page).first()).toBeVisible();
    await expect(page.getByText('不含答案與評分規準')).toBeVisible();
    await expect(page.getByRole('button', { name: '批改', exact: true })).toHaveCount(0);
    await expect(page.getByTestId('quiz-progress')).toHaveCount(0);
  });

  test('批改後端可用：送出作答、顯示結果與解析、進度與錯題複習', async ({ page }) => {
    const sent = [];
    await page.route('**/api/assessment/status', (r) => r.fulfill({ json: { available: true, questionCount: 96, reason: null } }));
    await page.route('**/api/assessment/grade', (r) => {
      const req = r.request().postDataJSON();
      sent.push(req);
      const ok = req.answer.includes('對');
      return r.fulfill({ json: { questionId: req.questionId, result: ok ? 'correct' : 'incorrect', score: ok ? 2 : 0, maxScore: 2, feedback: ok ? '（模擬）正確' : '（模擬）常見錯誤觀念', explanation: '（模擬解析）', expectedUnit: null, rubric: [] } });
    });
    await open(page, { qs: '#/lab/courses' });
    await expect(page.getByText('批改由後端進行')).toBeVisible();
    const first = quiz(page).nth(0);
    const second = quiz(page).nth(1);
    // 作答前不顯示解析
    await expect(page.locator('.sl-grade')).toHaveCount(0);
    await expect(first.getByRole('button', { name: '批改', exact: true })).toBeDisabled();
    await first.locator('textarea').fill('對的答案');
    await first.getByRole('button', { name: '批改', exact: true }).click();
    await expect(first.locator('.sl-grade')).toContainText('正確');
    await expect(first.locator('.sl-grade')).toContainText('（模擬解析）');
    await second.locator('textarea').fill('錯的');
    await second.getByRole('button', { name: '批改', exact: true }).click();
    await expect(second.locator('.sl-grade')).toContainText('不正確');
    await expect(second.locator('.sl-grade')).toContainText('常見錯誤觀念');
    expect(sent.map((s) => s.questionId)).toEqual(['Q-M1-01', 'Q-M1-02']);
    expect(sent.every((s) => s.asChoice === false)).toBe(true);
    const progress = page.getByTestId('quiz-progress');
    await expect(progress).toContainText('正確 1');
    await expect(progress).toContainText('待加強 1');
    await expect(progress).toContainText('自動批改正確率 50%');
    await progress.getByRole('checkbox').check();
    await expect(quiz(page)).toHaveCount(1);
    await expect(quiz(page).first().locator('label').first()).toContainText('Q-M1-02');
  });

  test('批改紀錄保存在本機：重新載入後進度與錯題標記仍在', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('spacelab.grades.v1', JSON.stringify({
        'Q-M1-01': { result: 'correct', score: 2, maxScore: 2, attempts: 1, atMs: 1 },
        'Q-M1-02': { result: 'incorrect', score: 0, maxScore: 2, attempts: 2, atMs: 2 },
        'Q-BAD': { result: 'not-a-result', score: 'x' },
      }));
    });
    await page.route('**/api/assessment/**', (r) => r.fulfill({ status: 503, body: 'unavailable' }));
    await open(page, { qs: '#/lab/courses' });
    // 後端不可用時仍顯示已有的紀錄，但沒有批改按鈕
    const progress = page.getByTestId('quiz-progress');
    await expect(progress).toContainText('正確 1');
    await expect(progress).toContainText('待加強 1');
    await expect(progress).toContainText('全部：2／96');
    await expect(quiz(page).nth(1)).toHaveAttribute('data-result', 'incorrect');
    await expect(quiz(page).nth(1)).toContainText('第 2 次');
    await expect(page.getByRole('button', { name: '批改', exact: true })).toHaveCount(0);
  });
});
