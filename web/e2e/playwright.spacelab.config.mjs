import { defineConfig } from '@playwright/test';
import { ms } from './timeScale.mjs';

// 整合候選用：埠號可由 SPACELAB_E2E_PORT 指定（預設 5183），並且不重用既有伺服器，
// 以免測到同一台機器上其他工作樹佔用 5173 的開發伺服器。軟體渲染（SwiftShader）：
// 這裡只驗證功能與無障礙，不是 GPU 效能或視覺驗收證據。
const port = Number(process.env.SPACELAB_E2E_PORT ?? 5183);
const launchOptions = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  timeout: ms(30000),
  expect: { timeout: ms(5000) },
  workers: 2,
  reporter: [['list'], ['json', { outputFile: 'test-results.spacelab.json' }]],
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
    cwd: '..',
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: ms(120000),
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium', launchOptions } }],
});
