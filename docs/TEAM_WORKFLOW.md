# 團隊協作流程（四人平行開發）

本文件定義分工、目錄權限、共用介面與 Git／GitHub 流程。所有成員與其 AI Agent 開工前必讀。

## 1. 分工

| 成員 | 範圍 | 分支前綴 |
| --- | --- | --- |
| **A** | 系統架構、共用介面、狀態管理、後端框架、AI Agent、GitHub 整合、依賴套件 | `feature/core-pN` |
| **B** | 3D 渲染、太陽系場景、鏡頭與自由飛行、星球地形 | `feature/3d-pN` |
| **C** | NASA/JPL 資料、天文運算（星曆）、RAG 知識庫 | `feature/data-pN` |
| **D** | UI/UX、操作介面、品質測試（含 E2E） | `feature/ui-pN` |

`N` 為目前 Phase 編號（例：Phase 1 → `feature/3d-p1`）。

## 2. 目錄權限

「擁有」= 可自由修改；「唯讀」= 只能 import，需要變更請開 Issue 給 A。

| 路徑 | 擁有者 | 說明 |
| --- | --- | --- |
| `web/src/core/` | A | 單位、時間、座標系、向量、天體型別（**共用型別**） |
| `web/src/contracts/` | A | 跨模組介面：星曆、Command、REST DTO、場景 props（**共用介面**） |
| `web/src/app/` | A | 全域 store（Zustand）、模擬時鐘 |
| `web/src/services/` | A | 後端 API 客戶端 |
| `web/src/mocks/` | A | Mock 星曆、Mock 天體 |
| `web/src/App.tsx`、`main.tsx` | A | 組裝根，只接線不寫業務邏輯 |
| `web/src/render/`、`web/src/terrain/`（新建） | B | 場景、Floating Origin 管線、鏡頭、地形 |
| `web/src/ephemeris/`、`web/src/data/`（新建） | C | 前端星曆實作、天體目錄 |
| `web/src/ui/`、`web/src/styles.css`、`web/e2e/`（新建） | D | 介面元件、樣式、E2E 測試 |
| `server/app/main.py`、`config.py`、`schemas.py`、`fixtures.py` | A | 後端組裝、設定、**共用 API 格式** |
| `server/app/ai/` | A | AI Agent、Tool Calling、LLM 串接 |
| `server/app/astro/` | C | 天體目錄、星曆（Horizons、Skyfield） |
| `server/app/rag/`、`server/knowledge/`（新建） | C | 知識庫文件、檢索 |
| `server/tests/test_<模組>.py` | 各模組擁有者 | 測試檔與被測模組同一擁有者；`test_contracts.py`、`test_health.py` 為 A |
| `shared/fixtures/` | A（格式）＋各資料負責人（內容） | 前後端共用測試資料；改欄位要找 A，增加資料列可自行提交 |
| `web/package.json`、`package-lock.json`、`server/requirements*.txt` | A | **依賴套件**：需要新套件請開 Issue |
| `vite.config.ts`、`tsconfig.json`、`.github/`、根目錄設定 | A | 建置與 CI |
| `docs/ARCHITECTURE.md`、`docs/TEAM_WORKFLOW.md`、`AGENTS.md`、`CLAUDE.md` | A | |
| `docs/PROJECT_STATUS.md` | 全員 | 各自只更新自己模組的段落 |

例外：`renderSpace.ts`（科學→渲染管線）由 B 擁有，但修改尺度或座標規則前需在 PR 中標記 A 審查。

## 3. 共用介面（不必等待他人即可開發）

### 3.1 前端模組接點

| 介面 | 檔案 | 實作方 | 使用方 | 目前替代品 |
| --- | --- | --- | --- | --- |
| `EphemerisProvider` | `contracts/ephemeris.ts` | C（`ephemeris/index.ts` 的 `createEphemerisProvider()`） | B、D、A | `MockEphemerisProvider`：Mock 圓軌道，會隨時間移動 |
| `SceneViewProps` | `contracts/scene.ts` | B（`render/SceneCanvas.tsx`） | A（App） | 現有最小場景 |
| `Command` + `parseCommand` | `contracts/commands.ts` | A（`app/store.ts` 的 `dispatch`） | D（UI）、A（AI） | 已實作 |
| `useAppStore` | `app/store.ts` | A | B、D | 已實作：`simTimeJdTdb`、`timeRateDaysPerSecond`、`paused`、`focusId`、`selectedId`、`scaleMode` |
| REST DTO | `contracts/api.ts` + `services/api.ts` | A | D、B | 已實作，連 Mock 後端 |

規則：

- 所有狀態變更走 `dispatch(command)`；UI 不直接 `setState`。
- 3D 場景只透過 props 取得資料，點選天體呼叫 `onSelectBody`。
- 星曆 `getState(bodyId, jdTdb)` 必須同步且無副作用（每幀呼叫）；回傳日心 ICRF、km。

