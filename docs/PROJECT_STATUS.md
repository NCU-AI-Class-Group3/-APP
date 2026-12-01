# 專案狀態與 AI 交接

最後更新：2026-12-01（Phase 0：專案初始化與四人平行開發基準。等待使用者確認後才進入 Phase 1）

> 多人協作規則：各成員只更新與自己模組相關的段落（見 [TEAM_WORKFLOW.md](TEAM_WORKFLOW.md)）。

## 1. 目前進度

| Phase | 狀態 |
| --- | --- |
| 0 專案初始化與系統架構 | ✅ 程式、文件、GitHub 分支完成；`main` 待 PR #2 review 後合併 |
| 1 3D 太陽系 MVP | ⏸ 未開始 |
| 2–6 | ⏸ 未開始 |

### Phase 0 已完成（A）

- **需求盤點**：讀取 `NCU-AI-Class-Group6/Midterm-Thematic-Proposal`（commit `58f5b4e`，只含提案 PDF 與空 README，無程式碼），轉成 [PRD.md](PRD.md)、[GDD.md](GDD.md)。該 repo 未做任何修改。
- **前端骨架**：Vite 8 + React 19 + TypeScript 7 + React Three Fiber 9 + Zustand 5。
- **科學層** `web/src/core/`：單位、時間（JD／UTC／TDB、閏秒表）、座標系（ICRF ↔ ECLIPJ2000）、float64 向量、天體型別。
- **渲染層** `web/src/render/`：科學→渲染唯一管線、Floating Origin、真實／展示尺度、最小 3D 測試場景。
- **共用介面** `web/src/contracts/` ↔ `server/app/schemas.py`：`EphemerisProvider`、`Command`、REST DTO、`SceneViewProps`、`LlmClient`（[INTERFACES.md](INTERFACES.md)）。
- **全域狀態** `web/src/app/store.ts`：只能 `dispatch(Command)`。
- **Mock**：前端 Mock 圓軌道星曆；後端 `/api/bodies`、`/api/ephemeris`、`/api/knowledge/search`、`/api/ai/chat`（規則式）。
- **共用測試資料** `shared/fixtures/`：`bodies.json`、`knowledge.json`、`agent_cases.json`。
- **GitHub 設定**：CI（`main`、`development/**` 的 push 與 PR）、PR 範本、介面變更 Issue 範本。
- **文件**：README、AGENTS、CLAUDE、CONTRIBUTING、PRD、GDD、ARCHITECTURE、INTERFACES、DATA_SOURCES、TEST_PLAN、TEAM_WORKFLOW、ROADMAP、本文件。

### 尚未實作（後續 Phase）

真實星曆、完整太陽系、軌道線、鏡頭飛行、LLM（Gemini／Ollama）、真實 RAG、題庫、系外系統、地形、正式 UI、E2E、PWA、部署。

## 2. 測試結果（2026-12-01，A 的電腦實際執行）

| 項目 | 指令 | 結果 |
| --- | --- | --- |
| 型別檢查 | `npm run typecheck` | ✅ 0 錯誤 |
| 前端單元測試 | `npm test` | ✅ 5 檔、33 項通過 |
| Production Build | `npm run build` | ✅ 成功；JS 1,167 KB（gzip 321 KB），超過 500 KB 建議值 |
| 後端測試 | `pytest -q` | ✅ 16 項通過（1 項 Starlette 棄用警告） |
| 後端啟動 | uvicorn :8000 | ✅ `/api/health`、`/api/bodies`、`/api/ai/chat` 正常 |
| 前端 + WebGL | Vite :5173 | ✅ WebGL 2（RTX 5070）；時間流動、月球繞地球；主控台無錯誤 |
| 從 GitHub 全新 clone | `git clone -b development/all` → `npm ci` → build／test → 新 venv → pytest | ✅ 137 個套件安裝成功；build 成功；33／16 項測試通過 |
| GitHub Actions CI | — | 一次推送 5 個分支時 GitHub 不產生 push 事件，故以本 commit 的單一推送觸發；結果見 PR 頁面的 Checks |

## 3. GitHub 與分支

