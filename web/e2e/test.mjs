import { test as base, expect } from '@playwright/test';

export { expect };

/**
 * E2E_FRESH_BROWSER=1 時，每一項測試使用自己的瀏覽器行程，結束時直接終止。
 *
 * 原因（先前 CI 的觀察紀錄）：在 2 vCPU 的軟體渲染環境，
 * 跑完較重的 3D 實驗頁之後，同一個瀏覽器行程會停滯超過 90 秒——下一項測試在「建立 context」階段逾時
 * （測試本體還沒開始），或上一項在「關閉 context」階段逾時（斷言都已經通過）。這是既有缺陷 E-03 的失敗型態。
 * 每項測試換新行程，讓測試之間不互相拖累；測試本身的操作與斷言完全不變。
 * 本機預設不啟用（沿用 Playwright 內建的共用瀏覽器）。
 */
const fresh = process.env.E2E_FRESH_BROWSER === '1';

export const test = fresh
  ? base.extend({
      context: async ({ playwright, browserName, launchOptions, baseURL, viewport }, use) => {
        const server = await playwright[browserName].launchServer(launchOptions);
        let context;
        try {
          const browser = await playwright[browserName].connect(server.wsEndpoint());
          context = await browser.newContext({ baseURL, viewport });
          await use(context);
        } finally {
          // 先給正常關閉 10 秒（讓 trace 等產物寫完），之後不論如何都終止行程
          if (context) await Promise.race([context.close().catch(() => {}), new Promise((r) => setTimeout(r, 10000))]);
          await server.kill().catch(() => {});
        }
      },
    })
  : base;
