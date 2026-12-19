# Batch M 最終報告

- 實際開始：2026-12-18 22:38（Asia/Taipei，系統時鐘換算）；截止：2026-12-19 00:30。結束時間見檔尾。
- 工作樹：`C:\Users\user\Desktop\AstroMap-SpaceLab-Integrated`；分支：`feature/spacelab-autonomous-full`；全部只在本機，**沒有 push、沒有 PR**。
- 開始時 HEAD：`9a693b2`。最終程式碼 SHA：`36a54d9`；各項測試實際對應的 SHA 不完全相同，逐項列在 §5（完整 E2E 是 `92c7fb5`、效能是 `177fca1`）。最終 HEAD 見檔尾（其後只有文件提交）。
- 證據根目錄：`C:\Users\user\Desktop\SpaceLab-Resources\handoff\batch-m-evidence\`（沒有覆蓋 `batch-e-evidence`）。

## 1. 四個狀態

| 項目 | 判定 | 依據 |
|---|---|---|
| IMPLEMENTATION_STATUS | **PARTIAL** | M0–M2 完成、M3 部分；M4–M9 未做（§4） |
| VALIDATION_STATUS | **PARTIAL** | 自動化回歸見 §5；效能只量了子集、A4 無效；無獨立人工驗收；QA Toolkit BLOCKED；遠端 CI NOT_RUN |
| VISUAL_QUALITY_STATUS | **BELOW_TARGET**（自評） | 核心加權 3.69／5、核心最低 3.0（太陽）；門檻為各 ≥4、加權 ≥4。沒有獨立評分 |
| RELEASE_STATUS | **RELEASE_BLOCKED** | 原發行條件未滿足（視覺未達標、人工驗收未做、QA 收據 BLOCKED、效能未全套量測） |

## 2. M0：實際使用的 GPU

| 項目 | 值（取自 SpaceLab 實際使用的 WebGL context） |
|---|---|
| 瀏覽器 | 已安裝的 Google Chrome 159.0.8154.59（Playwright `channel: 'chrome'`、`headless: false`、暫存使用者資料目錄、可見視窗） |
| Renderer | `ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU (0x000028E1) Direct3D11 vs_5_0 ps_5_0, D3D11)` |
| WebGL | 2.0；drawingBuffer 1920×1080；DPR 1；`visibilityState: visible`、`hasFocus: true` |
| 畫質 | High；世界層 `low: false`、`minimal: false`、升級材質 49、貼圖載入 13、失敗 0 |
| rAF | 擷取時約 66 Hz（dev server）；production 效能量測時約 165 Hz |

第一次啟動就是 RTX 4050，沒有加 `--force_high_performance_gpu`，沒有變更任何系統設定。紀錄：各證據目錄的 `capture-manifest.json`（`env` 欄）。App 內建預覽仍是 AMD 740M（約 1 Hz），本輪只用它啟動伺服器，不作為視覺或效能證據。

## 3. 月球、土星、太陽

同視角對照：`compare-before-after\*.jpg`（51 組左右並排）。修前 `20261218-2250-9a693b2-before\`、修後 `20261218-2330-ff01014-after\`；相機姿態 `...-before\poses.json`；模擬時間固定 JD 2461393.0 TDB。逐項的「現象、實驗、根因、修正、狀態」在 `DEFECT_REGISTER.md` 的 Batch M 兩節。

### 月球（M-01）
- **修了什麼**：受光面成列的黑點與黑色短線。兩個原因：程序化坑洞三層共用同一個淡入門檻（次像素坑洞進入高度場）；貼圖高度的梯度用螢幕空間微分計算（貼圖放大時在貼素邊界不連續）。改為逐層依像素足跡淡入、貼圖座標固定間距差分、法線傾角上限約 40°。
- **證據等級**：兩步修正是先後疊加（`wip1` 只改第一項：左半與中央消失、右側仍在；`wip2` 再改第二項：右側消失），不是各自獨立的對照實驗。沒有量化暗點數。
- **仍看得到**：近景右側臨邊附近有少量水滴形暗斑（M-10），外形像坑內陰影，沒有再隔離。真實撞擊坑、月海、明暗交界都保留。
- **連帶影響**：水星、火星共用同一個岩質材質，已重拍（`20261218-2305-wip2-moon\`），沒有看到黑點或新問題；金星地表沒有重拍。
- **沒有驗**：慢速環繞時的穩定性（沒有月球錄影）。

### 土星（M-02、M-03）
- **修了什麼**：受光面兩列虛線——環影的貼圖取樣放在條件分支內，環內外緣的等值線上微分未定義。取樣移出分支後兩列同時消失。環面的徑向細紋與顆粒改為依像素足跡淡入。
- **仍看得到**：掠射角（`saturn-tilt25-near`）前景環面仍有沿環方向的彩色細線，判斷是環貼圖本身的細環，沒有另做隔離。M-03 列為 PARTIAL。
- **檢視過的視角**：側視、25° 傾角、俯視（80°）、仰視、近環面（0.2°）、八方向，靜態畫面沒有規律斷線；環縫、行星投在環上的影子、環投在行星上的影子、前後遮擋都在。
- **沒有驗**：往返縮放與穿越環面的連續鏡頭（沒有土星錄影），閃爍未判定。

### 太陽（M-04、M-05、M-06、V-01）
主場景與實驗室共用同一個 `SunVisual`（光球 `sunShaders.ts`、大氣 `sunAtmosphereShaders.ts`）與同一個視覺時鐘，所以修正在「首頁飛往太陽」與實驗室都可見。
- **光球**：中距離不再是單一色塊。米粒未解析時改畫放大倍頻的胞狀圖樣，對比隨倍率遞減：遠景是細緻的橘皮質感，拉近逐步變成米粒。**這是 concept 示意**——白光下中米粒／超米粒的真實對比遠低於畫面。
- **中央黑色橫痕**：隔離結果是日珥投在日面上的暗條，不是黑子、不是幾何或取樣錯誤。白光視圖把這項吸收降為 10%。黑子的本影、半影、群聚維持原樣（原本就有）。
- **日冕**：近距離的蟲狀煙紋（V-01）有做隔離實驗（`20261218-2322-exp-sun-nostrands\`：關掉步進細絲後煙紋仍在），根因是內冕細絲的取樣方向在近距離隨透視變化；改以位置角取樣後是放射狀條紋。
- **色球**：整圈洋紅描邊降低。
- **日冕環（V-02）**：加了側向擺動、弧頂變暗、股數減少。**臨邊上仍像一圈套索，側看仍近似直束**——這是目前太陽最突出的殘留問題，維持 PARTIAL。
- **V-03、V-04、V-05**：沒有針對性檢查，維持 OPEN。
- **觀測模式**：實驗室的 Hα／EUV 示意是實驗室自己的疊加層，修後在 production build 上重拍正常（`20261218-2358-lab-bands-prod\`）。但光球／大氣 shader 沒有觀測模式開關，暗條吸收固定是白光值（M-09）。
- **畫質限制**：光球尺度階梯與日冕環擺動只在 High／Ultra 啟用。內顯與軟體渲染預設是 Medium，**看到的光球仍是舊的平滑外觀**（暗條、色球邊、放射狀內冕、星點的修正在 Medium 也生效，但 Medium 沒有實機截圖）。
- **最終版本確認**：`36a54d9` 的 High 畫面與 `ff01014` 的修後截圖逐像素比對，差異超過 24/255 的像素 0.000%（`20261219-0005-36a54d9-final-sun\`）。
- **回看後的再改進**：第一版胞格在中距離太像鱗片、近景對比過強（`wip3`）；第二版降低放大階的對比並加入大尺度不均勻（`wip4`）。之後針對 V-01 再改一次（`wip5`）。
- **影片**：`20261218-2342-sun-video\*.webm`，連續縮放＋環繞＋時間演化約 34 秒（檔案前段含載入與兩張靜態擷取）。
- **實驗室回歸**：黑子、太陽系、太空天氣、太陽風四頁在修後各拍一張，主控台無錯誤（`20261218-2340-lab-regression\`）。內部剖面頁沒有重拍。

## 4. 其他項目

| 項目 | 狀態 | 說明 |
|---|---|---|
| M3 星空 | 部分 | 方形等亮星點改為圓形柔邊＋亮度／色溫差異（仍是示意隨機星）。轉動相機的閃爍、大亮體旁的背景曝光沒有另驗 |
| M3 三次 HTTP 502 | 已追查 | `/api/ai/status`×2、`/api/health`×1：擷取時沒有啟動後端，Vite proxy 回 502；`texturesFailed: 0`。不是貼圖失敗。另有 1 次 404 未追查 |
| M4–M6 行星精修 | 未做 | 只重拍水星、火星確認沒有回歸；水星貼圖有一塊矩形拼接痕（M-11） |
| M7 天體環境 | 未做 | |
| M8–M9 連續旅程 | 未做 | 接通的兩端與斷點見 `REMAINING_WORK.md` 順位 4 |
| 六自由度 | 未做（既有五自由度） | 既有「自由飛行」沒有滾轉；本輪沒有實測，也沒有改 |
| Batch H、J、K | 未做 | 維持列管 |

## 5. 實跑成績

| 項目 | 受測 SHA | 結果 | 記錄 |
|---|---|---|---|
| Typecheck（`tsc --noEmit`） | `36a54d9` | **PASS** | 隨 `npm run build` 執行 |
| Vitest | `36a54d9` | **703／703**（65 檔；含本輪新增 5 項） | 終端輸出，未另存檔 |
| Production build | `36a54d9` | **PASS**；首屏主 chunk gzip 274.44 kB（上限 276.9） | 終端輸出，未另存檔 |
| pytest | 後端自 `9a693b2` 起未改；於 `ff01014` 的工作樹執行 | **386 passed**、1 warning | `SpaceLab-Resources/handoff/batch-m-evidence/20261218-2345-regression/pytest.log` |
| Smoke（真實前後端） | `36a54d9`（匯出目錄） | **9／9** | `SpaceLab-Resources/handoff/batch-m-evidence/20261218-2345-regression/smoke-36a54d9.log` |
| E2E 完整（SwiftShader，單輪） | `92c7fb5`（匯出目錄） | **102 通過／4 失敗**（20.0 分鐘）；跳過 0 | `SpaceLab-Resources/handoff/batch-m-evidence/20261218-2345-regression/e2e-full-92c7fb5.log` |
| E2E 失敗 4 項單獨重跑 | `92c7fb5` | 2 通過（interior、sources 的 axe 測試：完整輪為 30 秒逾時）；2 失敗（日地事件、太陽磁場） | `SpaceLab-Resources/handoff/batch-m-evidence/20261218-2345-regression/e2e-isolated-92c7fb5-4failed.log` |
| 對照：同兩項在修前版本 | `9a693b2`（匯出目錄） | 日地事件 **失敗**；太陽磁場通過（1.5 分鐘，上限 90 秒） | `SpaceLab-Resources/handoff/batch-m-evidence/20261218-2345-regression/e2e-isolated-9a693b2-baseline-2tests.log` |
| 太陽磁場單獨重跑（修正後） | `36a54d9` | **通過**（1 次） | `SpaceLab-Resources/handoff/batch-m-evidence/20261218-2345-regression/e2e-isolated-36a54d9-sunfield.log` |
| E2E 完整 | `36a54d9` | **NOT_RUN**（與 `92c7fb5` 的差異：`sunAtmosphereShaders.ts` 2 行） | — |

E2E 的判讀：
- **日地事件**（CME 依 DBM 抵達…）：在 `92c7fb5` 失敗 2／2，在修前版本 `9a693b2` 於同一時段也失敗 1／1；前輪同一版本是通過的。判斷是本機當下的執行速度（各測試比前輪慢約 30–50%，原因未查明），不是本輪修改造成，但**本輪沒有任何一次通過紀錄**。
- **太陽磁場**（較差自轉纏繞…）：在 `92c7fb5` 兩次都撞到 90 秒上限；修前版本 1.5 分鐘通過（貼著上限）。不能排除本輪把日冕環裁切板加厚增加了軟體渲染成本，因此在 `36a54d9` 把擺動與加厚限制在 High 以上（Medium 回到原成本），重跑 1 次通過。只有 1 次，不足以證明穩定。
- 兩個 axe 測試是已列管的 E-04（貼近 30 秒時限），單獨重跑通過。
- 完整 E2E 只跑了一輪，且不是全數通過；**不能宣稱 E2E 通過**。
- 第一次嘗試直接在工作樹執行，因同專案在 :5183 有另一個不是本輪啟動的 Vite 程序而啟動失敗（`e2e-full-92c7fb5-attempt1-vite-lock.log`），改在匯出目錄執行。
- SwiftShader 預設走 Medium 畫質且世界層走最小路徑：E2E **沒有**執行本輪的光球尺度階梯、月球與土星 shader；這些只在 RTX 4050 的擷取中驗證。

前輪數字（Vitest 698、pytest 386、Smoke 9/9、E2E 106/106）是參考，沒有沿用。

### 效能（RTX 4050、production build `177fca1`、1920×1080、High／Ultra；`20261218-2350-perf-177fca1\`）

量測方式：頁面內 `requestAnimationFrame` 時間戳差，每項預熱後 3×30 秒。螢幕更新率約 165 Hz（由 vsync 下的幀間隔推得）。

| 場景（近景） | 模式 | FPS（三次） | P95 ms（最差） | P99 ms（最差） | >50 ms 停頓 |
|---|---|---|---|---|---|
| 太陽 High | vsync | 137.5／159.1／159.0 | 12.2 | 12.7 | 0 |
| 土星 High | vsync | 165／165／165 | 6.2 | 6.3 | 0 |
| 月球 High | vsync | 165／165／160.3 | 6.2 | 12.2 | 0 |
| 太陽 Ultra | vsync | 89.7／93.0／93.0 | 18.3 | 24.4 | 0 |
| 太陽 High | uncapped | 114.1／113.2／94.4 | 5.7 | **112.4** | **21／28／29 次，最長 3.8 秒** |
| 土星 High | uncapped | 243.5／266.8／347.7 | 5.8 | 6.9 | 0 |
| 月球 High | uncapped | 403.8／435.7／433.2 | 3.5 | 4.0 | 0 |

- 這三個場景在 vsync 口徑下符合 High（≥60 FPS、P95 ≤14、P99 ≤16.7）；太陽近景符合 Ultra（≥30 FPS、P95 ≤28）。**只是子集**：其他場景、Ultra 的其他場景都 NOT_RUN，不能推論全套 A2–A3 通過。
- **太陽 uncapped 有長停頓**，P99 不符。P1B 報告曾把類似現象歸因於 CPU 領先 GPU 的命令佇列背壓，本輪沒有重新查證；第 1 輪期間我同時在做圖片合成，可能受干擾，但第 2、3 輪沒有其他工作仍然出現。
**A4 第二次（36a54d9、production build :4183、太陽近景、High、vsync、RTX 4050、1920×1080）— 有效，10 分鐘全程未被節流。**

| 分鐘 | 幀數 | 平均 ms | P95 | P99 | 最長 ms | >50 ms 次數 |
|---|---|---|---|---|---|---|
| 1 | 9027 | 6.645 | 12.1 | 12.3 | 42.3 | 0 |
| 2 | 8639 | 6.946 | 12.2 | 12.4 | 48.4 | 0 |
| 3 | 8907 | 6.737 | 12.1 | 12.3 | 90.9 | 1 |
| 4 | 9410 | 6.377 | 6.9 | 12.2 | 30.2 | 0 |
| 5 | 9497 | 6.318 | 6.3 | 12.2 | 29.7 | 0 |
| 6 | 9582 | 6.262 | 6.2 | 12.2 | 18.2 | 0 |
| 7 | 9768 | 6.143 | 6.2 | 12 | 24.3 | 0 |
| 8 | 9901 | 6.060 | 6.2 | 6.3 | 6.9 | 0 |
| 9 | 9641 | 6.224 | 6.2 | 6.5 | 1206 | 1 |
| 10 | 9845 | 6.095 | 6.2 | 6.4 | 24.2 | 0 |

- 平均幀時間漂移（第 10 分鐘相對第 1 分鐘）：**-8.28%**（門檻絕對值 ≤10%）→ 符合。幀時間是變短不是變長。
- 兩次長停頓：第 3 分鐘 90.9 ms、第 9 分鐘 **1206 ms**（各 1 次）。原因未查（M-15 同類，可能是分頁排程或著色器編譯）；漂移達標不代表沒有卡頓。
- 資源：geometries 20→23、textures 33→42、programs 28→31、JS heap 32→26 MB；context 未遺失。貼圖數在 10 分鐘內增加 9，本輪未確認是否會收斂（只有起訖兩個取樣點），列為待查。
- GPU（nvidia-smi 使用率%、記憶體 MiB、溫度 °C）：起 `22, 652, 40`、訖 `80, 436, 62`。
- 原始檔：`batch-m-evidence/20261219-0006-stability-36a54d9/stability-sun-high-10min-run2.json`、`stability-run2.log`。
- 只量了太陽近景一個場景；其他場景的 10 分鐘穩定性未量。
- **A4 第一次（`177fca1`）：INVALID**。第 1–7 分鐘平均幀時間 6.44→6.08 ms（−5.5%）、P99 ≤12.2 ms；第 8 分鐘起 rAF 掉到約 1 Hz 直到結束（疑似螢幕關閉或視窗被遮蔽；依規定沒有變更電源設定）。資源數量開始→結束：geometries 20→23、textures 34→39、programs 28→31，無法區分延遲載入與成長。需要在螢幕保持開啟時重跑。
- GPU 使用率／VRAM／溫度（nvidia-smi，每輪前後）記在各 JSON；VRAM 量測期間約 400–530 MiB。沒有 GPU 計時查詢的數據。
- 首屏主 chunk（A10）：新增 shader 後一度 277.45 kB 超標；建置時移除首屏太陽 shader 的 GLSL 註解後 274.44 kB（上限 276.9，**門檻未改**）。

### 視覺（A5）
- 已補：三個主場景各八方向（每 45°）、遠中近、側／背／兩極、同視角修前修後對照、太陽一段影片。
- 缺件：月球與土星的影片、與同波段參考影像並排、其餘核心天體的八方向、獨立人工評分。
- 自評（不是驗收）：太陽 2.0→3.0；核心加權 3.53→3.69；整體加權 3.36→3.47。月球、土星分數未調。`VISUAL_QUALITY_MATRIX.json`。
- QA Toolkit：沒有有效收據，維持 BLOCKED。

## 6. 本輪提交（全部本機）

- `9be91fd` fix(world): 月球黑點與土星虛線／環面干涉紋（Batch M1）
- `ff01014` feat(sun): 光球尺度階梯、白光暗條、非平面日冕環、位置角內冕（Batch M2）
- `87724d7` build(web): 建置時移除首屏太陽 shader 的 GLSL 註解（A10：主 chunk gzip 277.45 → 274.29 kB，上限 276.9 未變）
- `177fca1` fix(render): 示意星空改為圓形柔邊星點並加入亮度／色溫差異（Batch M3，原為等亮方形點）
- `a95117e` chore(dev): 新增 web-preview 啟動設定（production build 預覽 :4183，供效能量測與人工驗收）
- `92c7fb5` test(world): Batch M shader 結構回歸防護（月球坡度、土星環影取樣、環細紋 LOD、光球尺度階梯、白光暗條、內冕位置角）
- `e1f5704` docs(spacelab): Batch M 檢查點——缺陷、未完成工作、接手提示、視覺與效能矩陣（E2E 進行中）
- `36a54d9` perf(sun): 日冕環側向擺動與加厚裁切板只在 High 以上啟用（Medium／軟體渲染維持原步進成本）
- （本報告與狀態文件的提交在此之後）

修改的程式檔：`web/src/world/visuals/shaders.ts`、`web/src/render/visuals/sunShaders.ts`、`web/src/render/visuals/sunAtmosphereShaders.ts`、`web/src/render/visualTextures.ts`、`web/vite.config.ts`、`.claude/launch.json`；新增 `web/src/world/visuals/shadersBatchM.test.ts`。工作樹外新增的工具：`SpaceLab-Resources/scripts/batch-m-{capture,lab,perf,stability}.mjs`。

決策紀錄（可逆的技術選擇）：
- 首屏超標以「建置時移除 GLSL 註解」處理，不拆 chunk、不改門檻。只作用於 `sunShaders.ts`。
- 太陽新圖樣只在 `cellLayers ≥ 2`（High／Ultra）啟用；Low／Medium 維持原行為，SwiftShader 回歸路徑不受影響。
- E2E 在 `git archive` 匯出的凍結目錄執行（`SpaceLab-Resources/qa-run/batch-m-export-92c7fb5`，`node_modules` 以目錄連接指回工作樹），因為同專案在 :5183 有一個不是本輪啟動的 Vite 程序，沒有去停它。

## 7. 啟動方式與 5 分鐘人工驗收

在 PowerShell：

```powershell
cd C:\Users\user\Desktop\AstroMap-SpaceLab-Integrated\web; npm run dev -- --port 5193 --bypass-lock
```

用 **Google Chrome**（已設為高效能顯示卡）開 `http://localhost:5193/`。要看 production build：`npm run build` 後 `npm run preview -- --port 4183`，開 `http://localhost:4183/`。

