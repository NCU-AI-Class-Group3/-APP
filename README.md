<div align="center">

# AstroMap · SpaceLab

### 天文地圖 × 互動式太空科學實驗室

**飛往天體、改變時間與尺度，親手探索太陽如何影響地球。**

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-0.187-20232A?logo=threedotjs)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
[![CI](https://github.com/NCU-AI-Class-Group3/-APP/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/NCU-AI-Class-Group3/-APP/actions/workflows/ci.yml)
[![Release](https://img.shields.io/badge/Release-v0.1.0-blue)](https://github.com/NCU-AI-Class-Group3/-APP/releases)
![SpaceLab](https://img.shields.io/badge/SpaceLab-RELEASE__BLOCKED-orange)

<img src="https://raw.githubusercontent.com/NCU-AI-Class-Group3/-APP/2914617946377b91182a541b8f511e70255788e9/docs/spacelab/autonomous/evidence-1222/mars-dust-clear-day8-day20-day80.jpg" alt="PR #34 火星沙塵暴從清朗到沙塵覆蓋的四個時間階段" width="1000">

<sub>最新 PR #34 開發驗證截圖：火星沙塵暴的四個階段（教學模型、SwiftShader 軟體渲染）。</sub>

[功能總覽](#功能總覽) · [最新開發成果](#最新開發成果) · [實際畫面](#實際畫面) · [太空科學實驗](#太空科學實驗) · [快速開始](#快速開始) · [品質驗證](#品質驗證)· [參賽證明]([#參賽證明](https://github.com/NCU-AI-Class-Group3/-APP/blob/main/README.md#%E5%8F%83%E5%8A%A0%E7%9A%84%E6%AF%94%E8%B3%BD))

國立中央大學｜AI 人工智慧導論｜課程專題

</div>

> [!IMPORTANT]
> **版本查核：2026-12-25（台灣時間）。** 最新正式 GitHub Release 為 v0.1.0；main 已整合 SpaceLab 開發候選功能，最新擴充 PR #34 仍為 Draft、尚未合併。SpaceLab 整體維持 **RELEASE_BLOCKED**，可在本機探索及測試，但尚未通過正式發布驗收。

## 專案簡介

AstroMap 是以科學計算為基礎的互動式 3D 天文教育平台。它讓學習者不必只透過靜態星圖認識宇宙，而能操控相機、自主飛往天體、改變模擬時間與尺度，觀察天體及其物理特性。

SpaceLab 將這套探索環境延伸至太陽物理、日地空間與太空天氣。從太陽光球、活動區及內部剖面出發，可以追蹤假設的日冕物質拋射（CME），觀察地球磁層與極光的變化，再透過模型讀數、課程實驗和 AI 學習助教理解背後的科學原理。

| 探索 | 觀察 | 實驗 | 理解 |
| :---: | :---: | :---: | :---: |
| 自由飛行與天體導航 | 星曆、太陽波段、物理資訊 | 控制參數、比較日地情境 | 公式、資料依據、助教與練習 |

## 版本與開發狀態

| 版本／分支 | 目前狀態 |
| --- | --- |
| [v0.1.0 — Solar System Explorer](https://github.com/NCU-AI-Class-Group3/-APP/releases/tag/v0.1.0) | 2026-12-03 正式發布的基礎探索版 |
| v0.2.0-beta | 前端 package.json 的版本號；不是另一次已發布的 GitHub Release |
| [main](https://github.com/NCU-AI-Class-Group3/-APP/tree/main) | 已整合 SpaceLab 開發候選；查核時 HEAD 為 [4693513](https://github.com/NCU-AI-Class-Group3/-APP/commit/46935138d837031f9864b45ec0168fa1b09517e3) |
| [Draft PR #34](https://github.com/NCU-AI-Class-Group3/-APP/pull/34) | 最新後續 E–L 擴充與修復；HEAD [2914617](https://github.com/NCU-AI-Class-Group3/-APP/commit/2914617946377b91182a541b8f511e70255788e9)，未合併 |
| SpaceLab 正式發布 | **RELEASE_BLOCKED**；待獨立驗收與審查，請勿直接部署候選版 |

## 功能總覽

以下為 main 已整合的開發候選功能；不代表所有項目已通過正式產品驗收。

| 領域 | 目前功能 |
| --- | --- |
| 3D 天文探索 | 擴充目錄共 50 個天體，涵蓋太陽、行星、衛星、矮行星、小行星及彗星；搜尋、環繞、追蹤、飛往目標 |
| 六自由度飛行 | 前後、左右、升降、俯仰、偏航及滾轉；速度調整、煞停、最近天體資訊及觀察位置收藏 |
| 時間與尺度 | 日期、時間倍率、播放、暫停、倒轉；真實尺度與展示尺度；定量結果不以展示比例推算 |
| 沉浸式探索 | 科學、教學、沉浸與電影模式；太陽系全景、土星環、日地空間及主題運鏡 |
| 太陽觀測 | 動態程序化光球、黑子、色球、日珥、日冕；白光／Hα／EUV 合成外觀、活動區與可操作內部剖面 |
| 日地事件 | 啟動並跟隨教學 CME，查看磁層頂、磁力線及極光橢圓；主世界與實驗頁共享事件時間 |
| 科學實驗 | 3D 舞台、參數控制、圖表、模型讀數、公式與來源說明；具 2D 版面備援 |
| AI 學習助教 | 場景依據、確定性計算、受控導航、知識檢索、A/B 比較及練習提示 |
| 課程與學習紀錄 | 8 個模組、3 個層級、15 個實驗入口、96 道自我檢核題幹；本機進度及選用教師題庫 |

## 最新開發成果

### PR #34：搜尋、尺度切換與 SpaceLab E–L

2026-12-22 提交，目前仍待審查。**下列成果只屬於 PR #34 候選分支，不列為 main 已完成的修復。**

| 更新 | 候選版成果 |
| --- | --- |
| BUG-01：擴充天體搜尋 | 修正延遲載入目錄後搜尋及清單未同步；加入載入狀態、自動重試及訂閱機制 |
| BUG-02：尺度切換相機 | 以天體為錨點換算相機距離，切換尺度時保留目標、方向及構圖，不改動物理數值 |
| 導航 | 統一導航狀態，改道時取消前一航程；返回與書籤還原機位 |
| 太陽外觀 | 修正 Low 畫質 Hα／EUV 疊加時的規則網點；日冕紋理 V-01～V-05 仍未解 |
| 天體目錄 | 冥衛二至冥衛五改為冥王星—凱倫質心軌道，使用 JPL Horizons 向量擬合；補充三顆衛星同步自轉 |
| 日地事件與課程 | 主世界事件時間軸，與實驗頁共享時間及參數；15 個課程實驗連結對應的世界視角 |
| 行星環境 | 新增火星沙塵暴教學模組，可調整強度與時間；其他行星環境尚未完成 |
| 學習助教 | 多步驟計畫預覽、確認、取消及復原；預測題不修改實驗狀態，檢查操作宣稱 |
| 效能 | 全頁面板遮住場景時暫停 3D 繪製；新增真 GPU 量測腳本，尚無本輪硬體驗收結果 |

完整實作、測試證據與限制：[2026-12-22 E–L 開發報告](https://github.com/NCU-AI-Class-Group3/-APP/blob/2914617946377b91182a541b8f511e70255788e9/docs/spacelab/autonomous/1222_BUGFIX_AND_E_TO_L_REPORT.md)。

## 實際畫面

以下採用儲存庫內可追溯的真實執行截圖，不使用 AI 生圖替代產品畫面。每張圖片以固定 commit 連結，避免分支更新後資料混淆。

### 最新候選版：火星沙塵暴（PR #34）

封面截圖由左至右為清朗、Day 8、Day 20、Day 80。2026-12-22 開發驗證截圖（SwiftShader 軟體渲染）；沙塵變化為教學模型。[查看原始圖檔](https://github.com/NCU-AI-Class-Group3/-APP/blob/2914617946377b91182a541b8f511e70255788e9/docs/spacelab/autonomous/evidence-1222/mars-dust-clear-day8-day20-day80.jpg)。

### 最新候選版：太陽波段修復（PR #34）

<div align="center">
<img src="https://raw.githubusercontent.com/NCU-AI-Class-Group3/-APP/2914617946377b91182a541b8f511e70255788e9/docs/spacelab/autonomous/evidence-1222/sun-overlay-low-before-after.jpg" alt="左 Hα、右 EUV；上排修復前出現網點，下排修復後網點消除" width="600">
</div>

<sub>左：Hα；右：EUV。上排修復前，下排修復後。Low 畫質、軟體渲染；顏色為合成示意，不代表實際觀測影像。</sub>

### 最新候選版：真實與展示尺度切換（PR #34）

[![木星環繞切換與自由飛行相機修復前後對照](https://raw.githubusercontent.com/NCU-AI-Class-Group3/-APP/2914617946377b91182a541b8f511e70255788e9/docs/spacelab/autonomous/evidence-1222/bug02-scale-before-after.jpg)](https://github.com/NCU-AI-Class-Group3/-APP/blob/2914617946377b91182a541b8f511e70255788e9/docs/spacelab/autonomous/evidence-1222/bug02-scale-before-after.jpg)

<sub>同組左為展示尺度、右為真實尺度。包含木星環繞及自由飛行修復前後；驗證的是相機行為，不是行星材質品質。</sub>

> 上述三組均取自最新 PR #34 的實際驗證證據。目前儲存庫尚無本輪全部實驗室、全景及助教界面的完整最新 GPU 截圖，因此不以早期基準圖冒充最新版本。較早的真 GPU 太陽細節實拍另見 [P1C.1 歷史截圖集](https://github.com/NCU-AI-Class-Group3/-APP/tree/46935138d837031f9864b45ec0168fa1b09517e3/docs/spacelab/p1c1/screenshots)。

## 太空科學實驗

SpaceLab 的八個課程主題涵蓋從太陽到地球的物理過程。課堂設計參考本課程相關教材，並將物理方程、模型假設、示意動畫及來源分開呈現。

| 學習模組 | 可探索的內容 |
| --- | --- |
| M1 太陽內部 | 核心、輻射層、對流層、Model S 剖面、核融合與能量傳遞 |
| M2 太陽大氣 | 光球、色球、日冕、黑子與日珥；多波段合成外觀 |
| M3 太陽磁場與活動週期 | 較差自轉、活動區磁場、蝴蝶圖、閃焰與 CME 起始 |
| M4 太陽風與日球層 | Parker 太陽風、臨界面、Parker 螺旋、CME 傳播 |
| M5 地球磁層 | 弓形震波、磁層頂壓縮、L-shell、磁鏡與帶電粒子運動 |
| M6 地磁擾動與極光 | 粒子沉降、極光橢圓、發射線與地磁活動概念 |
| M7 電離層 | Chapman 電子密度、電漿頻率、電波折返／穿透及赤道噴泉示意 |
| M8 太空天氣 | CME 傳播、假設抵達條件、磁層響應及相關影響鏈 |

六個沉浸式 3D 實驗頁提供播放、暫停、重播、時間軸、參數控制與模型卡；部分粒子尺度動畫仍在獨立實驗頁，而非主世界。

### 從太陽一路探索到地球

```mermaid
flowchart LR
    A["太陽活動區"] --> B["教學 CME 啟動"]
    B --> C["日球層傳播"]
    C --> D["地球磁層響應"]
    D --> E["極光／電離層"]
    E --> F["比較參數與模型讀數"]
```

可調整 CME 初始速度、背景太陽風、密度及 IMF Bz 等條件，比較教學情境。這些結果不是即時太空天氣預報，亦不是完整的 MHD 電漿模擬。

## AI 學習助教

助教以場景資訊、可重現的物理計算及知識檢索為依據，語言模型並不直接決定天體位置或修改物理狀態。

- **情境問答**：根據天體、模擬時間、事件與實驗條件回答，並附依據。
- **場景操作**：支援的導航及參數調整可預覽後執行；PR #34 另外強化多步驟計畫及操作查核。
- **模型計算**：用現有方程與資料回答距離、光行時、Parker 螺旋、動壓等受支援問題。
- **教學模式**：情境比較、練習、逐步提示與本機錯題紀錄；教師題庫未設定時不產生正式成績。
- **明確降級**：Gemini 雲端預設關閉，Ollama 選用；無模型時使用規則式回答。後端離線時保留前端支援的場景操作及讀數，但後端問答與出題等功能受限。

可嘗試：「帶我去火星」、「切到 Hα」、「展開太陽內部剖面」、「為什麼磁層會內縮？」。

**限制：** 目前仍未通過獨立 K3 語義品質評分；自動化規則層測試不能等同 LLM 對任意自然語言問題的正確率。

## 快速開始

### 環境需求

- Git、**Node.js 24.x**（與 CI 一致；前端套件宣告 Node.js >=20，但新工具鏈建議使用 CI 版本）
- Python 3.13（與 CI 一致；如需完整後端）
- 支援 WebGL 的 Chrome 或 Microsoft Edge；實驗頁具 2D 備援，但不保證所有裝置皆可正常呈現完整 3D。

### 1. 下載專案

```bash
git clone https://github.com/NCU-AI-Class-Group3/-APP.git astromap
cd astromap
```

預設下載 main。若僅需已發布的基礎版本：

```bash
git switch --detach v0.1.0
```

若要測試最新 PR #34（未合併候選版，非正式發布）：

```bash
git fetch origin claude/peaceful-edison-6cy3bw
git switch --detach 2914617946377b91182a541b8f511e70255788e9
```

以下安裝與操作以 SpaceLab 候選版為主；v0.1.0 功能不同。

### 2. 啟動前端

```bash
cd web
npm ci
npm run dev
```

在瀏覽器開啟終端顯示的網址（通常為 <http://localhost:5173>）。如果 Windows PowerShell 阻擋 npm.ps1，可使用 `npm.cmd ci`、`npm.cmd run dev`。

### 3. 啟動後端（選用）

在另一個終端機，從專案根目錄開始：

**Windows PowerShell**

```powershell
cd server
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

**macOS / Linux**

```bash
cd server
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
test -f .env || cp .env.example .env
.venv/bin/python -m uvicorn app.main:app --reload --port 8000
```

前端開發模式會將 /api 轉發至 FastAPI。健康檢查：<http://127.0.0.1:8000/api/health>。

預設 BM25 檢索不需付費 API 或下載大型模型。需要本機 Ollama 時，依 [server/.env.example](server/.env.example) 設定；雲端模型預設保持關閉。不要在 VITE_*、Git 或公開題庫放入任何金鑰與私有答案。

## 操作指南

| 操作 | 用法 |
| --- | --- |
| 飛往天體 | 由天體清單或探索世界輸入名稱，選取／飛往目標 |
| 環繞與縮放 | 拖曳場景旋轉視角、滾輪縮放 |
| 自由飛行 | F 進入或離開；Esc 可退出；W/S 前後、A/D 左右、E/Q 升降、Z/C 滾轉 |
| 飛行輔助 | Shift 加速、- / = 調速、R 復位、T 對準、X 煞停 |
| 時間與尺度 | 底部播放列與尺度切換；main 的跨尺度相機已知問題由 PR #34 修正 |
| 太陽觀測 | 選取太陽 → 太陽觀測 → 波段、活動區或剖面 |
| 科學實驗 | 上方 SpaceLab 實驗室；選取太陽或地球亦可進入對應實驗 |
| AI 助教 | 右下角助教面板；查看回答依據、操作預覽或練習 |

更多操作與 7／10 分鐘展示流程：[SpaceLab 使用指南](docs/spacelab/autonomous/USER_GUIDE.md)。

## 技術架構

```mermaid
flowchart TD
    U["使用者"] --> UI["React / TypeScript 介面"]
    UI --> State["Zustand / Command"]
    State --> Core["星曆與天體目錄"]
    State --> LAB["SpaceLab 科學模型"]
    Core --> Render["Three.js / GLSL 3D 渲染"]
    LAB --> Render
    UI --> API["FastAPI"]
    API --> RAG["BM25 知識檢索與證據"]
    API --> Tutor["學習助教 / 受控指令"]
    RAG --> Tutor
    Tutor -. 選用 .-> LLM["Ollama / Gemini"]
    Tutor --> UI
```

| 層級 | 技術 |
| --- | --- |
| 前端 | React 19、TypeScript 7、Vite 8、Zustand 5 |
| 3D | Three.js 0.187、WebGL、GLSL |
| 天文計算 | Astronomy Engine、共用天體目錄、自有星曆／座標／尺度模組 |
| 太空物理 | Parker、Shue、DBM、Chapman、Boris／RK4 等近似或數值方法 |
| 後端 | Python、FastAPI |
| AI | BM25、規則式降級、證據檢查、選用 Gemini／Ollama |
| 測試 | Vitest、pytest、Playwright、GitHub Actions |
| 部署配置 | Docker、Render、Cloudflare Pages 前端備援；候選版仍禁止正式部署 |

主要目錄：

```text
web/                 前端應用
  src/core/          基礎科學計算
  src/ephemeris/     星曆
  src/render/        3D 渲染與相機
  src/world/         天體目錄與探索
  src/spacelab/      實驗室與課程
  src/science/       科學模型
  src/assistant/     學習助教
  src/ui/            使用者介面
  e2e/               對端測試
server/              FastAPI、AI、RAG、科學與評量服務
shared/              共用資料及契約
tests/smoke/         真實前後端整合測試
docs/                技術、資料來源、模型與驗收文件
```

## 科學準確性及資料來源

- 核心星曆使用 [Astronomy Engine](https://github.com/cosinekitty/astronomy)，並以 JPL Horizons 進行抽樣比對；擴充天體部分使用近似軌道要素。
- 天體物理參數與相關資料參考 NASA、JPL、NAIF 等來源；來源與查證狀態見 [資料來源](docs/DATA_SOURCES.md)。
- 顯示的軌道線為近似視覺引導，不保證受攝動的真實軌道嚴格閉合。
- 模型以概念、近似、觀測、模擬等層級區分；程序化太陽、合成 Hα/EUV、粒子流及部分天體外觀均不得當成實測影像。
- 部分天體參數仍為示意值，例如候選報告列出的鬩神星、妊神星及鳥神星半徑。離參考曆元愈遠，近似位置誤差可能愈大。
- 尚未接入即時太空天氣觀測資料，不用於航天導航、作業預報或研究級高精度模擬。

詳見 [科學驗證](docs/SCIENTIFIC_VALIDATION.md) 與 [模型限制](docs/spacelab/autonomous/MODEL_LIMITS.md)。

## 品質驗證

### GitHub CI（遠端工作狀態）

| 版本 | CI 證據 |
| --- | --- |
| main 最新 HEAD 4693513 | [Run 51807621614](https://github.com/NCU-AI-Class-Group3/-APP/actions/runs/51807621614)；11/11 jobs PASS（文件最終查核） |
| main 程式基準 dcfc7fc | [Run 50604937635](https://github.com/NCU-AI-Class-Group3/-APP/actions/runs/50604937635)：11/11 jobs PASS |
| PR #34 HEAD 2914617 | [Run 51010631145](https://github.com/NCU-AI-Class-Group3/-APP/actions/runs/51010631145)：11/11 jobs PASS |

自 dcfc7fc 至查核時 main HEAD 的比較只涉及 README.md 與 blank 文件路徑，並非新增產品功能。遠端 CI 包含前端、後端、Docker、安全掃描、真實 API Smoke 與六片 Chromium Mock E2E。

### PR #34 的最新開發測試結果

以下數據來自 PR #34 隨附的 2026-12-22 報告；其受測程式碼為 77159e7，後續為文件提交。不同版本的結果不可混用。

| 測試 | 結果 |
| --- | ---: |
| TypeScript 型別檢查 | PASS |
| Vitest | 1,029 通過 |
| pytest | 572 通過 |
| Playwright E2E | 140 / 140 |
| 真實後端 Smoke | 9 / 9 |
| Production build | PASS |
| 首屏主 chunk（gzip） | 275.26 kB／上限 276.9 kB |
| Docker build + HTTP Smoke | PASS |
| 真 GPU 與獨立人工視覺驗收 | NOT_RUN |
| K3 語義品質評估 | NOT_EVALUATED |

本輪瀏覽器測試使用 SwiftShader 軟體渲染，不代表 RTX 4050／5070 實機 FPS 或畫質驗收，也不代表已達發布標準。

### 本機測試

```bash
cd web
npm ci
npm run typecheck
npm test
npm run build
```

後端：進入 server 並使用前述虛擬環境的 Python 執行 `python -m pytest -q`。

Chromium E2E（在 web 安裝相依套件後，從根目錄執行）：

```bash
cd web/e2e
npm ci
npx playwright install chromium
npm run test:chromium
```

PR #34 另提供 `web/e2e/gpu-bench.mjs`，只能在具有有效硬體 GPU 的環境執行正式量測。完整流程見候選報告及 [測試計畫](docs/TEST_PLAN.md)。

## 尚待完成

目前維持 **RELEASE_BLOCKED**：

- PR #34 審查及整合核准。
- RTX 4050 Laptop 的真 GPU 效能與長時間穩定性驗收；RTX 5070 測試不得替代最低目標硬體驗收。
- 獨立人工視覺驗收 A5，以及日冕外觀 V-01～V-05。
- AI 語義評估 K3、偶發頁面崩潰 EL-29、AI＋3D 尾端延遲 EL-31。
- 行星環境擴充、即時觀測資料、跨裝置／瀏覽器驗收及學習帳號同步。

## 開發文件

| 文件 | 內容 |
| --- | --- |
| [PRD](docs/PRD.md) | 產品需求與驗收目標 |
| [Architecture](docs/ARCHITECTURE.md) | 系統與科學架構 |
| [Interfaces](docs/INTERFACES.md) | 共用契約與 API |
| [Curriculum](docs/spacelab/CURRICULUM.md) | 課程規劃 |
| [User Guide](docs/spacelab/autonomous/USER_GUIDE.md) | 操作與示範 |
| [Remaining Work](docs/spacelab/autonomous/REMAINING_WORK.md) | main 既有工作與驗收缺口 |
| [PR #34 最新報告](https://github.com/NCU-AI-Class-Group3/-APP/blob/2914617946377b91182a541b8f511e70255788e9/docs/spacelab/autonomous/1222_BUGFIX_AND_E_TO_L_REPORT.md) | 候選版修復及實際驗證 |
| [Deployment](docs/DEPLOYMENT.md) | 舊 beta 部署配置參考；不是本候選版發布指令 |
| [Contributing](CONTRIBUTING.md) | 協作規範 |

## 開發團隊

國立中央大學｜AI 人工智慧導論課程專題

- 蘇靖飛
- 陳秉渝
- 李彥慶
- 陳禹同

## 參加的比賽
2026台灣數位雙生學會學生競賽
未進入複選
參賽企劃書：https://drive.google.com/file/d/1j8EUweazVhrgBhpFzawYyz0hC4lToqzU/view?usp=sharing
參賽證明：https://drive.google.com/file/d/1FZVcG_7iViFEtS5jiqdsuATSMQMvPFHY/view?usp=sharing

## 授權與致謝

感謝 NASA、JPL、NAIF、Astronomy Engine 及相關公開科學資料與軟體的提供者。各第三方素材、資料及函式庫仍適用自身授權條款，詳見 [DATA_SOURCES.md](docs/DATA_SOURCES.md) 及建置產物的授權聲明。

查核時 main 未見獨立專案 LICENSE 檔；公開儲存庫並不等同授予自由再散布或商用的權利。

<div align="center">

**探索宇宙，不只看見它，更理解它。**

[GitHub Repository](https://github.com/NCU-AI-Class-Group3/-APP) · [Releases](https://github.com/NCU-AI-Class-Group3/-APP/releases) · [Pull Requests](https://github.com/NCU-AI-Class-Group3/-APP/pulls)

</div>
