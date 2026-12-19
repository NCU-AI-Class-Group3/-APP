# SpaceLab-P1C.1 報告 — 太陽大氣修正

- 基準：`6181a1c002bfd96926cac3b739e40b0205cbda31`（P1C，審查結果 CONDITIONAL GO，A5 未通過）
- 分支：`feature/spacelab-p1a-sun`；本輪 commit SHA 見 commit 訊息與 `git log`（本文件隨該 commit 提交）
- 量測環境：RTX 4050 Laptop（ANGLE D3D11），Chrome 158，1920×1080@1x，`vite preview` 生產建置（index `DMro5BoA`，lazy chunk `sunAtmosphere-DBPjtDsM`）
- 固定條件：科學時間 2026-01-04（暫停），視覺時鐘 100 s，佈局種子 20261218，前後對照採相同視角定義（`p1c1/data/views.json`）

## 1. 結論（先講結果）

| 項目 | 結果 |
|---|---|
| A10 首屏 chunk | **通過**：主 chunk gzip 275.38 KB，相對基準 256.9 KB 為 **+18.48 KB**（≤ 20 KB）。大氣模組改為動態 `import()`，lazy chunk gzip 9.85 KB |
| A2 High（vsync）| **達標**：P95 最差 12.2、P99 最差 12.4 ms（門檻 14／16.7）。但 d4／d2.3 的 GPU 時間（6.6 ms）已超過 165 Hz 的刷新週期，P95 從 P1C 的 6.2 降到 12.1 ms（掉成每 2 個 vsync 一幀） |
| A3 Ultra（vsync）| **達標**：P95 最差 24.3 ms（d4；門檻 28）。比 P1C 的 18.3 退步 |
| A4 High 10 分鐘 | **達標**：幀平均漂移 −4.25%、GPU 漂移 −0.75%，VRAM 467–476 MiB，紋理／幾何／程式數固定，無 context lost |
| Ultra 10 分鐘（P1C 約 400 s 階梯 +49%）| **本輪未重現**：GPU 漂移 −0.07%，程式數 22、紋理 28 全程不變，每 10 s 診斷：可見物件 0 新增、0 移除。根因只是**推定**，見 §3.2 |
| uncapped 幀間隔 | **仍未達標**（未解決）。單幀長尖峰從 P1C 的約 3.0–3.2 s 降到 < 1 s，但 Ultra P99 從約 70 變成 575–681 ms，詳見 §4 |
| 深度遮擋 | **已修正**：合成 pass 自行寫入對數深度，前景天體可正確遮擋大氣 |
| 本影白色網格 | **已修正**：已確認是大氣合成造成的假影（大氣關閉時不存在），修正後大氣開啟與關閉的畫面一致 |
| 畫質（A5）| 部分改善，但**有新的退步**，見 §2.3。三輪視覺修正已全部用完，依限制不再追加 |
| 測試 | typecheck 通過；Vitest 34 檔、379 測試全數通過（含本輪新增的缺陷測試） |
| 效能協定有效性 | vsync 18／18 輪、uncapped 18／18 輪皆 VALID；沒有 INVALID 輪 |

## 2. 視覺修正（三輪）

### 2.1 修改內容
- **日冕**：拿掉常數霧與「內冕」項，改成三部分。
  - 內冕：解析線積分，尺度高 HI = 0.065 R☉，形狀只取位置角，避免單點取樣的蟲狀紋。
  - 外冕：footpoint 帶狀遮罩（`belt`）配合 helmet／stalk／plume。
  - 細絲：低頻密度遮罩，讓細絲密度不均，暗區（冕洞）可回到接近背景。
- **日面面紗（veil）**：命中日面時的大氣發光衰減由 0.22 改為 0.06，以消除本影上方的白色網格。
- **抖動**：interleaved gradient noise 改成 `hash33(gl_FragCoord)`。原本的 IGN 會在上採樣後形成規則格狀紋。
- **日冕環**：
  - 依 `gnoise` 做不對稱彎曲，再加兩個頻率的扭曲。
  - 調整股線沿線亮度係數，並加上局部寬度調變。
  - 每條環先累加再做軟飽和 `1−exp(−x/0.55)`，避免側視時亮成實心光棒。
- **日珥（hedgerow）**：
  - 側向厚度改成高斯分布配合團塊雜訊，避免像平板。
  - 線條 z 頻率 45。
  - 修正 `h` 未宣告的編譯錯誤。
