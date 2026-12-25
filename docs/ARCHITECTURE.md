# 系統架構與科學規範

> 狀態標記：✅ 已實作（Phase 0）　🔜 已規劃，尚未實作

## 1. 技術選型

| 項目 | 選擇 | 理由 | 未採用的選項 |
| --- | --- | --- | --- |
| 架構 | Web App（SPA）+ 選用後端 | 跨平台、易展示、可擴充 PWA | 原生 App（成本高） |
| 建置工具 | Vite 8 | 快速 HMR、設定少、原生支援 TS | Next.js（SSR 對 3D 場景無益、增加複雜度） |
| UI | React 19 + TypeScript 7（strict） | 團隊熟悉度、型別安全利於 AI Agent 接手 | Vue／Svelte（R3F 生態系較小） |
| 3D | Three.js，以不依賴 React 的 `SceneController` 為核心（B 提案，Phase 0 採納）；React Three Fiber 僅為過渡期宿主 | WebGL 2 成熟、範例多；純 TS 核心讓科學運算、渲染與 UI 解耦，B 可獨立測試與優化渲染迴圈 | Babylon.js（較重）、CesiumJS（以地球為中心，不適合太陽系尺度）、原生 WebGPU（瀏覽器支援與生態仍不穩）、以 R3F 作為核心（易讓場景邏輯與 React 狀態耦合） |
| 前端天文計算 | 自有 `core/` + astronomy-engine | 純前端即可算出行星位置（VSOP87 截斷，精度約 1 角分），離線／PWA 可用、無需後端 | 全部交給後端（離線失效、延遲） |
| 後端 | FastAPI（Python） | Python 天文與 AI 生態（Skyfield、astropy、RAG 工具）最完整；自動產生 OpenAPI | Node 後端（天文／AI 套件較少） |
| 高精度星曆 | Skyfield + JPL DE440s 🔜 | 免費、精度到公尺級；只在需要時由後端提供 | 前端載入 SPICE kernel（檔案過大） |
| AI 推論 | 可替換的 `LlmClient`：Gemini API 免費額度（主要）🔜 → 本機 Ollama（備援）🔜 → 規則式 ✅ | 期中提案以 Gemini 為核心、本地模型為免費備援；沒有任何額度時規則式仍可運作。金鑰只放後端 | 前端直接呼叫雲端 API（金鑰外洩）、自行訓練模型（提案明確排除） |
| RAG | 後端檢索 → LLM 生成，回答必附來源 🔜（目前關鍵字 Mock ✅） | 降低幻覺（提案 1.2-四） | 純 LLM 回答 |
| 狀態管理 | Zustand ✅ | 四人平行開發需要單一狀態來源；API 小、無樣板碼 | Redux（過重）、React Context（每次更新整棵樹重繪） |
| 測試 | Vitest、pytest ✅；Playwright（E2E）🔜 | 與 Vite 共用設定；Python 標準 | Jest（需額外設定 ESM） |
| CI | GitHub Actions ✅ | 私人 repo 在免費組織方案每月 2,000 分鐘，足夠 | — |
| 部署（Phase 5） | 前端：Cloudflare Pages（免費，支援私人 repo）；後端：本機或 Render 免費方案 🔜 | 全部免費；後端為選用，前端可單獨展示 | GitHub Pages（**免費組織的私人 repo 無法使用 Pages**，除非改公開或升級方案） |

套件版本見 `web/package.json` 與 `server/requirements*.txt`。

### 1.1 免費開發與執行環境可行性

| 項目 | 免費方案 | 限制 |
| --- | --- | --- |
| 原始碼與協作 | GitHub 免費組織、私人 repo | 分支保護規則需付費方案 → 以 CONTRIBUTING 規範＋PR review 代替 |
| CI | GitHub Actions | 2,000 分鐘／月（目前每次約 2 分鐘） |
| 前端執行 | 瀏覽器（WebGL 2） | 需支援硬體加速 |
| 天文資料 | NASA／JPL／ESA 公開 API | 需快取、限速 |
| LLM | Gemini 免費額度；Ollama 本機 | 免費額度有速率限制；本機模型需 6 GB+ VRAM 較順 |
| 部署 | Cloudflare Pages、Render | Render 免費方案閒置會休眠 |

## 2. 模組架構

