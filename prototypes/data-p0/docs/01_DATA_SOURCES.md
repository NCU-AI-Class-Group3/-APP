# 01 — 天文資料來源調查（Phase 0）

- 實測時間：2026-12-01（UTC），腳本 `scripts/probe_sources.py`，原始結果 `data/reports/source_probe.json`
- CORS 測試方式：請求帶 `Origin: http://localhost:5173`，檢查回應是否含 `Access-Control-Allow-Origin`
- 標記：**✅ 實測**＝本次實際呼叫成功；**📄 已讀官方頁**＝本次抓取官方頁面文字確認；**⚠ 未驗證**＝僅研究／依既有知識，正式採用前需再確認

## 總表

| 來源 | 實測狀態 | 需 API Key | 瀏覽器直連（CORS） | 回傳格式 | 授權／署名（狀態） | 建議用途 |
|---|---|---|---|---|---|---|
| NASA Open APIs（api.nasa.gov） | ✅ APOD、NeoWs 200 | 是（DEMO_KEY 可測） | ✅ `*` | JSON | 📄 NASA 內容一般不受美國著作權保護，需標示 NASA 為來源、不得暗示背書；**第三方素材另有著作權** | 每日天文圖、近地小行星；Key 必須放後端 |
| JPL Horizons API | ✅ 200（signature version 1.2） | 否 | ❌ 無 CORS 標頭 | JSON 包文字表（需解析 `$$SOE/$$EOE`） | 📄 SSD 未列授權條款，但要求引用：「NASA/JPL Solar System Dynamics. Data retrieved on …」 | **高精度星曆主來源**（後端代理＋快取） |
| JPL SSD — Approximate Positions（Table 1/2a） | ✅ 200（HTML，Last-Modified 2026-11-20） | 否 | ❌ | HTML 內嵌文字表 | 📄 同上 SSD 引用要求；頁面註明為 Standish & Williams 1992 經作者同意刊登 | **近似軌道**（離線展示、降級） |
| JPL SSD — SBDB API | ✅ 200 | 否 | ❌ | JSON | 📄 同 SSD 引用要求 | 小行星／彗星資料（Phase 1+ 選用） |
| NASA Exoplanet Archive（TAP） | ✅ 200（pscomppars） | 否 | ❌ | JSON / CSV / VOTable | 📄 出版物須放標準致謝文字並引用各參數原始文獻 | 系外行星參數 |
| NASA PDS Registry Search API | ✅ 200（約 9.45 千萬筆產品） | 否 | ❌ | JSON | ⚠ PDS 資料多為公開，但個別資料集的引用要求需逐一確認 | 探測任務原始／衍生資料索引（Phase 4 地形） |
| PDS Geosciences Node | ✅ 200（網站） | 否 | ❌ | HTML / 檔案下載 | ⚠ 逐資料集確認 | 火星／月球資料集（Phase 4） |
| USGS Astrogeology STAC API | ✅ 200 | 否 | ✅ `*` | JSON（STAC 1.0） | 📄 USGS 自製資料屬美國公有領域；**非 USGS 素材除外**，每個 collection 需看其 license 欄 | 月面／火星地圖、DEM（Phase 4，可前端直連） |
| USGS/IAU Planetary Nomenclature | ✅ 200（網站） | 否 | ❌ | HTML / 下載檔 | ⚠ 推定為 USGS 公有領域，未逐頁確認 | 隕石坑、火山、峽谷名稱與經緯度（Phase 4） |
| ESA Gaia Archive（官方 TAP） | ⚠ 文件記載的 `https://gea.esac.esa.int/tap-server/tap/sync` 今日回傳 **HTML 網頁而非 TAP 結果** | 否（大型查詢需帳號） | ❌ | — | 📄 **CC BY-NC 3.0 IGO（非商業）**，商業使用需另循 ESA 條款 | 恆星背景（Phase 2+），需再確認官方端點 |
| Gaia DR3 via ARI Heidelberg GAVO 鏡像 | ✅ 200（POST ADQL，JSON） | 否 | ❌ | JSON / VOTable | 同 Gaia（資料本身授權） | 官方端點異常時的學術替代 |
| NASA NAIF SPICE 通用核心 | ✅ 下載 4 個核心 | 否 | ❌ | 文字核心 / 二進位 SPK | 📄 SPICE 軟體為 TSPA（出口不受限）；使用者鼓勵致謝 NAIF 與提供資料的團隊 | 物理常數（GM、半徑、自轉）與離線高精度星曆 |