- **日珥（arch）**：剖面 `exp(−2d²)`，線條銳度隨 LOD 3.5→9，加上結塊（knots）與底層 0.04。
- **色球**：spicule 頂高與尺度高依位置角雜訊變化，亮度另以雜訊調變，不再是均勻的粉紅外框。
- **光球顆粒 LOD**：`fw` 改用 `sqrt(|dFdx|·|dFdy|)·√2`（幾何平均），減輕臨邊因各向異性導數過早淡出顆粒。

### 2.2 前後對照（相同時間、種子、視角、品質）
- High：`p1c1/screenshots/before-after-high-a.jpg`（全日面、臨邊、日珥、拱形日珥）、`before-after-high-b.jpg`（日冕環、斜視、本影 zoom1.15、zoom20）
- Ultra：`before-after-ultra-a.jpg`、`before-after-ultra-b.jpg`。P1C 基準由 `6181a1c` 的 archive 重新建置（index 雜湊 `DFy1KVrR`，與 P1C 量測時相同），在同一台機器上補拍
- 360° 與跨尺度：`montage-orbit-zoom.jpg`（orbit 0–315°、zoom 1.15／2／6／20／60、promEdge）
- 大氣開／關：`atmo-on-off.jpg`
- 單張：`p1c1-{fulldisk,limb,promClose,archClose,loopClose}.jpg`
- 30 s 動畫：`SpaceLab-Resources/p1c1-review/final/p1c-sun-30s.webm`（39 MB，不入庫，與 P1C 做法相同）
- 動畫指標：`p1c1/data/anim-metrics.json`。各視角 temporalJumps 皆為 0，無剪裁

### 2.3 覆核結果（自評，仍需人工覆核 A5）
已改善：
- 全日面與 orbit 的灰色均勻霧明顯減少，背景暗區恢復；細絲有方向性，亮度分布不均。
- zoom20 遠距離的水平矩形霧已消失。
- 本影白色網格已消除（大氣開與關的畫面一致）。
- 色球外框高度與亮度不再均勻。
- 日珥 hedgerow／arch 的線條與團塊較明顯。

**仍有問題或新退步（如實記錄，未再修）：**
1. **近距離日冕出現蟲狀、煙狀紋理（新退步）**：在 loopClose（High 與 Ultra）的暗背景裡，細絲在近距離呈現彎曲的蟲狀網紋。P1C 是放射狀條紋霧，P1C.1 在這個尺度更不自然。推定原因是 footpoint 空間的 ridge noise 在近距離時頻率不足，加上低頻密度遮罩造成大塊明暗。
2. **日冕環仍有同心感**：側視時兩組環仍是雙層同心圓弧；不對稱扭曲幅度相對環半徑太小。軟飽和確實降低了「實心光棒」的感覺，但同心外觀仍在。
3. **中遠距離仍可見同心漣漪**：orbit 0°／315° 的外冕有同心弧紋，推定來自 footpoint 座標 `q` 的等值線加上 belt 遮罩。
4. **日面上的日冕環幾乎看不見**（loopOblique）：veil 0.06 的代價。這是為了消除本影網格所做的取捨。
5. 臨邊顆粒 LOD 的改善幅度有限，只在 promClose 看得出顆粒延伸較靠近臨邊，沒有完整驗證。

### 2.4 參考資料使用
依規定以 NASA SVS 4323、SDO 影片工具包、SDO AIA 171 Å 靜態觀測影格作為**形態**參考（冕流方向性、冕洞暗區、環的不對稱與股線粗細不一）。本專案的顏色屬於示意色（白光日冕配合 Hα 色調的色球與日珥），沒有模擬 EUV 配色，畫面上維持 concept 標示。沒有引入任何外部影像素材。

## 3. 工程缺陷根因

