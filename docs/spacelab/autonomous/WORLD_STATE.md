# 統一世界狀態（Batch E）

更新：2026-12-18（Asia/Taipei）。本檔說明 Batch E–L 加入的「世界層」如何接在既有架構上，以及它**沒有**改變什麼。

## 1. 單一世界、單一時間、單一相機

- 世界仍只有一個 `RenderSceneController`（純 Three.js）＋一個 `SceneLogic`；沒有第二套場景或相機。SpaceLab 的實驗圖層、太陽系探索與新增天體共用同一個場景、同一條模擬時間（儒略日 TDB）與同一台相機。
- 狀態變更仍只走 `dispatch(Command)`（`setFocus`、`setScale`、`setPaused`、`setTimeRate`、`setTime`…）。世界層不直接寫 store。
- 座標轉換仍只有 `web/src/render/renderSpace.ts`；世界層寫入 Three.js 的位置都是 `sceneWorldPosition`（已扣除浮動原點）的結果或其相對量。

## 2. 新增的模組（都在延遲載入的 `install` chunk，不進首屏）

| 檔案 | 職責 | 依賴 three |
|---|---|---|
| `web/src/ephemeris/extensible.ts` | 首屏唯一新增：可抽換實作的星曆包裝（`impl`） | 否 |
| `web/src/world/kepler.ts` | Kepler 方程式、軌道基底、二體狀態向量 | 否 |
| `web/src/world/worldCatalog.ts` | 40 個擴充天體（`shared/catalog/worldBodies.json`）＋複合星曆 | 否 |
| `web/src/world/sceneExplain.ts` | 場景解說：距離、光行時、相位、本影（離線計算） | 否 |
| `web/src/world/tours.ts` | 9 段自動運鏡的鏡位資料與插值 | 否 |
| `web/src/world/visuals/shaders.ts` | 岩質／地球／氣體行星／程序化衛星／大氣／環／族群／彗尾 shader | 否（字串） |
| `web/src/world/visuals/bodyStyles.ts` | 每個天體的外觀設定、IAU 自轉軸、科學層級註記 | 否 |
| `web/src/world/visuals/belts.ts` | 主帶（含 Kirkwood 空隙）、特洛伊群、古柏帶的統計族群 | 否 |
| `web/src/world/visuals/worldVisuals.ts` | 透過 `controller.frameHook` 升級材質、姿態、陰影、環、彗尾、族群、天空 | 是 |
| `web/src/world/install.ts`、`WorldHud.tsx` | 安裝、`WorldApi`、運鏡驅動、探索面板 | 否／React |

對既有檔案的修改只有四處：`sceneController.ts`（`addBody` 延遲建立、`frameHook`、`getInternals()`、2D 後備改為動態載入）、`sceneLogic.ts`（`bodies` 改為即時讀取）、`renderSpace.ts`（展示尺度下衛星距離下限）、`App.tsx`（包裝星曆、動態載入世界層）。

## 3. 世界內容

- 天體：太陽、8 行星、月球（既有，astronomy-engine）＋ 27 顆衛星、5 顆矮行星、5 顆小行星、4 顆彗星（JPL Horizons 密切要素＋二體傳播）。完整清單與每個欄位的來源見 `CELESTIAL_BODY_REGISTRY.json`。
- 統計族群（**不是真實目錄**）：主帶、木星特洛伊群、古柏帶。介面與註記都標示為統計生成；「真實稀疏」模式只留下目錄內的真實天體。
- 尺度：`real`（1 場景單位＝1000 km，1:1）與 `display`（100 單位／AU、半徑對數放大、衛星距離放大）。相機相對渲染＋對數深度緩衝，可由 30 AU 外連續飛到行星表面附近。
- 顯示模式：沉浸（無面板、標籤、軌道、選取環）、電影（自動運鏡）、科學（軌道、標籤、來源）、教學（觀察重點＋場景解說）。切換模式不重置世界時間、焦點或相機。

## 4. 降級

