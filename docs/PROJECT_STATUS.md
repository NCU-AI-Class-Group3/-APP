# 專案狀態與 AI 交接

最後更新：2026-12-01（Phase 0 + 團隊協作基準完成；等待使用者確認後才進入 Phase 1）

> 多人協作規則：各成員只更新與自己模組相關的段落（見 docs/TEAM_WORKFLOW.md）。

## 1. 目前進度

| Phase | 狀態 |
| --- | --- |
| 0 專案初始化與系統架構 | ✅ 完成（含四人平行開發基準） |
| 1 3D 太陽系 MVP | ⏸ 未開始 |
| 2–6 | ⏸ 未開始 |

### Phase 0 已完成

- 前端骨架：Vite 8 + React 19 + TypeScript 7 + React Three Fiber 9 + Zustand 5。
- 科學層 `web/src/core/`：單位常數、時間（JD／UTC／TDB、閏秒表、TDB→UTC）、座標系（ICRF ↔ ECLIPJ2000）、float64 向量、天體型別。
- 渲染層 `web/src/render/`：科學→渲染唯一管線（`renderSpace.ts`）、Floating Origin、真實／展示尺度、WebGL 偵測、最小 3D 測試場景。
- 後端 `server/`：FastAPI 組裝、CORS、環境變數設定。
- 文件：README、AGENTS、CLAUDE、ARCHITECTURE、ROADMAP、TEAM_WORKFLOW、本文件。

### 平行開發基準（A，`feature/core-p0`）

- **分工與目錄權限**：`docs/TEAM_WORKFLOW.md` 第 1–2 節。
- **共用介面** `web/src/contracts/`：`EphemerisProvider`、`Command` + `parseCommand`、REST DTO、`SceneViewProps`；後端對應 `server/app/schemas.py`（camelCase JSON）。
- **全域狀態** `web/src/app/store.ts`：模擬時間、流速、暫停、焦點、選取、尺度；只能透過 `dispatch(Command)` 修改；`useSimulationClock` 推進時間。
- **模組接點**：C → `web/src/ephemeris/index.ts`、`server/app/astro/provider.py`、`server/app/rag/knowledge.py`；B → `web/src/render/SceneCanvas.tsx`；D → `web/src/ui/ControlPanel.tsx`。
- **Mock**：
  - 前端 `MockEphemerisProvider`：Mock 圓軌道，天體會隨時間移動（月球繞地球、行星繞太陽）。
  - 後端 `/api/bodies`、`/api/ephemeris`（靜態 J2000）、`/api/knowledge/search`（關鍵字）、`/api/ai/chat`（規則式，可把「帶我去火星」轉成 `focus` 指令）。
- **共用測試資料** `shared/fixtures/`：`bodies.json`、`knowledge.json`、`agent_cases.json`。
- **GitHub**：CI（`.github/workflows/ci.yml`）、PR 範本、介面變更 Issue 範本。

### 尚未實作（刻意留到後續階段）

真實星曆、完整太陽系、軌道線、鏡頭飛行、AI（LLM）、真實 RAG、地形、正式 UI、PWA Service Worker、E2E 測試、部署。

## 2. 測試結果（2026-12-01 實際執行，`feature/core-p0`）

| 項目 | 指令 | 結果 |
| --- | --- | --- |
| 型別檢查 | `npm run typecheck` | ✅ 0 錯誤 |
| 前端單元測試 | `npm test` | ✅ 5 檔、33 項全部通過 |
| Production Build | `npm run build` | ✅ 成功；JS 1,167 KB（gzip 321 KB），超過 500 KB 建議值 |
| 後端測試 | `pytest -q` | ✅ 16 項通過（含 8 個共用 AI 指令案例；1 項 Starlette 棄用警告） |
| 後端啟動 | uvicorn :8000（`.claude/launch.json` 相對路徑） | ✅ `/api/health`、`/api/bodies`、`/api/ai/chat` 正常 |
| 前端 + WebGL | Vite :5173，內建瀏覽器 | ✅ WebGL 2（RTX 5070）；30 天/秒流速下 1.5 秒推進約 45 天；月球繞地球移動；主控台無錯誤 |
| GitHub Actions CI | — | ⏳ 尚未在 GitHub 上執行（推送後首次執行） |

尚未有：E2E 自動化測試（D 負責）、ESLint。

## 3. 版本控制