| 項目 | 狀態 |
| --- | --- |
| Repository | 沿用既有私人 repo [`NCU-AI-Class-Group6/-APP`](https://github.com/NCU-AI-Class-Group6/-APP)（四位成員皆已有 write 以上權限）；`astronomy-map` 不存在，未重複建立 |
| 原有內容 | `main` 的歷史（`9b529c7`、`24de87d`）已透過 merge 保留在基準中；`copilot/app` 分支與 PR #1 未變動 |
| 共同基準 commit | `1398bd3`（Phase 0 骨架 `c7b10cc` + 原 `main` 歷史的 merge） |
| 本機舊分支 | `claude/development`、`feature/core-p0`：Phase 0 過渡用，未推送 |

| 分支 | 推送時 SHA | 說明 |
| --- | --- | --- |
| `main` | `24de87d` | 原有內容，未改動；PR [#2](https://github.com/NCU-AI-Class-Group6/-APP/pull/2)（`development/all` → `main`）待 review，請用 merge commit 合併 |
| `development/all` | `1398bd3` | 共同整合分支 |
| `development/core` | `1398bd3` → 之後的 A 提交 | A |
| `development/3d` | `1398bd3` | B |
| `development/data` | `1398bd3` | C |
| `development/ui` | `1398bd3` | D |
| `copilot/app` | `9e16725` | 原有 Copilot 2D 星圖原型與 PR #1，未變動；是否關閉由 LYQjimmy（admin）決定 |

### 存取權限（2026-12-01 以 Duckkiller0915 查詢 GitHub API）

| 帳號 | 組織角色 | -APP 權限 |
| --- | --- | --- |
| LYQjimmy | admin | admin |
| Duckkiller0915 | member | write |
| geoffreysugs | member | write |
| Ryanchen0505 | member | write |

四位成員都能 clone、推送 `development/*` 並建立 PR。成員帳號與 A/B/C/D 的對應請在下表填寫：

| 角色 | GitHub 帳號 |
| --- | --- |
| A | Duckkiller0915 |
| B | （待填） |
| C | （待填） |
| D | （待填） |

## 4. 環境實況

| 項目 | 需求書 | 實際（A 的電腦） |
| --- | --- | --- |
| CPU／GPU／RAM | Ryzen 7 7445HS／RTX 4050 6 GB／16 GB | Ryzen 9 8940HX／RTX 5070 Laptop／15.2 GB |
| Git／GitHub CLI | — | 以 winget 安裝 Git 2.56.1、gh 2.106.0 |
| Node／npm | — | 24.22.0／11.19.1 |
| Python | — | 3.15.0（CI 使用 3.13） |

效能目標仍以 RTX 4050 為基準。

## 5. 已知問題與風險

| 等級 | 項目 | 說明／對策 |
| --- | --- | --- |
| 中 | Repo 名稱為 `-APP` | 名稱以「-」開頭，部分工具可能誤判為參數；clone 時指定資料夾 `astronomy-map`。LYQjimmy（admin）可改名為 `astronomy-map`，GitHub 會自動轉址。 |
| 高 | 分支保護無法啟用 | 免費組織的私人 repo 不支援 branch protection／rulesets；以 CONTRIBUTING 規範＋PR review 代替，A 定期檢查 `development/all` 歷史。 |
| 中 | GitHub Pages 不可用 | 免費組織的私人 repo 不能用 Pages；Phase 5 改用 Cloudflare Pages。 |
| 中 | 初始兩個 commit 作者為暫代值 | `6950d96`、`5d8a834` 作者 `Astro Map Dev <dev@localhost>`；不改寫歷史。 |
| 中 | 前後端型別手動同步 | 由 A 維護；契約測試以共用 fixture 檢查。Phase 2 評估由 OpenAPI 產生 TS 型別。 |
| 中 | Python 3.15 很新 | Phase 3 的 AI 套件可能沒有 wheel；組員建議使用 Python 3.12／3.13。 |
| 中 | Bundle 過大、App 每幀 re-render | Phase 1：A 拆分 bundle；B 改在 `useFrame` 讀取時間。 |
| 低 | 後端 Mock 星曆為靜態 | 任意時刻回傳 J2000 位置；前端 Mock 才有動畫。 |
| 低 | 棄用警告 | `THREE.Clock`（R3F 內部）；Starlette 建議 `httpx2`。 |
| 低 | 展示尺度、1972 年前 ΔAT、TypeScript 7 | 見 ARCHITECTURE；必要時 TS 降版 5.9。 |

## 6. AI 交接備註

- 接手順序：`AGENTS.md` → `docs/TEAM_WORKFLOW.md` → `CONTRIBUTING.md` → `docs/INTERFACES.md` → 本文件。
- 所有天體位置必須經 `web/src/render/renderSpace.ts` 才能進入 Three.js。
- 不要直接 import `web/src/mocks/`；一律透過 `createEphemerisProvider()`、store、`services/api.ts`。
- `.claude/launch.json` 使用相對路徑，任何成員電腦都可用。

## 7. Phase 1 各成員工作（待使用者確認後開始）

| 成員 | 分支 | 工作 |
| --- | --- | --- |
| A | `development/core` | 審查與合併 PR、處理介面 Issue；Command 擴充（`flyTo`）；bundle 拆分；`CelestialBody.sources` 欄位 |
| B | `development/3d` | 八大行星場景、軌道線、聚焦飛行補間、點選、貼圖；`useFrame` 讀取時間 |
| C | `development/data` | astronomy-engine 實作 `EphemerisProvider`、八大行星與主要衛星目錄、Horizons 比對測試、DATA_SOURCES 更新 |
| D | `development/ui` | 時間控制、資訊面板、搜尋框、Playwright E2E 框架（依賴需經 A 加入） |

驗收標準見 [ROADMAP.md](ROADMAP.md)、[TEST_PLAN.md](TEST_PLAN.md)。
