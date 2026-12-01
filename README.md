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

```
web/                 前端（Vite + React + R3F）
  src/core/          科學計算層：單位、時間、座標系、向量、型別（不依賴 Three.js）
  src/data/          天體資料（Phase 0 為 Mock）
  src/render/        渲染層：科學→渲染座標轉換、Floating Origin、3D 場景
  src/services/      後端 API 呼叫
server/              後端（FastAPI）
  app/               API 程式
  tests/             pytest
docs/                架構、路線圖、進度文件
AGENTS.md            跨 AI Agent 共用開發規範
CLAUDE.md            Claude Code 專用補充（引用 AGENTS.md）
```

## 團隊協作

- 主要開發分支：`claude/development`；`main` 只合併經驗收的版本。
- AI Agent（Claude Code、Codex 等）接手前請先讀 [AGENTS.md](AGENTS.md) 與 [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md)。