- 後端不需要：世界層完全在前端計算。
- 軟體渲染（SwiftShader／llvmpipe）：走**最小路徑**——不載貼圖、不升級材質、不建立族群與天空，只保留擴充天體目錄與探索介面（實測完整世界層讓每頁啟動多 3–4 秒）。
- 畫質 Low 或網址加 `?worldLow=1`：走低階視覺路徑——關閉雲影、極光、細部雜訊、陰影半影，族群點數降低。
- 貼圖載入失敗時保留程序化外觀，不擋畫面。
- `install` chunk 載入失敗時，原本的太陽系（10 個天體）照常運作。

## 5. 未納入世界層的項目

見 `REMAINING_WORK.md`。重點：太陽本體（V-01…V-05）沒有重做；太陽風／CME／磁層／極光的視覺升級（Batch H）沒有做，仍是 Batch D 的版本；沒有體積雲、體積環、地形位移。

---

# E–L 09:00 輪增補（2026-12-19）：事件、磁層與助教共用同一份世界狀態

## 6. 世界狀態快照

- `web/src/world/worldState.ts`：`worldSnapshot()`／`sceneForTutor()` 由 store、相機、世界事件 store 組出一份快照（頁面、焦點、時間、倍率、尺度、相機模式、事件 id／進度／參數／畫面讀值、A／B 對照）。助教的每次請求、收藏、E2E 都讀同一份。
- 沒有第二套時間或相機：事件以 `startJdTdb` 錨定在世界時間上；主世界中事件時間軸位置＝f(世界時間 − 起點)（`world/eventTime.ts`，起始段、DBM 傳播段、磁層響應段的時間壓縮各不相同）。實驗頁開啟時由實驗時鐘驅動，離開時重新錨定起點，所以世界時間不會被改動、事件從同一刻接續。

## 7. 本輪新增模組

| 檔案 | 職責 | 依賴 three |
|---|---|---|
| `web/src/world/worldEvent.ts` | 世界事件 store：參數、A／B 對照（`timePolicy` keep／replay）、畫面讀值 | 否 |
| `web/src/world/eventTime.ts` | 事件時間 ↔ 物理時間 | 否 |
| `web/src/world/eventRuntime.ts` | 主世界事件執行期：時間驅動、跟隨前緣、來源活動區、極區視角、磁層讀值（`boundaryTimeline`） | 否（只用型別與相機 rig） |
| `web/src/world/visuals/eventVisual.ts` | CME 前緣球冠殼層、來源活動區亮斑（示意） | 是 |
| `web/src/world/visuals/magnetoVisual.ts` | 地球磁層頂（Shue 形狀）、偶極磁力線、極光橢圓（示意；數值來自事件模型） | 是 |
| `web/src/world/FlightPad.tsx` | 螢幕六自由度飛行面板 | 否（React） |
| `web/src/assistant/*` | 學習助教：API、意圖解析、允許清單動作、離線降級、進度、面板 | 否 |
| `server/app/tutor/*` | 場景事實重算、概念卡、公式計算器、出題與批改、本機模型與查核 | — |

寫入 Three.js 的位置全部取自該幀 `FrameModel.bodies[].renderPosition`（相機相對）；自由飛行的相機位置與渲染位置同為 Three.js 軸向的場景單位。

## 8. 降級與限制

- 軟體渲染最小路徑：不畫 CME 殼層、來源活動區與磁層；事件時間、HUD 讀值、助教與對照照常運作（E2E 走這條路徑）。
- 事件固定朝向地球；來源活動區畫在日面上朝向地球的位置（與日面貼圖上的黑子無對應）。
- 磁層：偶極軸與自轉軸對齊（實際差約 9°）、沒有磁尾拉伸與電流片、磁層頂張開係數固定；展示尺度下隨地球放大，與地月距離不成比例。超過約 45 個地球半徑不畫。
- 主世界沒有粒子尺度的太陽風／磁層動畫（仍在實驗頁）；太陽內部剖面仍只在實驗頁。

---

# E–L 17:00 輪增補（2026-12-19）：事件契約 v2、主世界太陽、事件來源

## 9. 事件契約 v2（同一個事件只有一組數字）

