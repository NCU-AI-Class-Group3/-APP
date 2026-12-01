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
| 行星、月球即時位置 | [astronomy-engine](https://github.com/cosinekitty/astronomy)（VSOP87／ELP 截斷，約 1 角分） | npm 套件，前端計算 | MIT | P1 | 已安裝，用於測試比對 |
| 高精度星曆、衛星、小天體、探測器 | [JPL Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html) | 後端代理 + 磁碟快取 | 美國政府公開資料 | P2 | 規劃 |
| 高精度星曆（離線） | [JPL DE440s](https://ssd.jpl.nasa.gov/planets/eph_export.html) + [Skyfield](https://rhodesmill.org/skyfield/) | 後端下載一次（約 32 MB） | 公開資料／MIT | P2 | 規劃 |
| 天體物理參數 | [NASA Planetary Fact Sheets](https://nssdc.gsfc.nasa.gov/planetary/factsheet/)、[JPL SSD 物理參數](https://ssd.jpl.nasa.gov/planets/phys_par.html) | 手動整理成 JSON | 公開資料 | P1 | `shared/fixtures/bodies.json`（4 個天體） |
| 自轉模型 | IAU WGCCRE 2015 報告 | 手動整理 | 學術公開 | P1 | 規劃 |
| 小天體 | [JPL SBDB API](https://ssd-api.jpl.nasa.gov/doc/sbdb.html) | 後端代理 | 公開資料 | P2 | 規劃 |
| 系外行星與恆星系統 | [NASA Exoplanet Archive TAP](https://exoplanetarchive.ipac.caltech.edu/docs/TAP/usingTAP.html) | 後端批次下載 → JSON | 公開資料（需致謝） | P2 | 規劃 |
| 亮星星表 | [Yale Bright Star Catalog 5](http://tdc-www.harvard.edu/catalogs/bsc5.html) 或 Hipparcos | 預處理成二進位 buffer | 公開資料 | P1 | 規劃 |
| 恆星資料（ESA） | [Gaia DR3](https://gea.esac.esa.int/archive/)（只取亮星子集） | TAP 查詢 → JSON | CC BY-SA 3.0 IGO | P2 | 規劃 |
| 行星貼圖 | [NASA 3D Resources](https://nasa3d.arc.nasa.gov/)、[USGS Astrogeology](https://astrogeology.usgs.gov/) | 靜態檔（2K 預設） | 多為公有領域，逐一確認 | P1 | 規劃 |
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
