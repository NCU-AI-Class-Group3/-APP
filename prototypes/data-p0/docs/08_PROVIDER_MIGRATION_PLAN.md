# 08 — 正式 EphemerisProvider 移植計畫與跨模組相容性審查（Phase 0 Integration 準備）

記錄日期：2026-12-01（C）。**本文件是計畫，不是實作**：Phase 1 尚未開始，`web/src/ephemeris/`、`server/app/astro/`、`shared/fixtures/` 與共用 Contracts 都未修改。以下「已實測」的數字來自研究原型與本機抽查，**不代表正式 APP 已完成整合**。

審查基準：`development/all` = `1398bd3`；A 的 PR #3（`development/core` `a846ab2`）；B 的 Draft PR #9（`development/3d` `1d18ff2`）。

## 1. 正式框架現況（已閱讀）

| 位置 | 擁有者 | 現況 |
|---|---|---|
| `web/src/contracts/ephemeris.ts` | A | `EphemerisProvider { id; listBodies(); getBody(); getState(bodyId, jdTdb) }`；`getState` 必須同步、純函式、回傳**日心 ICRF km**，不得在其中發網路請求 |
| `web/src/core/types.ts` | A | `CelestialBody { id, name{en,zhTW}, kind, parentId, naifId?, meanRadiusKm, gmKm3S2?, color }`；`StateVector { bodyId, frame, centerId, epochJdTdb, positionKm{x,y,z}, velocityKmS? }`；**沒有** sources、精度、有效範圍、軌道週期、自轉欄位 |
| `web/src/core/time.ts` | A | UTC→TT 以閏秒表＋32.184 s；**TDB 視為 TT**（差 < 2 ms）；`julianDateTdbToDate()` |
| `web/src/core/frames.ts`、`units.ts` | A | ICRF↔ECLIPJ2000 旋轉；**黃赤交角 84381.406″（IAU 2006）** |
| `web/src/ephemeris/index.ts` | C | `createEphemerisProvider()` 目前回傳 A 的 `MockEphemerisProvider`（4 個天體圓軌道） |
| `web/package.json` | A | `astronomy-engine ^2.1.19`（lock：2.1.19，MIT），目前只在 `mocks/mockBodies.test.ts` 使用 |
| `server/app/astro/provider.py`、`router.py` | C | Protocol＋`MockEphemerisProvider`（任何時刻回傳 J2000 靜態位置）；`/api/bodies`、`/api/ephemeris?body&jdTdb` |
| `shared/fixtures/bodies.json` | 結構 A／內容 C | 4 個天體（sun、earth、moon、mars）＋J2000 位置 |
| `docs/INTERFACES.md` | A | §4 星曆提供者、§6 REST、§9 相容性規則（新增選填欄位優先） |

## 2. 研究原型 vs 正式介面：所需修改

| 項目 | 研究原型（`prototypes/data-p0`） | 正式介面 | 移植做法 | 需 A 定案？ |
|---|---|---|---|---|
| 命名 | snake_case | camelCase（前端）、Pydantic alias（後端） | 依正式命名重寫，不搬原型 Schema | 否 |
| 天體 ID | `sun`、`earth`…、`exoplanet:*` | `BodyId` 小寫英文 | 太陽＋八大行星沿用相同 ID；系外行星**不在本階段** | 否 |
| 座標向量 | `[x,y,z]` 陣列 | `Vec3 {x,y,z}` float64 | 轉換 | 否 |
| 原點 | 每筆 state 帶 `center_id`（sun／ssb／earth） | 標準 `centerId: 'sun'` | 正式 provider 只輸出日心 | `ssb` 保留字（Issue #8） |
| 座標系 | ICRF 或 ECLIPJ2000（84381.448″） | 標準 ICRF；ECLIPJ2000 用 84381.406″ | 正式 provider 只輸出 ICRF，不經黃道轉換 | 交角定義（Issue #8） |
| 時間 | 自寫 UTC→TT→TDB（含週期項） | `core/time.ts`（TDB≈TT） | 使用 `core/time.ts`；差 ≤ 1.7 ms，可忽略 | 否 |
| 資料來源 | `sources[]` | 無 | 等 A 加欄位；暫存在 C 模組內的常數 | **是**（Issue #8） |
| 精度等級 | `precision_class` | 無 | 同上 | **是** |
| 有效範圍 | Table 1、DE440s 的 JD 範圍 | 無 | 同上；超出範圍的行為需定案 | **是** |
| 軌道週期、自轉週期 | 有（NAIF／Kepler 第三定律推導） | 無 | B 目前在 `render/bodyAppearance.ts` 用暫代值 | **是** |
| 物理常數 | NAIF `gm_de440`、`pck00011`（程式讀取） | fixture 中手動整理的值 | 以可重建的腳本產生 fixture 內容 | 否（內容屬 C） |
| 高精度星曆 | Horizons＋DE440s（Python） | 前端同步 provider；後端選用 | 前端用 astronomy-engine；Horizons 只做**測試基準**與後端選用 | 後端依賴（Issue #8） |

