# 專案狀態與 AI 交接

最後更新：2026-12-01（Phase 0 完成，等待使用者確認後才進入 Phase 1）

## 1. 目前進度

| Phase | 狀態 |
| --- | --- |
| 0 專案初始化與系統架構 | ✅ 完成 |
| 1 3D 太陽系 MVP | ⏸ 未開始 |
| 2–6 | ⏸ 未開始 |

### Phase 0 已完成

- 前端骨架：Vite 8 + React 19 + TypeScript 7 + React Three Fiber 9。
- 科學層 `web/src/core/`：單位常數、時間（JD／UTC／TDB、閏秒表）、座標系（ICRF ↔ ECLIPJ2000）、float64 向量、天體型別。
- Mock 資料 `web/src/data/mockBodies.ts`：太陽、地球、月球、火星（J2000.0 日心 ICRF，經 astronomy-engine 驗證 < 1 km）。
- 渲染層 `web/src/render/`：科學→渲染唯一管線（`renderSpace.ts`）、Floating Origin、真實／展示尺度、WebGL 偵測、最小 3D 測試場景（可切換焦點與尺度）。
- 後端 `server/`：FastAPI `/api/health`、CORS、環境變數設定。
- 環境變數範例：`web/.env.example`、`server/.env.example`。
- 文件：README、AGENTS、CLAUDE、ARCHITECTURE、ROADMAP、本文件。

### 尚未實作（刻意留到後續階段）

完整太陽系、星曆計算、時間控制、鏡頭導航、AI 助手、地形、PWA Service Worker、部署。

## 2. 測試結果（2026-12-01 實際執行）

| 項目 | 指令 | 結果 |
| --- | --- | --- |
| 型別檢查 | `npm run typecheck` | ✅ 通過，0 錯誤 |
| 前端單元測試 | `npm test` | ✅ 3 檔、21 項全部通過 |
| Production Build | `npm run build` | ✅ 成功；JS 1,162 KB（gzip 319 KB），超過 500 KB 建議值 |
| 後端測試 | `pytest -q` | ✅ 2 項通過（1 項 Starlette 棄用警告，見風險） |
| 後端啟動 | uvicorn :8000，`GET /api/health` | ✅ 回傳 `{"status":"ok",...}` |
| 前端啟動 + WebGL | Vite :5173，內建瀏覽器 | ✅ WebGL 2，ANGLE / Direct3D11，RTX 5070 Laptop GPU；`__ASTRO_DEBUG__.frames` 持續增加；面板顯示後端「連線」 |
| 手動互動 | 切換焦點（火星）、尺度（真實） | ✅ 畫面正常、主控台無錯誤 |

測試涵蓋：IAU 常數、閏秒、J2000 曆元、JD 往返、座標旋轉、Mock 資料與 astronomy-engine 比對、float32 精度流失示範、Floating Origin 精度、尺度模式、軸向旋轉、WebGL 偵測（mock context）。

尚未有：E2E 自動化測試（目前 WebGL 驗證靠內建瀏覽器手動／腳本檢查）、ESLint。

## 3. 版本控制

- `main`：Phase 0 骨架初始提交 `6950d96`（之後不直接修改）。
- `claude/development`：目前工作分支。
- 無 remote，未推送。

## 4. 環境實況（與需求書不同處）

| 項目 | 需求書 | 實際偵測 |
| --- | --- | --- |
| CPU | Ryzen 7 7445HS | Ryzen 9 8940HX |
| GPU | RTX 4050 6 GB | RTX 5070 Laptop GPU |
| RAM | 16 GB | 約 15.2 GB 可用 |
| Git | — | 原本未安裝；已以 winget 安裝 2.56.1（`C:\Program Files\Git`） |
| Node / npm | — | 24.22.0 / 11.19.1 |
| Python | — | 3.15.0（唯一版本） |

效能目標仍以 RTX 4050 為基準（較低規格），以確保組員電腦也能流暢執行。

## 5. 已知問題與技術風險

| 等級 | 項目 | 說明／對策 |
| --- | --- | --- |
| 中 | Git 作者為暫代值 | 本 repo 的 commit 作者設為 `Astro Map Dev <dev@localhost>`（僅 repo 範圍）。推送到 GitHub 前請改為真實身分：`git config user.name` / `user.email`。尚未設定 remote、未推送。 |
| 中 | Python 3.15 很新 | 目前所需套件皆有 3.15 wheel；Phase 3 的 AI／embedding 套件可能尚無 wheel，屆時可能需要另裝 Python 3.12/3.13。 |
| 中 | Bundle 過大 | 1.16 MB 未拆分；Phase 1 以動態 import 拆分。 |
| 中 | 深度精度 | 已用對數深度緩衝；Phase 4 地表近距離可能需要多段 frustum。 |
| 低 | `THREE.Clock` 棄用警告 | 來自 R3F 內部，非本專案程式；等待 R3F 更新。 |
| 低 | Starlette 測試客戶端棄用警告 | 建議以 `httpx2` 取代 `httpx`；安裝新套件的動作在本次被權限阻擋，留待使用者決定。 |
| 低 | 展示尺度的放大規則 | 衛星距離 ×40 與對數半徑為暫定值；火星衛星等近距衛星在 Phase 1 需調整。 |
| 低 | 1972 年前 ΔAT | 以 10 s 近似。 |
| 低 | 光照 | 太陽點光源 `decay=0`（非物理衰減），僅為視覺效果。 |
| 低 | TypeScript 7 | 為原生（Go）版本編譯器，部分編輯器外掛可能仍綁 TS 5.x；若遇問題可降版到 5.9。 |

## 6. AI 交接備註

- 接手先讀 `AGENTS.md`；座標／單位相關修改必讀 `docs/ARCHITECTURE.md` 第 3 節。
- 所有天體位置必須經 `web/src/render/renderSpace.ts` 才能進入 Three.js。
- Mock 資料只對應 J2000.0 一個時刻；Phase 1 要新增 `web/src/ephemeris/`（星曆提供者介面 + astronomy-engine 實作），並以它取代 `SceneCanvas.tsx` 中直接使用 `MOCK_STATES_J2000` 的 `lookup`。
- `.claude/launch.json` 已設定 `api` 與 `web` 兩個開發伺服器。

## 7. 下一步：Phase 1 計畫（待使用者確認）

1. 建立 `ephemeris/` 介面：`getState(bodyId, jdTdb): StateVector`，以 astronomy-engine 實作，並與 JPL Horizons 抽樣值寫比對測試。
2. 擴充天體目錄：八大行星、冥王星、月球與主要衛星（物理常數 JSON）。
3. 引入 Zustand：`simTimeJdTdb`、`timeRate`、`focusId`、`scaleMode`；建立 Command API 雛形。
4. 時間控制 UI：播放／暫停、倍速、日期跳轉。
5. 軌道線：取樣一個週期的位置，經 renderSpace 管線繪製（注意 Floating Origin 下軌道線也要相對焦點）。
6. 聚焦與飛行補間、點選天體、資訊面板。
7. 行星貼圖（NASA 公有領域 2K）、bundle 拆分。
8. 驗收：見 `ROADMAP.md` Phase 1。
