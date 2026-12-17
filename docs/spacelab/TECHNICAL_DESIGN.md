# TECHNICAL_DESIGN — SpaceLab 技術選型、科學計算與渲染架構

狀態：Phase 0 設計稿，**尚未實作**。依據：現有程式碼審查（`release/v0.2.0-beta` `e1339c2`）、[PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md) 實測、對 7 部本機參考影片各取 1 張影格的目視、以及 OpenAI 公開技術文章《Building Afterlight with Astra》的摘要（見 §3.3）。

## 1. 現有架構審查：沿用／擴充／重構

| 現有元件 | 判定 | 理由 |
| --- | --- | --- |
| `web/src/core/`（`vector`、`time`、`frames`、`units`，float64、儒略日 TDB、單位後綴） | **沿用** | 科學層與渲染分離已落實（AGENTS §3 規則 1–6）；SpaceLab 的太陽／地球座標系只需新增 frame，不改介面 |
| `web/src/ephemeris/`（astronomy-engine provider，Horizons 回歸測試） | **沿用** | 太陽、地球位置與自轉相位的真實來源 |
| `render/renderSpace.ts`（唯一轉換管線、floating origin） | **沿用＋擴充** | 太陽表面近距離（km→Units）已有；需加「子場景」概念（見 §4） |
| `render/sceneController.ts`（443 行，純 Three.js、不依賴 React、`mount/update/resize/subscribe/dispose`） | **擴充** | 不重寫。把「天體視覺」抽成可註冊的 `BodyVisual` 外掛（見 §5），太陽先掛第一個 |
| `render/sceneLogic.ts`（可測試的相機／飛行邏輯） | **沿用** | 近距離觀察用既有 orbit／flyTo；補太陽專用最小距離（目前 `minDistanceUnits=1e-3`） |
| `render/visualTextures.ts`／`bodyAppearance.ts`（Canvas2D 程序貼圖，標示「示意」） | **擴充** | 太陽改為 shader；保留舊貼圖作 Low 檔／WebGL 失敗降級 |
| `contracts/`（Command、scene 契約）、`app/store.ts`（zustand） | **沿用；不修改** | 「不修改共用契約」。SpaceLab 的教學狀態另用獨立 store，或以選填欄位擴充契約並經 A 的 Issue 流程 |
| `ui/`（React 面板） | **沿用，新增 SpaceLab 面板** | 新增模組導覽、圖層、科學層級標籤；沿用 D 的 tokens |
| 單一 JS chunk 916 KB | **重構（Phase 2）** | SpaceLab 以動態 `import()` 載入，避免拖慢首屏（TD-F3） |
| 後端 FastAPI | **選用** | 前端核心不得依賴後端（AGENTS §3-8）；即時 Kp／GOES 資料走後端快取，離線降級為內建歷史事件 |

`three@0.187` 已含 WebGPURenderer 與 TSL，不需新增相依即可評估；任何新相依須在 DECISIONS 說明（AGENTS 簡單優先）。

## 2. 視覺差距（目前 vs 目標）

目前太陽（截圖 [baseline-1080p-sun](screenshots/baseline-1080p-sun.png)）：單色橘球＋幾塊模糊色斑＋圓形光暈。參考影格（ESO 4K、NASA SDO 十年影片、NASA 日冕環、太陽風）共同特徵：
1. 米粒／超米粒的高頻細胞紋理與肢體昏暗（邊緣變暗變紅）；
2. 黑子本影／半影與活躍區的亮斑（光斑、閃焰亮點）；
3. 日冕沿磁力線的絲狀結構（非均勻光暈），邊緣有色球／日珥；
4. 磁力線／粒子流以細線與流動表現；
5. 高動態範圍：極亮的表面與暗背景，靠泛光（bloom）與色調映射呈現。

## 3. 渲染技術比較

