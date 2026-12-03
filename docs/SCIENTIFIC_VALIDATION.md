# SCIENTIFIC_VALIDATION — 科學驗證彙整（Phase 0）

整理 B（`web/src/render/docs/phase0-research/`、`web/src/render/ephemerisReference/`）與 C（`prototypes/data-p0/docs/03_COMPUTATION.md`、`data/reports/computation_validation.json`）的實測結果，以及 A 的正式核心測試。數值皆來自原始報告，A 未重新測量的項目會註明。

> **適用範圍警告**：以下結果都是**特定日期、特定天體、特定比較基準**下的實測，不可推廣為正式系統的通用精度。正式 App 目前仍使用 Mock 星曆（4 個天體），科學 Provider 尚未接入（見 §5）。

## 1. 方案分類

| 類別 | 項目 | 狀態 |
| --- | --- | --- |
| **正式採用（Phase 1）** | astronomy-engine 2.1.19（前端主星曆）、`core/units.ts`、`core/time.ts`、`core/frames.ts`、`render/renderSpace.ts` | 核心模組已在正式程式；astronomy-engine provider 由 C 在 Phase 1 接入 |
| **研究方案（Phase 2 候選）** | JPL Horizons 代理、DE440s（jplephem）、NAIF PCK 常數管線、BM25 RAG | 只在 `prototypes/data-p0/`，依賴與正式後端隔離 |
| **近似模型** | JPL Table 1 Kepler（B 的 `KeplerReferenceProvider`、C 的 `astrocore/kepler.py`） | 只作參考與降級，必須標 `ephemeris-approx` |
| **Mock** | `MockEphemerisProvider`（圓軌道）、`shared/fixtures/bodies.json`、後端 Mock API | 開發與測試用，必須標 `mock` |

## 2. 已驗證結果

| # | 項目 | 比較基準 | 測試日期／範圍 | 天體 | 時間尺度 | 座標系 | 結果 | 來源 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| V1 | 單位換算（au、ly、pc、名目半徑與質量） | astropy.units | 9 個換算 | — | — | — | 最大相對差 2.1×10⁻¹⁶ | C |
| V2 | UTC→TT、TDB | Astropy／ERFA | 7 個時間點（含 2016-12-31 閏秒前後、2049） | — | UTC、TT、TDB | — | 最大差 40.2 µs（= float64 JD 解析度） | C |
| V3 | TAI−UTC 閏秒表 | `erfa.dat` | 7 點 | — | UTC、TAI | — | 7/7 一致 | C |
| V4 | ICRF → 黃道旋轉（ε = 84381.448″） | Horizons 同時刻 ICRF 與 `Ecliptic of J2000.0` 輸出 | 2026-12-01 | 火星 | TDB | ICRF、ECLIPJ2000 | 最大差 3.3×10⁻⁸ km | C |
| V5 | DE440s 本機讀取 | Horizons（500@0） | 2026-12-01 TDB（**單一日期**） | 10 個目標（太陽、行星系統質心、地球、月球） | TDB | ICRF、SSB | 行星 ≤ 0.5 m；地球 0.03 m；月球 2.4 m（最大） | C |
| V6 | Kepler（Table 1） | Horizons DE441、日心、ECLIPTIC、幾何位置 | 1900–2050 共 8 點（C）；6 曆元（B） | 8 行星（地球列 = 地月質心） | TDB | 日心 J2000 黃道 | 角度 17.6″–545″；位置 4,662 km – 4.40×10⁶ km | B、C（兩者結果一致） |
| V7 | astronomy-engine | Horizons fixture | 1900–2050 | 8 行星 | **經 JS `Date`（含約 6.4 s ΔT 差）** | 三維方向角 | ≤ 17.3″（ROADMAP 門檻 36″） | B（`astronomyEngine.test.ts`） |
| V8 | J2000 Mock 位置 | astronomy-engine | J2000.0 | 地球、月球、火星 | TDB | ICRF | < 1 km | A（`mockBodies.test.ts`） |
| V9 | 天體常數 | NAIF pck00011 對 B 的暫代值 | — | 8 行星 | — | — | 半徑差 ≤ 0.3 km；自轉週期除海王星外差 ≤ 0.01%；**海王星 16.11 h vs 15.966 h（0.9%）** | C（Issue #8 D5） |
| V10 | Floating origin 精度 | float64 理論與單元測試 | — | 火星距離 | — | 渲染 | 焦點附近 1 m 位移誤差 < 1 mm；float32 絕對座標會失去公尺級細節 | A（`render.test.ts`） |
| V11 | 渲染尺度極限 | 截圖、console | — | 1.78×10¹⁰ km 遠景、地表上空約 1,000 km | — | 渲染 | 無裁切、無錯誤；**未做逐像素深度量測** | B |
| V12 | RAG 原型（BM25） | 14 題人工測試集 | — | — | — | — | Recall@1 0.786、Recall@3 1.000、MRR 0.869 | C（測試集過小） |

