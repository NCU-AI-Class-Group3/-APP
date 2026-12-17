# PERFORMANCE_BASELINE — 現有 AstroMap 效能實測（Phase 0）

測量日：2026-12-17。基準版本：`release/v0.2.0-beta`（`e1339c2`，PR #30）production build（`vite build` → `vite preview`）。原始資料：[data/](data/)；量測腳本 [data/perf-measure.mjs](data/perf-measure.mjs)。

## 1. 環境（實際讀到的）

| 項目 | 值 |
| --- | --- |
| 機型 | ASUS TUF Gaming A16 FA607NUG（AC 供電：`BatteryStatus=2`） |
| 雙 GPU | AMD Radeon 740M（內顯）＋ NVIDIA GeForce RTX 4050 Laptop 6 GB（驅動 581.32） |
| 螢幕 | 1920×1200 @ 165 Hz（內建） |
| 瀏覽器 | Chrome 158（有頭模式，Playwright `channel: 'chrome'`） |
| 渲染 | WebGL2 / ANGLE D3D11；`logarithmicDepthBuffer`、`antialias:true`、pixelRatio ≤ 2 |
| 建置 | JS 916.6 KB（gzip 256.9 KB）單一 chunk；CSS 12.2 KB |

### 重要發現：預設用到的是內顯
Chrome 在此機器**預設選 AMD 內顯**（`renderer: ANGLE (AMD, AMD Radeon 740M …)`）。第一輪量測因此無效，已作廢（保留於 `perf-amd740m-igpu-1080p-INVALID-scenarios.json`，且該輪「sun-focus」場景實為地球視角——當時只選取、沒有真正飛行）。**後續所有 RTX 數字都使用 Chrome 旗標 `--force_high_performance_gpu`，已確認 renderer 為 RTX 4050。** 這代表：
- 真實使用者若不設定 Windows「圖形效能偏好」，雙 GPU 筆電上 WebGL 可能跑在內顯。Phase 1 需要 GPU 偵測提示（讀 `WEBGL_debug_renderer_info`，若為內顯顯示警告）。
- 嘗試以修改 Windows 登錄 GPU 偏好強制 RTX 被自動模式拒絕，**未修改系統設定**；改用只對本次啟動生效的旗標。

## 2. 方法
- 有頭 Chrome，旗標 `--force_high_performance_gpu --disable-frame-rate-limit --disable-gpu-vsync`，**解除垂直同步**以看到實際單幀成本；因此 FPS 是「不限速時能跑多快」，不是螢幕顯示的 FPS（螢幕上限 165 Hz）。
- 每個場景：切換／飛行到位（以 `flight-status = arrived` 為準）→ 等 2.5 s → 以 `requestAnimationFrame` 記錄 8 s 的幀間隔（丟棄前 2 幀）。
- 場景：`overview`（預設）、`earth-focus`、`sun-focus`（皆經真實飛行到位）、`orbits-off`（關閉軌道線）。
- 同時抽樣 `nvidia-smi`（利用率／顯存／功耗／時脈）與 JS heap。
- 解析度：1920×1080（DPR 1）與 3840×2160（DPR 1）。

## 3. 結果（RTX 4050，已確認）

### 1080p（1920×1080）
| 場景 | FPS 平均 | 幀時間 平均 ms | P95 ms | P99 ms | 1% low FPS | JS heap MB |
| --- | --- | --- | --- | --- | --- | --- |
| overview | 489.9 | 2.04 | 3.3 | 4.2 | 238 | 35 |
| earth-focus | 555.6 | 1.80 | 2.8 | 3.5 | 286 | 15 |
| sun-focus | 515.1 | 1.94 | 3.0 | 3.7 | 270 | 40 |
| orbits-off | 608.2 | 1.64 | 2.6 | 3.4 | 294 | 19 |

### 4K（3840×2160）
| 場景 | FPS 平均 | 幀時間 平均 ms | P95 ms | P99 ms | 1% low FPS | JS heap MB |
| --- | --- | --- | --- | --- | --- | --- |
| overview | 489.7 | 2.04 | 3.2 | 4.0 | 250 | 14 |
| earth-focus | 486.7 | 2.05 | 3.2 | 3.8 | 263 | 38 |
| sun-focus | 524.6 | 1.91 | 3.0 | 3.8 | 263 | 23 |
| orbits-off | 612.5 | 1.63 | 2.7 | 3.6 | 278 | 13 |

`nvidia-smi` 顯示：1080p 利用率 52–80%、顯存約 160–180 MiB、功耗 25–31 W；4K 利用率 89–97%、顯存約 490–570 MiB、功耗 34–51 W（解除垂直同步後持續送幀，利用率高屬預期）。