### 3.1 已確認並修正
| 缺陷 | 根因 | 修正 | 測試 |
|---|---|---|---|
| A10 超標 | 大氣模組（著色器字串約 9.9 KB gzip）被靜態打包進主 chunk | `SunVisual.attach()` 改用 `import('./sunAtmosphere')`；處理 dispose 先於載入完成、預先設定 preset 等情況 | 靜態分析測試（不得靜態 import）、dispose-before-load 測試 |
| 體積大氣與前景天體遮擋錯誤 | 合成網格沒有寫入與場景一致的對數深度。曾誤用巨集名 `USE_LOGDEPTHBUF`（three 實際名稱為 `USE_LOGARITHMIC_DEPTH_BUFFER`），導致第一輪深度完全沒寫入，日面暗紋與環也一起消失 | 合成改為永遠 BackSide 且開啟 depthTest：命中日面時用 `tS.x·0.999` 作為代表深度，否則取外殼出口距離，依 view-space w 計算 `log2(1+w)·logDepthBufFC·0.5` | 合成材質設定測試；**巨集名回歸測試**（讀取 three 的 `logdepthbuf_fragment` 比對） |
| 本影白色網格 | 大氣合成在日面上的殘餘發光，加上 IGN 抖動經上採樣形成格紋 | veil 0.06、改用 hash 抖動 | 大氣開／關截圖比對 |
| 日冕規則格紋 | IGN（interleaved gradient noise）在半解析度上採樣後呈週期格狀 | `hash33(gl_FragCoord)` | 截圖 |
| 遠距離矩形霧 | 舊的內冕常數項在外殼邊界被截斷 | 移除常數項；內冕以 `b < uOuter` 截止，配合解析衰減 | zoom20 截圖 |
| 驗證流程漏洞 | 著色器編譯錯誤那一輪被判為有效 | `lib.mjs`／`shots.mjs`：console error 一律判為 INVALID | 腳本 |

### 3.2 Ultra 約 400 s 階梯退化（推定，未完全確認）
- P1C 紀錄：約 390–430 s 時新增 6 geometry、7 texture、2 program，GPU 從 14.4 跳到 21.4 ms。
- 本輪新增診斷 `getSceneDiagnostics()`，逐 10 s 記錄：可見物件（類型、名稱、UUID、幾何、材質、父節點、距離）、新增與移除的物件、calls、triangles、記憶體、相機與 jdTdb。
- 加 warm-up 前的 480 s Ultra 診斷（`diag-ultra-480s.json`）**沒有重現**：物件固定 7 個，GPU 漂移 +0.72%。
- 加入 `warmUp()`（mount 時 `renderer.compile(scene, camera)`，並對所有紋理呼叫 `initTexture`）後，資源在起始時就固定為 28 紋理／22 程式（P1C 起始為 19／16，差值與 P1C 400 s 時的增量同一數量級）。最終 600 s Ultra 全程不變，GPU 16.39–16.40 ms。
- **推定根因**：部分天體材質與紋理是在首次進入可見範圍或首次繪製時才延遲上傳與編譯，因此在長時間執行中途產生新的 program 變體，同時增加 GPU 成本。warm-up 讓這些成本在起始時就付清。
- **未確認的部分**：P1C 當時為何在約 400 s 才觸發，原因無法重現（時間暫停、相機固定）。另外，P1C.1 Ultra 從一開始的 GPU 時間（16.4 ms）就高於 P1C 起始（14.3 ms），一部分應來自本輪著色器加重（§4），兩者在現有資料下無法完全分離。

### 3.3 跨尺度錄影約 12 s 停頓與錄影間隙
`p1c1/data/recording-timestamps.json`（rAF 時間戳記 2,315 幀，MediaRecorder 1,416 幀）：

| 時間 | rAF 最長間隔 | 錄影間隙 | 判定 |
|---|---|---|---|
| 0.17 s | 無 | 2,398 ms | **擷取端丟幀**：錄影器啟動暖機，渲染沒有停頓 |
| 2.56／2.67 s | 無 | 105／161 ms | **擷取端丟幀** |
| 11.97 s | 54.5 ms | — | 渲染停頓（輕微） |
| 12.72 s | 84.7 ms | 122 ms | **渲染停頓**傳到錄影 |
| 19.37 s | 78.7 ms | 76 ms | **渲染停頓**傳到錄影 |

- P1C 那次「1,665 ms 間隙」與本輪的 2,398 ms 都落在錄影開頭，rAF 沒有對應停頓，判定為擷取端問題，不是渲染停頓。
- 約 12 s 處確實有渲染停頓，但只有 55–85 ms，不是 12 秒級。本輪超過 50 ms 的停頓有 3 次，P1C 只有 1 次（最大 60–67 ms），比 P1C 多。warm-up 沒有消除這些停頓，推定與跨尺度移動時的視角相關成本（ray march 步數或 LOD 切換）或 GC 有關。**未解決**。

## 4. 原始量測摘要（各視角 3 輪中的最差值；ms）

