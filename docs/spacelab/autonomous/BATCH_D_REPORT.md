# Batch D 工程報告 — 沉浸式太空物理視覺化

本報告只涵蓋 Batch D（base `03089885`）。數字一律引用 `VALIDATION_REPORT.md` 與儲存庫外的記錄檔；沒有記錄檔的項目寫 NOT_RUN。

## 0. 結論

- **候選判定與測試數字**：見 `AUTONOMOUS_STATUS.md`、`VALIDATION_REPORT.md`（由記錄檔產生，避免手抄錯誤）。
- **發行判定：RELEASE_BLOCKED。** RTX 4050 正式效能（A2／A3／A4）沒有量測；畫質 A5 沒有人工評分（開發者不得自行批准）；遠端 CI 未跑；沒有獨立人工驗收。
- 六個頁面有了即時互動的 3D 動態實驗：太陽風、磁層、日地事件、極光／電離層、太陽磁場、太陽內部。收合圖表後，現象的發生過程與參數的影響仍可由畫面本身看出（粒子流動、邊界移動、顏色與拖尾、字幕）。
- **沒有做到的事**（詳見 §7）：效能與畫質驗收、V-01…V-05、地球材質與日夜照明、E-02 修正、E-03 根治、其餘頁面的舞台化、行動裝置實機。
- 沒有 push、沒有 PR、沒有部署；沒有改動其他工作樹；沒有新增相依或素材；API 成本無法觀測（unknown）。

## 1. 範圍與時間

| 項目 | 值 |
|---|---|
| 工作樹／分支 | `C:\Users\user\Desktop\AstroMap-SpaceLab-Integrated`／`feature/spacelab-autonomous-full` |
| Base | `03089885ef1055122fb5fea216d8b575ad92d267` |
| 開始 | 2026-12-18 14:19（Asia/Taipei） |
| 截止 | 2026-12-18 19:00（18:40 起不再新增功能） |
| 最終 SHA、實際工作時間 | 見 `AUTONOMOUS_STATUS.md` 與 `SpaceLab-Resources/handoff/FINAL_SHA.txt` |
| 子代理 | 未使用 |

## 2. D1–D8 狀態

| 任務 | 狀態 | 做了什麼 | 沒做什麼 |
|---|---|---|---|
| D1 沉浸式 UI | 已實作（六頁） | 舞台版面：中央 3D 場景、右側面板、底部播放列與時間軸、可收合的圖表／公式／讀數／來源、「2D 版面」切換；進入實驗自動取景與開關圖層、離開時還原尺度與軌道線；選取地球→「觀察磁層」、選取太陽→「太陽風實驗」；13 頁全數保留；鍵盤可操作（E2E）；≤900 px 的精簡播放列 | `solar-system`、`sunspots` 等 7 頁維持原版面；窄螢幕只做過視口模擬 |
| D2 統一動畫系統 | 已實作 | `LabClock`（播放、暫停、重播、0.1–8 倍、拖曳、種子）；科學時間＝動畫時間×各實驗的教學壓縮比，星曆時間不受影響；模擬是（種子、參數、時間）的確定性函數或固定步長積分；暫停不漂移；沿用既有 SceneController（只加 `getCameraRig()`），沒有第二套場景控制器 | — |
| D3 太陽 | 部分 | 內部剖面（核心產能、輻射區隨機行走、對流胞）；較差自轉纏繞磁力線；磁環浮現與沿環電漿；黑子演化；日珥；閃焰＋CME 起始；白光／Hα／EUV 合成外觀（標示非觀測） | V-01…V-05 未處理；米粒組織、日冕環流細節未改善 |
| D4 太陽風 | 已實作 | Parker v(r) 示蹤粒子、音速臨界面、Parker 螺旋、被追蹤電漿團與圖表游標同步、近日／日球層兩視角、CME 前緣（DBM）掃過背景風 | 圖表→粒子的反向選取；CIR |
| D5 磁層 | 部分 | 明顯的「觀察磁層」入口；可重播的「平靜→增壓→恢復」；前緣抵達後邊界才改變；Boris 軌跡播放；純偶極軌跡與壓縮場示意分開標示；大氣邊緣光；黃色選取光環在實驗中淡出 | 地球材質與日夜照明未改善；壓縮場內的粒子軌跡未統一 |
| D6 極光與電離層 | 已實作（概念） | 沉降粒子、極光幕、電離層日夜差異、電子密度點雲、赤道噴泉、電波折射／穿透 | 體積渲染；極光橢圓經驗模型 |
| D7 日地事件 | 已實作 | 一鍵播放／暫停、五段分段重播、跨尺度鏡頭、時間軸、字幕；明示「教學情境」，北向 B_z 時字幕說明不等於一定有磁暴或極光 | 旁白；剪接式轉場 |
| D8 既有缺陷與驗收 | 部分 | **先定位 E-03**：原始 trace 顯示測試本體沒有執行（建立 browser context 逾時），凍結副本重跑皆通過 → 判定為偶發環境逾時，未修改測試；原始失敗證據保留。**E-01 已修正**：溢出來自等待 AI 回覆時多出的一列，讓停用的建議列讓位（D-48），測試未改 | E-02 未修（時序敏感、偶發）；E-03 未根治；A2／A3／A4／A5 未進行 |

