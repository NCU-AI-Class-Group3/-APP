# 07 — 資料重建、已知科學限制與授權狀態（Phase 0 最終交付）

記錄日期：2026-12-01（C）。本文件只記錄 Phase 0 的現況，不包含 Phase 1 開發。

## 1. 不納入 Git 的資料及重建方式

| 資料 | 位置（不進 Git） | 重建指令 | 來源 | 完整性驗證 | 適用範圍 |
|---|---|---|---|---|---|
| `de440s.bsp`（32,726,016 bytes） | `.cache/naif/` | `python scripts/verify_kernels.py` | NAIF `generic_kernels/spk/planets/` | MD5 對照 **NAIF 官方 `aa_checksums.txt`**（`3917ee56769db332790c751e2168843d`）＋ SHA-256 ＋ 涵蓋期間與 segment 清單 | JD_TDB 2396752.5–2506352.5（1849-12-26 至 2150-01-22）；只有太陽、水星、金星、地球、月球本體，火星～海王星**只有系統質心** |
| `naif0012.tls` | 同上 | 同上 | NAIF `lsk/` | NAIF 該目錄**沒有官方 checksum**；比對 C 的下載紀錄（MD5＋SHA-256） | 閏秒至 2017-01-01（TAI−UTC = 37 s） |
| `pck00011.tpc` | 同上 | 同上 | NAIF `pck/` | 同上（無官方 checksum） | IAU WGCCRE 2015 半徑、自轉 |
| `gm_de440.tpc` | 同上 | 同上 | NAIF `pck/` | 同上（無官方 checksum） | 與 DE440 一致的 GM |
| Horizons 查詢快取 | `.cache/horizons/` | `scripts/validate_computation.py`、`scripts/run_pipeline.py` 自動重抓 | JPL Horizons API | 解析器檢查單位、座標系、欄數、有限值；不合格的回應不寫入快取 | 依 Horizons；行星資料來源見回應表頭（DE441＋衛星星曆） |
| Exoplanet Archive 快取 | `.cache/exoplanet_archive/` | `scripts/run_pipeline.py` | NASA Exoplanet Archive TAP | 必填欄位檢查＋JSON Schema | Archive 內容會更新，結果可能與 2026-12-01 不同 |

清單與雜湊值：[`data/kernels.manifest.json`](../data/kernels.manifest.json)。

**重現紀錄**：2026-12-01 以空白快取目錄（`ASTRO_CACHE_DIR` 指向新資料夾）執行 `verify_kernels.py`，重新下載的 4 個檔案大小、MD5、SHA-256 與清單完全一致，de440s 涵蓋期間與 14 個 segment 一致。

已納入 Git、可離線使用的小型資料：`data/samples/bodies.sample.json`、`data/samples/jpl_approx_elements_table1.json`、`tests/fixtures/horizons_mars_*_20261201.json`。其中 `bodies.sample.json` 是 2026-12-01 的快照；重跑管線會因 Exoplanet Archive 更新而可能改變。

## 2. 尚未解決的科學問題：近似 Kepler 模型誤差

**結論：近似 Kepler 模型（JPL Table 1）的 `precision_class` 是 `approximate_model`，不是高精度星曆。只可用於展示動畫、教學示意與離線降級。指定日期的位置一律使用 Horizons 或 DE440s。**

實測（1900–2050 共 8 個時間點，對照 Horizons 日心 ECLIPJ2000）：

| 天體 | 最大 Δ黃經 | JPL 名目 | 最大 Δ距離 | JPL 名目 | 是否超出 |
|---|---:|---:|---:|---:|---|
| 火星 | 58.8″（2050-01-01；其他時間點 ≤ 24.3″） | 40″ | 19,091 km | 25,000 km | **黃經超出** |
| 土星 | 544.7″ | 600″ | 1,873,988 km | 1,500,000 km | **距離超出** |
| 天王星 | 79.3″ | 50″ | 1,214,351 km | 1,000,000 km | **黃經、距離皆超出** |
| 海王星 | 45.0″（8 點全在 12.7″–45.0″） | 10″ | 920,443 km | 200,000 km | **黃經、距離皆超出** |
| 水星、金星、地月質心、木星 | — | — | — | — | 大致在名目量級（水星黃經 19.8″ 略高於 15″） |

