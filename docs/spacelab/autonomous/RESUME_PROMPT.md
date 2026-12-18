# 接手提示（E–L 09:00 輪收尾，2026-12-19T04:06:25+08:00）

把這段交給接手的開發者或 Agent。入口文件是 `docs/spacelab/autonomous/E_TO_L_0900_FINAL_REPORT.md`。

- 工作樹 `C:\Users\user\Desktop\AstroMap-SpaceLab-Integrated`，分支 `feature/spacelab-autonomous-full`，受測程式碼 `dd1dc18`。**全部只在本機：沒有 push、沒有 PR。**
- 狀態：IMPLEMENTATION PARTIAL、RELEASE_BLOCKED。未完成項與優先順序在 `REMAINING_WORK.md`，缺陷在 `DEFECT_REGISTER.md`（本輪為 `EL-` 編號）。
- 不要做：改 A10 門檻（首屏主 chunk gzip ≤276.9 kB，目前 276.06）、刪除或放寬測試、把題庫或評估集放進前端或 Git、讀取或用 K3 test 集調整、覆蓋 `batch-e-evidence`／`batch-m-evidence`／`el-20261219-0900` 的既有目錄、啟用雲端模型、動 `:5183` 的外部程序。

## 啟動（`.claude/launch.json`）

- `api-ai`（:8000）：後端＋本機 Ollama `qwen3.5:4b`（不用雲端）。後端沒有自動重載，改了 `server/` 要重啟。
- `web-k`（:5194）：前端 dev。檔案監看偶爾不更新，改完畫面沒變就重啟。
- `web-el-prod`（:4184）：production 預覽，讀工作樹外的建置輸出。先建置：
  `cd web; npx vite build --outDir C:/Users/user/Desktop/SpaceLab-Resources/build/el-0900/dist --emptyOutDir`

## 檢查指令

- `cd web; npx tsc --noEmit; npx vitest run`（742 項）
- `cd server; .\.venv\Scripts\python.exe -m pytest -q`（425 項）
- 完整 E2E（約 18 分鐘一輪，SwiftShader 最小路徑，自帶 dev server）：
  `cd web/e2e; $env:SPACELAB_E2E_PORT=5185; npx playwright test -c playwright.spacelab.config.mjs --workers=1 --reporter=line`
- 實機實走（在 `web/e2e` 執行；已安裝 Chrome、可見視窗、RTX 4050），腳本在 `C:\Users\user\Desktop\SpaceLab-Resources\scripts\`：
  - `el-journey.mjs <baseUrl> <outDir> [--video]`：核心旅程（需要 dev server 的測試掛鉤）
  - `el-tutor.mjs`：助教情境 B／C／F（dev）；`el-flight.mjs`：六自由度；`el-magneto.mjs`：磁層、極區、來源活動區（dev 或 production）
  - `batch-m-perf.mjs`、`el-perf-world.mjs <baseUrl> <outFile> <high|ultra> [--ai]`、`batch-m-stability.mjs`：效能（production）。**量測時不要同時執行任何其他指令**，本輪第一次量測就被自己的指令干擾。
  - `k3_eval.py`：K3 dev（用 `http://127.0.0.1:8000`，不要用 `localhost`）
- Windows 注意：長指令先寫成檔案再執行；Python 加 `-X utf8`。

## 建議的下一步

依 `REMAINING_WORK.md` 的優先順序：先查效能停頓（EL-14、EL-17），再安排 K3 獨立人工評分。

---

（以下為 Batch M 之後的舊版接手提示，仍然適用於擷取與效能腳本）

# 接手提示（Batch M 之後）

把下面這段交給接手的開發者或 Agent。

---

你要接手 `C:\Users\user\Desktop\AstroMap-SpaceLab-Integrated`（分支 `feature/spacelab-autonomous-full`，全部只在本機、沒有 push）。先讀：

1. `AGENTS.md`、`CLAUDE.md`。
2. `docs/spacelab/autonomous/BATCH_M_FINAL_REPORT.md`（本輪做了什麼、實測數字、四個狀態）。
3. `docs/spacelab/autonomous/REMAINING_WORK.md` 最上面的「Batch M 之後的優先順序」。
4. `docs/spacelab/autonomous/DEFECT_REGISTER.md` 最後兩節（Batch M）。
5. `docs/spacelab/autonomous/CHECKPOINT.json`。

要點：

- **GPU**：用已安裝的 Chrome（Playwright `channel: 'chrome'`、`headless: false`、暫存使用者資料目錄）會跑在 RTX 4050；Playwright 內建 Chromium 與 App 內建預覽是 AMD 740M 或 SwiftShader。每次都從實際的 WebGL context 讀 renderer 確認。
- **擷取**（在 `web/e2e` 目錄執行，需要 dev server `web-e` :5193）：
  `node C:/Users/user/Desktop/SpaceLab-Resources/scripts/batch-m-capture.mjs http://localhost:5193/ <outDir> sun,moon,saturn std+saturn+sun+orbit8 --replay --poses=C:/Users/user/Desktop/SpaceLab-Resources/handoff/batch-m-evidence/20261218-2250-9a693b2-before/poses.json`
  固定 JD 2461393.0、固定相機姿態；`--video` 會錄影。**擷取進行中不要改 `web/src`**（熱重載會中斷）。
- **效能**（需要 `npm run build` 後啟動 `web-preview` :4183）：`batch-m-perf.mjs`（3×30 秒，可加 `--uncapped`）、`batch-m-stability.mjs`（10 分鐘）。量測時不要同時跑測試或擷取。
- **首屏**：`sunShaders.ts`、`visualTextures.ts` 在首屏主 chunk；上限 276.9 kB gzip。`vite.config.ts` 的 `glslCommentStrip` 會在建置時移除 `sunShaders.ts` 的 GLSL 註解。
- **E2E**：`cd web/e2e; $env:SPACELAB_E2E_PORT=5184; npx playwright test -c playwright.spacelab.config.mjs --workers=1`，約 18 分鐘，SwiftShader 最小路徑。跑的時候先停掉 :5193 的 dev server，也不要做其他吃 CPU 的事。

建議的下一步（依序）：觀測模式共用開關（M-09）→ 日冕環重做（V-02）→ 臨邊與外冕錄影驗證（V-03、V-05）→ 連續旅程的事件物件（M8–M9）→ 滾轉與飛行驗收 → 行星精修。

不要做：push、開 PR、改 A10 門檻、刪除或放寬測試、把題庫或評估集放進前端、覆蓋 `batch-e-evidence` 或 `batch-m-evidence` 既有目錄。
