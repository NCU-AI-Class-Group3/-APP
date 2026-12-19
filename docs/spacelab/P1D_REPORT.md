# P1D_REPORT — 科學層與磁場積分器（SL-P1D-1／P1D-2）

日期：2026-12-18｜分支：`feature/spacelab-p1d-science`（基準 P1B `76a6b26`；獨立 worktree `AstroMap-SpaceLab-Science`）｜範圍：**只含 P1D-1、P1D-2**，不含 UI、渲染整合、Shader、SunVisual、SceneController、共用 contracts。

## 1. 結論
- 新增獨立 `web/src/science/`（純函式；不 import three／React／DOM，有測試守住）。
- 完成：`ScienceLevel`／`LayerMeta`／`SciValue` 型別、來源與查證狀態紀錄、太陽科學常數、差動自轉（S&U 1990）、Hale、Joy、週期相位、座標轉換、NASA SDO 波段表、全域偶極＋活動區雙極模型、RK4 磁力線積分器、偶極解析解。
- 查證狀態三級：`verified`（讀到一手來源）／`secondary`（二手或負責人指定）／`pending`（未查證，不得當事實）。**本輪只有 SDO 波段表是 `verified`**；差動自轉係數與 IAU 自轉軸是 `secondary`。
- 測試結果見 §6。

## 2. 科學公式
| 項目 | 公式／約定 | 層級／狀態 |
| --- | --- | --- |
| 差動自轉 | ω(φ)=A+B·sin²φ+C·sin⁴φ（deg/day，恆星）；A=14.713、B=−2.396、C=−1.787。赤道週期 360/14.713≈**24.47 d**；90°：10.530 deg/day≈34.19 d | `approx`；`secondary`（負責人指定，與搜尋摘要一致）。**僅適用光球 Doppler 特徵**；黑子／磁特徵／日冕係數不同 |
| 剪切 | lag(φ,t)=(ω(0)−ω(φ))·t | `approx` |
| Hale | 領先極性 = 慣例符號 × 半球符號(北+/南−) × 週期奇偶符號；跟隨＝−領先 | `concept`；**符號慣例 pending**（規則定性有文獻支持） |
| Joy | tilt=k·\|lat\|；領先足點緯度 = 中心 − hemi·(sep/2)·sin(tilt) | `approx`；k 預設 0.5 沿用 P1B，**pending** |
| 週期相位 | 等長週期自第 25 週期起點（2019-12）外推；phase∈[0,1)；奇偶決定 Hale 符號 | `approx`；起點 `secondary`、週期長度 11 年 `pending` |
| Spörer | 黑子帶平均緯度由 35° 線性漂到 5° | `concept`；講義趨勢 `pending` |
| ICRF→SUN_BODY | R=Rz(W)·Rx(90°−δ0)·Rz(90°+α0)；α0=286.13°、δ0=63.87° | `secondary`；W 由呼叫端提供（IAU 原表未讀到，不採用 W0／Ẇ） |
| SUN_BODY→渲染 | (X,Y,Z)→(Y,Z,X)，與 P1B 物件座標 (cosφ·sinλ, sinφ, cosφ·cosλ) 一致 | 約定（已測試）；**尚未接渲染** |
| 全域偶極 | B=B0·(3(ê·r̂)r̂−ê)/r³；B0＝r=1 赤道場強（無因次） | `approx` |
| 活動區雙極 | 表面下深度 d 的水平偶極；表面徑向場峰值在水平距離 ±d/2，故 d＝足點間距；強度以徑向峰值（單位 B0）指定，m=peak·d³/0.8587 | `approx`／`concept`（勢場簡化，**非 PFSS、非 MHD**；無扭轉與電流） |
| 偶極解析解 | r=L·cos²λ；B=B0·r⁻³√(1+3sin²λ)；足點 Λ=acos(1/√L) | 解析解 |