## 3. 第一階段實作計畫（Phase 1 開始後才執行）

範圍嚴格限於：**太陽＋八大行星**（月球列為下一步，系外行星、深空天體不做）。

| # | 工作 | 檔案（C 擁有） | 完成條件 |
|---|---|---|---|
| 1 | `AstronomyEngineProvider implements EphemerisProvider` | `web/src/ephemeris/astronomyEngineProvider.ts` | `id = 'astronomy-engine'`；`getState` 同步、純函式；`listBodies()` 回傳 9 個天體 |
| 2 | 天體 ID 對應表 | `web/src/ephemeris/bodyMap.ts` | `sun→Body.Sun`、`mercury…neptune→Body.*`；**`earth→Body.Earth`（地球本體，不是 `Body.EMB`）**；NAIF ID：10、199、299、399、499、599、699、799、899 |
| 3 | 時間轉換 | 同 1 | 以 `Astronomy.AstroTime.FromTerrestrialTime(jdTdb − 2451545.0)` 建立時間，**不經 JS `Date`**（理由見 §5.3） |
| 4 | 科學座標 | 同 1 | `HelioVector`（EQJ ≈ ICRF，AU）× `AU_KM` → `positionKm`；`frame: 'ICRF'`、`centerId: 'sun'`；不在 provider 內做黃道轉換 |
| 5 | 物理資料 | `web/src/data/bodies.ts`（或 A 指定位置） | 半徑、GM 由 NAIF `pck00011.tpc`、`gm_de440.tpc` 經腳本產生，附來源與取得日期；不手抄 |
| 6 | 資料來源紀錄 | 同 5＋`docs/DATA_SOURCES.md` | 每個數值可追溯；astronomy-engine 版本與授權聲明保留方式（§4） |
| 7 | 有效範圍 | 同 1 | 依 Issue #8 定案實作（擲錯或降級＋標示）；範圍值須先查 astronomy-engine 文件，**目前未核對** |
| 8 | Horizons 回歸測試 | `web/src/ephemeris/astronomyEngine.horizons.test.ts`＋小型 fixture | 太陽＋八大行星**本體中心**、日心、ICRF（Horizons `REF_PLANE=FRAME`），每顆 ≥ 3 個曆元（DATA_SOURCES §4）；門檻：ROADMAP 的 36″，另設略高於實測值的回歸護欄 |
| 9 | 切換接點 | `web/src/ephemeris/index.ts` | `createEphemerisProvider()` 改回傳新 provider（一行變更，其他模組不改） |
| 10 | 後端對應 | `server/app/astro/provider.py` | 依 A 對後端依賴的決定；在那之前維持 Mock |

## 4. 授權聲明的保留方式（astronomy-engine）