## 3. 新增動畫與物理依據

| 實驗（路由） | 畫面上的動態 | 物理依據與層級 | 不是什麼 |
|---|---|---|---|
| 太陽風（`#/lab/solar-wind`） | 電漿團由日冕向外加速，顏色橙→藍白（馬赫數）、拖尾長度＝速度；金色電漿團連成螺旋 | 等溫 Parker 跨音速解 v(r)（approx）；均勻釋放 → 密度 ∝ 1/(r²v)；螺旋＝同一旋轉足點的流線（會合週期 27.2753 天）。對該模型而言運動學精確（simulated） | 不含磁力、快慢風結構 |
| 太陽風中的 CME | 紅色球冠前緣向外減速；背景風被堆在前緣後方 | 20 R☉ 外為既有 DBM（approx）；堆積為運動學示意 | 不是激波或 MHD；不是預報 |
| 磁層（`#/lab/magnetosphere`） | 太陽風粒子繞過磁層；壓力前緣抵達後磁層頂與弓形震波內縮、磁力線重畫；捕獲粒子迴旋／彈跳／漂移；沉降與極光 | Shue 1998 磁層頂、Farris–Russell 弓形震波（approx）；Boris 積分於純偶極場（simulated，能量守恆有測試）；固定步長 | 壓縮後的磁力線是鏡像偶極＋概念拉伸；不是全域 MHD |
| 日地事件（`#/lab/space-weather`） | 閃焰→CME 傳播→抵達→磁層響應→極光，鏡頭跨尺度跟隨 | DBM 傳播時間（approx）；抵達後接磁層模型；活動度為概念指標 | 假設事件；不由 CME 速度推論磁暴等級；不產生 Kp／Dst 觀測值 |
| 極光／電離層（`#/lab/aurora-ionosphere`） | 極光幕與沉降粒子；電離層日夜、赤道噴泉、電波反射或穿透 | 既有 Chapman 多層模型的日夜剖面、臨界頻率 f_c∝√N_e（概念／approx）；高度放大 8 倍（已標示） | 程序化著色；不是觀測或體積輻射計算 |
| 太陽磁場（`#/lab/solar-lab`） | 經線磁力線被較差自轉纏繞；磁環浮現、電漿流動；黑子成長與衰減；日珥累積；結尾閃焰與 CME 起始；Hα／EUV 外觀 | 轉速＝Snodgrass & Ulrich 1990（verified）；磁環＝既有勢場模型（approx）；Hale／Joy | 浮現、黑子、日珥、爆發的時間表都是教學設定；波段外觀是合成，非觀測、非輻射轉移 |
| 太陽內部（`#/lab/interior`） | 剖開的太陽：核心產能、輻射區光子隨機行走、對流胞翻騰、能量逸出 | 分層半徑取既有內部模型（Model S）；探針讀數取自模型 | 粒子運動為程序化示意；不提供未查證的光子逃逸時間 |

每個實驗的模型卡列出層級、來源與限制；完整限制見 `MODEL_LIMITS.md`。

## 4. 啟動與示範流程

```
cd C:\Users\user\Desktop\AstroMap-SpaceLab-Integrated\web
npm run dev -- --host 127.0.0.1 --port 5186 --bypass-lock
```

瀏覽器開 `http://127.0.0.1:5186/`。入口：

1. 點選太陽 → 右下「太陽風實驗」；或點選地球 →「觀察磁層」。
2. 或直接開 `#/lab/solar-wind`、`#/lab/magnetosphere`、`#/lab/space-weather`、`#/lab/aurora-ionosphere`、`#/lab/solar-lab`、`#/lab/interior`。

建議示範（約 7 分鐘）：太陽風（調溫度 → 切日球層 → 噴發 CME）→ 磁層（重播「平靜→增壓→恢復」，切北向 IMF 比較）→ 日地事件（一鍵播放）→ 太陽磁場（重播到爆發，切 Hα／EUV）→ 太陽內部 → 電離層與電波。逐步說明在 `USER_GUIDE.md`。

## 5. 證據位置

