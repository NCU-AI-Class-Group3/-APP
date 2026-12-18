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

## Batch D 動畫：哪些是模型、哪些是示意

| 實驗 | 由既有模型決定（層級） | 教學示意（已在 UI 標示） |
|---|---|---|
| 太陽風 | 粒子速度與位置依等溫 Parker v(r)（approx）；臨界半徑；螺旋＝同一旋轉足點放出的電漿團軌跡（會合自轉 27.2753 天） | 示蹤粒子從 Mach 0.08 處開始；粒子數只代表通量的相對大小；顏色＝Mach 數的色標；近日／日球層視角用不同時間壓縮 |
| 太陽風中的 CME 前緣 | 20 R☉ 以外的前緣距離與速度＝既有 DBM（approx，γ＝0.5×10⁻⁷ km⁻¹，背景風速取 Parker 解 1 AU 值） | 使用者按下才發生的假設情境；20 R☉ 以內等速外推；方向朝地球、半角 40° 固定；「被掃起堆積」的厚度與壓縮比是顯示設定，非激波／MHD 計算 |
| 磁層 | 磁層頂 Shue 1998、弓形震波 Farris–Russell（approx，穩態）；捕獲粒子＝10 MeV 質子在純偶極場的 Boris 積分（simulated） | 邊界的一階鬆弛時間；磁鞘減速、變色與繞流；夜側磁力線拉伸；增壓段為平板；概念活動度（不是 Kp）；極光幕與沉降粒子；大氣光暈 |
| 日地事件 | CME 前緣距離／速度＝DBM（approx）；磁層響應同上 | 閃焰光變、20 R☉ 內的加速、CME 粒子雲與張角；抵達時密度與 B_z 為使用者假設；各段時間壓縮不同 |
| 極光 | — | 全部為概念示意（橢圓位置、亮度、光幕形狀）；高度誇大 3 倍 |
| 電離層 | 電子密度＝Chapman 多層教學剖面（approx／concept 參數）；折返判定＝正割定律＋既有反射高度 | 點雲疏密經開根號壓縮；射線形狀；噴泉軌跡；夜間殘留比例為概念參數；高度誇大 8 倍 |
| 太陽磁場 | 各緯度轉速＝Snodgrass & Ulrich 1990（verified）；磁環＝既有勢場模型（approx）；Hale 極性、Joy 傾角（係數 pending） | 「凍結磁力線被剪切」只含剪切一項；浮現時間；沿磁環的電漿流；座標隨赤道轉、軸取黃道北；日珥累積／滑落、閃焰光變、CME 起始（爆發段時間不按比例、不預測哪個活動區會爆發）；Hα／EUV 為合成外觀，非觀測影像、非輻射轉移 |
| 太陽內部 | 分區半徑與探針讀數＝Model S 抽樣（對流層底部 secondary；核心外緣 pending 教學分區） | 所有粒子運動；時間尺度未按比例；不提供未查證的光子逃出時間 |

共同限制：
- 沒有任何一個動畫是 MHD、輻射傳輸或全粒子模擬；裝飾性粒子不冒充逐粒子積分（唯一的逐粒子積分是磁層的三條 Boris 軌跡，獨立標示）。
- 地球偶極軸與太陽自轉軸在這些實驗的座標架中都取黃道北（忽略約 11° 的地磁傾角、23.4° 的地軸傾角與 7.25° 的太陽自轉軸傾角）。
- 同一個種子、同一時刻的畫面可重現；太陽風、日地事件的 CME、太陽與內部動畫是時間的純函式，磁層是固定步長積分（倒回時重算）。
- 本輪沒有把任何 pending／secondary 參數升級為 verified。

## Batch E–L：世界層的模型限制

### 軌道（擴充天體 40 個）
- 方法：JPL Horizons 密切軌道要素（曆元 JD 2461041.5 TDB，日心或行星心 ICRF）＋**二體 Kepler 傳播**。不含攝動、不含非重力項（彗星噴流）、不含進動。
- 平均運動：有 6 位以上有效數字的平均週期時用它；衛星另以曆元後 0／20／200／2000 日的平均黃經擬合。密切平均運動另存於 `osculatingMeanMotionDegPerDay`。
- 與 JPL Horizons 向量比對的實測誤差（`web/src/world/world.test.ts`，夾具 `fixtures/horizonsVectors.ts`）——**沿軌道相位誤差，曆元後 365 日**：木衛一 0.61°、土衛六 0.037°、火衛一 2.66°、穀神星 0.011°、哈雷彗星 0.001°。火衛一與木衛一受行星扁率影響，誤差隨時間線性成長；離曆元數十年後不可用於定位。
- 鬩神星、妊神星、鳥神星：JPL SBDB 沒有半徑，畫面使用 500 km **示意尺寸**（`radiusIsPlaceholder`，介面有標示）。妊神星的三軸橢球與環未建模。

### 外觀
- 「實測影像貼圖」（水、金、地、月、火、木、土、天、海）：Solar System Scope 依 NASA 任務資料製作的等距圓柱貼圖（CC BY 4.0）。天王星、海王星貼圖本身是藝術化處理；金星分「雲頂」與「雷達地表」兩張。
- 「程序化示意」（其餘所有衛星、矮行星、小行星、彗核）：以雜訊、隕石坑、線紋等函式產生，**顏色與反照率參考公開資料，地形位置不是真實地圖**。
- 地球：日夜貼圖、雲層與雲影、海面反光、解析式大氣殼層、極光橢圓。雲圖是靜態影像緩慢平移，不是即時氣象；極光是概念示意，強度由介面設定，不接即時 Kp。
- 氣體行星：雲帶以流場貼圖位移（兩相混合）製造流動感，速度是視覺參數，不是實測風速。大紅斑、土星北極六邊形是加在貼圖上的示意。
- 大氣：解析式邊緣散射殼層，不是體積散射積分；沒有體積雲。
- 行星環：一張徑向顏色／透明度貼圖的平面環，含行星投影與環對行星的陰影；不是粒子或體積模型。
- 陰影：只在真實尺度啟用，球體對球體的本影／半影解析計算（日食、月食、衛星食、衛星影）。展示尺度下距離被放大，幾何不成立，因此關閉。
- 自轉：IAU WGCCRE 的極軸（α₀、δ₀）與本初子午線 W；潮汐鎖定的衛星以「永遠同一面朝母星」處理，不含天平動。

### 族群與彗星
- 主帶、特洛伊群、古柏帶的點是**統計生成**：半長軸分布加上 Kirkwood 空隙（3:1、5:2、7:3、2:1，位置由 a = a_J·(q/p)^(2/3) 計算）、特洛伊群落在 L4／L5 附近。數量、大小、亮度都是視覺參數；真實主帶遠比畫面稀疏（教學密度模式有標示）。每個點在 GPU 上解 Kepler 方程式，所以會依各自週期公轉。
- 彗尾：離子尾沿反太陽方向、塵埃尾介於反太陽與軌道後方之間並彎曲，長度與亮度隨日距以經驗式縮放；不是塵埃動力學（Finson–Probstein）或太陽風交互作用的模擬。

### 場景解說與評量
- 場景解說只輸出由星曆算得的量（距離、光行時、相位角、照亮比例、是否在母天體本影內）與顯示限制；本影判定假設球形天體與圓錐本影，不含半影與大氣折射。
- 評量批改：計算題為數值容許誤差＋單位換算；簡答題只做「包含標準答案關鍵字串／命中題庫列出的常見錯誤」的保守判定，其餘回報「需人工評量」。它不是語意評分。