- 正式 repo 安裝版本：**2.1.19**（`web/package-lock.json`，`license: "MIT"`）。
- 上游 LICENSE（cosinekitty/astronomy，master）：MIT，Copyright (c) 2019-2025 Don Cross。
- npm 2.1.19 套件**沒有獨立 LICENSE 檔**；授權全文以檔頭註解形式內嵌在 `astronomy.js`、`esm/astronomy.js`（Copyright (c) 2019-2023 Don Cross，含 `@license MIT`）。
- **實測**：以預設 Vite 設定建置一個只 import astronomy-engine 的最小頁面，輸出的 JS **不含**上述授權聲明（Vite 壓縮時移除註解）。MIT 要求「著作權聲明與授權聲明須包含在所有副本或主要部分中」，因此 Phase 1 正式 bundle 含 astronomy-engine 時，需要由 A 決定保留方式，例如：建置時產生第三方授權檔（THIRD_PARTY_NOTICES）並隨發布檔案提供，或設定保留 legal comments。這屬於建置設定（A 擁有），已列入 Issue #8。

## 5. 與 B（Draft PR #9）的科學資料相容性

### 5.1 一致的部分

| 項目 | B | C | 判定 |
|---|---|---|---|
| Kepler 參考模型 | JPL Table 1，程式從官方頁面解析 | 同一來源、同一方法 | 一致；數值互相印證（火星最大三維誤差兩邊都是 69,513 km；海王星 1,099,195 vs 1,099,650 km；土星 4,395,687 vs 4,395,661 km） |
| Kepler 原點 | 日心（太陽中心），比對 Horizons `500@10` | 日心 | 一致。**JPL Table 1 是日心模型，不因 B 觀察到海王星對 SSB 誤差較小而改變原點** |
| Kepler 定位 | 參考實作，不接入 App，不取代 astronomy-engine | `approximate_model`，只能展示 | 一致 |
| 正式科學座標 | 日心 ICRF（`KeplerReferenceProvider` 由黃道轉 ICRF 輸出） | 日心 ICRF | 一致 |
| 時間 | 依 `core/time.ts` 用 `jdTdb` | 同 | 一致 |
| 半徑（8 行星＋太陽） | 展示用暫代值 | NAIF pck00011 體積平均 | 差 ≤ 0.3 km |
| 自轉週期 | 展示用暫代值（小時） | NAIF pck00011 `360°/W1` | 除海王星外差 ≤ 0.01%；**海王星 B 16.11 h vs IAU 模型 15.966 h（差 0.9%）**——Phase 1 改用 C 的目錄值並標示來源 |

### 5.2 需要澄清或修正的部分

| 項目 | 現況 | 影響（量級） | 建議 |
|---|---|---|---|
| 地球 vs 地月質心 | B 的 `KeplerReferenceProvider` 以 Table 1 的 EM Bary 當 `earth` | B 實測差最大 4,912 km | 正式 provider 用 `Body.Earth`；參考實作應註明 `earth` 實為 EMB（B 已在註解中說明） |
| 本體 vs 系統質心 | B 的 Horizons fixture 以系統質心（1–8）為主，另有 `*_body` | B 實測差最大約 4.6×10³ km（天王星） | Horizons 回歸測試比對**本體中心**（199…899），與正式 `earth`＝本體一致；astronomy-engine 外行星為本體或質心：B 註記為本體，C **未獨立核對**原始碼 |
| 黃赤交角定義 | `core/units.ts` 用 84381.406″；Horizons／NAIF 的 ECLIPJ2000 用 84381.448″ | 差 0.042″（2.04×10⁻⁷ rad）：黃道↔ICRF 轉換造成最多約 r×2×10⁻⁷ 的偏差——地球約 30 km、海王星約 900 km | 科學層只用 ICRF 時不受影響；B 以黃道 fixture 比對時會內含此差。請 A 定案（Issue #8） |
| astronomy-engine 時間輸入 | B 的對照測試用 `julianDateTdbToDate()` 轉成 `Date` 再呼叫 `HelioVector` | astronomy-engine 把 `Date` 當 UT，並用自己的 ΔT 模型：2026-12-01 算出 TT−UT = **75.616 s**，閏秒表推得 TT−UTC = **69.184 s**，多 6.4 s（地球約 190 km） | 正式 provider 用 `AstroTime.FromTerrestrialTime()` 直接給 TT（§3 #3） |
| 軌道週期 | B 從 Table 1 的 a 推算 | 兩體近似 | 需 A 決定是否加入 `orbitalPeriodDays?` 或取樣方法 |
| 資料來源 | B 的 JSON `_meta` 已記錄 Table 1 與 Horizons 的取得日期 | — | C 將在 DATA_SOURCES 合併記錄（B 的 PR 合併後） |

