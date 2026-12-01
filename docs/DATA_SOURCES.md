# DATA_SOURCES — 天文資料來源

負責人：C（資料取得、轉換、驗證）；A 審核授權與後端快取設計。所有資料進入專案前，必須在本表登記來源、授權與更新方式。

## 1. 原則

1. **優先免費、免金鑰、可重現**的官方來源。
2. 每筆數值保留：來源名稱、URL、取得日期、原始單位。
3. 大型原始檔（星曆 `.bsp`、DEM、高解析貼圖）**不進 Git**：記錄下載腳本與校驗碼，存放在 `server/data/cache/`（已在 `.gitignore`）。
4. 下載、轉換、數值檢查用一般程式；AI 只負責摘要與科普文字（提案 1.2-六）。
5. 缺資料的天體使用示意模型時，資料中加上 `"illustrative": true`。

## 2. 來源清單

| 資料 | 來源 | 存取方式 | 授權 | 階段 | 狀態 |
| --- | --- | --- | --- | --- | --- |
| 行星、月球即時位置 | [astronomy-engine](https://github.com/cosinekitty/astronomy)（VSOP87／ELP 截斷，約 1 角分） | npm 套件，前端計算 | MIT（2026-12-01 C 核對：安裝版本 2.1.19；上游 [LICENSE](https://github.com/cosinekitty/astronomy/blob/master/LICENSE)；npm 套件內的聲明見 §7） | P1 | 已安裝，目前只用於測試比對 |
| 高精度星曆、衛星、小天體、探測器 | [JPL Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html) | 後端代理 + 磁碟快取（實測無 CORS，前端不能直連） | 頁面未列授權條款；SSD 要求引用「NASA/JPL Solar System Dynamics. Data retrieved on …」 | P2 | P0 已實測（見 §6） |
| 近似行星軌道（展示／離線降級） | [JPL SSD Approximate Positions of the Planets](https://ssd.jpl.nasa.gov/planets/approx_pos.html) Table 1（1800–2050） | 一次擷取成 JSON | 同 SSD 引用要求 | P1 | P0 已實測：與 Horizons 差 17.6″–545″，**只能展示** |
| 高精度星曆（離線） | [JPL DE440s](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de440s.bsp)（NAIF）+ jplephem／[Skyfield](https://rhodesmill.org/skyfield/) | 後端下載一次（32,726,016 bytes） | NAIF 公開檔案，鼓勵致謝；jplephem／Skyfield 的 LICENSE C 尚未核對 | P2 | P0 已實測：與 Horizons 差 ≤ 2.4 m |
| 天體物理參數 | NAIF `pck00011.tpc`（IAU WGCCRE 2015 半徑／自轉）、`gm_de440.tpc`（GM）；對照 [NASA Planetary Fact Sheets](https://nssdc.gsfc.nasa.gov/planetary/factsheet/) | 程式讀取 SPICE 文字核心 → JSON（可重建，不手抄） | NAIF 公開檔案，鼓勵致謝 | P1 | P0 已產出 15 個天體範例（`prototypes/data-p0`）；`shared/fixtures/bodies.json` 尚未更新 |
| 自轉模型 | IAU WGCCRE 2015（即 NAIF `pck00011.tpc`） | 程式讀取 | 學術公開 | P1 | P0 已讀取 W0、W1 |
| 小天體 | [JPL SBDB API](https://ssd-api.jpl.nasa.gov/doc/sbdb.html) | 後端代理 | 同 SSD 引用要求 | P2 | P0 已實測連線 |
| 系外行星與恆星系統 | [NASA Exoplanet Archive TAP](https://exoplanetarchive.ipac.caltech.edu/docs/TAP/usingTAP.html) | 後端批次下載 → JSON | 需加官方致謝文字＋各參數原始文獻（`*_reflink`） | P2 | P0 已實測 5 顆 |
| 亮星星表 | [Yale Bright Star Catalog 5](http://tdc-www.harvard.edu/catalogs/bsc5.html) 或 Hipparcos | 預處理成二進位 buffer | 公開資料 | P1 | 規劃 |
| 恆星資料（ESA） | [Gaia DR3](https://gea.esac.esa.int/archive/)（只取亮星子集） | TAP 查詢 → JSON | **CC BY-NC 3.0 IGO**（非商業；2026-12-01 讀 [Gaia license 頁](https://www.cosmos.esa.int/web/gaia-users/license) 確認，原表誤植為 BY-SA） | P2 | P0：官方 TAP 端點回傳 HTML（見 §6）；ARI 鏡像可用 |
| 行星貼圖 | [NASA 3D Resources](https://nasa3d.arc.nasa.gov/)、[USGS Astrogeology](https://astrogeology.usgs.gov/) | 靜態檔（2K 預設） | NASA 網站可能含第三方著作權素材；USGS 自製為公有領域但非 USGS 圖像除外——**逐一確認** | P1 | 規劃（P0 尚未確認任何一張貼圖的授權） |
| 月球／火星地圖與 DEM 索引 | [USGS Astrogeology STAC API](https://stac.astrogeology.usgs.gov/api/collections) | 前端可直連（CORS `*`）或後端 | 依各 collection 的 license 欄 | P4 | P0 已實測連線 |
| 月球／火星地形 | [NASA Moon Trek](https://trek.nasa.gov/moon/)、[Mars Trek](https://trek.nasa.gov/mars/) WMTS | 後端圖磚代理 + IndexedDB 快取 | 公開資料 | P4 | 規劃 |
| 科普知識（RAG） | NASA Science、NASA Fact Sheets、ESA 網站文章 | 下載 → 切段 → 本機 embedding | 依各頁條款；只存摘錄與連結 | P3 | `shared/fixtures/knowledge.json`（4 段示範） |
| NASA 影像／APOD | [api.nasa.gov](https://api.nasa.gov/) | 後端呼叫，`DEMO_KEY` 或免費金鑰 | 公開資料 | P2（選用） | 規劃 |

## 3. 資料格式

- 天體目錄：`CelestialBody`（[INTERFACES.md](INTERFACES.md) §1），每筆另加 `sources: [{title, url, retrievedAt}]`（Phase 1 由 C 提 Issue 新增欄位）。
- 星曆輸出：`StateVector`，日心 ICRF、km、JD TDB。Horizons 預設輸出黃道座標時，C 必須轉成 ICRF 並寫測試。
- 知識段落：`KnowledgePassage`，每段 ≤ 500 字，必須有 `sourceUrl`。

## 4. 驗證規則（C 實作於 Phase 1–2）

| 檢查 | 規則 |
| --- | --- |
| 必填 | `id`、`name`、`kind`、`meanRadiusKm` 不可缺 |
| 範圍 | 半徑 > 0；GM > 0；行星日心距離 0.3–50 AU |
| 單位 | 匯入時統一轉成 km、km/s、km³/s²，轉換函式需有測試 |
| 一致性 | `parentId` 必須存在；`naifId` 不重複 |
| 精度 | 星曆與 Horizons 抽樣比對（每個行星 ≥ 3 個時間點） |

## 5. 快取與更新

- 後端快取鍵：`{source}:{bodyId}:{startJd}:{stopJd}:{step}`，存 JSON 於 `server/data/cache/`。
- 更新：手動執行同步腳本（P2），輸出差異報告供人工確認，不自動覆蓋已驗證資料。
- 外部 API 呼叫需限速並帶 User-Agent `astro-map-edu`，不得在使用者每次操作時直接打外部 API。

## 6. Phase 0 實測紀錄（C，2026-12-01）

完整報告與腳本見 [`prototypes/data-p0/`](../prototypes/data-p0/README.md)（`data/reports/*.json` 為原始結果）。原型的 User-Agent 為 `ncu-astro-map-phase0/0.1`，Phase 1 正式實作改用 §5 的 `astro-map-edu`。

| 來源 | HTTP | 前端直連（CORS） | 需金鑰 | 備註 |
| --- | --- | --- | --- | --- |
| api.nasa.gov（APOD、NeoWs） | 200 | ✅ | 是（`DEMO_KEY` 標頭 `X-RateLimit-Limit: 10`） | 首次 APOD 請求 45 秒逾時、重試成功 → 需逾時與重試；回應可能回顯 `api_key`，記錄前需遮蔽 |
| JPL Horizons API | 200 | ❌ | 否 | 實測 `signature.version` = 1.2（文件為 1.3）；輸出黃道時表頭為 `Reference frame : Ecliptic of J2000.0` |
| JPL SSD SBDB、Approximate Positions | 200 | ❌ | 否 | — |
| NASA Exoplanet Archive TAP | 200 | ❌ | 否 | `pscomppars` **沒有** `pl_refname`、`rowupdate`（ORA-00904），改用 `pl_rade_reflink` 等；部分值為 `CALCULATED_VALUE` 或質量－半徑關係推得，必須標示 |
| NASA PDS Registry API | 200 | ❌ | 否 | — |
| USGS Astrogeology STAC | 200 | ✅ | 否 | — |
| ESA Gaia 官方 TAP（`gea.esac.esa.int/tap-server/tap/sync`） | 200 但回傳 HTML 網頁 | ❌ | 否 | 文件記載的端點未回傳查詢結果；[ARI Heidelberg 鏡像](https://gaia.ari.uni-heidelberg.de/tap) 以 POST ADQL 查 DR3 成功 |
| NAIF generic kernels | 200 | ❌ | 否 | `naif0012.tls`（2016-07-15）、`pck00011.tpc`（2022-12-27）、`gm_de440.tpc`（2022-12-14）、`de440s.bsp`（2020-12-21） |

數值驗證摘要（詳見原型 `docs/03_COMPUTATION.md`）：

| 項目 | 結果 |
| --- | --- |
| 單位換算 vs astropy | 最大相對差 2.1×10⁻¹⁶ |
| UTC→TT/TDB vs Astropy/ERFA（7 個時間點，含閏秒前後） | 最大 40 µs（float64 儒略日解析度）；TAI−UTC 7/7 一致 |
| ICRF→ECLIPJ2000 旋轉 vs Horizons 黃道輸出 | 3.3×10⁻⁸ km |
| 近似 Kepler（Table 1）vs Horizons，1900–2050 共 8 點 | 角度 17.6″–545″；火星、天王星、海王星黃經與土星距離誤差超出 JPL 名目值，原因未查明 |
| DE440s（本機）vs Horizons，2026-12-01，10 個目標 | 最大 2.4 m（月球） |

## 7. 授權確認狀態與不進 Git 資料的重建（C，2026-12-01）

- **已確認**（讀過官方頁面）：NAIF SPICE、NASA Exoplanet Archive、ESA Gaia（CC BY-NC 3.0 IGO）。
- **部分確認**：NASA 網站／媒體（總體政策已確認，第三方素材另計；api.nasa.gov 額度條款未確認）、JPL SSD（有引用要求，未列授權條款）、USGS Astrogeology（USGS 自製為公有領域，非 USGS 素材另計）。
- **未確認**：USGS/IAU Planetary Nomenclature、NASA PDS 個別資料集、Yale BSC／Hipparcos、所有行星貼圖、Moon/Mars Trek、RAG 用的科普文章。未確認者不得進入正式產品，也不得宣稱可商業使用或公開發布。
- **astronomy-engine（已確認，2026-12-01）**：
  - 安裝版本：`web/package-lock.json` 鎖定 **2.1.19**（`license: "MIT"`，來源 npm registry）。
  - 上游 LICENSE（cosinekitty/astronomy master）：MIT，Copyright (c) 2019-2025 Don Cross。
  - npm 2.1.19 套件**沒有獨立 LICENSE 檔**；MIT 全文以檔頭註解內嵌於 `astronomy.js`、`esm/astronomy.js`（Copyright (c) 2019-2023 Don Cross，`@license MIT`）。
  - 保留方式：MIT 要求著作權與授權聲明隨軟體的副本或主要部分提供。C 以預設 Vite 設定建置只 import 本套件的最小頁面，**輸出 JS 不含聲明**（壓縮時被移除）。正式 bundle 納入本套件前，需由 A 決定保留方式（例如發布時附第三方授權檔）；已列入 Issue #8。目前正式 App 程式碼尚未 import 本套件（只有測試檔使用）。
- 詳細依據：[`prototypes/data-p0/docs/07_REBUILD_LIMITS_LICENSES.md`](../prototypes/data-p0/docs/07_REBUILD_LIMITS_LICENSES.md) §3。
- `de440s.bsp` 等 NAIF 核心：清單 `prototypes/data-p0/data/kernels.manifest.json`，以 `scripts/verify_kernels.py` 下載並驗證（de440s 的 MD5 對照 NAIF 官方 `aa_checksums.txt`；lsk／pck 目錄沒有官方 checksum，只能對照 C 的下載紀錄）。
- 近似 Kepler 模型只能用於展示；其超出 JPL 名目值的誤差尚未解決（同文件 §2）。
