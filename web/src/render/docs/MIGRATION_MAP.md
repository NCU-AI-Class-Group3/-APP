# Phase 0 → 正式框架 移植對照表（B）

來源：`D:\B-phase0-research`（獨立 Vite PoC，commit `05f527e`，保留不動）。目標：`web/src/render/`（B 擁有）。
**結果標記**：✅ 已移植並測試　🔁 以正式模組取代（不重複移植）　⏸ 暫不移植（原因見備註）　⚠️ 需他人確認

## 1. 模組對照

| PoC 原始檔 | 目標檔 | TS 重構 | 依賴共用型別 | 與他人功能重複 | 可直接移植 | 需確認 | 對應測試 | 狀態 |
|---|---|---|---|---|---|---|---|---|
| `src/scale.js`（AU/km/渲染單位、對數壓縮） | — | — | — | **與 A 的 `renderSpace.ts`／`core/units.ts` 重複**；展示尺度定義不同（PoC：對數距離壓縮；正式：1 AU=100 單位線性＋半徑對數放大＋衛星距離×40） | 否 | 否（正式規範優先） | `sceneModel.test.ts` 的 scale 三項（重寫） | 🔁 |
| `src/floatingOrigin.js` | `sceneModel.ts`（以正式管線＋相機為原點）、`renderSpace.ts` 的 `toRenderPosition` | 是 | `Vec3` | **與 A 的 floating origin 重複** | 否 | ⚠️ A：以「相機」為 origin（ARCHITECTURE §3.4 規劃 Phase 2） | `sceneModel.test.ts` floating origin 2 項 | 🔁＋✅ |
| `src/orbitCamera.js` | `camera/orbitCamera.ts` | 是 | `Vec3` | 否（A 用 drei `OrbitControls`，已移除改用自有核心） | 是 | 否 | `camera/camera.test.ts` 2 項 | ✅ |
| `src/flyCamera.js` | `camera/flyCamera.ts` | 是 | `Vec3` | 否 | 是 | 否 | `camera/camera.test.ts` 2 項 | ✅ |
| `src/main.js` 追蹤／flyTo／平移／模式切換 | `camera/cameraController.ts` | 是（抽成純核心） | `Vec3` | 否 | 是 | ⚠️ A：`focus` 指令同時負責 flyTo | `camera/camera.test.ts` 新增 7 項 | ✅ |
| `src/pick.js` | `pick.ts` | 是 | 否 | 否 | 是 | 否 | `pick.test.ts` 3 項＋2 新增 | ✅ |
| `src/main.js` Three.js 場景、輸入、行星、軌道線 | `SceneCanvas.tsx`（R3F）＋`sceneModel.ts` | 是 | `SceneViewProps`、`EphemerisProvider`、`CelestialBody`、`StateVector` | 取代 A 的最小場景（B 擁有該檔） | 是 | ⚠️ 見 INTERFACE_PROPOSALS | 無自動化（需 WebGL）；瀏覽器實測 | ✅ |
| `src/main.js` 時間倍率（`[` `]` Space）、`setDate`、`sceneApi` | — | — | `Command` | **與 A 的 store／D 的控制面板重複**；場景不得改 store | 否 | ⚠️ A/D：場景無 `onCommand` | 瀏覽器：D 面板 `setTimeRate` 實測 | 🔁⏸ |
| `src/main.js` `X` 切換比例、`setScale` | — | — | `Command` | 與 A 的 `setScale` Command／D 面板重複 | 否 | 否 | 瀏覽器：面板切換實測 | 🔁 |
| `src/kepler.js` | `ephemerisReference/kepler.ts` | 是 | `Vec3`、`core/units`、`core/time` | 與 C 的 astronomy-engine Provider **功能重疊但定位不同（參考實作）** | 是 | ⚠️ C | `ephemerisReference/kepler.test.ts` 4 項 | ✅（保留為參考，不接入 App） |
| `src/bodies.js`（九天體＋半徑／自轉週期） | `ephemerisReference/keplerProvider.ts`（天體表）、`bodyAppearance.ts`（自轉） | 是 | `CelestialBody` | **與 C 的天體目錄重複**（正式目錄目前只有 sun/earth/moon/mars） | 暫代 | ⚠️ C | `sceneModel.test.ts` | ✅（標示為暫代） |
| — 新增：`keplerProvider.ts` | `ephemerisReference/keplerProvider.ts` | 是 | `EphemerisProvider`、`StateVector` | 與 C 的 Provider 角色相同，**非預設、不接入 App** | — | ⚠️ A/C | `sceneModel.test.ts`（兩種 provider 同一組契約測試） | ✅ |
| `src/data/jplTable1.json`＋`tools/fetch-jpl-table1.mjs` | `ephemerisReference/data/`、`tools/` | 否（JSON／Node 腳本） | 否 | 與 C 的 `docs/DATA_SOURCES.md` 資料來源紀錄相關 | 是 | ⚠️ C（來源紀錄由 C 的 DATA_SOURCES 收錄） | `kepler.test.ts` 資料完整性 2 項 | ✅ |
| `test/fixtures/horizons-heliocentric.json`＋`tools/fetch-horizons.mjs` | `ephemerisReference/fixtures/`、`tools/`、`horizonsFixture.ts` | 是（型別化讀取） | `Vec3` | 與 C 的 Horizons 比對測試（ROADMAP Phase 1）相關 | 是 | ⚠️ C | `kepler.test.ts`、`astronomyEngine.test.ts` | ✅ |
| `tools/errorMetrics.js` | `ephemerisReference/errorMetrics.ts` | 是 | `Vec3` | 否 | 是 | 否 | `kepler.test.ts` 3 項 | ✅ |
| `tools/accuracy-report.mjs` | `docs/phase0-research/accuracy-table.txt`（結果）；腳本留在 PoC | 否 | — | — | — | — | 結果以測試固化 | ⏸ 腳本未移植（結果與測試已移植） |
| `docs/*.md`、`*.md` 研究文件 | `docs/phase0-research/` | — | — | — | 是 | 否 | — | ✅（原樣保存，部分已被正式文件取代，見該目錄 README） |
| `window.sceneApi` | — | — | — | 被正式 `SceneViewProps`＋Command＋`__ASTRO_DEBUG__` 取代 | 否 | — | — | 🔁 |