### 5.3 astronomy-engine 單點抽查（C，2026-12-01，非正式測試）

對照 Horizons（DE441）日心 ICRF **本體中心**，曆元 2026-12-01 00:00 UTC（JD_TDB 2461375.50080），兩種時間輸入：

| 天體 | 直接給 TT：誤差 km／角度 | 經 `Date`（UTC）：誤差 km／角度 |
|---|---|---|
| 水星 | 3,268／7.85″ | 3,050／6.96″ |
| 金星 | 3,609／6.69″ | 3,825／7.12″ |
| 地球 | 447／0.24″ | 418／0.08″ |
| 火星 | 1,069／0.56″ | 1,161／0.67″ |
| 木星 | 15,470／2.24″ | 15,451／2.23″ |
| 土星 | 69,388／10.13″ | 69,328／10.13″ |
| 天王星 | 85,157／5.70″ | 85,153／5.70″ |
| 海王星 | 334,398／14.91″ | 334,424／14.91″ |

- 只有**一個曆元**，不能代表全期間；B 的 1900–2050 測試結果為 ≤ 17.3″。兩者量級一致，皆在 ROADMAP 36″ 門檻內。
- 在這個曆元，「直接給 TT」並沒有全面比較小：模型本身的誤差遠大於 6.4 s 時間差的影響。改用 TT 的理由是**定義正確**（避免引擎自帶的 ΔT 外推），而不是這次抽查的數字。

## 6. 正式 APP 呈現八大行星的必要條件

| # | 條件 | 負責 | 狀態 |
|---|---|---|---|
| 1 | A 宣布 Phase 1 開始 | A | 未開始 |
| 2 | Issue #8 定案（座標系交角、原點、有效範圍行為、sources／precision 欄位） | A | 待定 |
| 3 | C 實作 `AstronomyEngineProvider`（9 個天體）並通過 Horizons 回歸測試 | C | 未開始（Phase 1） |
| 4 | `createEphemerisProvider()` 切換到新 provider | C | 未開始 |
| 5 | B 的場景不再依賴 `KeplerReferenceProvider`／`dev/harness`，改用 `createEphemerisProvider()` 的輸出 | B | PR #9 Draft（目前 App 只有 Mock 4 天體） |
| 6 | B 的半徑／自轉改讀 C 的天體目錄（需要 A 先加欄位） | A→C→B | 待 Issue #8 |
| 7 | D 的資訊面板讀取來源與精度欄位 | A→D | 待 Issue #8 |
| 8 | astronomy-engine 授權聲明在發布版中保留 | A | 待定（§4） |
| 9 | CI 實際執行並通過 | A／管理員 | **Actions 從未執行** |

## 7. 對 A、B、D 的整合需求（彙整）

**A（共用型別、時間、API、架構）**：Issue #8 的全部待定事項；第三方授權聲明的建置方式；後端是否加入 Python 星曆依賴；`shared/fixtures/bodies.json` 欄位擴充（由 C 填內容）。

**B（位置、半徑、週期、座標轉換）**：只從 `EphemerisProvider` 取位置（日心 ICRF km）；`earth` 是地球本體；黃道只在 `renderSpace.ts` 前轉換一次，交角依 A 定案；半徑、自轉、軌道週期改讀 C 的目錄並移除暫代值；Kepler 參考實作保持「不接入 App」。

**D（資訊、來源、精度、載入／錯誤狀態）**：資訊面板顯示來源標題、連結、取得日期；精度徽章（高精度星曆／近似）；超出星曆有效範圍時的提示；後端 `/api/ephemeris` 失敗時的降級訊息（前端 provider 為同步本機計算，不依賴後端）。
