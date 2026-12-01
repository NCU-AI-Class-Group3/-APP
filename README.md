# 天文地圖 Astro Map

國立中央大學「AI 人工智慧導論」四人團隊專題。目標是結合 3D 太陽系模擬、真實 NASA／JPL 天文資料與 AI Agent 的網頁天文探索平台（靈感來自 NASA Eyes、Google Earth、SpaceEngine）。

> **目前進度：Phase 0（專案初始化）完成。** 目前只有最小 3D 測試場景與 Mock 資料，尚無完整太陽系、AI 助手或地形。詳見 [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md)。

## 技術組合

| 層 | 技術 |
| --- | --- |
| 前端 | Vite + React 19 + TypeScript + React Three Fiber（Three.js） |
| 天文計算（前端） | 自有 `core/` 模組 + [astronomy-engine](https://github.com/cosinekitty/astronomy)（MIT） |
| 後端（選用） | Python FastAPI（Phase 2 起加入 Skyfield、JPL Horizons 快取；Phase 3 起加入 RAG／本機 LLM） |
| 測試 | Vitest（前端）、pytest（後端） |

架構與科學規範見 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，各階段需求見 [docs/ROADMAP.md](docs/ROADMAP.md)。

## 環境需求

- Node.js ≥ 20（開發時使用 24.x）
- Python ≥ 3.11（開發時使用 3.15）
- 支援 WebGL 2 的瀏覽器（Chrome / Edge / Firefox 最新版，需開啟硬體加速）

## 安裝

```powershell
# 前端
cd web
npm install
Copy-Item .env.example .env.local

# 後端（另開終端機）
cd server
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
```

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

- 分支：`main`（穩定）← `development/all`（整合）← `feature/{core,3d,data,ui}-pN`（個人）。
- 分工、目錄權限、共用介面與 PR 流程：[docs/TEAM_WORKFLOW.md](docs/TEAM_WORKFLOW.md)。
- AI Agent（Claude Code、Codex 等）接手前請先讀 [AGENTS.md](AGENTS.md) 與 [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md)。