### 3.1 候選方案
| 方案 | 優點 | 缺點／風險 | 對 RTX 4050 6GB | 判定 |
| --- | --- | --- | --- | --- |
| **Three.js WebGL2＋自訂 GLSL（ShaderMaterial／RawShader）** | 已是現有架構；零新相依；實測 8–12 octave 噪聲 1080p 僅 1.3–1.7 ms；可用 `EffectComposer` 或自寫 bloom | 無原生 compute；體積渲染要自己做 | 充裕 | **主線** |
| Three.js WebGPURenderer＋TSL／compute | 可做 GPU 粒子磁力線、較大噪聲場；HDR 輸出 | 瀏覽器相容性（Safari／Firefox 不一）、與現有 WebGL 路徑並行維護、`logarithmicDepthBuffer` 等行為差異 | 可行 | **暫緩（負責人決策，目前不在範圍）** |
| 純 WebGL2（不經 Three.js） | 最少抽象 | 要重造相機／場景／資源管理，違反「不任意重寫」 | 可行 | 不採用 |
| 程序化 Shader（fBm／Voronoi／curl noise） | 零素材授權風險；無需下載；可隨時間演化 | 看起來「像」不「是」；須標示為示意 | 輕 | **採用（表面、米粒、黑子）** |
| 體積渲染（raymarch 日冕／磁層） | 日冕、極光簾幕的質感 | 成本與像素數×步數成正比；4K 風險最高 | 須實測；以 1/2 解析度＋時間重投影降成本 | **採用，但限定步數與半解析度** |
| Blender 混合（預烘 flipbook／3D 紋理／網格） | 可做複雜日珥、極光簾幕模型；可烘 AO／光照 | 非即時；素材大；管線與授權維護；改參數需重烘 | 載入／顯存成本 | **選擇性**：只烘「無法即時算的靜態資產」（日珥網格、少量 3D 噪聲圖集）。不烘表面 |
| 直接嵌入觀測影片／影像（SDO） | 最真實 | NASA 影像雖多為公有領域，仍須逐項查證；大檔；不是互動模型 | 影片解碼成本 | 僅作 `observed` 層的外部連結／小圖 |

### 3.2 建議
**延伸現有 Three.js＋WebGL2，以程序化 Shader 為主，體積效果半解析度，Blender 只烘不可即時的靜態資產。** WebGPU 遷移暫緩（負責人決策）。

### 3.3 關於「GPT-6.3 遊戲展示」水準（如實說明）
- 本機 `rendering/` 只有 4 個連結（Abyss、Afterlight、Asteria、Strata），**我無法確認它們是否等同於「GPT-6.3」或其規格**，且只讀了 Afterlight 的技術文章一份；其他 3 個展示頁與 Asteria 互動示範**未分析**（需要在瀏覽器逐一開啟）。
- Afterlight 文章摘要（二手）：以 Three.js＋WebGL2＋自訂 GLSL，離線預烘全域光照（lightmap／探針，單次烘焙約 41 分鐘）、手電筒即時近似、PBR 材質、色調映射／自動曝光、4K 原生解析度、Playwright 截圖迭代。可轉移的啟示：**① 預算花在「預先計算」與「少數精選即時效果」；② 以截圖＋參考圖迴圈迭代；③ 原生 4K 需要事先裁剪成本。** 太陽不需 GI，可轉移的是①②。
- 結論：此水準在**技術上與我們選型同族**（Three.js＋WebGL2＋GLSL），但「接近」要靠美術迭代與預算管理，非換引擎可得；Phase 1 以截圖評分驗證，不預先承諾等同。

## 4. 座標系、尺度與多尺度場景

### 4.1 座標系（新增，皆為科學層純函式、不 import three）
| Frame | 定義 | 用途 |
| --- | --- | --- |
| ICRF（既有） | 日心，km | 現有基準 |
| `SUN_BODY`（新） | 原點太陽中心，Z=自轉軸（IAU 太陽自轉軸 α₀≈286.13°、δ₀≈63.87°，**數值待查證 IAU WGCCRE 報告**），X=本初子午線（Carrington） | 表面緯經、黑子、Carrington 經度 |
| `HEE`／`GSE`／`GSM`／`SM`（新，M4–M5） | 日地—地球軸、地磁座標 | 太陽風、磁層；需地磁偶極軸（IGRF，待查證）與太陽方向 |
| 渲染座標（既有） | 相機相對、floating origin、場景單位 | 僅 `renderSpace.ts` 轉換 |

規則：新 frame 的轉換矩陣放 `core/frames.ts` 並有單元測試；旋轉用四元數或 3×3，以 float64 計算；單位後綴不變。

### 4.2 多尺度
同一場景涵蓋 10⁻¹ km（米粒細節）→ 10⁹ km（日球層）。沿用：float64 科學座標、相機相對渲染、`logarithmicDepthBuffer`（目前啟用；對 fragment shader 有額外成本，Phase 1 需量測是否改為 reversed-Z＋近／遠分段）。
新增「**場景段（Scene Segment）**」：太陽表面（0–5 R☉）、日冕（1–30 R☉）、日球層（30 R☉–150 AU）、地球磁層（以 R_E 計）各有自己的場景單位與近／遠平面，由 controller 依相機距離切換並淡入淡出，避免單一深度範圍吃掉精度。