| 模式 | 品質／視角 | P1C P95／P99／Max／GPU P95 | P1C.1 P95／P99／Max／GPU P95 |
|---|---|---|---|
| vsync | High d4 | 6.2／6.5／7.1／6.13 | 12.1／12.2／30.4／6.63 |
| vsync | High d2.3 | 6.2／6.3／6.9／6.28 | 12.1／12.2／30.5／6.73 |
| vsync | High d1.3 | 12.2／12.9／24.5／8.66 | 12.2／12.4／24.3／9.43 |
| vsync | Ultra d4 | 18.3／18.6／24.4／16.03（1 輪 INVALID） | 24.3／24.4／42.5／19.37 |
| vsync | Ultra d2.3 | 18.3／18.4／24.3／14.25 | 18.3／24.3／30.3／17.32 |
| vsync | Ultra d1.3 | 18.3／18.4／19.5／14.31 | 18.3／24.2／36.4／16.41 |
| uncapped | High d4 | 20.1／226.4／755.6 | 20.7／204.3／788.0 |
| uncapped | High d2.3 | 24.2／146.5／606.9 | 23.5／211.7／1221.7 |
| uncapped | High d1.3 | 30.5／42.0／356.0 | 39.4／44.4／144.7 |
| uncapped | Ultra d4 | 68.6／78.1／2983.7 | 84.6／680.8／971.8 |
| uncapped | Ultra d2.3 | 63.0／68.7／3217.8 | 70.5／625.2／959.2 |
| uncapped | Ultra d1.3 | 63.4／69.4／3197.3 | 69.1／575.8／809.3 |

- **GPU 成本上升**：High +8–9%，Ultra +15–21%。主要來自日冕三分量、內冕線積分，以及環和日珥增加的雜訊取樣。這是本輪最主要的效能代價，仍在 A2／A3 門檻內，但餘裕變小（Ultra d4 為 24.3／28）。
- 判定依據為 rAF 幀間隔；GPU 計時只作參考，沒有拿來取代幀間隔。
- uncapped 的 P50 小於 1 ms，P95 以上出現 100–1000 ms 的長間隔，與 P1B／P1C 相同，屬於 CPU 領先 GPU 時的佇列背壓。本輪沒有修好，列為未解決。
- 穩定性：`stability-{high,ultra}-600s.json`（含逐 10 s 診斷），High 與 Ultra 的數字見 §1。
- 資源循環（`resource-cycle-p1c1.json`）：60 次品質切換，geometry 16、texture 28 固定。program 在首次循環後由 22 變為 26，之後固定（Low/Medium 變體首次編譯，不會持續增長）。heap 12–18 MB、VRAM 478–519 MiB，沒有持續增長。Low 時大氣 RT 為 null（正確釋放），5 次重載後資源數一致。
- 完整原始資料：`p1c1/data/perf-p1c1-{vsync,uncapped}{,-raw}.json`、`stability-*-600s{,-raw}.json`、`protocol-log.txt`。

## 5. 測試
- `npx tsc --noEmit`：通過
- `npx vitest run`：34 檔、379 測試全數通過
- 本輪新增或修改的測試（`web/src/render/sunAtmosphereP1c.test.ts`）：
  - lazy import 靜態分析
  - dispose 先於載入完成
  - 非同步等待 `atmosphereReady`
  - 合成材質（BackSide、depthTest、uObjScale、相機前向、`gl_FragDepth` 公式）
  - 對數深度巨集名回歸
- 缺陷重現：先以截圖與診斷重現缺陷再修正（本影網格的大氣開關比對、480 s Ultra 診斷、錄影時間戳記對齊）。完整效能協定只對最終候選跑一次。

## 6. 剩餘風險
1. 近距離日冕蟲狀紋理（新退步）、環的同心感、外冕同心漣漪都還沒解決，A5 仍需人工判定。
2. GPU 成本上升 8–21%，Ultra d4 的 vsync P95 只剩 3.7 ms 餘裕；較弱的 GPU 上可能無法達到 A3。
3. uncapped 幀間隔沒有達標。跨尺度移動有 55–85 ms 的渲染停頓（3 次）。
4. Ultra 400 s 根因只是推定（warm-up 之後未再出現，但沒有重現原始觸發條件）。
5. 動態載入的大氣模組在首次載入前有短暫空窗（只有光球），網路慢時會比較明顯。
6. `warmUp()` 讓起始資源較多（28 紋理／22 程式），首屏編譯時間增加，本輪沒有量化。

## 7. 成本
本輪 API 額度目標為 USD 3。實際費用無法在本機精確計算，請以帳號用量頁為準。視覺修正輪數：3／3。

## 8. 停止點
P1C.1 到此停止，等待驗收。沒有 push、合併或部署，也沒有修改 P1D 工作樹（`AstroMap-SpaceLab-Science`）。
