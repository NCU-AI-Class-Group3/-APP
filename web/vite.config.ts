/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** 擷取 astronomy-engine 檔頭的 MIT 授權全文（含著作權聲明）。找不到回傳 null。 */
export function extractAstronomyEngineNotice(source: string): string | null {
  const header = /\/\*\*[\s\S]*?\*\//.exec(source)?.[0];
  if (!header || !header.includes('MIT License') || !header.includes('Copyright (c)')) return null;
  return header
    .replace(/^\/\*\*\s*/, '')
    .replace(/\s*\*\/$/, '')
    .replace(/^\s*@preserve\s*$/m, '')
    .replace(/^ {4}/gm, '')
    .trim();
}

/**
 * 發布產物的第三方授權聲明（負責人：A）。
 * astronomy-engine 的 npm 套件沒有獨立 LICENSE 檔，MIT 全文與著作權聲明內嵌在 astronomy.js 檔頭；
 * 打包時該註解會被移除，`build.license` 也只列出套件名稱。這裡在建置時從「實際安裝的版本」擷取全文，
 * 輸出 dist/THIRD_PARTY_NOTICES.txt；擷取不到就讓建置失敗，避免發布缺少授權聲明的產物。
 */
function thirdPartyNotices(): Plugin {
  return {
    name: 'astro-third-party-notices',
    apply: 'build',
    generateBundle() {
      const require = createRequire(import.meta.url);
      const pkgDir = path.dirname(require.resolve('astronomy-engine')); // 套件 exports 未公開 package.json，改用主檔位置
      const { version } = JSON.parse(readFileSync(path.join(pkgDir, 'package.json'), 'utf8')) as { version: string };
      const notice = extractAstronomyEngineNotice(readFileSync(path.join(pkgDir, 'astronomy.js'), 'utf8'));
      if (!notice) this.error('astronomy-engine MIT notice not found; refusing to build without it');
      this.emitFile({
        type: 'asset',
        fileName: 'THIRD_PARTY_NOTICES.txt',
        source: [
          'Third-party notices for 天文地圖 Astro Map',
          'Other bundled packages and their licenses: see .vite/license.md',
          '',
          '='.repeat(72),
          `astronomy-engine ${version}`,
          '='.repeat(72),
          notice,
          '',
        ].join('\n'),
      });
    },
  };
}

/**
 * 建置時移除首屏太陽 shader 字串裡的 GLSL 行註解與空行（Batch M，A10）。
 * 樣板字串的內容不會被 minifier 處理，說明性註解會原樣進入首屏主 chunk；原始碼保留註解，產物不帶。
 * 只處理 `render/visuals/sunShaders.ts`（該檔的 `//` 只出現在 GLSL 內），不改變 shader 行為。
 */
export function stripGlslComments(code: string): string {
  return code.replace(/[ \t]*\/\/[^\n]*/g, '').replace(/\n\s*\n/g, '\n');
}
function glslCommentStrip(): Plugin {
  return {
    name: 'astro-glsl-comment-strip',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!id.replace(/\\/g, '/').endsWith('/render/visuals/sunShaders.ts')) return null;
      return { code: stripGlslComments(code), map: null };
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.VITE_DEV_API_PROXY ?? 'http://127.0.0.1:8000';
  // 同一個工作樹同時開第二個 dev server（`--port N --bypass-lock`）時，改用以埠號區分的相依套件快取目錄，
  // 兩個程序不會互相覆寫 node_modules/.vite（Vite 的專案鎖要防的就是這件事）。預設埠維持原本的快取位置。
  const portArg = process.argv.indexOf('--port');
  const devPort = portArg >= 0 ? Number(process.argv[portArg + 1]) : Number.NaN;
  const cacheDir = Number.isInteger(devPort) && devPort !== 5173 ? `node_modules/.vite-${devPort}` : undefined;

  return {
    ...(cacheDir ? { cacheDir } : {}),
    plugins: [react(), thirdPartyNotices(), glslCommentStrip()],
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
      sourcemap: false,
      chunkSizeWarningLimit: 1500,
      // 輸出 dist/.vite/license.md（所有打包套件）；astronomy-engine 全文另見 THIRD_PARTY_NOTICES.txt
      license: true,
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    },
  };
});
