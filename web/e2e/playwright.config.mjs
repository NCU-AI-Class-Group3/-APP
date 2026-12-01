import { defineConfig } from '@playwright/test';

// 以 Vite dev server 啟動正式前端（web/）；後端不啟動，/api 由各測試以 page.route 模擬。
const launchOptions = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  reporter: [['list'], ['json', { outputFile: 'test-results.json' }]],
  use: { baseURL: 'http://127.0.0.1:5173' },
  webServer: { command: 'npm run dev -- --host 127.0.0.1', cwd: '..', url: 'http://127.0.0.1:5173', reuseExistingServer: true, timeout: 120000 },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', launchOptions } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'edge', use: { browserName: 'chromium', channel: 'msedge', launchOptions } },
  ],
});
