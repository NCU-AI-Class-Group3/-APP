# TEAM_WORKFLOW — 分工、目錄權限與交付標準

四人以各自的 AI Agent 平行開發。本文件定義**誰負責什麼、能改哪裡、交付什麼**。
分支與 PR 流程見 [CONTRIBUTING.md](../CONTRIBUTING.md)；介面細節見 [INTERFACES.md](INTERFACES.md)。

## 1. 角色與責任

| 成員 | 分支 | 責任 | 主要介面（實作／提供） |
| --- | --- | --- | --- |
| **A** 架構 | `development/core` | 系統架構、技術選型、共用型別與介面、全域狀態、後端框架、AI Agent（Tool Calling、LLM 串接）、GitHub 管理與 PR 合併、系統整合 | `contracts/*`、`app/store.ts`、`services/api.ts`、`schemas.py`、`/api/ai/chat` |
| **B** 3D | `development/3d` | 3D 渲染、太陽系場景、軌道線、鏡頭與自由飛行、星球地形、渲染效能 | 實作 `SceneViewProps`（`render/SceneCanvas.tsx`） |
| **C** 資料 | `development/data` | NASA/JPL/ESA 資料取得與驗證、星曆與天文運算、天體目錄、RAG 知識庫內容與檢索、題庫內容 | 實作 `EphemerisProvider`（前端、後端）、`KnowledgeBase`、`/api/bodies`、`/api/ephemeris`、`/api/knowledge/search` |
| **D** UI/QA | `development/ui` | UI/UX、操作介面（搜尋、資訊面板、時間控制、AI 對話框）、樣式、無障礙、E2E 與整體品質測試 | 只透過 store 與 `dispatch(Command)` 操作狀態 |

## 2. 目錄權限

「擁有」＝可自由修改；其他人只能 import／閱讀，需要變更請開 Issue 給 A（[CONTRIBUTING.md](../CONTRIBUTING.md) §5）。

| 路徑 | 擁有者 |
| --- | --- |
| `web/src/core/`、`web/src/contracts/`、`web/src/app/`、`web/src/services/`、`web/src/mocks/`、`web/src/App.tsx`、`web/src/main.tsx` | A |
| `web/src/render/`、`web/src/terrain/`（新建）、`web/public/textures/`（新建） | B |
| `web/src/ephemeris/`、`web/src/data/`（新建） | C |
| `web/src/ui/`、`web/src/styles.css`、`web/e2e/`（新建） | D |
| `server/app/main.py`、`config.py`、`schemas.py`、`fixtures.py`、`server/app/ai/` | A |
| `server/app/astro/`、`server/app/rag/`、`server/knowledge/`（新建）、`server/scripts/`（新建，資料下載） | C |
| `server/tests/test_<模組>.py` | 該模組擁有者（`test_contracts.py`、`test_health.py` 為 A） |
| `shared/fixtures/` | 結構：A；內容：`bodies.json`、`knowledge.json` 為 C，`agent_cases.json` 為 A |
| `web/package.json`、`package-lock.json`、`server/requirements*.txt`、`vite.config.ts`、`tsconfig.json`、`.github/`、根目錄設定 | A |
| `README.md`、`AGENTS.md`、`CLAUDE.md`、`CONTRIBUTING.md`、`docs/ARCHITECTURE.md`、`INTERFACES.md`、`TEAM_WORKFLOW.md` | A |
| `docs/PRD.md`、`GDD.md`、`ROADMAP.md`、`TEST_PLAN.md` | A 維護，全員可提 PR 修改自己相關的段落 |
| `docs/DATA_SOURCES.md` | C |
| `docs/PROJECT_STATUS.md` | 全員，只更新自己模組的段落 |

例外：`web/src/render/renderSpace.ts`（科學→渲染座標管線）由 B 擁有，但修改尺度或座標規則的 PR 需 A review。

## 3. 不必等待他人的開發方式

| 你是 | 你依賴的東西 | 現在可用的替代品 |
| --- | --- | --- |
| B | 真實星曆（C） | `createEphemerisProvider()` 回傳的 Mock 圓軌道（會隨時間移動） |
| B | 時間／焦點／尺度（A、D） | `useAppStore`；可在瀏覽器主控台 `dispatch` 測試 |
| C | 後端框架（A） | `astro/provider.py`、`rag/knowledge.py` 的 Protocol 與 Mock，直接替換 `get_provider()`／`get_knowledge_base()` |
| D | 天體資料（C）、AI（A） | `provider.listBodies()`、Mock `/api/ai/chat`（規則式）、`/api/knowledge/search` |
| A | 星曆、知識庫（C） | 後端 Mock provider 與 Mock 知識庫 |

## 4. 各 Phase 交付標準

每個 Phase 結束時，各成員必須：

1. `development/<模組>` 上的測試、型別檢查、建置全部通過，CI 綠燈。
2. 建立 PR 到 `development/all`，描述填寫實際測試結果。
3. 更新 `docs/PROJECT_STATUS.md` 自己的段落：完成項目、未完成項目、已知問題。
4. 不得包含其他成員目錄的變更（A 整合時除外）。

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