```
┌──────────────────────────── 瀏覽器（web/） ────────────────────────────┐
│  UI 層（React）           面板、搜尋、時間軸、AI 對話框                     │
│      │  使用者意圖 / AI 指令（同一套 Command API ✅）                      │
│      ▼                                                                   │
│  應用狀態（Zustand ✅）   simTimeJdTdb、timeRate、focusId、scaleMode       │
│      │                                                                   │
│      ├──► 天文引擎 core/ + ephemeris/（float64，km，ICRF，JD TDB）      │
│      │       單位・時間・座標系・向量・天體型別 ✅                          │
│      │       星曆提供者介面 ✅：Mock 圓軌道 ✅ / astronomy-engine 🔜  │
│      │                                                                   │
│      ├──► 渲染引擎 render/（SceneController：純 Three.js 核心）           │
│      │       renderSpace.ts：科學→渲染唯一管線 ✅                          │
│      │       Floating Origin ✅、尺度模式 ✅、對數深度緩衝 ✅               │
│      │       鏡頭與導航 🔜、軌道線 🔜、星空 🔜、地形 LOD 🔜                 │
│      │                                                                   │
│      └──► services/api.ts ✅ ──HTTP──┐                                   │
│  資料快取：HTTP cache + IndexedDB 🔜 │  Service Worker（PWA）🔜           │
└──────────────────────────────────────┼──────────────────────────────────┘
                                       ▼
┌──────────────────────────── 後端（server/，選用） ──────────────────────┐
│  /api/health ✅                                                          │
│  /api/ephemeris Mock✅ JPL Horizons 代理 + 磁碟快取、Skyfield 高精度          │
│  /api/bodies Mock✅ 天體目錄（JPL SBDB、NASA 資料整理）                    │
│  /api/ai Mock✅   RAG（本機 embedding + 向量庫）＋ Tool Calling → 前端 Command │
│  /api/terrain 🔜    月球／火星 DEM 圖磚代理與快取（NASA Moon/Mars Trek）    │
└──────────────────────────────────────────────────────────────────────────┘
```

### 2.1 各子系統職責

| 子系統 | 目錄 | 職責 | 狀態 |
| --- | --- | --- | --- |
| 天文資料與軌道模擬 | `web/src/core`（A）、`web/src/ephemeris`（C）、`server/app/astro`（C） | 單位、時間尺度、座標系、天體型別、星曆計算 | 基礎 ✅ |
| 3D 渲染 | `web/src/render` | 場景、材質、光照、Floating Origin、尺度映射 | 最小場景 ✅ |
| 鏡頭與導航 | `web/src/render/camera`（🔜） | 聚焦、飛行補間、傳送、自由飛行（速度隨距離縮放） | 🔜 Phase 1–2 |
| 星球地形 | `web/src/terrain`（🔜） | 四元樹 LOD 圖磚、局部 tangent-plane 原點 | 🔜 Phase 4 |
| AI Agent / RAG | `server/app/ai`（A）、`server/app/rag`（C） | 問答、檢索、把自然語言轉成 Command | 規則式 Mock ✅；LLM／RAG 🔜 Phase 2A、Tool Calling 2B、自主導覽 2C（契約 v2 見 INTERFACES §12） |
| UI/UX 與快取 | `web/src/ui`（D）、`web/src/services`（A） | 面板、搜尋、時間控制、資料快取 | 工程測試面板 ✅ |

### 2.2 Command API ✅

目錄負責人與介面清單見 [TEAM_WORKFLOW.md](TEAM_WORKFLOW.md)。UI 按鈕與 AI Tool Calling 共用同一組純資料指令（完整定義：`web/src/contracts/commands.ts`、`server/app/schemas.py`），例如：

```ts
type Command =
  | { type: 'focus'; bodyId: string }
  | { type: 'setTime'; jdTdb: number }
  | { type: 'setTimeRate'; daysPerSecond: number }
  | { type: 'setScale'; mode: 'real' | 'display' };
```

LLM 只能輸出這些經過 schema 驗證的指令，不能直接操作場景，確保可測試且安全。

## 3. 科學規範

### 3.1 單位（`core/units.ts`）

| 量 | 單位 | 備註 |
| --- | --- | --- |
| 距離 | km | AU = 149 597 870.7 km（IAU 2012，精確） |
| 速度 | km/s | |
| 角度 | rad（計算）、deg（顯示） | |
| GM | km³/s² | 使用 GM 而非 G·M，精度較高 |
| 時間 | 儒略日 TDB（`JdTdb`） | 見 3.3 |

變數名稱必須帶單位後綴（見 AGENTS.md）。

### 3.2 參考座標系（`core/frames.ts`）

