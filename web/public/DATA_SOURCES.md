# Astro Map 天文資料來源與限制

本說明面向 Astro Map 公開網站訪客。各天體實際採用的來源、擷取日期與授權，以應用程式「參考資料來源」頁的天體明細為準；資料可能隨版本更新。

## 天體目錄與物理參數

目前正式目錄含太陽、八大行星及月球。半徑、重力參數等原始欄位取自 NAIF SPICE PCK／GM 資料；應用程式會在各天體明細列出具體檔案、日期及授權說明。NASA Planetary Fact Sheets 用於交叉參考，不代表每個欄位都直接取自 NASA。

部分欄位是推導值：平均半徑由三軸半徑幾何平均計算；質量由標準重力參數除以萬有引力常數推導；自轉週期由 IAU 初始子午線角速度計算；公轉週期使用二體 Kepler 第三定律估算。UI 會標示推導欄位，推導結果受輸入常數精度與模型假設影響。

## 位置與星曆

目前介面標示的星曆提供者為 Astronomy Engine。位置由本機演算法計算，並非 NASA 即時觀測資料，也不表示瀏覽器正即時查詢 JPL Horizons。JPL Horizons 與 JPL SSD 近似行星位置表是專案的比對／驗證參考來源；其方法與適用限制依應用程式顯示的提供者、精度及驗證範圍而定。

模擬時間使用儒略日 TDB，狀態向量採日心 ICRF。精度與驗證範圍只適用於明確列出的比較基準及日期；超出範圍的結果可能是未經驗證的外推，應以介面警告為準。展示用近似軌道不應解讀為高精度星曆或觀測值。

## 擴充天體目錄（衛星、矮行星、小行星、彗星）

27 顆衛星、5 顆矮行星、5 顆小行星與 4 顆彗星的軌道要素取自 NASA/JPL Horizons API（幾何吻切要素，ICRF，曆元 2026-01-01 TDB）；半徑、自轉週期取自 Horizons 物件資料頁與 JPL Small-Body Database。位置以二體 Kepler 傳播計算，屬**近似**：適合視覺化與教學，不可作為星曆。鬩神星、妊神星、鳥神星在 JPL 資料中沒有半徑，畫面使用示意尺寸並在介面標示。

小行星帶、木星特洛伊群與古柏帶畫面上的點是**統計生成族群**（依已發表的分布特徵抽樣，含 Kirkwood 空隙），不是真實目錄天體；「真實稀疏」模式只顯示目錄中的真實天體。

- [JPL Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html) — 軌道要素與衛星物理資料（擷取日 2026-12-18）。
- [JPL Small-Body Database API](https://ssd-api.jpl.nasa.gov/doc/sbdb.html) — 小天體直徑、自轉週期（擷取日 2026-12-18）。

## 天體表面貼圖

太陽系八大行星、月球、土星環與銀河背景使用 [Solar System Scope](https://www.solarsystemscope.com/textures/) 提供的貼圖，授權為 **Creative Commons Attribution 4.0 International（CC BY 4.0）**。原站說明：貼圖以 NASA 的高程與影像資料為基礎（Messenger、Viking、Cassini、Hubble、Blue Marble），色彩略為加強飽和，未測繪區域以相稱的虛構地形補齊。本網站將部分貼圖縮小並重新壓縮（JPEG）。

其餘衛星、矮行星、小行星與彗核的外觀為**程序化示意**，只表現各天體可辨識的特徵，不是實測地圖。雲的流動、氣體行星的帶狀風、極光橢圓、彗尾形狀、土星北極六角形同樣是教學示意；大氣層厚度經視覺放大。

## 主要公開來源

- [NAIF generic kernels：PCK 與 GM 常數](https://naif.jpl.nasa.gov/naif/data.html) — 天體形狀、自轉及重力參數；依各筆資料列出的聲明與致謝要求使用。
- [JPL Horizons](https://ssd-api.jpl.nasa.gov/doc/horizons.html) — 星曆交叉比對來源。使用資料時依 NASA/JPL Solar System Dynamics 要求註明資料取得日期；本網站不因此宣稱即時使用該 API。
- [JPL SSD Approximate Positions of the Planets](https://ssd.jpl.nasa.gov/planets/approx_pos.html) — 近似位置模型的參考資料；僅適合展示用途，並非任意日期的精度保證。
- [NASA Planetary Fact Sheets](https://nssdc.gsfc.nasa.gov/planetary/factsheet/) — 天體物理參數交叉參考。
- [Astronomy Engine](https://github.com/cosinekitty/astronomy) — 本機星曆計算套件；授權聲明見網站的「第三方程式庫授權聲明」。

## 授權與再利用

每筆目錄資料的授權及要求以「參考資料來源」頁列出的來源記錄為準。外部資料可能有引用、署名、非商業使用或第三方素材限制；不可因資料可公開取得，就推定其可自由再散布或商業使用。Gaia DR3 授權為 CC BY-NC 3.0 IGO，但不代表本應用目前使用 Gaia 資料。