## 各來源細節

### NASA Open APIs
- 網址：https://api.nasa.gov/
- 實測：`DEMO_KEY` 回應標頭 `X-RateLimit-Limit: 10`（每次剩餘量遞減）。第一次 APOD 請求 45 秒逾時，重試正常 → 需逾時與重試。
- ⚠ 官方首頁為 JS 渲染，本次未能抓到額度文字；正式額度（個人 Key 每小時上限）以申請後的回應標頭為準。
- Key 管理：只放後端環境變數 `NASA_API_KEY`，前端不得持有。

### JPL Horizons
- 網址：https://ssd-api.jpl.nasa.gov/doc/horizons.html（文件版本 1.3, 2025-06；實測回傳 signature 為 1.2）
- 文件要求檢查 `signature.version`；本專案解析器在版本不在已測清單時發出警告，並嚴格檢查單位（KM-S）與參考座標（ICRF／Ecliptic of J2000.0）。
- 星曆來源：表頭顯示行星中心使用衛星星曆（如 `mar099`、`jup365`、`sat441l`、`ura184`、`nep098`），太陽中心為 DE441。
- 額度：⚠ 文件未找到明確配額；以後端快取＋節流避免大量請求。
- 精度：JPL DE440/441 等級（本次以本機 DE440s 交叉比對，差異 ≤ 2.4 m，見 03）。

### NASA Exoplanet Archive
- TAP：https://exoplanetarchive.ipac.caltech.edu/TAP/sync
- 實測發現：`pscomppars` **沒有** `pl_refname`、`rowupdate` 欄位（ORA-00904）；每個參數有自己的 `*_reflink`。部分值是 Archive 計算值（`CALCULATED_VALUE`）或由質量－半徑關係推得（`pl_bmassprov = "M-R relationship"`），管線會標記。
- 致謝文字：「This research has made use of the NASA Exoplanet Archive, …」（全文見官方 acknowledge 頁）。

### NAIF SPICE
- 下載核心（存 `.cache/naif/`，不進 Git）：`naif0012.tls`（Last-Modified 2016-07-15）、`pck00011.tpc`（2022-12-27）、`gm_de440.tpc`（2022-12-14）、`de440s.bsp`（32,726,016 bytes，2020-12-21，涵蓋 1849–2150）。
- Python：`spiceypy`（讀常數）、`jplephem`（讀 SPK）。瀏覽器端可行性：⚠ 未驗證 WebAssembly 版 CSPICE；建議星曆在後端計算，前端只拿向量。

### USGS Astrogeology
- STAC：https://stac.astrogeology.usgs.gov/api/collections（第一個 collection 即 LOLA RDR）。CORS 開放，Phase 4 可評估前端直接讀 COG 圖磚。
- 授權：USGS 自製資料為美國公有領域；但頁面明言部分非 USGS 圖像不是，**必須逐一檢查每個 collection 的 license**。

### 不可假設「NASA 素材都能自由使用」
- NASA 頁面明言其網站可能含**第三方著作權素材**，NASA 的使用不代表授權他人。
- Gaia 為 **CC BY-NC**（非 NASA），若專題成果日後商業化即不適用。
- 貼圖（texture）來源於 Phase 0 **全部未驗證**，故 `media.textures` 一律未填；`license_verified=false` 的素材不得進正式產品。

## 適合的探索模式

| 模式 | 資料來源 |
|---|---|
| 太陽系即時位置（科學模式） | Horizons（後端快取）／DE440s（離線） |
| 太陽系動畫（展示模式、時間快轉） | JPL Approximate elements（近似，需標示） |
| 天體資訊面板 | NAIF PCK/GM + Exoplanet Archive |
| 系外行星系統 | Exoplanet Archive |
| 星空背景 | Gaia DR3（授權 BY-NC） |
| 地表模式（月球／火星） | USGS STAC、PDS Geosciences、Planetary Nomenclature |
| 每日天文 / 近地天體 | NASA Open APIs（後端 Key） |