- **傳播終點固定**：事件啟動時把該時刻的星曆日地距離（R☉）記進事件（`earthDistanceRsun`），事件期間不再重新取樣。前端的事件時間換算、畫面讀值、後端的一般問答、A／B 對照、出題都用這一個值。沒有星曆日距時退回固定 1 AU，並在回答裡標示。
- **獨立基準**：`shared/fixtures/eventContract.json` 由另寫的 RK4 積分產生（不呼叫產品的 DBM 實作）；`web/src/world/eventContract.test.ts` 與 `server/tests/test_tutor_el1700.py` 都對它比對。
- **此刻與穩定後分開**：後端的事實 E7 是「響應穩定後的 Shue 值」，E10 是「此刻畫面的逐步響應讀值」（前端送來、標示為畫面讀值，未同步時不引用）；時間分段在 E11。
- **A／B 身分**：對照快照帶 `active`（目前畫面套用哪一個）與兩邊的事件 ID；題目與回答的 A、B 一律取自快照，不取「目前套用的參數」。
- **定位**：`event.seek(t)` 先暫停、再定位並鎖定目標，直到世界時間追上。

## 10. 主世界太陽觀測（同一個世界、同一個太陽）

| 檔案 | 職責 | 依賴 three |
|---|---|---|
| `web/src/world/sunObserveState.ts` | 觀測狀態 store：波段（white／halpha／euv）、剖面（開關、楔形角、能量箭頭、探針半徑）、選取的活動區 | 否 |
| `web/src/world/activeRegions.ts` | 由首屏太陽的黑子佈局建立活動區（持續 ID `AR-01`…）、與地球方向的夾角、是否面向地球、是否掃過地球（夾角 ≤ CME 半張角） | 否 |
| `web/src/world/sunRuntime.ts` | 執行期：延遲載入觀測圖層、飛到活動區上空、從活動區啟動事件、探針讀值（`science/sun/interior` 的 Model S 內插） | 否（型別） |
| `web/src/world/visuals/sunObserve.ts` | 疊在同一顆太陽上的 Hα／EUV 假色層、缺一個楔形的光球＋兩個剖面＋內壁、活動區標示環、EUV 日冕環（自組管狀幾何） | 是 |
| `web/src/world/SunPanel.tsx` | 太陽面板（延遲載入） | 否（React） |

- 沒有第二顆太陽或第二個場景：觀測圖層掛在首屏 `SunVisual` 的同一個網格下；剖面是暫時換掉光球幾何（`setGeometryOverride`），關閉時換回。相機、時間、焦點都不變。
- 自訂著色器都含對數深度的 chunk（renderer 開了 `logarithmicDepthBuffer`）。
- **首屏大小**：`three` 在首屏主 chunk，延遲 chunk 用到主 chunk 沒用過的 three 類別會讓首屏變大。本輪日冕環原本用 `TubeGeometry`／`CatmullRomCurve3`，首屏因此 279.60 kB，改成自組幾何後 276.21 kB。
- 快照新增 `sunBand` 與 `sun`（剖面、探針讀值、選取的活動區與其幾何）；後端對應 `SunObservation`，事實 S5（探針，來源 `modelS1996`）、S6（活動區）。

## 11. 事件來源與方向

- `EventSource`：`regionId`、噴發方向（場景軸向的單位向量）、與「太陽→地球」的夾角、`hitsEarth`。由活動區啟動時寫入事件；預設的「朝向地球的教學 CME」沒有來源活動區。
- `hitsEarth = false` 時：前緣仍沿噴發方向傳播，磁層維持平靜值，HUD 顯示「沒有掃過地球」；後端事實 E12 說明來源與方向，並改寫抵達、磁層、極光相關事實；出題時不取這個事件的數字。
- 限制：活動區是示意佈局，只隨太陽自轉、不生成不衰亡；CME 沿噴發當下的徑向直線傳播（不偏轉、不考慮背景太陽風結構）。

## 12. 自由飛行的錨點

- 自由飛行的相機位置跟著焦點天體的位移移動（世界時間快轉時不會被留在原地）。進入自由飛行時的錨點取「最後一幀的焦點位置」；若同一瞬間尺度也切換（焦點座標整體改變），相機會跟著移動。修正前錨點為空，相機會留在舊尺度的座標（真實尺度下那裡在太陽旁）。