1. （30 秒）左側天體清單點「太陽」飛過去（想隱藏面板可按左下「探索世界」切到沉浸模式）。遠景應是帶細緻質感的橘黃色圓盤、有黑子群、邊緣有放射狀日冕；**不應該**有日面中央的黑色橫痕、整圈洋紅描邊、方形星點。
2. （60 秒）滾輪慢慢拉近太陽：質感應連續過渡成米粒與暗徑，沒有突然跳變。停在日面占滿畫面時看邊緣：日冕應是放射狀條紋，不是蟲狀煙紋。左右邊緣的日冕環仍像套索／直束（已知未修，V-02）。
3. （60 秒）點「月球」，拉近到占滿畫面，左鍵拖曳繞半圈：受光面不應有成列黑點。右側臨邊可能有少量水滴形暗斑（已知，M-10）。
4. （60 秒）點「土星」，拉近：行星受光面的環影應是連續的帶狀，沒有虛線。拖曳到接近環面的掠射角：環面細線仍可見（已知，M-03）。再拖到俯視，確認環縫與行星投在環上的影子。
5. （60 秒）開 `http://localhost:5193/#/lab/solar-lab`，右側面板切「白光／Hα 示意／EUV 示意」，確認三種都能顯示；再開 `http://localhost:5193/#/lab/sunspots` 看臨邊。

