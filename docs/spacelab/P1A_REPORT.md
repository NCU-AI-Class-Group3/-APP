# P1A_REPORT — 高畫質太陽基礎（SpaceLab P1A）

日期：2026-12-17｜分支：`feature/spacelab-p1a-sun`（自 `docs/spacelab-p0` @ `e125bd6` 建立；基準 `e1339c2`）｜**畫質尚未經人工覆核，不得視為通過**（見 §6）。

## 1. 做了什麼
| 項目 | 檔案 |
| --- | --- |
| `BodyVisual` 外掛介面（attach／update／setQuality／dispose，資源由外掛自己釋放） | `web/src/render/visuals/bodyVisual.ts` |
| 畫質檔位 low／medium／high／ultra、動態解析度狀態機（離散階、滯後、冷卻、每分鐘最多 2 次後鎖定）、內顯偵測 | `web/src/render/quality.ts` |
| 程序化太陽表面 shader（單位球方向的 3D 噪聲＋3 層 Worley 對流胞＋渦動＋逐通道肢體昏暗＋HDR 色帶；以像素足跡淡出細節防閃爍；無 UV 接縫） | `visuals/sunShaders.ts`、`sunVisual.ts` |
| 視覺時鐘（由虛擬時鐘 `jdTdb` 導出；高倍速時鉗制防頻閃；暫停時緩慢沸騰；減少動態時凍結） | `visuals/sunTime.ts` |
| HDR 管線：半精度 RT（4× MSAA）→ Bloom → Khronos Neutral 色調映射 → sRGB；`renderScale` 只縮放內部 RT | `post/postPipeline.ts` |
| 獨立 2D 降級（WebGL 無法建立時以 Canvas2D 畫示意太陽） | `sunFallback2d.ts` |
| controller 接線：註冊視覺外掛、畫質切換（建立／釋放後處理管線）、`getRenderStats()`、整幀 draw call 統計 | `sceneController.ts` |
| 近距離：軌道相機到焦點天體中心不得小於 1.02 倍半徑（防穿模）；大天體時隱藏選取高亮環（否則成為厚帶） | `sceneLogic.ts`、`sceneController.ts` |
| UI：畫質下拉選單（僅 `BridgeCommand` 延伸，**未修改共用契約** `contracts/`） | `ui/CameraBar.tsx`、`ui/sceneBridge.ts` |
| 單元測試 13 項 | `quality.test.ts`、`sunCloseup.test.ts` |

**科學標示**：全部為 `concept` 視覺示意——不是 SDO 影像、不是 MHD 模擬。對流胞尺度為示意放大（真實米粒約 1000 km）；肢體昏暗係數 (0.46, 0.64, 0.82) 與黑體色帶為示意值，**待查證**文獻；視覺時間為 ×6 加速（`VISUAL_RATE`）。UI 的 `LayerMeta` 標示屬 P1D，本階段**未做**。

**不在本階段（未做）**：黑子、光斑、日冕、日珥、磁力線（P1B–P1D）；米粒生命週期的精緻動畫（P1B）。

## 2. 測試結果（實跑）
- `npm run typecheck`：通過。
- `npm test`：**31 檔、347 項全過**（基準 334 → +13；既有測試無回歸）。
- `vite build`：成功；主 chunk 951.2 KB／gzip 267.1 KB（基準 916.6／256.9 KB，gzip +10.2 KB，符合 A10 ≤ 20 KB；後處理模組尚未動態載入，列為待改進）。
- 未執行：server `pytest`、Playwright E2E、docker smoke（本階段未動後端與 E2E；GPU 與渲染行為以下列瀏覽器實測代替）。

