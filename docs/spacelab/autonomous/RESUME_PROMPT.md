# 接手提示（E–L 17:00 輪收尾，2026-12-19）

> **16:20 更新**：EL-26、EL-27、EL-28、EL-30 已在 `80e153f` 修正並驗證（見最終報告第 10 節）；下面這段補充裡仍然有效的是 EL-25、AI＋3D 的 P99，另加 EL-32（改道時舊導航沒有標示已取消）與「`80e153f` 尚未重做 GPU 量測與 A／B／F 實走」。
>
> **15:35 補充（production 實走之後）**：受測版 `b1b8a71` 的實走另外發現 EL-25…EL-30（見 `DEFECT_REGISTER.md` 的「E–L 17:00 輪」）。下一輪最優先：EL-26（「改去…」導航動詞＋模型不得宣稱已執行）、EL-27（預測問句不產生動作）、EL-28（預覽在場景改變後失效）、EL-30（模型狀態機）；其次 AI＋3D 的 P99（18.2 ms）與 EL-25 的測試時限。這四個助教缺陷都有可重播的腳本：`SpaceLab-Resources\scripts\el1700-ade.mjs`（`--only=C,D,E`）與 `el1700-degrade.mjs`。

把這段交給接手的開發者或 Agent。入口文件是 `docs/spacelab/autonomous/E_TO_L_1700_FINAL_REPORT.md`；逐步驗收表是 `E_TO_L_1700_ACCEPTANCE_A_TO_F.md`。