- **科學層標準：日心 ICRF（≈ J2000 平赤道），km。** 與 JPL Horizons、astronomy-engine（EQJ）一致，避免資料源之間的隱性轉換。
- **ECLIPJ2000（J2000 平黃道）**：僅作為渲染前的中間座標，讓黃道面成為場景水平面。ICRF→黃道為繞 X 軸旋轉 ε = **84381.448″**（IAU 1976），與 JPL Horizons `Ecliptic of J2000.0`、NAIF `ECLIPJ2000` 相同（Phase 0 由 84381.406″ 改定，Issue #8 D1；相差 0.042″，ICRF 科學輸出不受影響）。
- **Three.js 座標**：Y 朝上。黃道 (x, y, z) → Three (x, z, −y)，為行列式 +1 的純旋轉（不會產生鏡像）。
- 行星本體座標（自轉軸、經緯度）🔜 Phase 4 依 IAU WGCCRE 自轉模型實作。
- 忽略 ICRF 與 J2000 平赤道約 20 mas 的框架偏差。

### 3.3 時間（`core/time.ts`）

- 模擬時鐘：`simTimeJdTdb`（float64 儒略日）。float64 在 JD ≈ 2.46×10⁶ 時解析度約 40 µs，足夠。
- UTC → TT：UTC + ΔAT（內建 IERS 閏秒表，目前 37 s）+ 32.184 s。TDB 與 TT 差 < 2 ms，視為相等。
- 1972 年以前的 ΔAT 以 10 s 近似；若需歷史天象精確時間，改用 astronomy-engine／Skyfield 的 ΔT 模型。
- `Date` 只在 UI 層使用。

### 3.4 浮點精度與 Floating Origin（`render/renderSpace.ts`）

問題：GPU 以 float32（24 位有效位元）儲存頂點與矩陣。日心距離 2×10⁸ km（火星）處 float32 的最小間距約 16 km，直接使用絕對座標會造成近距離畫面抖動，地表探索完全不可行。

解法（四步驟管線，已實作並有單元測試）：

1. 科學層全部以 float64 計算（JavaScript `number`）。
2. 依尺度模式映射成場景單位（仍為 float64）。
3. **Floating Origin**：以**相機**為原點（B 在 Phase 0 已採用 camera-relative，A 確認），用 float64 相減；仍使用 `renderSpace.ts` 的 `toRenderPosition`。
4. 相減後的小數值才寫入 Three.js `Object3D.position`（float32）。

精度預算：float64 在 2×10⁸ km 處間距約 3×10⁻⁸ km（0.03 mm），在海王星 4.5×10⁹ km 處約 1 mm；Floating Origin 後焦點附近 float32 誤差與距離成正比，地表 10 km 範圍內 < 1 mm。

深度精度：使用 `logarithmicDepthBuffer`（near = 10⁻³、far = 10⁹ 場景單位）。Phase 4 地表若出現 z-fighting，改採相機距離分層渲染（多個 frustum 分段）。

### 3.5 尺度模式

| 模式 | 距離 | 半徑 | 用途 |
| --- | --- | --- | --- |
| `real` | 1 單位 = 1000 km，線性 | 真實比例 | 科學正確檢視、登陸 |
| `display` | 1 AU = 100 單位，線性；衛星與母星距離 ×40 | `0.5 + 2·log10(R/1000 km + 1)` | 總覽、教學展示 |

尺度只影響渲染層；科學計算（軌道、距離顯示、AI 回答）永遠使用真實 km。展示尺度下 UI 顯示的距離仍需是真實值。

**切換尺度時的相機錨定**（`render/sceneLogic.ts` 的 `rescale`、`renderSpace.ts` 的 `convertRadii`）。兩種尺度的天體半徑與間距比例不同，不可能同時保留所有天體的相對位置，因此以一個天體為錨點：

- **環繞**：錨點＝焦點天體。焦點、選取、yaw／pitch 不變；相機距離以「焦點半徑的倍數」保留。太陽例外：20R 以內保留倍數，40R（展示尺度）以外保留物理距離，中間以對數線性銜接，讓「看整個太陽系」的構圖在兩種尺度下仍看得到行星。
- **自由飛行**：錨點＝換算到展示尺度後，以自身半徑計最近的天體；焦點（非恆星）在 20R 以內時優先。位置以錨點為中心換算，視線、滾轉、速度倍率不變；同一位置來回切換會回到原處。
- 換算後若落在其他天體內部，沿視線拉近直到離開該天體。
- 進行中的飛行以 `cancelled(scale-changed)` 結束，鏡頭直接對準原目的地。同一幀同時改尺度與焦點時，先換算再正常飛往新焦點。
- 跟隨 CME 前緣時，相機相對前緣的偏移依日地距離等比換算（`world/eventRuntime.ts`）。
- 模擬時間、星曆位置與所有 km 數值都不受影響。

