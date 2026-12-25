<div align="center">

# AstroMap · SpaceLab

### 天文地圖 × 互動式太空科學實驗室

**從探索太陽系，到理解太陽與地球之間的物理現象。**

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-WebGL-323232?logo=threedotjs&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Status](https://img.shields.io/badge/Status-Development%20Candidate-orange)

[快速開始](#快速開始) · [核心功能](#核心功能) · [SpaceLab 實驗室](#spacelab-實驗室) · [AI 學習助教](#ai-學習助教) · [技術架構](#技術架構)

國立中央大學｜AI 人工智慧導論｜課程專題

</div>

> **開發狀態：** AstroMap 的基礎探索版本已發布；目前 `main` 已整合 SpaceLab 開發候選功能。自動化 CI 通過不代表正式產品驗收完成，SpaceLab 仍處於 **RELEASE_BLOCKED** 狀態。歡迎在本機體驗與測試，暫不視為正式部署版本。

## 專案簡介

**AstroMap（天文地圖）** 是一套結合即時星曆計算、互動式 3D 太陽系、太空物理模型與 AI 輔助學習的網頁教育平台。

我們希望讓天文學不只停留在靜態圖片與公式上，而是讓學習者親自飛往天體、改變模擬參數、觀察物理現象，再透過具備資料依據的助教理解背後的科學原理。

**SpaceLab** 則將天文探索延伸至太陽物理、日地空間與太空天氣，透過可操作的實驗、數值模型及課程內容，串聯「探索、觀察、預測、實驗、理解」的學習過程。

主要使用對象為對天文及太空科學感興趣的學生、自學者與教育工作者。

## 核心功能

| 功能 | 內容 |
| --- | --- |
| 🌌 3D 太陽系探索 | 搜尋、選取、環繞與飛往天體；擴充探索目錄包含約 50 個天體，包括行星、衛星、矮行星、小行星與彗星。 |
| 🚀 自由飛行 | 六自由度相機操作、移動速度調整、目標追蹤與觀察位置收藏。 |
| 🕒 時間與尺度控制 | 調整日期、模擬速度、播放、暫停與倒轉；切換真實尺度或方便觀察的展示尺度。 |
| 🪐 科學資料與天體資訊 | 顯示物理參數、距離、相位及資料來源；區分原始資料、模型推導與示意值。 |
| 🎬 沉浸式探索 | 科學、教學、沉浸與電影運鏡模式，支援太陽系全景及主題導覽。 |
| ☀️ SpaceLab 實驗室 | 太陽內部、太陽活動、太陽風、CME、磁層、極光與電離層等互動模擬。 |
| 🤖 AI 學習助教 | 結合當前場景、天文知識檢索、模型計算與受控操作，提供解說、練習與引用。 |
| 📚 課程與學習紀錄 | 分級教材、實驗引導、題目、自我檢核、提示與本機進度紀錄。 |

## 實際畫面

以下為儲存庫中既有的 SpaceLab 基準版畫面，並非最新候選版的完整功能展示。

| 太陽系 3D 總覽 | 太陽近景 |
| :---: | :---: |
| ![太陽系總覽](docs/spacelab/screenshots/baseline-1080p-overview.png) | ![太陽近景](docs/spacelab/screenshots/baseline-1080p-sun.png) |

## SpaceLab 實驗室

SpaceLab 提供可調整參數的太空科學實驗，讓學習者觀察不同條件如何影響模型結果。

| 主題 | 可探索的現象 |
| --- | --- |
| 太陽系 | 天體運動、尺度、軌道與日地空間圖層 |
| 太陽物理 | 較差自轉、太陽活動區、磁環、閃焰與 CME 起始 |
| 太陽內部 | 核心、輻射層、對流層及 Model S 剖面讀數 |
| 太陽黑子 | 磁場結構、磁力線追蹤及黑子亮度對比 |
| 太陽風與日球層 | Parker 太陽風、臨界面、Parker 螺旋、CME 傳播 |
| 地球磁層 | 弓形震波、磁層壓縮、磁鏡及帶電粒子軌跡 |
| 極光與電離層 | 粒子沉降、極光橢圓、電子密度與電波傳播示意 |
| 太空天氣 | 從太陽爆發到地球磁層響應的教學情境 |

平台包含 **8 個學習模組、3 個學習層級、15 個實驗入口與 96 道自我檢核題幹**。可在課程中閱讀理論、進入實驗、調整條件並記錄學習進度。

例如：啟動一次假設的地球向 CME，觀察其傳播、抵達地球後的磁層壓縮及極光變化，再改變 IMF Bz 比較兩種情境的差異。

這些實驗結合解析近似、經驗模型、數值積分與教學動畫。**它們不是即時太空天氣預報，也不是完整的高精度電漿物理模擬。**

## AI 學習助教

AstroMap 將 AI 助手與傳統科學計算分離：天體位置、物理讀數與可計算的結果由程式提供，助教負責理解支援的問題、解說、引用與操作引導。

- **情境式問答：**依目前觀察天體、模擬時間、事件與實驗條件解說。
- **知識檢索：**透過 BM25 檢索正式知識庫，回答時提供可查閱的來源與證據。
- **受控場景操作：**支援的動作可先預覽、確認，再與場景狀態核對，不讓語言模型直接改寫物理狀態。
- **教學輔助：**公式計算、練習題、逐步提示、情境比較及本機學習進度。
- **資料不足處理：**缺乏可靠證據、超出功能範圍或沒有即時觀測資料時，明確告知限制。

**可試著詢問：**

- 「帶我去火星。」
- 「它現在離太陽多遠？」
- 「切到 Hα 示意。」
- 「為什麼太陽風增強時磁層會內縮？」
- 「出一題太陽風動壓的練習題。」

雲端 LLM（Gemini）預設關閉；本機 Ollama 為選用。沒有可用模型時，平台使用規則式回答及既有計算功能，不把規則式結果冒充 LLM 輸出。未啟動後端時，部分場景解說與操作仍可在前端執行，但後端 AI 問答及部分教學功能不可用。

## 快速開始

### 環境需求

- Git
- Node.js 20 以上，建議使用相容的 Node.js 24.x
- Python 3.11 以上（建議 3.13；僅完整後端功能需要）
- 支援 WebGL 2 的現代瀏覽器，例如 Chrome 或 Microsoft Edge

### 1. 下載專案

```bash
git clone https://github.com/NCU-AI-Class-Group3/-APP.git astronomy-map
cd astronomy-map
```

### 2. 啟動前端（最快體驗）

```bash
cd web
npm ci
npm run dev
```

開啟 <http://localhost:5173>，即可體驗 3D 天文探索及前端 SpaceLab 功能。

### 3. 啟動後端（完整 AI 與 API 功能）

在另一個終端機中，從專案根目錄執行：

**Windows PowerShell**

```powershell
cd server
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

**macOS / Linux**

```bash
cd server
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
cp .env.example .env
.venv/bin/python -m uvicorn app.main:app --reload --port 8000
```

- 前端：<http://localhost:5173>
- API 健康檢查：<http://127.0.0.1:8000/api/health>

開發模式的 Vite 會將 `/api` 請求轉發至 FastAPI。一般體驗不需要付費 API Key，也不必先安裝大型語言模型。

> 如需修改本機 AI 或檢索設定，請參考 `server/.env.example`。不得將金鑰寫入前端 `VITE_*` 變數或提交至 Git。正式教學評量需另由教師設定私有題庫；公開儲存庫不包含完整答案。

## 操作指南

| 操作 | 用法 |
| --- | --- |
| 探索天體 | 在天體清單或搜尋欄選擇目標，使用飛往天體功能。 |
| 環繞與縮放 | 拖曳 3D 場景旋轉視角，使用滾輪縮放。 |
| 自由飛行 | 按 `F` 進入或離開；`W/S/A/D` 移動、`Q/E` 升降、`Z/C` 滾轉、`X` 煞停。 |
| 探索世界 | 使用左下角「探索世界」，切換顯示模式及主題導覽。 |
| 太空科學實驗 | 點選上方「SpaceLab 實驗室」，選擇主題並調整參數。 |
| AI 助教 | 開啟助教面板，詢問目前場景、指令或太空科學問題。 |

更多操作方式、示範流程與模型限制，請見 [SpaceLab 使用指南](docs/spacelab/autonomous/USER_GUIDE.md)。

## 技術架構

```mermaid
flowchart TD
    U[使用者] --> UI[React 互動介面]
    UI --> Store[Zustand 狀態與 Command]
    Store --> Core[科學計算與星曆]
    Store --> Render[Three.js 3D 場景]
    Core --> Render
    UI --> Lab[SpaceLab 科學模型與實驗]
    Lab --> Render
    UI --> API[FastAPI]
    API --> RAG[BM25 知識檢索與證據驗證]
    API --> AI[助教／受控指令]
    RAG --> AI
    AI -. 選用 .-> LLM[Gemini / Ollama]
    AI --> UI
    Data[共用天體目錄與教學資料] --> Core
    Data --> API
```

| 層級 | 技術 |
| --- | --- |
| 前端 | React 19、TypeScript、Vite |
| 3D 渲染 | Three.js、WebGL、GLSL |
| 狀態管理 | Zustand、Command 架構 |
| 天文計算 | Astronomy Engine、自有時間／座標／單位與軌道計算模組 |
| 太空物理 | Parker 模型、Shue 磁層頂模型、Drag-Based Model、Boris / RK4 數值方法等 |
| 後端 | Python、FastAPI |
| AI | BM25、證據判定、Gemini / Ollama（選用）、規則式降級 |
| 測試 | Vitest、pytest、Playwright、GitHub Actions |
| 部署配置 | Docker、Render、Cloudflare Pages 靜態備援 |

### 目錄結構

```text
.
├── web/
│   ├── src/
│   │   ├── core/          # 基礎科學計算
│   │   ├── ephemeris/     # 星曆與天體位置
│   │   ├── render/        # 3D 渲染與相機
│   │   ├── world/         # 擴充天體與世界探索
│   │   ├── spacelab/      # 實驗室與課程
│   │   ├── science/       # 科學模型
│   │   ├── assistant/     # 情境式學習助教
│   │   ├── contracts/     # 共用介面與資料契約
│   │   └── ui/            # 使用者介面
│   └── e2e/               # 瀏覽器端對端測試
├── server/
│   ├── app/
│   │   ├── astro/         # 天文資料服務
│   │   ├── ai/            # AI 與場景指令
│   │   ├── rag/           # 知識檢索
│   │   ├── tutor/         # 學習助教
│   │   └── assessment/    # 教學評量 API
│   └── tests/
├── shared/                # 共用天體目錄與資料
├── tests/smoke/           # 真實前後端整合測試
├── docs/                  # 科學、架構、開發及驗收文件
├── Dockerfile
└── render.yaml
```

## 科學準確性與資料來源

本專案採取可追溯且不混淆模型與觀測資料的設計原則：

- 太陽、八大行星與月球的核心星曆使用 [Astronomy Engine](https://github.com/cosinekitty/astronomy)，並以 JPL Horizons 資料進行抽樣比對。
- 天體物理參數參考 [NASA Planetary Fact Sheets](https://nssdc.gsfc.nasa.gov/planetary/factsheet/)、[JPL Solar System Dynamics](https://ssd.jpl.nasa.gov/) 與 [NAIF SPICE](https://naif.jpl.nasa.gov/) 等來源。
- 部分擴充天體使用基於已知軌道要素的近似模型，離參考曆元越遠，位置誤差可能越大。
- 軌道線是視覺導引，不保證真實攝動軌道嚴格閉合。展示尺度會調整視覺比例；進行定量比較須留意模型與尺度。
- 太陽 Hα／EUV 外觀、部分衛星地形與粒子動畫是合成或程序化示意，不是望遠鏡即時影像。
- 各資料與素材可能有不同使用條件；須依來源與第三方授權使用。

模擬適合入門教育與概念實驗，不應取代專業星曆、航天導航、太空天氣作業預報或研究級數值模擬。

詳見 [資料來源](docs/DATA_SOURCES.md)、[科學驗證](docs/SCIENTIFIC_VALIDATION.md) 與 [SpaceLab 模型限制](docs/spacelab/autonomous/MODEL_LIMITS.md)。

## 測試與品質驗證

截至 2026-12-25，已核對公開 `main` 的 [CI 執行結果](https://github.com/NCU-AI-Class-Group3/-APP/actions/runs/50604937635)：commit [`dcfc7fc`](https://github.com/NCU-AI-Class-Group3/-APP/commit/dcfc7fcaf5326c3ee8c84790b12baf9066c337a5) 的 **11 個工作全部通過**，包含型別檢查、單元測試、正式建置、後端測試、Docker、真實 API Smoke、6 個 Chromium Mock E2E 分片及安全掃描。

在本機執行測試：

```bash
cd web
npm run typecheck
npm test
npm run build
```

後端請從專案根目錄進入 `server`，使用前述虛擬環境：

```bash
python -m pytest -q
```

瀏覽器測試可從專案根目錄執行：

```bash
cd web/e2e
npm ci
npx playwright install chromium
npm run test:chromium
```

完整測試配置請見 [測試計畫](docs/TEST_PLAN.md) 與 [GitHub Actions](https://github.com/NCU-AI-Class-Group3/-APP/actions)。

### 發布與已知限制

| 項目 | 狀態 |
| --- | --- |
| [v0.1.0](https://github.com/NCU-AI-Class-Group3/-APP/releases/tag/v0.1.0) | 已發布的基礎太陽系探索版本 |
| v0.2.0-beta | 已有發布候選開發紀錄 |
| SpaceLab（main） | 開發候選；自動化 CI 通過，仍待正式驗收 |
| [PR #34](https://github.com/NCU-AI-Class-Group3/-APP/pull/34) | 待審查的後續擴充與修復，不列為 main 已完成功能 |

目前仍需補足獨立人工視覺驗收、真實 GPU 效能與跨裝置測試、AI 回答的獨立語義評估等項目。平台尚無即時太空天氣資料與跨裝置學習帳號同步。**本候選版不宣稱已達正式上線條件。**

## 開發文件

| 文件 | 內容 |
| --- | --- |
| [PRD](docs/PRD.md) | 產品需求與驗收目標 |
| [Architecture](docs/ARCHITECTURE.md) | 科學層、資料層與系統架構 |
| [Interfaces](docs/INTERFACES.md) | 共用型別、Command 與 API 契約 |
| [SpaceLab Curriculum](docs/spacelab/CURRICULUM.md) | 太空科學課程設計 |
| [SpaceLab User Guide](docs/spacelab/autonomous/USER_GUIDE.md) | 操作與實驗示範 |
| [Remaining Work](docs/spacelab/autonomous/REMAINING_WORK.md) | 尚未完成的功能與驗收項目 |
| [Deployment](docs/DEPLOYMENT.md) | Docker、Render 與靜態備援部署配置 |
| [Contributing](CONTRIBUTING.md) | 開發分支、提交與協作規範 |

## 未來發展

- 持續改善跨尺度飛行、天體外觀、場景與實驗連動。
- 擴充可追溯的天文及太空天氣觀測資料。
- 提升助教對複雜問題的解說與教學能力，完成獨立評估。
- 改善低階 GPU、不同瀏覽器與行動裝置的體驗。
- 完成候選版驗收後，再規劃正式發布。

## 開發團隊

國立中央大學｜AI 人工智慧導論課程專題

- 蘇靖飛
- 陳秉渝
- 李彥慶
- 陳禹同

團隊共同完成天文計算、3D 渲染、資料處理、AI 整合、使用者介面與系統驗證。

## 授權與致謝

本專案使用多項公開科學資料、開源函式庫與第三方素材。感謝 NASA、JPL、NAIF、Astronomy Engine 及相關資料與軟體的提供者。

第三方資料及套件仍適用各自的授權條款，詳見 [DATA_SOURCES.md](docs/DATA_SOURCES.md) 與正式建置產生的第三方授權聲明。儲存庫目前未見獨立的專案 LICENSE 檔，公開可瀏覽並不等同授予任意再散布或商用權利。

<div align="center">

**探索宇宙，不只看見它，更理解它。**

</div>