- `main`：Phase 0 骨架 `6950d96`。
- `feature/core-p0`：A 的平行開發基準（commit hash 見 `git log development/all`）。
- `development/all`：由 `feature/core-p0` 的基準 commit 建立。
- `claude/development`：舊的本機工作分支，已被 `feature/core-p0` 取代，不推送。

## 4. 環境實況（與需求書不同處）

| 項目 | 需求書 | 實際偵測（A 的電腦） |
| --- | --- | --- |
| CPU | Ryzen 7 7445HS | Ryzen 9 8940HX |
| GPU | RTX 4050 6 GB | RTX 5070 Laptop GPU |
| RAM | 16 GB | 約 15.2 GB 可用 |
| Git / gh | — | 以 winget 安裝 Git 2.56.1、GitHub CLI 2.106.0 |
| Node / npm | — | 24.22.0 / 11.19.1 |
| Python | — | 3.15.0（CI 使用 3.13） |

效能目標仍以 RTX 4050 為基準。

## 5. 已知問題與技術風險

| 等級 | 項目 | 說明／對策 |
| --- | --- | --- |
| 中 | 初始兩個 commit 的作者為暫代值 | `6950d96`、`5d8a834` 作者為 `Astro Map Dev <dev@localhost>`；不改寫已存在的歷史。 |
| 中 | 前後端型別需手動同步 | `contracts/*.ts` 與 `schemas.py` 由 A 維護；`test_contracts.py` 與 `app.test.ts` 用共用 fixture 檢查。Phase 2 可評估由 OpenAPI 自動產生 TS 型別。 |
| 中 | Python 3.15 很新 | Phase 3 的 AI／embedding 套件可能尚無 wheel，屆時可能需要 Python 3.12/3.13。 |
| 中 | Bundle 過大 | 1.17 MB 未拆分；Phase 1 以動態 import 拆分。 |
| 中 | App 每幀重新渲染 | 模擬時鐘每幀更新 store，App 與場景每幀 re-render；4 個天體沒問題，B 在 Phase 1 應改為在 `useFrame` 中讀取 store。 |
| 中 | 深度精度 | 已用對數深度緩衝；Phase 4 地表近距離可能需要多段 frustum。 |
| 低 | 後端 Mock 星曆為靜態 | 任何時刻回傳 J2000 位置；前端 Mock 才有動畫。 |
| 低 | `THREE.Clock` 棄用警告 | 來自 R3F 內部；等待 R3F 更新。 |
| 低 | Starlette 測試客戶端棄用警告 | 建議以 `httpx2` 取代 `httpx`；安裝新套件曾被權限阻擋，留待決定。 |
| 低 | 展示尺度的放大規則 | 衛星距離 ×40 與對數半徑為暫定值。 |
| 低 | 1972 年前 ΔAT | 以 10 s 近似。 |
| 低 | TypeScript 7 | 部分編輯器外掛可能仍綁 TS 5.x；若遇問題可降版到 5.9。 |

## 6. AI 交接備註

- 接手先讀 `AGENTS.md` → `docs/TEAM_WORKFLOW.md`；座標／單位相關修改必讀 `docs/ARCHITECTURE.md` 第 3 節。
- 所有天體位置必須經 `web/src/render/renderSpace.ts` 才能進入 Three.js。
- 不要直接 import `web/src/mocks/`；一律透過 `createEphemerisProvider()`、store、`services/api.ts`。
- `.claude/launch.json` 已設定 `api` 與 `web` 兩個開發伺服器（相對路徑，任何成員的電腦都可用）。

## 7. Phase 1 各成員工作（待使用者確認後開始）

| 成員 | 分支 | 工作 |
| --- | --- | --- |
| A | `feature/core-p1` | 審查 PR、處理介面 Issue；Command API 擴充（`flyTo` 等）；bundle 拆分；Ollama 串接評估 |
| B | `feature/3d-p1` | 八大行星場景、軌道線（經 renderSpace 管線）、聚焦飛行補間、點選、貼圖；改用 `useFrame` 讀取時間 |
| C | `feature/data-p1` | 以 astronomy-engine 實作 `EphemerisProvider`、八大行星與主要衛星目錄、與 JPL Horizons 比對測試 |
| D | `feature/ui-p1` | 時間控制 UI（播放、倍速、日期跳轉）、天體資訊面板、搜尋框、E2E 測試框架 |

驗收標準見 `docs/ROADMAP.md` Phase 1。