### 4.3 內容層級（必須在資料結構與 UI 同時標示）
```ts
type ScienceLevel = 'concept' | 'approx' | 'observed' | 'simulated';
interface LayerMeta { id: string; level: ScienceLevel; source: string; retrievedOn?: string; assumptions?: string[]; }
```
- 所有圖層、UI 讀數與 AI 回答都帶 `LayerMeta`；缺來源者在 UI 顯示「示意」。
- 程序化太陽表面＝`concept`（外觀）＋`approx`（尺寸、自轉、緯度分布由科學層給）；**不得標為觀測影像**。
- 黑子位置：Phase 1 為程序化種子，標 `concept`；若日後接 SDO／SILSO 黑子表則標 `observed`。

## 5. 渲染架構（擴充，不重寫）

```
core/ + ephemeris/          科學層（float64，無 three）
science/ (新)               SpaceLab 純函式：太陽自轉、Parker 螺旋、偶極場、Shue 磁層頂、Chapman…（各有單元測試與來源註解）
render/
  sceneController.ts        既有；新增 registerVisual(visual)
  visuals/ (新)
    BodyVisual 介面         { attach(scene), update(frame, quality), dispose(), setQuality(q) }
    sunVisual.ts            Phase 1：表面 shader＋日冕＋日珥＋磁力線
  quality.ts (新)           Low/Medium/High/Ultra：渲染比例、octave、體積步數、粒子數、bloom
  post/ (新)                bloom＋色調映射（先用 three 內建 EffectComposer／UnrealBloomPass，量測後再自寫）
ui/spacelab/ (新)           模組導覽、圖層、LayerMeta 徽章、品質選單（動態 import）
```
- `quality.ts` 是唯一旋鈕：每檔決定 `renderScale`（0.5–1.0）、噪聲 octave、日冕步數、粒子數；啟動時依 GPU 偵測（內顯警告，見 PERFORMANCE_BASELINE §1）與簡短 benchmark 選預設，使用者可改。
- 動態解析度（auto scale）：連續 30 幀 P95 超標 → 降 `renderScale` 一級；不自動升至 Ultra。
- 資源預算：太陽用程序化 shader，**零貼圖下載**；若加 3D 噪聲圖集 ≤ 8 MB，動態載入。
- 失敗降級：WebGL2 失敗或 shader 編譯失敗 → 退回現有 Canvas2D 太陽（既有 `loadState: error` 路徑）。

### 5.1 Phase 1 太陽視覺設計草案
1. **表面**：球面 UV 的 3D fBm＋Voronoi（米粒，~1000 km 細胞尺度）＋低頻超米粒；時間以 `jdTdb` 驅動（虛擬時鐘，不用牆鐘）；肢體昏暗 I(μ)=1−u(1−μ) 的 u 值待查證（標 `approx`）。
2. **黑子**：以種子產生活躍區，本影／半影兩層暗度與緯度帶（±35° 內，與蝴蝶圖一致 — 0917 p28 的 35°→5° 趨勢）；`concept`。
3. **日冕**：半解析度 billboard／球殼 raymarch，密度隨 r⁻ⁿ 衰減，沿偶極＋活躍區磁場的絲狀調制；加 bloom。
4. **日珥**：預烘網格或曲線噪聲帶（Blender 可選），沿磁拱形。
5. **磁力線**：以 `science/` 的偶極＋局部雙極拱線（積分器單元測試）產生折線，GPU 流動粒子沿線；`approx`。
6. **近距離觀察**：選取太陽時最小距離放寬至 ~1.0002 R☉，近 / 遠平面按場景段切換。

## 6. 風險與緩解（技術面）
| 風險 | 緩解 |
| --- | --- |
| 日冕體積步進在 4K 超預算 | 半解析度＋重投影；步數由 quality 控制；4K 不設硬門檻 |
| `logarithmicDepthBuffer` 增加 fragment 成本 | Phase 1 第一週以 A/B 測量，必要時改分段近遠平面 |
| 浮點抖動（近距離） | 沿用 floating origin；新增「貼近太陽表面」回歸測試 |
| 雙 GPU 筆電跑在內顯 | 偵測並警告；文件說明 Windows 圖形偏好 |
| 程序化外觀被誤認為觀測 | `LayerMeta`＋UI 徽章＋截圖驗收項 |
| 授權 | 不引入外部影像；NASA／ESO 內容只存連結；若用，逐項查證條款（見 §7.5） |

## 7. P0.1 補充規格（審查修正）

