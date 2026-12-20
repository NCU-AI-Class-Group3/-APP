import { defineConfig } from '@playwright/test';
import { ms } from './timeScale.mjs';

// 以 Vite dev server 啟動正式前端（web/）；後端不啟動，/api 由各測試以 page.route 模擬。
const launchOptions = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  // CI 以 --shard 分片：fullyParallel 讓分片以「測試」而不是「檔案」為單位（spacelab.spec 一個檔案就佔一半時間）。
  // 仍然只用 1 個 worker，測試彼此獨立（每項自己開頁面），執行結果不依賴順序。
  fullyParallel: !!process.env.CI,
  timeout: ms(30000),
  expect: { timeout: ms(5000) },
  reporter: [['list'], ['json', { outputFile: 'test-results.json' }]],
  use: { baseURL: 'http://127.0.0.1:5173', trace: process.env.CI ? 'retain-on-failure' : 'off' },
  webServer: { command: 'npm run dev -- --host 127.0.0.1', cwd: '..', url: 'http://127.0.0.1:5173', reuseExistingServer: true, timeout: ms(120000) },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', launchOptions } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'edge', use: { browserName: 'chromium', channel: 'msedge', launchOptions } },
  ],
});