| 類別 | 位置 |
|---|---|
| 前後對照與各實驗截圖（01–21） | `SpaceLab-Resources/handoff/batch-d-evidence/`（01／02 太陽風參數前後、04／05 磁層平靜／增壓） |
| 連續動畫錄影（7 段，各 ≥30 秒） | `SpaceLab-Resources/handoff/batch-d-evidence/video/`（清單與幀數見 `VALIDATION_REPORT.md`） |
| 360° 八方向截圖、跨尺度縮放錄影 | `SpaceLab-Resources/handoff/batch-d-evidence/orbit-zoom/` |
| 非正式幀時間探測（INVALID，僅供參考） | `batch-d-evidence/frametime-probe-igpu-headless-INVALID.json`、`stall-diagnostic-igpu-headless.txt` |
| 回歸、E2E、smoke 記錄 | `SpaceLab-Resources/handoff/integrated-evidence/` |
| CPU 成本（Node，非驗收） | `batch-d-evidence/cpu-cost-node-bench.txt` |
| 檔案雜湊 | `ARTIFACT_MANIFEST.json` 的 `batch_d` |

截圖與錄影都只是功能證據：擷取環境是整合顯示卡或無頭瀏覽器，不是 RTX 4050／1920×1080 可見視窗。

## 6. 測試與效能

- 自動化結果：`VALIDATION_REPORT.md`。
- 本輪新增單元測試：`labClock`、`windSim`、`magnetoSim`、`eventSim`、`sunSim`、`interiorSim`、`ionoSim`、`Transport`。新增 E2E：太陽風（流動／暫停／參數、收合與 2D 降級、CME）、磁層（入口、前緣抵達、拖曳重現、北向 IMF）、太陽入口與鍵盤、日地事件、太陽磁場、內部剖面、極光與電離層。
- 新 E2E 的時限設為 90 秒（軟體渲染下每幀在 CPU 更新上萬顆粒子）；這是新測試的初始設定，既有測試的時限、斷言、重試次數都沒有更動。
- **RTX 4050 效能：NOT_RUN。** 本機 WebGL renderer 是 AMD Radeon 740M，預覽窗格的 rAF 被節流；依指示標記無效，沒有據此做效能最佳化的結論。唯一的效能相關修改是由 Node 量測直接指出的兩項 CPU 尖峰（磁力線整批重建 25.6 ms → 分幀；倒回快轉 → 分幀），見 D-42、D-46。
- 首屏主 chunk：新程式碼幾乎都在延遲載入的 `SpaceLabShell` 與 `labLayers`；主 chunk 只多了入口按鈕與殼層載入方式的修正。增量數字見 `VALIDATION_REPORT.md`（基準 256.9 kB 未重設；餘裕很小，之後再動主 chunk 需先瘦身）。

## 7. 未完成、已知缺陷與科學限制

- 未完成與缺陷：`DEFECT_REGISTER.md`「Batch D」一節（BD-G1…BD-G8、E-01／E-02／E-03）。
- 待確認的效能疑點：在無頭瀏覽器（整合顯示卡、1080p、不擷取畫面）下，內部剖面／磁層／極光頁每約 0.65–1 秒出現一次 200–500 ms 的 rAF 間隔，主執行緒沒有長任務；開啟畫面擷取時消失。無法判定可見視窗是否會發生，**沒有據此修改程式**，需在 RTX 4050 實機確認。
- 主要風險：粒子在 CPU 更新（太陽風最多 2.4 萬顆、磁層約 1.5 萬顆），High ≥60 FPS 是否達標未知；若不達標，下一步是把粒子推進搬到頂點著色器。
- 科學限制摘要：所有新動畫都是教學視覺化——Parker 等溫解、Shue／Farris–Russell 經驗邊界、DBM、純偶極 Boris 積分是實際計算；浮現／黑子／日珥／爆發時間表、鞘層堆積、極光幕、電離層點雲、波段外觀是概念或程序化示意，並在 UI 標示。沒有任何一項是觀測資料、全域 MHD 或研究級預報。磁場強度（太陽）為無因次值，不換算特斯拉。

## 8. 成本

API 成本：**unknown**（執行環境無法觀測用量）。沒有呼叫付費 API、沒有購買服務、沒有啟動子代理。一次誤觸的 `npx` 把 `playwright@1.66.1` 下載到使用者的 npm 快取（D-45），未安裝到專案。

## 9. 檢查點與復原

- 最後安全檢查點：本分支 HEAD（`SpaceLab-Resources/handoff/FINAL_SHA.txt`）；工作樹乾淨。
- 回到 Batch D 之前：以 `03089885` 建立新分支（不要 `reset --hard`）。
- 重跑驗證的指令：`CHECKPOINT.json` 的 `batch_d.recover`。
- 本輪在儲存庫外動過的東西：`SpaceLab-Resources/`（記錄、截圖、腳本、匯出副本）；`天文地圖APP/.claude/launch.json` 曾暫時加入預覽設定，收尾時已還原。