**決策**：保留 Three.js＋WebGL2＋GLSL；**WebGPU 遷移暫緩**（負責人決策，§3.1 中「Phase 3 後評估」作廢，改為不在目前範圍）。階段編號一律 SL-P（見 ROADMAP）。

### 7.1 獨立 2D 降級
現有 `visualTextures.ts` 的 Canvas2D 只是 WebGL 場景內的貼圖，**WebGL 不可用時並不能獨立運作**，不能算降級。SL-P1A 須新增不依賴 WebGL 的 2D 路徑：以 Canvas2D（或 SVG）繪製太陽示意圖（圓盤、肢體昏暗漸層、黑子、日冕光暈），掛在同一 `BodyVisual` 介面的 `fallback2D` 實作。觸發條件：`getContext('webgl2')` 失敗、shader 編譯失敗、`webglcontextlost` 逾時未恢復、使用者選 Low。2D 路徑同樣顯示 `LayerMeta` 標示與教學文字，並有單元／E2E 測試。

### 7.2 GPU 資源生命週期
- 每個 `BodyVisual` 擁有並負責 dispose 其 geometry、material、texture、**render target**、程式；`quality` 切換或 `renderScale` 變更時重建 render target，舊的立即 dispose。
- `webglcontextlost`：停止繪製並顯示降級；`webglcontextrestored`：全部 GPU 資源由 CPU 端描述重建（不保存 GPU 狀態）。
- React Strict Mode 雙掛載：沿用「dispose 後不可重用」規則。
- 驗證：以 `renderer.info.memory`（geometries／textures）在 mount→dispose→mount 循環 N 次後回到基準值（測試）；10 分鐘穩定性測試監看 VRAM 與 heap 不得持續增長（ROADMAP A4）。

### 7.3 動態解析度防震盪
- 狀態機：`renderScale` 以離散階（如 1.0／0.85／0.7／0.6／0.5）調整，**不連續微調**。
- 降階：連續 30 幀 P95 超過該檔預算 → 降一階；兩次調整間冷卻 ≥ 3 秒。
- 升階：連續 ≥ 10 秒 P95 低於預算的 70%，且距上次調整 ≥ 30 秒 → 升一階；**同一檔位 1 分鐘內最多調整 2 次**，超過則鎖定當前階並提示使用者手動選檔。
- 不自動升到 Ultra；`prefers-reduced-motion` 與頁面隱藏（`visibilitychange`）時暫停調整，避免把後台節流誤判為過載。
- 具滯後（hysteresis）：降階與升階門檻不同，避免在邊界來回。狀態機為純函式，附單元測試（以合成幀時間序列驗證不震盪）。

### 7.4 體積渲染（日冕、日珥）的遮擋與透明混合
- **繪製順序**：①不透明（太陽球、行星）寫深度 → ②日冕體積（半解析度 render target）→ ③日珥／暗紋（透明）→ ④磁力線與粒子（加法）→ ⑤bloom → ⑥色調映射 → ⑦UI 疊層。
- **遮擋**：日冕 ray 與太陽球做射線—球體求交，光線在進入太陽球處終止，日面本身遮住其後的日冕；對近處行星／其他不透明物，以深度紋理在半解析度下取樣做 ray 截斷。
- **上採樣**：半解析度結果以深度感知（depth-aware）雙邊上採樣合成至全解析度，避免太陽邊緣光暈與暈邊。
- **透明混合**：日冕使用預乘 alpha（premultiplied）合成；日珥依相機距離由遠到近排序；磁力線與粒子用加法混合且不寫深度。不採用需要額外 pass 的 OIT，除非實測證明排序不足。
- **待驗證**：`logarithmicDepthBuffer` 與自訂深度讀取／重建世界位置的一致性，列為 P1A 的 A/B 實測項，結果寫入 DECISIONS。
- 驗收：360° 環繞與肢緣特寫無穿幫、無明顯暈邊；日面前方的日珥與日面後方的日冕前後關係正確。

### 7.5 NASA／ESO 資料與授權（負責人已同意使用經查證者）
每項外部資料入庫或載入前須建立一筆來源紀錄：來源 URL、提供者、**授權／使用條款原文出處**、取得日、檔案雜湊、用途與 `ScienceLevel`（`observed`／`simulated`）。條款未查證者標「待查證」，不得使用。大檔不入 git（只存清單與雜湊，需要時以腳本下載）。本機參考影片與講義維持「僅內部參考、不提交」。

### 7.6 尚待查證（不得當作事實使用）
IAU 太陽自轉軸方向；肢體昏暗係數 u；Shue 磁層頂參數；極光橢圓模型與授權；Chapman 層參數；各 NASA／ESO 資料之授權條款。