- 工作樹 `C:\Users\user\Desktop\AstroMap-SpaceLab-Integrated`，分支 `feature/spacelab-autonomous-full`，受測程式碼 `b1b8a71`（其後只有文件與預覽設定的提交）。**全部只在本機：沒有 push、沒有 PR。**
- 狀態：IMPLEMENTATION PARTIAL、RELEASE_BLOCKED。未完成項在 `REMAINING_WORK.md` 最上面一節，缺陷在 `DEFECT_REGISTER.md` 最後一節（R-01…04、EL-19…24）。
- 不要做：改 A10 門檻（首屏主 chunk gzip ≤276.9 kB，目前 276.23）、刪除或放寬測試、把題庫或評估集放進前端或 Git、讀取或用 K3 test 集調整、覆寫 `SpaceLab-Resources\handoff\el-20261219-0900\` 或 `el-20261219-1700\` 的既有證據、停止不是自己啟動的程序（尤其 :5183 與既有 Ollama）。
- **真教師題庫**在 `SpaceLab-Resources\assessment-keys-private\`，`.claude/launch.json` 的 `api-ai` 會載入它。**不要讀那個資料夾，也不要對 :8000 的正式評量交卷**；要測正式評量就用假題庫：
  `python -X utf8 C:/Users/user/Desktop/SpaceLab-Resources/scripts/el1700-make-fake-bank.py web/src/spacelab/education/data/assessmentStems.json <輸出資料夾>`（題號取自公開題幹，答案與解析全是假的），再以 `server/scripts/run_local_ai.py --port 8012 --no-model --keys <輸出資料夾>` 啟動隔離後端。

## 啟動（`.claude/launch.json`）

- `api-ai`（:8000）：後端＋本機 Ollama `qwen3.5:4b`。後端沒有自動重載，改了 `server/` 要重啟。
- `web-k`（:5194）：前端 dev。
- `web-el1700-prod`（:4185）：本輪的 production 預覽，讀 `SpaceLab-Resources/build/el-1700/dist`。重建：
  `cd web; npm run build -- --outDir C:/Users/user/Desktop/SpaceLab-Resources/build/el-1700/dist --emptyOutDir`
  （`web-el-prod` :4184 是上輪 `dd1dc18` 的建置，留著當對照用。）

## 檢查指令

- `cd web; npx tsc --noEmit -p .; npx vitest run`（75 檔 824 項）
- `cd server; .\.venv\Scripts\python.exe -m pytest -q`（493 項）
- Smoke（真實前後端，自啟 :8010／:5180）：`cd tests/smoke; npx playwright test`（9 項）
- 完整 E2E（約 20 分鐘一輪，SwiftShader 最小路徑，自帶 dev server）：
  `cd web/e2e; $env:SPACELAB_E2E_PORT=5185; npx playwright test -c playwright.spacelab.config.mjs --workers=1 --reporter=line`
  **跑的時候不要改 `web/src`，也不要同時做吃 CPU 的事。**
- 可見 Chrome 實走（RTX 4050）：腳本在 `C:\Users\user\Desktop\SpaceLab-Resources\scripts\`。做法是把 `el-lib.mjs` 與要跑的腳本暫時複製到 `web/e2e`（需要那裡的 playwright），執行後刪掉。dev 與 production 都能跑：
  - `el1700-sun.mjs <baseUrl> <outDir>`：太陽三波段、活動區、剖面、探針、從活動區啟動事件、未命中對照
  - `el1700-journeys.mjs <baseUrl> <outDir> [--video] [--only=1,2,3]`：三條使用者旅程（真後端、真模型）
  - `el1700-ade.mjs <baseUrl> <outDir> [--video] [--only=A,C,D,E]`：驗收情境 A、C、D、E
  - `el1700-f.mjs <baseUrl> <outDir>`：情境 F（八模組 15 個實驗、鍵盤、窄螢幕）
  - `el1700-course.mjs`、`el1700-seek.mjs`、`el1700-magneto.mjs`（修正版）
  - `el1700-formal.mjs <baseUrl> <outDir> <假題庫埠> <未配置埠>`：正式評量（/api 轉到隔離後端）
  - `el1700-degrade.mjs <baseUrl> <outDir> <python.exe> <run_local_ai.py>`：模型中斷、後端離線與恢復（自啟 TCP 轉送與隔離後端，結束自己關）
  - `el1700-perf.mjs <baseUrl> <outFile> <vsync|uncapped> <plan> [--stability=10]`：效能。**量測時不要同時執行任何其他指令。**
  - `el1700-acceptance-table.py <prodDir> <outMd> <sha>`：把上述結果檔整理成 A–F 逐步表
- K3 dev：`k3_eval.py`（用 `http://127.0.0.1:8000`）。逐題輸出放工作樹外，不進交接包。

## 這一輪學到、接手時容易踩到的事

- **首屏大小**：`three` 在首屏主 chunk。延遲 chunk 只要用到主 chunk 沒用過的 three 類別（本輪是 `TubeGeometry`、`CatmullRomCurve3`）首屏就會變大。新增世界層視覺後一定要重建看 `index-*.js` 的 gzip。
- **對數深度**：renderer 開了 `logarithmicDepthBuffer`，自訂 `ShaderMaterial` 要自己加 `logdepthbuf` 的四個 chunk，否則會被光球遮住。
- **常駐掛載**：助教面板的正式評量元件不能隨分頁卸載（作答與防代答旗標會消失）；`.as-pane[hidden]{display:none}` 是必要的。
- **Smoke 要跑**：上輪沒跑，所以沒發現 EL-19（切尺度後立刻自由飛行，相機被留在太陽旁）。
- **Vitest 完整套件**：75 個檔案平行時，動態 import 的第一次載入可能很慢；需要教材的測試先在 `beforeAll` 載入。
- 助教的確定性分流（距離、對照、公式、太陽觀測狀態、正式評量防代答）在 `server/app/tutor/service.py`；新增題型時先看那裡的順序，避免被前面的規則攔走。

## 建議的下一步

依 `REMAINING_WORK.md` 的優先順序：先安排獨立人工驗收（視覺與 K3 語義），再處理效能長停頓與首屏白光太陽。

---

（以下為上一輪原文，未改動）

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