經度約定：自轉經度 λ 沿自轉方向增加；領先黑子＝λ 較大者。與 Carrington 經度的對應**待查證**，不宣稱等同。講義赤道週期 25.05 d 與本模型 24.47 d 不同（示蹤物／週期定義差異本輪未查證）。

## 3. 積分器設計
- 方法：沿弧長 s 積分單位切向場 dx/ds=±B̂，古典 RK4，固定步長 h（預設 0.01 R☉），單位 R☉。
- **誤差定義**：ε_r(p)=\|\|p\|−L·cos²λ(p)\|/L，以場線 apex 距離 L 正規化的**無因次**徑向相對誤差；ε_Λ＝出口足點磁緯度與 acos(1/√L) 之差，單位**度**；另比對弧長（Simpson 解析積分）的相對誤差。
- 終止：`surface`（回到光球，二分法求交點，末點 r=1）、`outside`（r>外邊界，二分求交點）、`zeroField`（|B|<1e-12）、`nonFinite`（NaN／Infinity，含種子在源點上）、`maxSteps`（截斷）。表面判定須先「離開過表面」。
- 分類：兩端在表面（含錨定足點）→ `closed`；任一端離開計算域 → `open`；其餘 → `incomplete`。`closed` 指兩端落在光球，不是自閉合迴圈。
- 輸出純資料：`FieldLine { points: Vec3[], tailEnd, headEnd, classification, lengthRsun, steps }`（SUN_BODY、R☉）。

## 4. 來源（皆於 2026-12-18 查閱）
- **NASA SDO 波段表**（`verified`）：<https://sdo.gsfc.nasa.gov/data/channels.php>——11 個波段（6173／4500／1700／304／1600／171／193／211／335／94／131 Å）的離子、區域、log T。頁面以 WebFetch 擷取（經摘要模型轉述）；羅馬數字大小寫標準化。
- Snodgrass & Ulrich (1990) 係數（`secondary`）：負責人指定；與搜尋摘要（Mount Wilson 論文表、Imperial 表、JSol’Ex）一致。**未取得原論文，書目卷頁不寫**。另有一份二手來源（Ervin et al. 2022，<https://arxiv.org/pdf/2204.09014>）列出 14.713／2.293／1.787，與採用的 B、C 不同，原因未查明，列為風險。
- IAU WGCCRE 2015（`secondary`）：<https://doi.org/10.1007/s10569-017-9805-5>；α0／δ0 來自搜尋摘要；嘗試讀 PDF 只拿到單頁 CrossMark 檔，**未讀到原表**。
- 定性（Hale／Joy／Spörer）：Living Reviews「Evolution of Active Regions」<https://link.springer.com/article/10.1007/lrsp-2015-1>、維基百科 Hale’s law 等（搜尋摘要，未讀全文）。
- 第 25 週期起點：維基百科 List of solar cycles（轉述 SIDC），月解析度。
- 沒有捏造的文獻或觀測資料；無來源者為 `pending`（見 §5）。

## 5. 仍為 pending 的參數（不得當事實）
Joy 係數 k（0.5 為 P1B 示意值）、Hale 極性符號慣例、本影／半影比 0.4、半影半徑 5–60 Mm、黑子緯度帶、米粒尺度 1000 km、光球厚度 500 km、肢體昏暗 u（**不提供數值**）、Carrington 恆星率 14.1844 deg/day（慣例值，未查證）、平均週期 11 年、Spörer 35°→5°、講義的 25.05／34.4 d。

## 6. 測試
執行時機：Opus 的 GPU 穩定性量測結束後（GPU 使用率 0%）才執行；未跑任何 GPU／Chrome／Playwright 測試，也未跑 `vite build`、server `pytest`。環境：worktree `AstroMap-SpaceLab-Science`，`npm ci`（85 packages，未改 lockfile）。

