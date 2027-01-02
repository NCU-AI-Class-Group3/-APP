# 專案狀態與 AI 交接

最後更新：2026-12-07（**v0.2.0-beta 發布候選**：Phase 1、Phase 1.1 軌道線修復與 Phase 2A 前後端已在 `release/v0.2.0-beta` 整合；本機驗證完成，待 PR 審查及管理員部署。）

正式 Repository：<https://github.com/NCU-AI-Class-Group6/-APP>

> 多人協作規則：各成員只更新與自己模組相關的段落（見 [TEAM_WORKFLOW.md](TEAM_WORKFLOW.md)）。

## 1. 目前進度

| Phase | 狀態 |
| --- | --- |
| 0 專案初始化與系統架構 | 🟡 CONDITIONAL PASS：四分支試整合與全部測試通過；待管理員核准合併 PR #3、#7、#9、#10 |
| 1 太陽系核心探索 | ✅ 整合完成；驗收通過（最終修復 PR 待管理員核准合併後，`development/all` CI 為最終依據） |
| 2A 共同基準 | ✅ PR #24 已合併至 `development/all` |
| 1.1 軌道線接縫修復 | 🟡 PR #27 已納入發布候選；尚未合併至 `development/all` |
| 2A AI 前後端／證據判定 | 🟡 PR #26、#28、#29 已納入發布候選；尚未合併至 `development/all` |
| v0.2.0-beta 部署 | 🟡 Render／Cloudflare 設定已準備；待管理員建立服務並驗證公開網址 |
| 2B–6 | ⏸ 未開始 |

### SpaceLab：兩個 P0 修復與 E–L 推進（2026-12-22，`claude/peaceful-edison-6cy3bw`）