### 3.2 後端 REST API（JSON 為 camelCase；啟動後 `/docs` 可互動測試）

| 方法 | 路徑 | 回應 | 實作 | 目前狀態 |
| --- | --- | --- | --- | --- |
| GET | `/api/health` | `HealthResponse` | A | ✅ 正式 |
| GET | `/api/bodies` | `BodiesResponse` | C | Mock（fixture） |
| GET | `/api/ephemeris?body=earth&jdTdb=2451545` | `EphemerisResponse` | C | Mock（任意時刻回傳 J2000 位置） |
| GET | `/api/knowledge/search?q=火星&k=3` | `KnowledgeSearchResponse` | C | Mock（關鍵字比對） |
| POST | `/api/ai/chat` `{message, context?}` | `ChatResponse {reply, commands, sources, engine}` | A | Mock（規則式，不呼叫 LLM） |

後端介面：`astro/provider.py` 的 `EphemerisProvider`（Protocol）、`rag/knowledge.py` 的 `KnowledgeBase`（Protocol）。C 實作新類別後只需修改 `get_provider()`／`get_knowledge_base()`。

### 3.3 共用測試資料 `shared/fixtures/`

| 檔案 | 內容 | 使用者 |
| --- | --- | --- |
| `bodies.json` | 4 個天體的物理常數與 J2000 位置 | 前端 Mock、後端 Mock、測試 |
| `knowledge.json` | RAG 示範段落（含 NASA 出處） | 後端 Mock 知識庫 |
| `agent_cases.json` | 自然語言 → Command 測試案例 | 後端 Agent 測試、前端 `parseCommand` 測試、D 的 QA |

## 4. Git 與 GitHub 流程

### 4.1 分支

| 分支 | 用途 | 誰可以寫入 |
| --- | --- | --- |
| `main` | 穩定版本 | 只透過經審查的 PR（從 `development/all`） |
| `development/all` | 共同整合 | 只透過 PR，不直接 push |
| `feature/<模組>-pN` | 個人開發 | 該模組擁有者 |

### 4.2 每個 Phase 的標準流程

```powershell
# 1. 同步整合分支
git fetch origin
git switch development/all
git pull --ff-only origin development/all

# 2. 從基準 commit 建立自己的分支（以 B、Phase 1 為例）
git switch -c feature/3d-p1

# 3. 開發 → 測試（見 4.3）→ 提交
git add <只加自己負責的檔案>
git commit -m "feat(3d): 加入行星軌道線"

# 4. 推送並建立 PR（目標 development/all）
git push -u origin feature/3d-p1
gh pr create --base development/all --fill
```

開發期間若 `development/all` 有新進度：`git fetch origin; git merge origin/development/all`（**不要 rebase 已推送的分支、不要 force push**）。

### 4.3 PR 前必須通過

```powershell
cd web; npm run typecheck; npm test; npm run build
cd ..\server; .\.venv\Scripts\python.exe -m pytest -q
```

GitHub Actions（`.github/workflows/ci.yml`）會在 PR 上自動執行同樣檢查。

### 4.4 禁止事項

- 直接 push 或修改 `main`、`development/all`；自行合併 PR；`git push --force`。
- 修改不屬於自己的目錄（含共用型別、依賴套件、核心架構）。
- 提交 `.env`、API Key、憑證、`node_modules/`、`.venv/`、大型星曆檔（`*.bsp`）。
- 擅自進入下一個 Phase；重新初始化專案。
- 虛構測試結果。

### 4.5 跨模組變更

1. 在 GitHub 開 Issue，使用範本「介面／跨模組變更申請」，指派 A。
2. 等待期間，在自己的模組內用暫時的轉接層（adapter）或 Mock 繼續開發，並在 PR 註明依賴的 Issue。
3. A 修改共用介面後，在 Issue 中回覆對應 commit，各成員 merge `development/all` 取得更新。

### 4.6 Commit 與 PR 規範

- Commit：`<type>(<scope>): <摘要>`；type ∈ `feat` `fix` `docs` `test` `refactor` `chore`；scope ∈ `core` `3d` `data` `ui`。
- PR 標題同 commit 格式；內容依 PR 範本填寫測試結果與影響範圍。
- 一個 PR 只做一件事，盡量 < 500 行變更。

## 5. AI Agent（Claude API 等）使用注意

- 每位成員的 Agent 開工前讀：`AGENTS.md` → 本文件 → `docs/PROJECT_STATUS.md` → 與任務相關的 `docs/ARCHITECTURE.md` 章節。
- 給 Agent 的指令需寫明：成員代號（A/B/C/D）、Phase、分支名稱、只可修改的目錄。
- Agent 不得修改權限表以外的檔案；發現需要時，產出 Issue 草稿交由成員提交。
- Claude API 金鑰只放在自己電腦的環境變數，不寫進 repo。