| 指令（在 `web/`） | 結果 |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | 通過（exit 0，無輸出） |
| `npx vitest run src/science` | 首次：**1 失敗**／62 通過（`constants.test.ts`：`CYCLE_25_NUMBER` 為 `secondary` 卻缺 `note`）。修正常數（補說明，**未放寬測試**）後重跑見下行 |
| `npx vitest run`（全部） | **39 檔、427 項全過**（基準 P1B 為 364 項；本輪新增 63 項＝6 個科學測試檔） |

科學測試檔（`web/src/science/sun/`）：`rotation.test.ts`（自轉、24.47／34.19 d、對稱、單調）、`laws.test.ts`（Hale／Joy／週期／Spörer）、`constants.test.ts`（註冊表、pending 清單、SDO 表、純度守則）、`frames.test.ts`（座標、正交矩陣、P1B 對應）、`magnetic.test.ts`（偶極解析式、∇·B≈0、雙極極性與幾何）、`fieldLine.test.ts`（見下）。

積分精度（`fieldLine.test.ts`，h=0.01 R☉，足點磁緯度 20／45／60／70°）：ε_r（以 L 正規化）< 1e-8、出口磁緯度誤差 < 1e-6°、端點 \|r−1\|<1e-9、同經度；步長減半誤差下降 ≥ 8 倍（四階收斂）；傾斜偶極雙向追蹤；弧長與 Simpson 解析積分相對誤差 < 1e-6；以及 outside／zeroField／nonFinite／maxSteps／向內足點／雙極回到跟隨足點／決定性。實際誤差量值未另行輸出（測試只斷言上界）。

測試過程中發現並修正的缺陷：僅上述 `CYCLE_25_NUMBER` 缺說明一項。

## 7. 公開介面（`web/src/science/index.ts`）
型別：`ScienceLevel`、`VerificationStatus`、`SciValue<T>`、`SourceRef`、`LayerMeta`、`RotationProfile`、`HaleConvention`、`Polarity`、`CycleAnchor`、`CycleState`、`Mat3`、`GlobalDipole`、`BipoleSpec`、`BipoleSource`、`MagneticModel`、`TraceOptions`、`FieldLine`、`FootpointLine`、`TerminationReason`、`FieldLineClass`、`SdoChannel`。
函式：`siderealRateDegPerDay`／`siderealPeriodDays`／`advanceLongitudeDeg`／`shearLagDeg`；`leadingPolarity`／`followingPolarity`／`hemisphereOf`；`joyTiltDeg`／`bipoleFootLatitudes`；`cycleState`／`sporerMeanLatitudeDeg`；`latLonToVec`／`vecToLatLon`／`icrfToSunBodyMatrix`／`sunBodyToIcrfMatrix`／`sunPoleIcrf`／`sunBodyToRenderYUp`／`renderYUpToSunBody`；`createMagneticModel`／`createBipole`／`fieldAt`／`pointDipoleField`／`radialFieldAt`／`dipoleAxis`；`dipoleLShell`／`dipoleFootLatitudeDeg`／`dipoleLineRadius`／`dipoleFieldMagnitude`／`dipoleLineError`／`magneticLatitudeDeg`；`traceOneWay`／`traceFieldLine`／`traceFromFootpoint`；`sdoChannelByWavelength`。常數與註冊表：`SUN_CONSTANTS`、`SOURCES`、`SDO_CHANNELS`、`SNODGRASS_ULRICH_1990_DOPPLER`、`DEFAULT_*`。

## 8. 剩餘風險
1. S&U 係數的 B、C 來源之間有差異（Ervin 2022 摘要列出不同值）；需對照原論文。
2. 雙極模型是勢場近似、足點間距＝深度為平面近似（上限約 28°）；沒有扭轉／電流，磁力線形狀不是真實日冕。
3. Hale 符號、Joy k、Carrington 對應皆 pending；整合 UI 前必須顯示「待查證」。
4. 經度約定與 P1B 渲染已測試等價於 (X,Y,Z)→(Y,Z,X)，但**尚未在渲染端實測領先／跟隨方向**；P1B 的 `sunSpots.ts` 未被修改，其 Joy 係數 0.5 與緯度帶仍是示意值。
5. 剪切函式只描述差動自轉；黑子實際不隨光球 Doppler 剖面自轉。
6. 積分器固定步長；近中性點（場極小）處精度與零場判定未做自適應；`outerRadiusRsun` 預設 30 對應的 L 殼上限約 30。
7. 未做：UI、渲染、Requirement ID 對照（P1D-4／5）。

