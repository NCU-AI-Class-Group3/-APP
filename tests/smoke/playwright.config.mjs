import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// 真實前後端 Smoke Test（負責人：A）。
// 與 web/e2e（D，Mock 後端）不同：這裡啟動真實 FastAPI 與 Vite，/api 不攔截。
// 使用獨立埠（API 8010、Web 5180），避免與開發中的 8000／5173 衝突或誤用既有伺服器。
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const winPy = path.join(root, 'server', '.venv', 'Scripts', 'python.exe');
const unixPy = path.join(root, 'server', '.venv', 'bin', 'python');
const python = process.env.SMOKE_PYTHON ?? (existsSync(winPy) ? winPy : existsSync(unixPy) ? unixPy : 'python');
const API_PORT = 8010;
const WEB_PORT = 5180;

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  timeout: 60_000,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${WEB_PORT}` },
  webServer: [
    {
      command: `"${python}" -m uvicorn app.main:app --host 127.0.0.1 --port ${API_PORT}`,
      cwd: path.join(root, 'server'),
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npm run dev -- --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      cwd: path.join(root, 'web'),
      url: `http://127.0.0.1:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { VITE_DEV_API_PROXY: `http://127.0.0.1:${API_PORT}` },
    },
  ],
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium', launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
    },
  ],
});
