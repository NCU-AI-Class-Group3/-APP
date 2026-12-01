/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.VITE_DEV_API_PROXY ?? 'http://127.0.0.1:8000';

  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
      // 開發時將 /api 轉發至 FastAPI，前端程式一律使用相對路徑 /api/...
      proxy: { '/api': { target: apiTarget, changeOrigin: true } },
      // 允許讀取 repo 根目錄的 shared/fixtures（前後端共用測試資料）
      fs: { allow: ['..'] },
    },
    build: {
      target: 'es2022',
      sourcemap: true,
      chunkSizeWarningLimit: 1500,
      // 輸出 dist/.vite/license.md，保留打包進產品的第三方套件授權聲明（MIT 等；Issue #8 D7）
      license: true,
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    },
  };
});