**解讀**：
1. 現有場景（10 顆球＋軌道線＋星點）對 RTX 4050 極輕；1080p 與 4K 幀時間幾乎相同（~2 ms），表示瓶頸在 CPU／JS 與繪製呼叫，不在像素填充。**這不能外推到 Phase 1**——Phase 1 的成本會是像素著色器。
2. 控制台有 3 筆錯誤（502／404）：預覽模式沒有後端（AI 狀態端點），屬預期的降級，非渲染錯誤。
3. 同一份腳本在內顯（無效輪）約 275–366 FPS、3 ms 級，僅供參考，因場景錯誤不引用。

## 4. 著色器預算微基準（Phase 1 的關鍵數據）
現有場景太輕，無法預估 Phase 1。以獨立 WebGL2 全螢幕 fBm 噪聲著色器（[data/shader-microbench.html](data/shader-microbench.html)，不屬 repo 正式碼）在同一台 RTX 4050 量測「單次全螢幕通道」中位數（`readPixels` 同步，含驅動開銷）：

| 解析度 | fBm 4 octave | 8 octave | 12 octave | 8 octave × 4 通道 |
| --- | --- | --- | --- | --- |
| 1080p | 0.8 ms | 1.3 ms | 1.7 ms | 3.6 ms |
| 4K | 2.2 ms | 3.6 ms | 5.3 ms | 13.4 ms |

用途：60 FPS＝16.7 ms 預算、30 FPS＝33.3 ms。此微基準只含程序化噪聲（3D 值噪聲、無紋理取樣、無 overdraw），**不等於**含體積光、日冕步進、後處理（bloom）、多通道的實際成本；僅用來定「太陽表面程序化著色器」的量級：1080p 下 8–12 octave 的表面約 1.3–1.7 ms，可容納；日冕體積步進（每像素數十步）需 Phase 1 實測。

## 5. 尚未量測／限制（如實）
- **未量測** GPU 單 pass 時間（`EXT_disjoint_timer_query` 未使用）、draw call 數與三角形數（未接 `renderer.info`）、記憶體峰值（僅有 `nvidia-smi` 抽樣）、長時間熱降頻、電池模式、獨顯在 Chrome 預設（無旗標）情況。
- 數字為單機單次 8 s；未做多次重複，無信賴區間。
- 螢幕為 165 Hz，不同於一般 60 Hz；「1080p High 60 FPS」目標以幀時間（≤ 16.7 ms，建議 P99 ≤ 14 ms 留餘裕）判定。
- 固定視角截圖：[baseline-1080p-overview](screenshots/baseline-1080p-overview.png)、[baseline-1080p-sun](screenshots/baseline-1080p-sun.png)（飛行到位後）。現況太陽為單色橘色球＋Canvas2D 生成的色斑貼圖＋加法光暈精靈（`visualTextures.ts`、`sceneController.ts buildScene`），無米粒、黑子、日冕、日珥。
- 4K 截圖與 4K 螢幕截圖未入庫（體積；原始 JSON 在 `data/`）。

## 6. Phase 1 效能驗收建議（以幀時間為準）
| 檔位 | 解析度 | 目標 | 幀時間預算（P95） | 備註 |
| --- | --- | --- | --- | --- |
| Medium | 1080p | 60 FPS | ≤ 10 ms | 低階、內顯降級 |
| High | 1080p | 60 FPS | ≤ 14 ms | 預設，RTX 4050 |
| Ultra | 1080p | 30 FPS | ≤ 28 ms | 全部體積效果 |
| 壓力 | 4K（僅參考） | — | 記錄 | 不設門檻 |

每次量測必須先確認 `renderer` 為 RTX 4050，否則視為無效。

### 6.1 P0.1 修訂：正式驗收協定（取代上表的單次量測做法）
- **本文件第 3 節的數字只是「現有簡易場景」的基線，不得用來推定高畫質太陽場景的效能**（該場景 1080p 與 4K 幀時間相同，顯示為 CPU 端受限，與 Phase 1 的像素著色器負載性質不同）。第 4 節微基準也僅為量級參考。
- 每個檔位 **≥ 3 輪、每輪 30 秒**（輪間重新載入），回報中位數與最差輪；另做 **10 分鐘穩定性測試**（High、Ultra 各一次）。
- 每輪記錄：實際渲染解析度（drawing buffer）、GPU renderer 字串、VRAM（`nvidia-smi`）、Draw Calls、Triangles（`renderer.info.render`）、GPU pass 時間（僅 `EXT_disjoint_timer_query_webgl2` 可用時；否則標「不支援」，不得估算）。
- 本階段（P0）**未**量測 Draw Calls、Triangles、GPU pass 時間，亦只有單輪 8 秒（見第 5 節）；上述欄位自 SL-P1A 起補齊。完整條文見 ROADMAP §3.4–§3.5。
