# 專案狀態與 AI 交接

最後更新：2026-12-01（Phase 0 最終整合與共同驗收：**CONDITIONAL PASS**，見 [PHASE0_ACCEPTANCE.md](PHASE0_ACCEPTANCE.md)。尚未開始 Phase 1。）

正式 Repository：<https://github.com/NCU-AI-Class-Group6/-APP>

> 多人協作規則：各成員只更新與自己模組相關的段落（見 [TEAM_WORKFLOW.md](TEAM_WORKFLOW.md)）。

## 1. 目前進度

| Phase | 狀態 |
| --- | --- |
| 0 專案初始化與系統架構 | 🟡 CONDITIONAL PASS：四分支試整合與全部測試通過；待管理員核准合併 PR #3、#7、#9、#10 |
| 1 3D 太陽系 MVP | ⏸ 未開始 |
| 2–6 | ⏸ 未開始 |

### Phase 0 最終整合（A，2026-12-01）

- 試整合 `development/all` + core + data + 3d + ui：無衝突；typecheck、Vitest 158、build、pytest 19、C 研究 76、D E2E 86（43 × Chromium／Edge）、真實後端 Smoke 5 全部通過（SHA 與環境見 PHASE0_ACCEPTANCE §5）。
- 定案 Issue #8、#11 與 B 的審查意見：INTERFACES v1（§10）。
- 關閉誤開到 `main` 的 PR #4、#5、#6；CI 新增 e2e job；新增真實後端 Smoke（`tests/smoke/`）。
- 新文件：PHASE0_ACCEPTANCE、SCIENTIFIC_VALIDATION、TECHNICAL_DEBT、PHASE1_PLAN、handoff/PHASE1_A–D。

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

### Phase 0 Integration（D，`development/ui`）

- 將獨立原型（舊 repo `Midterm-Thematic-Proposal` 分支 `feature/ui-p0`，Commit `084d254`）移植為 `web/src/ui/` 的 React 元件：上方列（搜尋 combobox、模擬日期、設定）、天體列表、資訊面板、時間／尺度列、AI 對話與工具狀態、設定對話框；覆蓋層不遮擋 3D 場景；桌面／平板／手機（<1024px 抽屜）。
- 只透過 `useAppStore`／`dispatch(Command)`、`EphemerisProvider`、`services/api.postChat` 操作；UI 偏好另存 `ui/uiStore`。未修改 A/B/C 目錄。
- **Mock／缺口**：無 `flyTo`、無場景事件、無地表模式（見 `docs/ui/INTEGRATION_NOTES.md`）；飛行以 focus-only Mock adapter 呈現，標示為 Mock。
- 測試：Vitest 54 項、Playwright（獨立 package `web/e2e/`）Chromium 43／Edge 43；詳見 `docs/ui/TEST_RESULTS.md`、`docs/ui/MIGRATION_MAP.md`。Playwright 尚未納入共用依賴／CI，待 A 決定。

### Phase 1（D，`feature/ui-p1-solar-system`）

- 資訊面板接正式資料欄位（半徑、推導質量、自轉、公轉、即時距離、來源、精度，缺值「暫無資料」）；星曆徽章與說明由 provider 決定（不再寫死 Mock）；超出驗證範圍警告；區塊級錯誤隔離。
- `SceneBridge`／`FlightTracker`：以 `requestId`（或 B 的 `flightId` 退回）判定 started／arrived／cancelled／failed；「已抵達」只在場景回報後顯示；未接線時明確為 Mock。
- 相機控制：模式、飛行速度、重設、軌道線、名稱標籤；AI 回覆類型與建議操作。
- 需要 A 在 `App.tsx` 接線並處理 B／C 的介面落差：見 `docs/ui/A_WIRING.md`。測試：`docs/ui/TEST_RESULTS.md`。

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
| B | Ryanchen0505（依 PR #9、#13 作者推定，**待使用者確認**；部分 commit 作者顯示為 `compat`） |
| C | geoffreysugs（Issue #8 自述「C（development/data，geoffreysugs）」） |
| D | LYQjimmy（Issue #11 自述「成員：D」；PR #10 作者） |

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
