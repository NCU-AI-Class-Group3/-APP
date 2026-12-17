# 科學模型、來源與限制

層級：concept／approx／observed／simulated。狀態：verified／secondary／pending。
「secondary」＝依通行教科書或二手整理實作，本輪未開啟一手原文核對。

| 模組（`web/src/science/`） | 模型 | 層級 | 來源（狀態） | 主要限制 |
|---|---|---|---|---|
| `sun/interior.ts` | Model S 25 列逐字抽樣、對數內插；pp 鏈質量虧損 | observed（模型表）／approx | Christensen-Dalsgaard et al. 1996 資料檔（資料 verified，原文未讀）；對流層底 0.713 R☉（secondary）；核心外緣 0.25 R☉（pending） | 內插非原模型解；分區界線為慣用值 |
| `sun/radiation.ts` | Planck、Wien、Stefan–Boltzmann、Eddington 灰大氣 | approx | CODATA／IAU 2015 標稱值（secondary） | 太陽非嚴格黑體；臨邊昏暗未隨波長；不適用色球以上 |
| `sun/rotation.ts` 等（P1D） | Snodgrass & Ulrich 差動自轉、Hale、Joy、週期相位 | approx | 見 `P1D_REPORT.md` | 恆星參考系；週期固定 11 年線性推算 |
| `sun/magnetic.ts`、`fieldLine.ts`（P1D） | 偶極＋次表面雙極、RK4 磁力線 | concept／simulated | 見 `P1D_REPORT.md` | 無因次場強；非 PFSS；`open` 僅為計算域截斷；`footPolarity` 可為 null |
| `heliosphere/parker.ts` | 等溫 Parker 風（跨音速解）、螺旋角、弧長、足點經度、動壓 | approx | Parker 1958（secondary） | 等溫、球對稱、無磁場回饋；定速螺旋；粒子到達時間是無散射下限 |
| `earth/dipole.ts` | 中心偶極、L-shell、不變緯度 | approx | 教科書；B_eq = 3.1e-5 T 圓整值（secondary） | 無傾斜、無偏心、無外源場 |
| `earth/magnetopause.ts` | Shue 1998；Farris & Russell 弓形震波；壓力平衡 | approx（經驗） | Shue et al. 1998、Farris & Russell 1994（secondary） | 經驗擬合的適用範圍外為外推；軸對稱 |
| `particles/boris.ts` | 相對論 Boris 與 RK4 | simulated | Boris 1970（secondary） | 僅靜態偶極、無電場、無碰撞；步數上限 |
| `particles/mirror.ts` | 絕熱鏡點、損失錐、彈跳與漂移週期 | approx | 教科書；彈跳平均係數為 Hamlin 等常用近似（原文未讀） | 高能粒子有限迴旋半徑會偏離；漂移 90° 為解析解（數值驗證 1%），其他投擲角近似（45° 驗證 5%）；不含電場漂移 |
| `earth/ionosphere.ts` | α-Chapman、電漿頻率、反射高度；噴泉示意 | approx／concept | Chapman 1931；Rishbeth & Garriott（secondary） | 層參數為教學典型值，非 IRI；噴泉無物理計算 |
| `earth/aurora.ts` | 概念橢圓、發射線 | concept | 教科書 | 不是 Feldstein–Starkov／OVATION |
| `spaceweather/scales.ts` | 閃焰分級、NOAA G／S／R、Dst 分級 | observed（定義表） | NOAA Space Weather Scales（secondary） | G 只由 Kp；不由 CME 速度推定磁暴 |
| `spaceweather/dst.ts` | O'Brien & McPherron 注入—衰減、壓力修正 | approx（經驗） | O'Brien & McPherron 2000（secondary：係數由引用文獻核對，原文未取得） | 統計平均反應；不含次暴、尾電流、預處理；輸入為假設值，**不是預報** |
| `spaceweather/dbm.ts` | Drag-Based Model | approx | Vršnak et al. 2013（secondary） | 教學用傳播估計，**不是即時預報**；γ、w 為使用者假設 |
| `spaceweather/events.ts` | 6 個歷史事件摘要 | observed（二手摘要） | 二手整理（secondary） | 缺值為 null；非觀測序列重播 |

## 誠實性規則（程式與測試強制）
- `science/` 不得匯入 three／react／render／ui，不得使用牆鐘或 `Math.random`（純度測試）。
- 非有限或越界輸入一律拋 `RangeError`，不回傳看似合理的數字。
- 少於兩個頂點的磁力線不繪製；極性為 null 的畫灰色。
- 3D 太陽、蝴蝶圖、極光橢圓、噴泉等示意內容在 UI 上標示「概念／合成示意／非觀測」。

## 3D 圖層的資料建構（`web/src/spacelab/`，純函式）
| 檔案 | 內容 | 層級 | 限制 |
|---|---|---|---|
| `earthField.ts` | 偶極磁力線（L = 2–10）裁切於 Shue 磁層頂；磁層頂與弓形震波線框 | concept | 未壓縮偶極、無磁尾、無磁軸與自轉軸傾角；軸對稱；尾向到 40 R_E |
| `earth/dipole.ts`（`imageDipoleFieldT`、`traceCompressedLine`） | Chapman–Ferraro 平面鏡像偶極：日側磁力線壓縮（3D 磁層圖層的選項） | concept | 磁層頂當成垂直日地連線的無限大導體平面，與所畫的 Shue 曲面不自洽；無磁尾電流、無傾角；只在平面內側有意義；來源 secondary（書目經 Crossref 核對，未讀原文） |
| `earthField.ts`（`buildTrappedParticle`） | 相對論 Boris 積分的單粒子軌跡（約一圈經向漂移），畫入 3D 磁層圖層 | simulated | 靜態純偶極、無電場、無碰撞、無波粒交互作用；每迴旋 20 步；上限 20 萬步（走不完一圈時標示）；100 km 高度視為沉降；「漂移週期」讀數為解析近似，與積分結果可差數個百分點 |
| `heliosphereField.ts` | 黃道面 Parker 螺旋，12 條，其一通過地球 | approx | 以黃道面代替太陽赤道面；無扇形結構與電流片起伏 |
| `cmeField.ts` | DBM 前緣距離的固定半角圓錐 | approx | 剛性圓錐、方向限於黃道面；不推定磁暴等級 |
