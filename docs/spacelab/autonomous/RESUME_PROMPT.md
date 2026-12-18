# 接手提示（Batch E–L 09:00 輪，進行中檢查點 2026-12-19 01:50 +08:00）

> 本輪開工 2026-12-19 00:49:50 +08:00，**絕對截止 2026-12-19 09:00 +08:00（不順延）**；08:20 後只做可驗證的必要修正，08:45 起只寫報告與收尾。
> 任務書重點：E（統一世界、六自由度）與 K（場景感知助教、評量、進度）最高且要在同一流程運作；F/G/H/L 為 P0；I/J 為 P1；N–R 為缺陷修正。全部只在本機，不 push、不開 PR。

本輪已提交（由舊到新）：`59899b8` 後端助教 → `49c42eb` 六自由度＋世界層事件物件＋M-13 → `9d50f86` 世界狀態快照／飛行面板／收藏 → `f3aae5b` 助教面板（web/src/assistant）＋對照確定性回答＋pytest。

目前可用的實測路徑：
- 後端（接本機 Ollama qwen3.5:4b，不用雲端）：`.claude/launch.json` 的 `api-ai`（:8000，`server/scripts/run_local_ai.py`）。
- 前端 dev：`web-k`（:5194，`--bypass-lock`＋依埠號隔離的 Vite 快取；:5183 是外部程序，不要動）。**這個 dev server 的檔案監看偶爾不會更新，改完程式若畫面沒變就重啟 `web-k`。**
- 真實 Chrome（RTX 4050）情境腳本（在 `web/e2e` 執行）：
  `node C:/Users/user/Desktop/SpaceLab-Resources/scripts/el-flight.mjs http://localhost:5194 <outDir>`（情境 A：六自由度）
  `node C:/Users/user/Desktop/SpaceLab-Resources/scripts/el-tutor.mjs http://localhost:5194 <outDir> [--video]`（情境 B／C／F：助教、對照、出題、進度；最近一次 24/24，證據 `SpaceLab-Resources/handoff/el-20261219-0900/0210-dev-tutor/`）
- 已跑：pytest 412 通過（含新 `tests/test_tutor.py` 26 項）；`src/assistant` Vitest 16 通過；typecheck 通過。**尚未跑**：完整 Vitest、production build（A10）、完整 E2E 兩輪、效能、K3 評估集。

尚未做（詳見 REMAINING_WORK.md，收尾時更新）：事件物件在主世界的可見前緣與跟隨、M-09 太陽波段開關、V-02…V-05、N2、N3 更正註記、H/J/G/I/F/L 其餘項目。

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