修前的相同視角：開 `SpaceLab-Resources\handoff\batch-m-evidence\compare-before-after\`，左半是修前、右半是修後（`sun-mid`、`sun-near`、`moon-near`、`saturn-near`、`saturn-tilt25-near` 最明顯）。要自己重現同一個相機姿態：`batch-m-capture.mjs ... --replay --poses=...\20261218-2250-9a693b2-before\poses.json`（完整指令在 `RESUME_PROMPT.md`）；修前畫面需要 `git worktree` 檢出 `9a693b2` 另起伺服器。

## 8. 下一個優先動作

觀測模式共用開關（M-09）→ 日冕環重做（V-02）→ 螢幕保持開啟時重跑 A4 與太陽 uncapped → 月球／土星錄影 → 獨立人工視覺評分。

---

- 實際開始：2026-12-18 22:38:07（Asia/Taipei）；本報告定稿：2026-12-19 00:19（Asia/Taipei）。截止 00:30 未順延。
- 受測程式碼 SHA：`36a54d9`（Typecheck、Vitest、Build、Smoke、A4 第二次、最終太陽截圖）；E2E 完整一輪在 `92c7fb5`、效能 3×30 秒在 `177fca1`、pytest 在 `ff01014` 樹（各自如上表所列，未在 36a54d9 重跑的項目不得視為在 36a54d9 通過）。
- 最終 HEAD：本檔所在的文件提交（`36a54d9` 之後僅新增／修改 `docs/spacelab/autonomous/` 下的文件，沒有程式碼差異；可用 `git diff --stat 36a54d9 HEAD` 核對）。
- 本報告為開發者自評，不是獨立人工驗收；QA Toolkit 無有效收據 → BLOCKED；發行狀態維持 RELEASE_BLOCKED。