### 3.6 星曆提供者策略與降級順序（Phase 0 定案）

| 方案 | 天體 | 有效範圍 | 原點／座標 | 精度（已驗證範圍） | 執行位置 | 依賴／授權 | 角色 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| astronomy-engine 2.1.19 | 太陽、八大行星、月球、冥王星 | 範圍尚待 C 查證（Phase 1 必填 `coverage`） | 內部 J2000 赤道（EQJ）≈ ICRF；日心 | B 實測：8 行星 1900–2050 對 Horizons ≤ 17.3″（經 `Date` 路徑，含約 6.4 s ΔT 差） | 瀏覽器（同步、離線） | npm、MIT（已核對；建置附 `license.md`） | **Phase 1 正式主星曆** |
| JPL Horizons API | 幾乎全部 | 依天體 | 可指定（日心 ICRF） | 參考基準 | 後端代理＋快取（不可在 `getState` 內呼叫） | 免費、需限速 | Phase 2 指定日期查詢、回歸測試 fixture |
| DE440s（jplephem） | 太陽、行星系統質心、地球、月球 | 1849-12-26 – 2150-01-22 | SSB、ICRF | C 實測：2026-12-01 十個目標對 Horizons ≤ 2.4 m | 後端（31 MB，不進 Git） | 公開資料／MIT | Phase 2 高精度離線 |
| Kepler（JPL Table 1） | 八大行星（地球列 = 地月質心） | 1800–2050 | 日心 J2000 黃道 | 17.6″–545″；部分超出 JPL 名目值，原因未明 | 瀏覽器 | 公開資料 | **只作參考與降級**，必須標 `ephemeris-approx` |
| Mock 圓軌道 | 4 個 Mock 天體 | 無限制 | 日心 ICRF | 無科學意義 | 瀏覽器 | — | 開發與測試，必須標 `mock` |

**降級順序（前端）**：astronomy-engine →（超出範圍或不支援）Kepler 參考（標 `ephemeris-approx`，UI 顯示「近似」）→ 不顯示該天體並在 UI 說明。Mock 只在開發／測試使用，正式建置不得作為降級來源。
**後端（Phase 2）**：Horizons（快取）→ DE440s → 過期快取（`stale: true`）→ 錯誤。

這些來源**不能無條件互換**：原點（日心／SSB）、目標（本體／質心）、座標系、時間尺度與有效範圍都不同，切換時必須轉換並如實標示。

## 4. 資料來源與快取（🔜 Phase 2）

| 資料 | 來源 | 取得方式 |
| --- | --- | --- |
| 行星／月球位置 | astronomy-engine（前端） | 即時計算 |
| 高精度星曆、小天體、探測器 | JPL Horizons API | 後端代理 + 磁碟快取（以 body/起訖時間/步距為 key） |
| 天體物理常數 | JPL SSD、IAU WGCCRE | 編入靜態 JSON |
| 行星貼圖 | NASA / USGS 公有領域影像 | 靜態檔、依解析度分級 |
| 月球／火星地形 | NASA Moon Trek / Mars Trek WMTS | 圖磚代理 + IndexedDB 快取（Phase 4） |
| 恆星背景 | Hipparcos / Yale BSC（公有領域） | 預處理成二進位 buffer |

所有外部資料需在文件中記錄授權；NASA 資料一般為公有領域，但需確認個別影像條款。

## 5. 效能預算（目標硬體：RTX 4050 6 GB 筆電級）

- 1080p 60 FPS；繪製呼叫 < 300、GPU 記憶體 < 1.5 GB。
- 貼圖預設 2K，近距離才載入 4K／8K；地形圖磚以 LRU 控制記憶體。
- JS 初始 bundle 目前約 1.16 MB（gzip 319 KB），Phase 1 起以動態 import 拆分 drei 與非首屏功能。

## 6. 重要假設

1. 使用者以桌機／筆電 Chrome 或 Edge 為主；行動裝置僅保證可開啟，不保證效能。
2. 前端位置計算精度約 1 角分即可滿足視覺探索；需要更高精度時才呼叫後端。
3. 四人團隊各負責：渲染、天文資料、AI、UI／整合（建議分工，見 ROADMAP）。
4. AI 功能以本機 Ollama 為基準；無法執行本機模型時，退化為規則式指令解析與靜態 FAQ。