- 修好擴充天體搜尋（BUG-01）與尺度切換相機（BUG-02）；導航狀態、助教多步驟計畫、事件時間軸、課程對應視角、火星沙塵暴、冥王星小衛星軌道。
- 完整結果、限制與下一步：[1222_BUGFIX_AND_E_TO_L_REPORT.md](spacelab/autonomous/1222_BUGFIX_AND_E_TO_L_REPORT.md)、[REMAINING_WORK.md](spacelab/autonomous/REMAINING_WORK.md)。維持 RELEASE_BLOCKED；遠端 CI 通過（[NCU-AI-Class-Group3/-APP#34](https://github.com/NCU-AI-Class-Group3/-APP/pull/34)，Draft）；GPU 與人工驗收還沒有。

### v0.2.0-beta 發布候選（D，`release/v0.2.0-beta`）

- 從 `origin/development/all` `d3ec9c918bf057a6e9709a26d1bce011855c9f3c` 建立；整合 #27 軌道閉合護欄、#28 Phase 2A 後端／正式知識庫、#26 AI 前端，並以 `cherry-pick -x` 接入 #29 的單一 evidence-tuning commit。未合併或修改其他工作樹；#27–#29、#26 遠端 PR 仍保持開啟。
- 解決 #26／#28 唯一衝突時保留正式 `shared/catalog/bodyCatalog.json` 的 10 天體、順序、來源與推導欄位嚴格驗證；移除舊前端目錄副本依賴。
- 部署：根目錄 `Dockerfile` 多階段建置前端並由 FastAPI 提供靜態頁及 `/api`；Render 免費 Web Service 固定 BM25、雲端 AI 關閉、只列 Gemini Provider（不設定 Gemini 金鑰）、停用 Ollama、單 worker／32 併發、聊天請求 32 KiB 上限。Production source map 已停用；Cloudflare Pages 靜態備援見 [DEPLOYMENT.md](DEPLOYMENT.md)。不依賴 ONNX、Neon 或模型權重。
- **實測**：`npm run typecheck` 通過；Vitest 29 檔／334 項通過；production build 通過且 `dist` 無 `.map`／`sourceMappingURL`；pytest 366 passed；Chromium E2E 66 passed；正式目錄 `--check` 通過；本機 production-mode HTTP smoke 10 項檢查通過（首頁／JS、map URL 404、health、10 天體 shared catalog、雲端停用且無 Ollama、引用回答、資料不足拒答、混合請求、多天體完整回答或明確拒答）。
- **未驗證／限制**：此環境沒有 Docker CLI；已新增 GitHub Actions Linux runner 的 Docker image build 與容器 HTTP smoke job。Render 尚未建立服務，故沒有公開 URL 或實際 Production 部署測試。Render Blueprint 停用自動部署，須由管理員手動建立與部署。沒有呼叫外部 LLM 或付費 API。

### Phase 2A 共同基準（D，`feature/core-p2a-baseline`，已合併）

- 完成 A／B 成果交接、C／D 雙人分工文件；新增 AI Status、`allowCloud`、知識庫授權／證據／版本欄位、評估集 DTO、具型別 `postChatResult`／`fetchAiStatus`，前端改讀 `shared/catalog/bodyCatalog.json`。
- PR [#24](https://github.com/NCU-AI-Class-Group6/-APP/pull/24) 已以 merge commit 合併至 `development/all`；正式共同基準：`d3ec9c918bf057a6e9709a26d1bce011855c9f3c`。原分支保留。
- **實測**：`npm run typecheck` 通過；Vitest 28 檔／322 項通過；`npm run build` 通過；`pytest -q` 81 passed、1 xfailed（預期保留）、1 個 Starlette/httpx 棄用警告；Chromium E2E 62／62；真實後端 Smoke 9／9。
- **後續整合結果**：以上為 #24 當時的狀態快照。#28 已接上正式 shared catalog 與後端 AI／RAG，移除相關 strict xfail；發布候選保留 10 天體與推導欄位的嚴格檢查。此次跨模組驗收以 Chromium 為準，未執行 Firefox／Edge。

### Phase 2A AI 前端（D，`feature/ui-p2a`，整合前紀錄）

- 新增 AI 狀態與雲端使用限制、多輪對話、載入／停止等待、錯誤與降級提示、資料不足警示，以及引用的證據類型、版本、擷取日期與授權資訊；保留既有場景指令與 `arrived` 抵達判定。
- 初始 PR #26 以 Mock API 驗證介面，並明確標示 Mock／規則式結果不是 LLM。最新發布候選已與 #28 後端整合，狀態來自真實 `/api/ai/status`；雲端仍預設關閉，Provider 顯示實際回覆來源。
- Draft PR [#26](https://github.com/NCU-AI-Class-Group6/-APP/pull/26)；checkpoint commit：`927ade4`。
- **實測**：`npm run typecheck` 通過；Vitest 28 檔／325 項通過；`npm run build` 通過；Chromium E2E 64／64；真實後端 Smoke 9／9。
- **後續整合結果**：#28／#29 提供真實 BM25 檢索、引用與證據不足判定；沒有雲端金鑰或 Ollama 時由規則式回答。未使用外部模型的測試不能視為真實 LLM 品質驗證。

### Phase 1 結案（A，2026-12-02）

- **合併順序**：#12（C）、#13（B）經 #15 納入；#14（D）於 #15 前合併 → `development/all` `5e430c5` CI 失敗（run 46823918545，App.tsx 5 個型別錯誤）。以分支 `feature/core-p1-final` 修正：App 改為 `scene={hub}`、移除已淘汰的 FlightAdapter 介面；以真實場景核心＋正式星曆的 SceneHub／CommandRunner 測試取代舊測試；移除 CI 的 E2E 排除；Smoke S4 逐幀驗證「只有 arrived 才顯示完成」。
- **產品功能（實際操作驗證）**：太陽、八大行星、月球（astronomy-engine）；搜尋、選取、高亮、資訊面板（來源、資料類型、對 Horizons 的實測精度）；真實 FlyTo（running → arrived，requestId 對應）；縮放取消（user-input）、新目的地取代（superseded）、未知天體拒絕；相機模式、飛行速度（×0.1–×10，送達場景）、重設、軌道線、名稱標籤；日期、倍率、暫停；1850／2150 邊界截斷＋自動暫停＋提示；真實／展示尺度；AI（規則式 Mock）指令觸發真實飛行並在抵達後才完成；XSS 與無效指令不影響場景；第三方授權（`THIRD_PARTY_NOTICES.txt`、`.vite/license.md`）。
- **測試**：typecheck；Vitest 271／271；pytest 19／19；build（JS 895 KB）；D 的 E2E Chromium 62／62、Edge 62／62（0 skipped，含 XSS、axe、響應式）；真實後端 Smoke 9／9；互動驗收腳本 29／29。Firefox：Playwright 瀏覽器無法在本機啟動（未驗證）。
- **AI**：仍為規則式 Mock，未整合真實 LLM／RAG（Phase 2）。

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

### Phase 0（C，development/data，GitHub：geoffreysugs）

- **環境**（C 的電腦，2026-12-01 實際執行）：Node 26.14.0／npm 11.21.3、Python 3.12.10、Git 2.56、gh 2.103。`npm ci` → `typecheck` 0 錯誤、`npm test` 33 項通過、`vite build` 成功；`pytest -q` 16 項通過。
- **已讀文件**：AGENTS、TEAM_WORKFLOW、CONTRIBUTING、INTERFACES、PROJECT_STATUS、DATA_SOURCES。
- **原型封存**（TEAM_WORKFLOW §6.2-1）：`prototypes/data-p0/`——資料來源實測、資料模型提案、單位／時間／座標／Kepler／DE440s 數值驗證、資料管線 PoC、RAG 檢索 PoC；原型自身 76 項 pytest 通過（需另建 venv，依賴不在 `server/requirements*.txt`）。
- **DATA_SOURCES 更新**：Gaia 授權更正為 CC BY-NC 3.0 IGO；新增 §6 實測紀錄。
- **未完成／待 A**：`CelestialBody.sources`、精度等級欄位（將以 interface-change Issue 提出）；`shared/fixtures/bodies.json` 尚未改用真實資料；Phase 1 工作未開始。
- **已知問題**：近似軌道對火星／天王星／海王星／土星的誤差超出 JPL 名目值（原因未查明）；Gaia 官方 TAP 端點回傳 HTML；尚無任何已確認授權的貼圖。
- **CI 版本重現**（2026-12-01，從 `development/data` 全新 clone）：Node 24.23.0（可攜版，SHASUMS256 驗證）＋npm 11.21.3：`npm ci` 137 套件、typecheck 0 錯誤、`npm test` 33／33、`npm run build` 成功；Python 3.13.17：`pytest -q` 16／16、原型 76／76、`verify_kernels.py` 全部通過。與 CI 的差異：CI 為 ubuntu，C 為 Windows 11；C 日常環境為 Node 26.14.0／Python 3.12.10，結果相同。
- **不進 Git 的資料**：NAIF 核心（含 `de440s.bsp`）以 `prototypes/data-p0/scripts/verify_kernels.py` 重建；2026-12-01 從空白快取重新下載，大小與 MD5／SHA-256 全部相符（de440s 對照 NAIF 官方 checksum）。
- **共同整合阻礙（交由 A）**：GitHub Actions 仍未執行——PR #7 的 check 數為 0，`gh run list` 只有 2026-10-25 的 Copilot 執行紀錄。
- **狀態**：C 的 Phase 0 開發凍結，等待 A 的整合驗收。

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

## 7. Phase 1（已結案，見 §1「Phase 1 結案」）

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

### 8.2 B Phase 1.1：軌道線接縫修正（`feature/3d-p1.1-fixes`）

- **缺陷（已重現、已量測）**：`sampleOrbitKm` 以目錄的**平均**週期取樣含端點的 `[jd−P/2, jd+P/2]`，端點因「平均週期 ≠ 瞬時週期」而不重合，折線仍保持開放。接縫的實體距離隨行星放大：火星約 8.9×10⁴ km、木星約 2.9×10⁶ km、海王星約 1.7×10⁷ km；在接縫附近放大即為可見的**幾何接縫**。
- **已證實 vs 未重現**：本項只證實「同一條取樣折線首尾不重合」這個接縫。使用者原始畫面中若還有其他位置的視覺斷點，**尚未重現**，不在本項宣稱已修正的範圍。
- **定位（避免過度宣稱）**：軌道線是**近似視覺導引線**，不是嚴格時間序列的星曆軌跡。取樣窗以平均兩體週期為長度；真實狀態在一個平均週期後不會精確回到原點（平均週期 ≠ 實際週期、軌道受攝動），因此首尾重合只是視覺收尾，**不是**「真實軌道必然閉合」的證據，閉合段也**不保證**與一般段等長（實測約 0.85–1.26 倍中位段）。
- **修正（`web/src/render/sceneModel.ts`）**：取樣半開區間 `[start, start+span)` 的 192 個**真實星曆點**，再補一個收尾點（共 193 點，`ORBIT_POINTS` 不變；閉合＝重複第 0 點）。護欄：
  1. 只有取樣窗真的覆蓋完整名義週期（`span ≈ P`）才考慮閉合。
  2. 名義週期後的殘差 `|state(start+span) − state(start)|` 必須 ≤ 取樣段長度中位數的 1.5 倍（`ORBIT_CLOSURE_MAX_RESIDUAL_STEPS`）；殘差過大時**保留開放軌跡**，不強制閉合。
  3. coverage 短於一個週期時保留開放弧線，且最後一點就是 coverage 有效區間的最後端點（含端點、不越界取樣）。
- **回歸測試（`web/src/render/orbitContinuity.test.ts`）**：週期一律走正式 SceneLogic 相同的 `orbitPeriodFor()` 路徑（Provider 的 `orbitalPeriodDays` 優先、JPL Table 1 fallback 其次），並驗證兩條來源與 fallback 端到端閉合；八大行星 × 4 個 epoch（J2000、2026、coverage 兩端）首尾重合、閉合段落在一般段量級、每個頂點與 `provider.getState` 零誤差；另加非週期軌跡不得閉合、coverage 端點必須包含、殘差護欄兩側（略長於名義週期→閉合、明顯不同→開放）三類回歸測試；時間前進超過 P/20 使快取重算後仍閉合。
- **瀏覽器實測（Playwright／Chromium＋SwiftShader，真實 Astronomy Engine，2026-12-06 展示尺度）**：直接讀取渲染中的 8 條軌道線幾何—皆 193 點、首尾距離 0 場景單位；閉合段／中位段 0.879–1.077；console error 0。截圖（前次 Closed 驗證，幾何未變）：[p1.1-orbit-closed.png](../web/src/render/docs/screenshots/p1.1-orbit-closed.png)。
- **未變更**：正式渲染演算法（本輪只調整測試的週期選擇路徑）、行星座標、星曆精度、渲染架構、共用契約、天體目錄、provider、Scene Context、後端、CI、他人目錄。
- **本機測試（2026-12-07，已合併 `origin/development/all` @ d3ec9c9）**：`npm run typecheck` 0 錯誤；`npm test` 29 檔 330 項全數通過；`npm run build` 成功（JS 897.82 kB／gzip 251.47 kB，輸出與前一版相同）；`web/e2e` Playwright chromium 62 項全數通過（含 Phase 1 整合與 axe）。
