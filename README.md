# 天文地圖 Astro Map

國立中央大學「AI 人工智慧導論」第六組專題（Repository：[`NCU-AI-Class-Group6/-APP`](https://github.com/NCU-AI-Class-Group6/-APP)，私人）。結合 3D 太陽系模擬、真實 NASA／JPL／ESA 天文資料與 AI 導覽的網頁天文教育平台。需求來源為小組期中提案，見 [docs/PRD.md](docs/PRD.md)。

> **目前進度：v0.2.0-beta 發布候選。** 保留 Phase 1 太陽系探索功能，並整合 Phase 2A AI 問答、引用與資料不足拒答。雲端 AI 預設關閉；無可用模型時使用規則式回答。發佈與功能限制見 [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) 及 [部署指南](docs/DEPLOYMENT.md)。

## 技術組合

| 層 | 技術 |
| --- | --- |
| 前端 | Vite + React 19 + TypeScript + React Three Fiber（Three.js） |
| 天文計算（前端） | 自有 `core/` 模組 + [astronomy-engine](https://github.com/cosinekitty/astronomy)（MIT） |
| 狀態管理 | Zustand（所有變更經 Command） |
| 後端 | Python FastAPI（BM25 知識檢索、Gemini／Ollama 選用；預設雲端關閉並支援規則式降級） |
| 測試／CI | Vitest、pytest、GitHub Actions |

## 文件

| 文件 | 內容 |
| --- | --- |
| [docs/PRD.md](docs/PRD.md) | 產品需求與驗收標準 |
| [docs/GDD.md](docs/GDD.md) | 互動、鏡頭、任務設計 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 技術選型、模組架構、科學規範（單位、座標、時間、浮點精度） |
| [docs/INTERFACES.md](docs/INTERFACES.md) | 共用型別、Command、REST API |
| [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) | 天文資料來源與授權 |
| [docs/TEST_PLAN.md](docs/TEST_PLAN.md) | 測試層級（L1–L7）、驗收標準 |
| [docs/SCIENTIFIC_VALIDATION.md](docs/SCIENTIFIC_VALIDATION.md) | 科學驗證彙整、精度與適用範圍 |
| [docs/PHASE0_ACCEPTANCE.md](docs/PHASE0_ACCEPTANCE.md) | Phase 0 共同驗收結果 |
| [docs/TECHNICAL_DEBT.md](docs/TECHNICAL_DEBT.md) | 技術債與處理階段 |
| [docs/PHASE1_PLAN.md](docs/PHASE1_PLAN.md)、[docs/handoff/](docs/handoff/) | Phase 1 計畫與各成員提示詞 |
| [docs/TEAM_WORKFLOW.md](docs/TEAM_WORKFLOW.md) | 分工、目錄權限、交付標準 |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 分支、提交、PR 流程 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 階段時程 |
| [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) | 目前進度、測試結果、交接 |
| [AGENTS.md](AGENTS.md)、[CLAUDE.md](CLAUDE.md) | AI Agent 開發規範 |

## 環境需求

- Node.js ≥ 20（開發時使用 24.x）
- Python ≥ 3.11（開發時使用 3.15，CI 使用 3.13）
- Git（GitHub CLI 為選用）
- 支援 WebGL 2 的瀏覽器（Chrome / Edge / Firefox 最新版，需開啟硬體加速）

## 安裝

```powershell
git clone https://github.com/NCU-AI-Class-Group6/-APP.git astronomy-map
cd astronomy-map

# 前端
cd web
npm ci
Copy-Item .env.example .env.local

# 後端
cd ..\server
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
```

## 啟動（開發模式）

```powershell
# 終端機 1：後端 http://127.0.0.1:8000/api/health
cd server
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000

# 終端機 2：前端 http://localhost:5173（/api 會由 Vite proxy 轉發到後端）
cd web
npm run dev
```

後端為選用服務：未啟動時前端仍可運作，狀態面板會顯示「離線」。

## 測試與建置

```powershell
cd web
npm run typecheck   # TypeScript 型別檢查
npm test            # Vitest 單元測試
npm run build       # 型別檢查 + Production Build（輸出 web/dist）

cd ..\server
.\.venv\Scripts\python.exe -m pytest -q

# E2E（Mock 後端，D）與真實前後端 Smoke（A）：需先安裝 Playwright Chromium
cd ..\web\e2e; npm ci; npx playwright install chromium; npx playwright test
cd ..\..\tests\smoke; npm ci; npx playwright test
```

測試分層與注意事項見 [docs/TEST_PLAN.md](docs/TEST_PLAN.md) §7。

## 目錄結構

括號內為負責成員（A 架構／後端／AI、B 3D、C 資料、D UI）。

```
web/src/
  core/          (A) 科學層：單位、時間、座標系、向量、天體型別（不依賴 Three.js）
  contracts/     (A) 跨模組共用介面：星曆、Command、REST DTO、場景 props
  app/           (A) 全域 store、模擬時鐘
  services/      (A) 後端 API 客戶端
  mocks/         (A) Mock 星曆與天體
  render/        (B) 3D 場景、科學→渲染座標管線、Floating Origin
  ephemeris/     (C) 星曆實作進入點（目前回傳 Mock）
  ui/            (D) 介面元件
server/app/
  main.py、schemas.py (A) 組裝與共用 API 格式
  ai/            (A) AI Agent（目前為規則式 Mock）
  astro/         (C) 天體目錄、星曆（目前為 Mock）
  rag/           (C) 知識庫檢索（目前為關鍵字 Mock）
shared/fixtures/ 前後端共用測試資料
docs/            架構、路線圖、協作流程、進度
.github/         CI、PR／Issue 範本
```

## 團隊協作

- 分支：`main`（穩定）← `development/all`（整合）← `development/{core,3d,data,ui}`（A/B/C/D），流程見 [CONTRIBUTING.md](CONTRIBUTING.md)。
- 分工、目錄權限、共用介面與 PR 流程：[docs/TEAM_WORKFLOW.md](docs/TEAM_WORKFLOW.md)。
- AI Agent（Claude Code、Codex 等）接手前請先讀 [AGENTS.md](AGENTS.md) 與 [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md)。

## 團隊

第六組　組員：蘇靖飛、陳秉渝、李彥慶、陳禹同（沿用原 -APP repo README）。
