# 專案狀態與 AI 交接

最後更新：2026-12-01（Phase 0 最終整合：CI、PR、規格與移植準備。**尚未開始 Phase 1**，啟動條件見 [TEAM_WORKFLOW.md](TEAM_WORKFLOW.md) §7）

正式 Repository：<https://github.com/NCU-AI-Class-Group6/-APP>

> 多人協作規則：各成員只更新與自己模組相關的段落（見 [TEAM_WORKFLOW.md](TEAM_WORKFLOW.md)）。

## 1. 目前進度

| Phase | 狀態 |
| --- | --- |
| 0 專案初始化與系統架構 | 🔄 最終整合中：程式、文件、分支完成；CI 未能執行、PR #2／#3 待管理員核准 |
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
| GitHub Actions CI | — | ❌ 尚未執行過：repo 只有 Copilot agent 的 1 次執行；`ci.yml` 語法正確且已推送，但 push 與 PR 都沒有產生任何 check。非管理員帳號無法讀取 Actions 設定（API 回 404／403），需管理員確認（§5） |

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

### Pull Requests（2026-12-01）

| PR | 方向 | 狀態 | 建議 |
| --- | --- | --- | --- |
| [#1](https://github.com/NCU-AI-Class-Group6/-APP/pull/1) | `copilot/app` → `main` | Open，與 `main` 衝突 | 2D 星圖原型，與正式架構無關；由管理員決定關閉或保留 |
| [#2](https://github.com/NCU-AI-Class-Group6/-APP/pull/2) | `development/all` → `main` | Open，可合併 | 在 #3 合併後重新驗證，以 merge commit 合併 |
| [#3](https://github.com/NCU-AI-Class-Group6/-APP/pull/3) | `development/core` → `development/all` | Open，可合併 | Phase 0 最終整合內容；先合併此 PR |
| [#4](https://github.com/NCU-AI-Class-Group6/-APP/pull/4)、[#5](https://github.com/NCU-AI-Class-Group6/-APP/pull/5)、[#6](https://github.com/NCU-AI-Class-Group6/-APP/pull/6) | `development/ui`／`data`／`3d` → `main` | Open | 與 #2 內容相同（同為 `1398bd3`）且違反「模組分支只能 PR 到 `development/all`」；建議關閉 |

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
| D | （待填；`feature/ui-p0` 的作者為 李彥慶，請確認是否為 LYQjimmy） |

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
| 高 | GitHub Actions 未執行 | 可能原因：組織或 repo 的 Actions 被停用／限制、私人 repo 的 Actions 額度或付款設定問題。需管理員到 Organization → Settings → Actions → General 與 -APP → Settings → Actions → General 確認「Allow all actions」，並查看 Billing → Actions 用量。啟用後在 Actions 頁面對 `development/all` 手動 Run workflow 驗證。 |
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

## 7. Phase 1（尚未開始）

啟動條件與目前狀態見 [TEAM_WORKFLOW.md](TEAM_WORKFLOW.md) §7；各成員的原型移植步驟見同文件 §6。

| 成員 | 分支 | Phase 1 工作（條件滿足後） |
| --- | --- | --- |
| A | `development/core` | 定稿 `SceneController`、處理介面 Issue、加入 Playwright 等依賴、bundle 拆分、`CelestialBody.sources` |
| B | `development/3d` | 搬入 3D 原型、實作 `createSceneController`、8 大行星場景、軌道線、聚焦飛行 |
| C | `development/data` | 搬入資料原型、astronomy-engine 星曆、天體目錄、Horizons 比對測試、知識庫 |
| D | `development/ui` | 搬入 `feature/ui-p0`、重寫為 React 元件（時間控制、資訊面板、搜尋、AI 對話）、E2E |

驗收標準見 [ROADMAP.md](ROADMAP.md)、[TEST_PLAN.md](TEST_PLAN.md)。

## 8. B（`development/3d`）Phase 0 Integration

最後更新：2026-12-01。範圍：只移植 B 的 Phase 0 研究與 PoC，**未開始 Phase 1**。詳細交接：[web/src/render/docs/HANDOFF.md](../web/src/render/docs/HANDOFF.md)，移植對照：[MIGRATION_MAP.md](../web/src/render/docs/MIGRATION_MAP.md)，待協調事項：[INTERFACE_PROPOSALS.md](../web/src/render/docs/INTERFACE_PROPOSALS.md)。

- **完成**：camera-relative 渲染（走 A 的 `renderSpace.ts`）、太陽與行星、軌道線、相機旋轉／縮放／平移／追蹤／FlyTo、自由飛行、天體選取、輸入框聚焦時停用鍵盤、輸入事件生命週期（`sceneInput.ts`）與回歸測試；近地表黑畫面已確認為背光效果；Kepler／JPL Table 1／Horizons 參考實作與精度測試（保留於 `render/ephemerisReference/`，不接入 App）。
- **本機測試（非 CI）**：typecheck 0 錯誤；`npm test` 133 項通過（基準 33＋B 100）；`npm run build` 成功。後端 pytest 未執行。
- **未完成／待 A、C、D 協調**：場景狀態回報、移動速度控制、選取高亮、場景內時間快捷鍵（契約無對應欄位）；以相機為 floating origin 需 A 確認；外行星精度與原點、地月質心、軌道週期／自轉欄位（C）。
- **已知問題**：官方 Mock 只有 4 個天體，八大行星場景以 B 的獨立測試畫面驗證；效能數據只在單一機器、120 Hz 螢幕、開發模式量測。

### 8.1 B Phase 1：太陽系探索引擎（`feature/3d-p1-scene-controller`，依賴 PR #9、#3）

- **SceneController**：`render/sceneController.ts`（純 Three.js，實作 A 草案的 mount／update／resize／subscribe／dispose）＋與 WebGL 無關的狀態機 `sceneLogic.ts`（可單元測試）。`SceneCanvas` 只是 React 宿主（props 與 `SceneViewProps` 相容）。
- **延伸 API（待 A 定案，目前不在共用契約）**：`controller.command(SceneCommand)`——`setCameraMode`、`setFlySpeedScale`（0.1–10）、`showOrbits`、`showLabels`、`resetCamera`、`setReducedMotion`；`subscribeAll()` 收完整事件：`flight` 的 `started／arrived／cancelled／failed`（含 `flightId`、`reason`）與 `cameraMode`；`subscribe()`（契約）只收契約已定義的事件。`SceneCanvas` 選填 props：`selectedId`、`onSceneEvent`、`onController`、`reducedMotion`。
- **視覺**：星體名稱標籤（防重疊）、選取高亮環、太陽光暈、土星環（簡化）、軌道線依選取／焦點分級、示意星空。**全部是示意，不是科學資料**（`visualStyle.ts`）；無外部貼圖。
- **資料**：位置、半徑由 Provider；自轉／公轉週期優先讀 C 的目錄欄位（`rotationPeriodHours`、`rotationRetrograde`、`orbitalPeriodDays`，以結構型別讀取），讀不到才退回 B 的暫代值並標示來源。
- **整合結果**（暫時 worktree 合併 `development/ui`＋C 的 `feature/data-p1-ephemeris`＋本分支，未提交到共用分支）：無衝突；10 個天體（太陽、八大行星、月球）與 8 條軌道線渲染；D 的「飛往選取天體」→ `focus` → 場景 flyTo；尺度、時間倍率、搜尋可用。相機模式／飛行速度／重設在正式 App 內無入口（`App.tsx` 未傳延伸 props），待 A 接線。
- **本機測試（非 CI）**：typecheck 0 錯誤；`npm test` 15 檔 160 項；`npm run build` 成功（JS 805.8 KB；不再引用 R3F／drei）。
