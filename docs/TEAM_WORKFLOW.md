# TEAM_WORKFLOW — 分工、目錄權限與交付標準

原由四人（A/B/C/D）平行開發，自 Phase 2A 起由 **C／D 雙人**接手推進（A/B 交接見 [HANDOVER_AB.md](HANDOVER_AB.md)）。本文件定義**誰負責什麼、能改哪裡、交付什麼**。

**正式 Repository**：<https://github.com/NCU-AI-Class-Group6/-APP>（私人）。`Midterm-Thematic-Proposal` 只保存期中提案，不放程式碼。
分支與 PR 流程見 [CONTRIBUTING.md](../CONTRIBUTING.md)；介面細節見 [INTERFACES.md](INTERFACES.md)。

## 1. 角色與責任（雙人分工）

| 成員 | 分支 | 責任 | 主要介面（實作／提供） |
| --- | --- | --- | --- |
| **C** | `development/data`、`feature/data-*`、`feature/backend-*` | 後端、LLM、AI Agent、RAG、天文資料、星曆、資料管線、Neon 評估（接管原 A 後端／AI 與 C 資料） | `server/app/main.py`、`config.py`、`ai/*`、`astro/*`、`rag/*`、`EphemerisProvider`、`KnowledgeBase`、`/api/bodies`、`/api/ephemeris`、`/api/knowledge/search`、`/api/ai/chat`、`/api/ai/status` |
| **D** | `development/ui`、`development/core`、`feature/core-*`、`feature/ui-*` | 前端 UI、3D 渲染、共用契約、架構、應用狀態、API Client、CI/CD、QA 及系統整合（接管原 A 架構／契約與 B 3D） | `server/app/schemas.py`、`web/src/contracts/*`、`core/*`、`app/*`、`services/*`、`render/*`、`ui/*`、`App.tsx`、契約／E2E／Smoke 測試 |

## 2. 目錄權限

「擁有」＝可自由修改；其他人只能 import／閱讀，需要變更請開 Issue（共用契約／前端／結構變更給 **D**；後端實作／資料內容給 **C**；見 [CONTRIBUTING.md](../CONTRIBUTING.md) §5）。

| 路徑 | 擁有者 |
| --- | --- |
| `server/app/main.py`、`server/app/config.py`、`server/app/fixtures.py`、`server/.env.example` | **C** |
| `server/app/ai/`、`server/app/astro/`、`server/app/rag/`、`server/knowledge/`、`server/scripts/` | **C** |
| `server/tests/test_<模組>.py`（AI／Astro／RAG 等後端模組測試） | **C** |
| `server/requirements*.txt` | **C 維護（新增依賴需 D 審查）** |
| `web/src/ephemeris/`、`web/src/data/`、`docs/DATA_SOURCES.md` | **C** |
| `server/app/schemas.py`、`server/tests/test_contracts.py`、`server/tests/test_phase2_contracts.py`、`server/tests/test_health.py` | **D** |
| `web/src/contracts/`、`web/src/core/`、`web/src/app/`、`web/src/services/`、`web/src/mocks/`、`web/src/App.tsx`、`web/src/main.tsx` | **D** |
| `web/src/render/`（含 `renderSpace.ts`、`docs/`、`dev/`、`ephemerisReference/`）、`web/src/terrain/`、`web/public/textures/` | **D** |
| `web/src/ui/`、`web/src/styles.css`、`web/e2e/`（獨立 Playwright package）、`docs/ui/`、`tests/smoke/` | **D** |
| `web/package.json`、`web/package-lock.json`、`web/vite.config.ts`、`web/tsconfig.json`、`.github/`、根目錄設定 | **D** |
| `README.md`、`AGENTS.md`、`CLAUDE.md`、`CONTRIBUTING.md`、`docs/ARCHITECTURE.md`、`INTERFACES.md`、`TEAM_WORKFLOW.md`、`HANDOVER_AB.md` | **D** |
| `docs/PRD.md`、`GDD.md`、`ROADMAP.md`、`TEST_PLAN.md`、`PHASE2_PLAN.md`、`TECHNICAL_DEBT.md` | **D 維護，C 可提 PR 修改後端／資料段落** |
| `shared/catalog/`、`shared/eval/`、`shared/fixtures/` | **D 管理結構、C 維護資料內容** |
| `docs/PROJECT_STATUS.md` | **C、D，各更新自己模組的段落** |
| `prototypes/3d-p0/`、`prototypes/data-p0/`、`prototypes/ui-p0/`（Phase 0 原型封存，不進正式建置） | 歷史封存（D／C／D） |

## 3. 不必等待他人的開發方式