尚未排除的可能原因（Phase 0 **未驗證**，不作結論）：

1. JPL 的「名目誤差」可能是典型值而非嚴格上限。
2. 比對對象是 Horizons 的**行星本體中心**（599、699…），近似要素擬合的可能是**系統質心**。
3. Horizons 使用 DE441，近似要素是 Standish & Williams（1992）對較早期星曆的擬合。
4. 海王星的系統性偏移（8 點皆為 −13″ 至 −45″）可能與擬合後星曆更新有關。

建議 Phase 1 以系統質心（Horizons `5`–`8`）重新比對，並改用 astronomy-engine（TEAM_WORKFLOW 指定）時同樣執行 Horizons 抽樣比對。

## 3. 授權狀態

狀態定義：**已確認**＝2026-12-01 讀取官方頁面文字確認；**部分確認**＝已確認總體政策，但個別資料集或素材需逐一確認；**未確認**＝尚未讀取官方授權文字。

| 來源 | 狀態 | 已確認內容 | 限制／待辦 |
|---|---|---|---|
| NASA 網站與媒體（含 api.nasa.gov 內容） | 部分確認 | NASA 指引：NASA 內容一般不受美國著作權保護，可用於教育與資訊用途；應標示 NASA 為來源；不得暗示背書 | NASA 網站含**第三方著作權素材**，NASA 的使用不代表授權他人，需逐一確認。api.nasa.gov 的正式額度條款**未確認**（首頁為 JS 渲染，未抓到文字） |
| JPL SSD（Horizons、SBDB、Approximate Positions） | 部分確認 | SSD「About」頁要求引用格式：NASA/JPL Solar System Dynamics. Data retrieved on (日期). (頁面標題). https://ssd.jpl.nasa.gov | 頁面**未列出明確授權條款**；Approximate Positions 註明經作者同意刊登 |
| NASA NAIF SPICE | 已確認 | SPICE 為 TSPA（出口不受限）；鼓勵致謝 NAIF 與提供資料的團隊 | 使用 SPICE 軟體的衍生產品另有規則（rules 頁），正式採用前需完整閱讀 |
| NASA Exoplanet Archive | 已確認 | 出版物須附標準致謝文字；可用 DOI 引用 | 各參數須引用原始文獻（`*_reflink`） |
| ESA Gaia | 已確認 | **CC BY-NC 3.0 IGO**；商業使用需依 ESA 條款 | 非商業限制；若專案日後商業化即不可用 |
| USGS Astrogeology | 部分確認 | USGS 自製資料屬美國公有領域 | 非 USGS 的圖像不在此限；每個 STAC collection 需看 license |
| USGS/IAU Planetary Nomenclature | 未確認 | — | 推定為 USGS 公有領域，未讀取授權文字 |
| NASA PDS | 未確認 | — | 個別資料集的引用要求需逐一確認 |
| astronomy-engine 2.1.19（A 已安裝） | 已確認（2026-12-01 更新） | 上游 LICENSE 為 MIT（Copyright 2019-2025 Don Cross）；npm 套件的授權全文內嵌於 `astronomy.js`／`esm/astronomy.js` 檔頭（2019-2023） | npm 套件無獨立 LICENSE 檔；預設 Vite 建置會移除檔頭聲明，正式發布需另外保留（見 08 §4） |
| 行星貼圖（NASA 3D Resources、USGS） | 未確認 | — | 目前沒有任何一張貼圖完成授權確認；原型未收錄任何貼圖 |
| NASA Moon Trek／Mars Trek | 未確認 | — | Phase 4 前確認 |
| RAG 語料（NASA Science、ESA 文章） | 未確認 | — | 原型 RAG 只用程式產生的事實卡，未收錄任何第三方文章 |