## 3. 視覺驗證（實際瀏覽器，RTX 4050，1920×1080）
固定視角：太陽半徑的 16／4／2／1.3／1.05／1.02 倍距離；360° 環繞（每 45° 8 張）；跨尺度縮放 60→1.02；固定視覺時間與種子。完整 PNG 與兩段 6 秒 WebM 在本機 `C:\Users\user\Desktop\SpaceLab-Resources\p1a-review\`（**未入庫**，體積）；入庫的代表圖在 `screenshots/`。
- 開發前後：`../screenshots/baseline-1080p-sun.png`（P0，單色橘球）→ `screenshots/high-d4.png`（全日面）、`high-d1.3.png`、`high-d1.02.png`（近距離）、`ultra-d1.3.png`、`low-d4.png`（降級）。
- **客觀指標**（逐幀 320×180 讀回，150 幀）：全部視角**無像素剪裁**（亮度 ≥250 的比例 0）；High 近距離（d1.3）平均每幀變化 1.2／255、最大 2.4，d1.02 平均 2.5、最大 4.9（無突跳）；d16／d4 幾乎靜止（每幀 <0.05）。8 個環繞角度的平均亮度 85.6–94.1（High），無接縫或穿模造成的突變。控制台除預期的 502／404（預覽模式無後端）外無錯誤。
- **AI 自評（僅供參考，不是驗收）**：近距離（d1.3–d1.02）的多尺度對流胞與暗徑已有明顯「米粒」質感，肢體昏暗自然；**全日面（d4）偏橘、對比與色彩層次不足，像細胞網絡的橘球，離 ESO／SDO 的金黃高對比仍有差距**；Low 檔偏淡（peach）；缺少黑子、日冕、日珥（P1B–P1C 範圍）；Voronoi 的 F2−F1 在近距離會出現細微折痕。這些請人工審視後決定。

## 4. 效能實測（RTX 4050 6 GB；Chrome 158；已確認 renderer；1920×1080；內部渲染 = drawing buffer，renderScale 1.0、自動降解析度停用）
原始資料：`data/perf-p1a.json`（解除垂直同步）、`data/perf-p1a-vsync.json`（垂直同步開啟，螢幕 165 Hz）。每檔位／視角 **3 輪 × 30 秒（輪間重新載入）**。

**A. 解除垂直同步（看單幀成本）**
| 檔位／視角 | FPS（3 輪） | 平均 ms | P95 ms | P99 ms | 最大 ms | Draw calls／Triangles |
| --- | --- | --- | --- | --- | --- | --- |
| High 全日面 | 356／367／359 | 2.7–2.8 | 3.4–3.5 | 4.0 | 8.9–10.2 | 28／22,768 |
| High 近距離 d1.3 | 212／215／214 | 4.7 | **16.8–17.1** | 19.4–19.6 | 89–103 | 25／16,144 |
| Ultra 全日面 | 363／374／357 | 2.7–2.8 | 3.4–3.5 | 3.9–4.0 | 9.1–11.9 | 28／22,768 |
| Ultra 近距離 d1.3 | 200／196／200 | 5.0–5.1 | **18.2–18.6** | 20.8–20.9 | 85–375 | 25／16,144 |

**B. 垂直同步開啟（接近實際使用）**
| 檔位／視角 | FPS（3 輪） | P95 ms | P99 ms |
| --- | --- | --- | --- |
| High 全日面 | 165／165／165 | 6.2 | 6.3 |
| High 近距離 | 165／165／**159.3** | 6.2／6.2／**7.3** | 6.3／6.4／**13.2** |
| Ultra 全日面 | 165／165／165 | 6.2 | 6.3–6.4 |
| Ultra 近距離 | 165／165／**122.1** | 6.2／6.2／**13.4** | 6.3／6.2／**13.5** |

**判讀（如實）**
- 平均單幀成本很低（High 近距離 4.7 ms ≈ 212 FPS 持續吞吐；Ultra 5.0 ms），**1080p High 目標 60 FPS（≤16.7 ms）在垂直同步下滿足**：所有輪次 P95 ≤ 13.4 ms、High 全部 ≤ 7.3 ms。
- **但 ROADMAP A2「P95 ≤ 14 ms」在解除同步的近距離量測下未達（16.8–17.1 ms）**：該模式出現批次式長幀（P50 僅 2 ms，P95 ~17 ms、偶有 90–375 ms 尖峰）。原因未查明（疑為 GPU 佇列／驅動批次，未用 GPU timer 驗證）。同步開啟的結果支持「使用者體驗達標」，但請審查者決定以哪個量測為正式 A2 判定。
- 垂直同步第 3 輪（High 近距離、Ultra 近距離）出現退化（159／122 FPS），原因未查明（可能為系統背景負載或電源／溫度；同一輪內 GPU 時脈未另行記錄），**需重測確認**；未被隱藏。
- 因為螢幕 165 Hz 且量測用同步，**無法由這組數據看出 GPU 的真正餘裕**；解除同步的平均成本才是餘裕的較佳指標。
- 未量測：GPU pass 時間（未使用 timer query，標「不支援」不估算）、4K、Ultra 30 FPS 的獨立驗收（Ultra 平均 5 ms，遠低於 28 ms 預算，但 4K 未測）、電池模式。
- VRAM（`nvidia-smi` 全 GPU 已用，含系統與瀏覽器）：全日面約 450 MiB、近距離約 470–478 MiB。

**資源釋放與穩定性**
- 畫質切換循環 20×（low→ultra→medium→high，會反覆建立／釋放後處理管線與 render target）：geometries 15→15、textures 18→18、JS heap 14→14 MB、VRAM 487→477 MiB（無成長）；**shader programs 14→19**（不同 tone-mapping／後處理變體被快取，疑為有限集合，但只做 20 輪，未驗證完全收斂）。
- 10 分鐘穩定性（High 全日面，解除同步，20 個 5 秒視窗）：FPS 261–381、P95 3.3–5.1 ms、P99 4.0–6.4 ms、最大 6.3–12.2 ms；geometries 15、textures 18、programs 14、VRAM 451 MiB **全程不變**；JS heap 13–43 MB 鋸齒（19→21 MB 首尾，無上升趨勢）；GPU 時脈恆為 2670 MHz（未見降頻）、功耗 49–62 W；無 context lost、無錯誤。**此為 High 全日面單一視角，P1E 仍需補 Ultra／近距離的 10 分鐘測試。**
- **未做**：controller 完整 mount→dispose 循環（僅在 Strict Mode 雙掛載與上述畫質循環間接覆蓋；jsdom 無 WebGL）。

## 5. 降級與相機
- 檔位：Low 關閉後處理、僅 fBm；Medium 1 層胞；High 3 層胞＋Bloom；Ultra 再加微細紋理與更強 Bloom。切換時舊 render target 立即釋放。
- 動態解析度：`ResolutionGovernor` 單元測試涵蓋「60 Hz 健康幀不誤降」「降階冷卻 ≥ 3 s」「1 分鐘最多 2 次後鎖定」「升階需 10 s 餘裕＋30 s 冷卻」「忽略 >250 ms 的隱藏分頁長幀」。**實機未對真實過載情境（內顯、60 Hz）做端到端驗證**；60 Hz 下不會自動升階（保守設計）。
- 內顯偵測：renderer 字串判斷（單元測試），內顯時預設 Medium；**UI 警告文字未做**（僅 `getRenderStats().integratedGpu`）。
- 2D 降級：已實作但**未在真實「WebGL 被停用」的瀏覽器中端到端測試**。
- 相機：單元測試（display／real 尺度）確認不低於 1.02 倍半徑；自由飛行模式的穿模保護**未實作**（沿用既有速度縮放）。

## 6. 人工畫質覆核（待辦）
請 D／負責人依 ROADMAP §3.5 評分表（核心項目 ≥ 4、加權平均 ≥ 4、全項 ≥ 3）審視 `p1a-review` 資料夾與實機。目前 AI 自評的主要疑慮見 §3。**在人工覆核之前，P1A 畫質視為「未通過」**。

## 7. 剩餘風險
1. 全日面畫質未達參考級（色彩／對比），可能需數輪美術調整；
2. A2 的量測方式分歧與垂直同步第 3 輪退化未解；
3. Low 檔觀感偏淡、Low 與內顯路徑未在真實內顯上實測（本機 Chrome 預設走 AMD 內顯時才會觸發，本輪都強制用 RTX）；
4. 後處理使行星色調略有不同（Neutral 色調映射近似恆等，但未做像素級比對）；
5. 對流胞尺度與肢體昏暗係數仍屬示意，需在 P1D 查證；
6. 視覺時間 ×6 加速是設計選擇，須在 UI 標示（P1D）；
7. 主 chunk 增加 10 KB gzip，後處理尚未動態載入；
8. `scene.ts` 契約、`contracts/` 未動；但 `ui/sceneBridge.ts` 與 `ui/CameraBar.tsx`（D 的目錄）有小幅修改，審查時請確認可接受。

## 8. API 成本
無法可靠監控 USD 成本（本環境不提供金額；僅知 context 用量）。以保守作法控制：僅讀必要檔、影像只檢視約 14 張、不使用子 agent、長時間量測在背景執行不佔 token。**無法保證低於 USD 3／4，請以帳務後台為準。**