| 你是 | 你依賴的東西 | 現在可用的替代品 |
| --- | --- | --- |
| C | 前端共用契約變更（D） | 以 `server/app/schemas.py` 現有模型與 Issue #19 定稿契約開發 |
| D | 後端真實星曆、知識庫、LLM（C） | 前端 `AstronomyEngineProvider`；UI E2E 使用 `page.route` Mock；後端離線可降級運作 |

## 4. 各 Phase 交付標準

每個 Phase 結束時，C 與 D 必須：

1. 工作分支上的測試、型別檢查、建置全部通過，CI 綠燈。
2. 建立 PR 到 `development/all`，描述填寫實際測試結果；經對方 review 並由管理員（`LYQjimmy`）核准後以 merge commit 合併。
3. 更新 `docs/PROJECT_STATUS.md` 自己的段落：完成項目、未完成項目、已知問題。
4. 不得包含對方目錄的變更（跨模組整合時除外）。

> 下方 §6–§7 為 Phase 0／1 歷史紀錄，予以保留不改寫。

| Phase | A | B | C | D |
| --- | --- | --- | --- | --- |
| 0 初始化 | ✅ repo、骨架、介面、Mock、CI、文件 | 環境可執行、讀完文件 | 環境可執行、讀完文件 | 環境可執行、讀完文件 |
| 1 太陽系 MVP | Command 擴充（`flyTo`）、bundle 拆分、整合 | 8 大行星場景、軌道線、聚焦飛行、點選 | astronomy-engine 星曆、天體目錄、與 Horizons 比對測試 | 時間控制、資訊面板、搜尋、E2E 框架 |
| 2 自由探索與資料 | 後端快取框架 | 自由飛行、星空、系外系統場景 | Horizons／Exoplanet Archive 資料、資料驗證 | 搜尋與傳送 UI、距離顯示 |
| 3 AI | Gemini／Ollama 串接、Tool Calling | AI 指令的鏡頭動畫 | RAG 知識庫（embedding）、題庫 | AI 對話框、測驗 UI |
| 4 地表 | 整合 | 地形 LOD、降落、第一／三人稱 | DEM 資料、地質資訊 | 地表 UI |
| 5 整合 | 部署、效能 | 效能優化 | 資料更新腳本 | 全面 QA、使用說明 |

驗收數字見 [ROADMAP.md](ROADMAP.md) 與 [TEST_PLAN.md](TEST_PLAN.md)。

## 5. 溝通

- 介面變更、跨模組需求：GitHub Issue（範本 interface-change）。
- Bug：GitHub Issue，標籤 `bug` + 模組名稱。
- 每週一次同步：各自更新 PROJECT_STATUS，A 整合 PR 並回報 `development/all` 狀態。

## 6. Phase 0 原型移植規範

共同原則：

1. 在自己的 `development/<模組>` 分支上進行，先 `git merge origin/development/all`。
2. **保留原作者**：原型若已有 Git 歷史，用 `git cherry-pick -x` 搬入（作者與日期不變，訊息註明來源 SHA）；沒有 Git 歷史的檔案，在 commit 訊息加 `Co-authored-by:`。
3. 原型先原封不動放進 `prototypes/<模組>-p0/`（用 `git mv` 移動以保留 `git log --follow`），再於正式目錄逐步重寫；**不要**把原型直接覆蓋到 `web/src/`。
4. 原型的 `package.json`／依賴不進正式建置；正式需要的套件開 Issue 給 A。
5. 不修改他人目錄；需要改介面時開 interface-change Issue。
6. 移植 PR 目標一律 `development/all`，描述中列出：原始位置與 SHA、保留的作者、尚未移植的部分。

### 6.1 B：3D 原型 → `web/src/render/`

| 步驟 | 內容 |
| --- | --- |
| 1 | 原型放進 `prototypes/3d-p0/`（若有 Git 歷史用 cherry-pick；沒有則一次 commit 並註明來源）。 |
| 2 | 審查 `contracts/scene.ts` 的 `SceneController` 草案，於 Issue 中提出修改（方法、事件、飛行參數）。A 定稿後才實作。 |
| 3 | 實作 `render/sceneController.ts`（`createSceneController`）：純 TypeScript + Three.js，不 import React、不 import store。 |
| 4 | 對齊座標：位置只來自 `provider.getState()`（日心 ICRF、km）→ `renderSpace.ts`（ECLIPJ2000 → Three.js Y 朝上、floating origin）。 |
| 5 | 對齊時間與單位：只吃 `jdTdb`；原型若用 `Date`、AU 或自訂單位，一律在 `core/time.ts`／`core/units.ts` 轉換，不得在場景內自行換算。 |
| 6 | 保留 `window.__ASTRO_DEBUG__`；`render.test.ts` 繼續通過，新增 controller 的單元測試（可用 mock canvas）。 |
| 7 | 宿主改為：App 建立 controller → `mount` → store 變化時 `update`；完成後由 A 決定是否移除 R3F 依賴。 |