## 9. 成本
環境無法讀取金額。本輪：約 3 次網路查證（SDO 頁面、IAU PDF、前一輪的搜尋摘要）、無子 agent、無建置與 GPU 工作。請以帳務後台為準。

## 10. 獨立科學審查 Patch 整合（P1D-formal-minimal.patch）
- 來源：ChatGPT 獨立審查（`SpaceLab-Resources/handoff/P1D-formal-audit/`，其報告 `P1D-formal-audit-report.md` 為審查者結論；該報告以離線 harness 取得 78/78，**不是 Vitest**）。基準 `bd5beb4`；13 個基準 blob ID 全數與 `P1D-baseline-blobs.txt` 一致；`git apply --check --index` 通過；**只套用 formal-minimal，未使用 Reference Patch**。
- 範圍：14 個檔案、全在 `web/src/science/`（+439／−119，含新測試 `numericalAudit.test.ts` 241 行）；未動 core、contracts、渲染、UI、依賴與設定。
- 缺陷重現：先把新回歸測試單獨放在**未修正的基準程式**上執行：`numericalAudit.test.ts` **15 項中 8 失敗、7 通過**（與審查報告一致）。失敗涵蓋：解析偶極場強與極限、參考系組合、反子午線／極點往返、絕對 Hale 錨點、Joy 球面幾何、非有限輸入拒絕、表面向內／切向／外界、零場與非有限場終止。套用 Patch 後全部通過，證明修正有實際效果。
- 介面變更：`FootpointLine.footPolarity` 為 `1|-1|null`（零場、非有限場或純切向時未定義）。程式庫內唯一消費端就是 `fieldLine.ts` 自身（`grep` 確認），無其他讀取者；`advanceLongitudeDeg` 加可選第 5 參數 `frameRateDegPerDay`；`bipoleFootLatitudes` 改球面大圓；無效輸入拋 `RangeError`、非有限種子回傳空折線。P1C／渲染端消費者仍未驗證。
- `open` 語意：僅為「計算域截斷」分類（程式註解已明示），**不是已驗證的真實開放磁力線**；`closed` 需非零弧長的光球連接。UI 不得稱為真實開放場。
- 常數狀態變動（來自審查者，本輪未重新研究）：自轉係數、IAU 自轉軸、Hale 符號被審查者升為 `verified`／核對；Joy k=0.5、週期起點等維持 pending／secondary（見 `constants.ts`）。審查者引用的來源（S&U 原表、NAIF pck00011、Chen 2025、Zhao 等）我**未獨立複查**。
- 整合後驗證（Windows，GPU 0%、無正式量測進行；`web/`）：
  - `npx tsc -p tsconfig.json --noEmit`：exit 0。
  - `npx vitest run`：**40 檔、442 項全過**（先前 427；+15 ＝ 新測試檔）。實際數量即 442，未調整任何測試。
  - `npm run build`：成功（96 modules，`index-*.js` 963.03 kB／gzip 272.36 kB；science 未被 App 引用）。
  - `git diff --check`：無問題（暫存與工作樹皆然）。
- 未執行：Playwright／GPU、server `pytest`、完整 CI。
- 仍存風險：固定步長 RK4 對近磁零點、掠切後返回等情形可能漏事件；雙極模型仍是平面近似勢場（非 PFSS／MHD）；P1C.1 API 未取得；審查者引用文獻未經本方複查；`frames.ts` 仍在 `science/sun/` 而非 `core/frames.ts`（架構待決）。
