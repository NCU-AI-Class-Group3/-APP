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