### 6.2 C：資料成果 → `web/src/ephemeris/`、`server/app/astro/`、`server/app/rag/`

| 步驟 | 內容 |
| --- | --- |
| 1 | 原型與資料腳本放進 `prototypes/data-p0/`；大型原始資料不進 Git（見 DATA_SOURCES §1）。 |
| 2 | 前端：在 `ephemeris/` 實作 `EphemerisProvider`（建議 astronomy-engine），`createEphemerisProvider()` 改回傳新實作；與 Horizons 抽樣比對測試。 |
| 3 | 與 B 共同確認：`getState` 為同步純函式、每幀呼叫的效能（8 大行星 + 主要衛星 < 1 ms／幀）、需要時提供軌道取樣（以 Issue 提出新增方法）。 |
| 4 | 後端：`astro/provider.py` 新類別取代 `MockEphemerisProvider`，只改 `get_provider()`；`rag/knowledge.py` 新類別取代 `MockKnowledgeBase`，只改 `get_knowledge_base()`。 |
| 5 | 與 A 確認 AI 介面：A 的 Agent 只呼叫 `KnowledgeBase.search(query, k)`，取得帶 `sourceUrl` 的 `KnowledgePassage`；LLM 選擇與 prompt 屬 A（`ai/llm.py` 的 `LlmClient`）。embedding 模型與向量庫由 C 選定、需新增的依賴開 Issue 給 A。 |
| 6 | 天體資料需有來源欄位：以 Issue 申請在 `CelestialBody` 新增 `sources`。 |

### 6.3 D：`Midterm-Thematic-Proposal` 的 `feature/ui-p0` → `web/src/ui/`

原始成果：`NCU-AI-Class-Group6/Midterm-Thematic-Proposal` 分支 `feature/ui-p0`，commit `4e18aca`、`084d254`（作者 李彥慶），只含 `ui-design/`。A 已在暫存 clone 驗證以下步驟可無衝突完成、作者保留、`git log --follow` 可追溯。

```powershell
git switch development/ui
git fetch origin; git merge origin/development/all
git fetch https://github.com/NCU-AI-Class-Group6/Midterm-Thematic-Proposal.git feature/ui-p0
git cherry-pick -x 4e18aca 084d254
New-Item -ItemType Directory -Force prototypes | Out-Null
git mv ui-design prototypes/ui-p0
git commit -m "chore(ui): 將 Phase 0 UI 原型移至 prototypes/ui-p0"
git push origin development/ui
```

接著在 Phase 1 逐步重寫為 React 元件（`web/src/ui/`），規則：

- 狀態只讀 `useAppStore`，變更只用 `dispatch(Command)`；對照表見 INTERFACES §5.1。
- `tokens.css` 轉為 `styles.css` 的 CSS 變數；保留 ARIA、鍵盤操作、`textContent` 安全渲染原則。
- AI 對話：`postChat()` 的 `commands` 逐一 dispatch，工具狀態以 `SceneEvent.flight` 判定完成。
- E2E：Playwright 與 axe 依賴由 A 加入 `web/package.json` 後，測試移到 `web/e2e/`，選擇器改用 `data-testid`／role。
- 移植完成後，原分支 `feature/ui-p0` 留在提案 repo 作為紀錄，不刪除。

## 7. Phase 1 啟動條件（2026-12-01 Phase 0 驗收時的狀態）

全部滿足後，由 A 宣布 Phase 1 開始。詳見 [PHASE0_ACCEPTANCE.md](PHASE0_ACCEPTANCE.md)。

| # | 條件 | 負責 | 狀態 |
| --- | --- | --- | --- |
| 1 | GitHub Actions 可執行，Phase 0 整合版本的 CI（web、server、e2e）全綠 | 管理員、A | 見 PHASE0_ACCEPTANCE §6 |
| 2 | PR #3、#7、#9、#10 經 review 並由管理員核准，以 merge commit 合併進 `development/all` | 管理員（LYQjimmy） | ⏳ 待核准（A 已完成審查與試整合） |
| 3 | 誤開到 `main` 的 PR #4、#5、#6 關閉 | A | ✅ 已關閉（2026-12-01） |
| 4 | A/B/C/D 與 GitHub 帳號對照確認 | 使用者 | ⏳ 依 PR／Issue 推定，B 待確認（PROJECT_STATUS §3） |
| 5 | SceneController 契約定稿 | A、B | ✅ v1（INTERFACES §5） |
| 6 | Issue #8、#11 決議 | A | ✅（INTERFACES §10）；待 A 在 Issue 留言後關閉 |
| 7 | D 的 UI 原型移植 | D | ✅ PR #10 |
| 8 | 共同基準 commit 建立並公布 | A | ⏳ 條件 2 完成後 |

`development/all` → `main` 的發布（PR #2）是使用者的決定，不是 Phase 1 的前置條件。