## 3. 時間尺度定義（避免混淆）

| 量 | 定義 | 本專案用法 |
| --- | --- | --- |
| UTC | 含閏秒的民用時間 | UI 輸入／顯示；JS `Date` |
| TAI − UTC | 累積閏秒（2017-01-01 起 37 s） | `core/time.ts` 內建表 |
| TT | TAI + 32.184 s | — |
| TDB | ≈ TT（差 < 2 ms） | **唯一的模擬時間**：`jdTdb` |
| UT1 | 地球自轉時間，TT − UT1 = ΔT（2026 年約 69–70 s，觀測值） | 本專案**不使用**；astronomy-engine 收到 `Date` 時當 UT 並用自己的 ΔT 模型 |

- **TT − UTC ≠ TT − UT1**：2026-12-01 前者 = 69.184 s（閏秒表，精確），astronomy-engine 的 ΔT 模型給 TT − UT = 75.616 s（C 實測，D4），兩者相差 6.4 s（地球約 190 km）。B 的 V7 經 `Date` 路徑，因此其結果包含此差；正式 provider 必須直接用 `jdTdb`（INTERFACES §4）。
- 1972 年以前的 UTC 不在支援範圍；新閏秒公告時必須同步更新 `core/time.ts` 與 C 的資料。

## 4. 座標與原點

- 科學層：天體本體中心、日心（太陽本體中心）ICRF、km、km/s。
- ECLIPJ2000：由 ICRF 繞 X 軸旋轉 84381.448″；僅作為渲染前中間座標與 Horizons 黃道比對。
- 渲染：Three.js `(x, y, z) = (x_ecl, z_ecl, −y_ecl)`，右手系；相機相對 floating origin。
- 太陽中心與太陽系質心相距最大約 1.27×10⁶ km（B 取樣），用錯原點會使內行星多出約 75 萬–114 萬 km 誤差（B 實測）。
- 地球本體 vs 地月質心最大差 4,912 km（B 實測）；外行星本體 vs 系統質心最大約 4.6×10³ km（B 實測，天王星）。

## 5. 尚未驗證的範圍

| 項目 | 狀態 | 預定 |
| --- | --- | --- |
| astronomy-engine 以 `jdTdb` 直接輸入的精度與有效範圍 | 未驗證（V7 經 `Date`） | Phase 1（C） |
| 月球、主要衛星的星曆精度 | 未驗證 | Phase 1（C） |
| DE440s 多日期回歸 | 只驗證 2026-12-01 | Phase 2（C） |
| Kepler 誤差超出 JPL 名目值的原因（火星黃經、土星徑向、天王星、海王星） | 未查明 | 技術債 TD-S1 |
| 自轉週期、軸向、北極方向 | B 的值未核對；C 對照 pck00011 | Phase 1（C 提供有來源的值） |
| 深度精度（地表近距離） | 未量測 | Phase 4（B） |
| RAG 檢索（embedding、較大測試集） | 未實測 | Phase 3（C） |

## 6. 判定

Phase 0 的科學契約（單位、時間、座標、原點、本體 vs 質心、提供者降級）已定案並寫入 [INTERFACES.md](INTERFACES.md) §1、§4 與 [ARCHITECTURE.md](ARCHITECTURE.md) §3。各研究的數值在其標示範圍內可信；**正式 App 的科學精度要等 Phase 1 C 的 provider 接入後，以 Horizons 回歸測試另行驗證**。