另新增（PoC 沒有）：`inputGuards.ts`（輸入框聚焦時停用鍵盤）、`bodyAppearance.ts`（自轉）、`dev/harness.*`（B 的獨立測試畫面）、`SceneCanvas` 的 `__ASTRO_DEBUG__.scene`／`lastPickId`（選填欄位，向後相容）。

## 2. 原 46 項測試覆蓋對照

| 原檔（項數） | 新位置 | 結果 | 覆蓋是否保留 |
|---|---|---|---|
| `core.test.js` scale（3） | `sceneModel.test.ts` scale 3 項 | 重寫 | **意圖保留，數學定義改變**：PoC 的對數壓縮已由 A 的線性展示尺度取代；改測「真實尺度 1 單位=1000 km 可還原」「展示尺度對距離單調」「兩種尺度保持方向」。原壓縮函式的測試不再適用（函式已不存在）。 |
| `core.test.js` floating origin（1） | `sceneModel.test.ts` floating origin 2 項 | 重寫 | 保留並擴充：30 AU 處 1.5 km 偏移在正式管線 `toRenderPosition` 下仍保留，且誤差小於原生 float32 的 10⁻⁶ 倍（門檻與原測試相同）。 |
| `core.test.js` orbit camera（2） | `camera/camera.test.ts` | 逐項移植 | 保留 |
| `poc.test.js` kepler（4） | `ephemerisReference/kepler.test.ts` | 逐項移植 | 保留 |
| `poc.test.js` fly camera（2） | `camera/camera.test.ts` | 逐項移植 | 保留 |
| `poc.test.js` pick（3） | `pick.test.ts` | 逐項移植 | 保留 |
| `jpl-crossval.test.js`（9） | `kepler.test.ts`「legacy regression guard」 | 逐項移植 | 保留，門檻不變 |
| `jpl-table1-and-metrics.test.js`（22：資料完整性 2、指標 3、模型限制 8、產品門檻 8、參考定義 1） | `kepler.test.ts` | 逐項移植 | 保留，門檻不變 |

合計 46 項 → 42 項逐項移植、4 項（scale 3＋floating origin 1）因正式尺度定義改變而重寫。**未降低任何門檻。**
新增測試 33 項（`camera.test.ts` 7、`pick.test.ts` 2、`inputGuards.test.ts` 3、`sceneModel.test.ts` 13、`astronomyEngine.test.ts` 8）。
前端測試總數：A 的基準 33 項 ＋ B 的 79 項（46 移植／重寫 ＋ 33 新增）＝ **112 項**（本機實測，2026-12-01）。
