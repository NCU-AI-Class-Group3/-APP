<!-- batch-e-l -->
# 驗證報告——Batch E–L（2026-12-18T22:02:58+08:00）

受測應用程式碼：`99194d72eec0eabc87c15621905d1ced202ebcd0`；產生本檔時 HEAD：`5565fbfca02281ec48addcbb6ed0587b2c61ee9d`（其後僅文件提交）。記錄位置：`SpaceLab-Resources/handoff/batch-e-evidence/final-99194d7/`。E2E、smoke 在 `git archive` 匯出的凍結目錄執行（SwiftShader；功能驗證，不是視覺或效能驗收）。

| 項目 | 指令 | 結果 | 說明 |
|---|---|---|---|
| TypeScript | `npx tsc --noEmit` | **PASS** | exit 0 |
| Vitest | `npx vitest run` | **PASS** | 698/698，64 檔（基準 656） |
| Build | `npm run build` | **PASS** | 首屏 gzip 276.81 kB（上限 276.9；基準 256.9 未重設） |
| pytest | `python -m pytest -q` | **PASS** | 386（基準 366） |
| 完整 E2E 第 1 輪 | `playwright test --workers=1` | **PASS** | 106 通過／0 失敗，17.7m |
| 完整 E2E 第 2 輪 | 同上 | **PASS** | 106 通過／0 失敗，15.6m |
| Smoke（真實前後端） | `tests/smoke` | **PASS（第 2 次）** | 第 1 次 8/9：S7 以 pluto 作為未知天體，而冥王星已加入目錄；更新例子（斷言不變，D-61）後 9/9 |
| QA Toolkit v1.0.1-compat verify | `qa.py verify` | **BLOCKED** | BLOCKED 21、NOT_RUN 1；沒有合法收據；policy 非負責人核定 |
| RTX 4050 效能 | — | **NOT_RUN／環境 INVALID** | 見 `PERFORMANCE_MATRIX.json` |
| 人工視覺驗收 | — | **NOT_DONE** | 自評見 `VISUAL_QUALITY_MATRIX.json`（未達標） |
| 遠端 CI | — | **NOT_RUN** | 沒有 push |

第 1 輪失敗項目：
  - （無）

第 2 輪失敗項目：
  - （無）

開發過程中的執行（非最終）：
- `89ab849` 完整 E2E：93 通過／4 失敗（`phase1.spec.mjs:222` E-02、`spacelab.spec.mjs:22` E-04、`spacelab.spec.mjs:55` 太陽黑子頁逾時、`spacelab.spec.mjs:313` 日地事件未同步），23.1 分。執行期間同時有其他工作，且世界層在軟體渲染下拖慢啟動（W-09）。記錄：`e2e-full-89ab849-run1.log`。
- 同版本單獨重跑 `:55`、`:313` 各 2 次：各 1 次失敗、1 次通過（`e2e-isolated-89ab849-t24-t43.log`）。
- phase1 無負載：`89ab849` 19/19、合計 171.8 秒；修正後 `07e229d` 19/19、131.0 秒（Batch D 基準 143.7／146.7 秒）。
- 新增的 `assessment.spec.mjs` 初版有一項耗時 26.8 秒（貼近 30 秒時限），拆成兩項後為 6.5 秒與 16.5 秒；沒有放寬時限。

視覺證據（開發者自行擷取）：無頭 Chromium、`ANGLE (AMD, AMD Radeon 740M Graphics … Direct3D11)`、1920×1080；目錄與內容見 `BATCH_E_TO_L_FINAL_REPORT.md` 第 3 節。360° 只做地球與土星；30 秒動畫只有木星的 7 張影格；沒有錄影；沒有與參考影像並排比對。
<!-- /batch-e-l -->

# 驗證報告（Batch D 最終）

- 產生時間：2026-12-18T17:52:31+08:00（Asia/Taipei）
- 分支：`feature/spacelab-autonomous-full`
- 受測程式碼版本：`acc0454bede354d83961dfbb4917ff05a009abca`
- HEAD（產生本檔時）：`2a929d93d82934647b208f049c8975ad06279899`；受測版本之後 web／server／shared／tests 的變更檔數：0（僅文件提交）
- 本檔由 `SpaceLab-Resources/scripts/write_state_batch_d.py` 依記錄檔產生；記錄檔在儲存庫外的 `SpaceLab-Resources/handoff/integrated-evidence/`。
- PASS 僅指所列自動化檢查通過，不含獨立人工驗收；E2E 使用軟體渲染，不是 GPU 效能或畫質證據。

| 項目 | 方法 | 結果 | 細節 |
|---|---|---|---|
| TypeScript typecheck | `npm run typecheck` | **PASS** | exit 0 |
| Vitest（全部） | `npx vitest run` | **PASS** | 61/61 檔、656/656 測試通過（基準 593） |
| 生產建置 | `npm run build` | **PASS** | 主 chunk gzip 276.63 kB |
| A10 首屏主 chunk 增量 | 對照原核准基準 256.9 kB（未重設） | **PASS** | +19.73 kB（門檻 ≤ 20） |
| 發行檢查（CI 同款） | DATA_SOURCES／授權聲明存在於 dist | **PASS** | exit 0 |
| dist 不含答案／評估集 | grep dist | **PASS** | 命中 0 檔 |
| `git diff --check` | 空白錯誤 | **PASS** | exit 0 |
| 後端 pytest | `server/.venv` `python -m pytest -q` | **PASS** | 366 通過、0 失敗（基準 366） |
| Playwright E2E（chromium、SwiftShader、單工） | `playwright.spacelab.config.mjs --workers=1`，凍結匯出 | **FAIL** | 第 1 輪 92 通過、5 失敗；第 2 輪（同一版本，穩定性對照）93 通過、4 失敗（基準 85/88；本輪新增測試後總數為 97）。兩輪都列出，未以較好的一輪取代 |
| 真實前後端煙霧測試 | `tests/smoke`（FastAPI＋Vite） | **PASS** | 9 通過、0 失敗（基準 9/9） |
| QA Toolkit v1.0.1-compat `verify` | `qa.py verify` | **BLOCKED** | overall=BLOCKED；於 HEAD d9653f3（受測程式碼 acc0454 之後僅文件提交）執行；22 項未通過（NOT_RUN 1、BLOCKED 21）；首要原因：缺少 evidence/manifest.json（沒有合法收據）。輸出：qa-run/Run-batchD-final/verify.o；沒有合法的效能／人工收據，未自行填造 |
| A2 High 1080p（≥60 FPS、P95 ≤14 ms、P99 ≤16.7 ms，3 輪×30 s） | RTX 4050、可見視窗、生產建置 | **NOT_RUN** | 本機 WebGL 為 AMD Radeon 740M 整合顯示卡、預覽窗格被節流；環境無效，未量測、未據此最佳化 |
| A3 Ultra 1080p（≥30 FPS、P95 ≤28 ms） | 同上 | **NOT_RUN** | 同上 |
| A4 10 分鐘穩定性 | 同上 | **NOT_RUN** | 同上 |
| A5 畫質人工評分 | 獨立人工 | **FAIL（繼承）／本輪未評** | 開發者不得自行批准；新畫面沒有任何人工評分 |
| ≥30 秒連續動畫錄影 | 無頭 Chromium 錄影（功能證據） | **PASS（僅功能）** | 7 段；renderer＝ANGLE (AMD, AMD Radeon 740M Graphics (0x00001901) Direct3D11 vs_5_0 ps；非效能／畫質驗收 |
| 360° 八方向截圖、跨尺度縮放錄影 | 無頭 Chromium（功能證據） | **PASS（僅功能）** | 16 張（太陽風、磁層各 8 方向，面板收合）；縮放 4→700 R☉、39 秒；非 A5 畫質驗收 |
| 非正式幀時間探測（1080p、生產建置） | 無頭 Chromium、AMD 740M | **INVALID** | 不是 RTX 4050／可見視窗；開啟畫面擷取時約 59–60 rAF FPS；不擷取時三個頁面有週期性 200–500 ms 間隔（原因未定位，主執行緒無長任務）。見 batch-d-evidence/README.md |
| Playwright firefox／edge | — | **NOT_RUN** | 只跑 chromium |
| 遠端 CI（A8） | — | **NOT_RUN** | 未 push（依安全限制） |
| 行動裝置實機 | — | **NOT_RUN** | 只做過 375×812 視口模擬的目視檢查 |
| 獨立人工驗收 | — | **NOT_RUN** | 無任何人工批准 |

## E2E 失敗項目

**第 1 輪**：92 通過／5 失敗
- `phase1.spec.mjs:222:3 › 正式場景整合（SceneController） › 真實／展示尺度切換後場景持續繪製` — E-02（既有、時序敏感）
- `spacelab.spec.mjs:22:3 › SpaceLab 殼層 › 13 個頁面皆可由 hash 直接進入，沒有錯誤邊界與 console error` — E-04（13 頁巡覽因 Batch D 變慢，貼近 30 秒時限）
- `spacelab.spec.mjs:301:5 › SpaceLab 無障礙（axe，僅限 SpaceLab 殼層） › interior 無 serious／critical 違規` — E-04（axe 在軟體渲染下貼近 30 秒時限，逾時）
- `spacelab.spec.mjs:301:5 › SpaceLab 無障礙（axe，僅限 SpaceLab 殼層） › sources 無 serious／critical 違規` — E-04（axe 在軟體渲染下貼近 30 秒時限，逾時）
- `spacelab.spec.mjs:301:5 › SpaceLab 無障礙（axe，僅限 SpaceLab 殼層） › settings 無 serious／critical 違規` — E-04（axe 在軟體渲染下貼近 30 秒時限，逾時）
**第 2 輪**：93 通過／4 失敗
- `phase1.spec.mjs:222:3 › 正式場景整合（SceneController） › 真實／展示尺度切換後場景持續繪製` — E-02（既有、時序敏感）
- `spacelab.spec.mjs:301:5 › SpaceLab 無障礙（axe，僅限 SpaceLab 殼層） › interior 無 serious／critical 違規` — E-04（axe 在軟體渲染下貼近 30 秒時限，逾時）
- `spacelab.spec.mjs:301:5 › SpaceLab 無障礙（axe，僅限 SpaceLab 殼層） › sources 無 serious／critical 違規` — E-04（axe 在軟體渲染下貼近 30 秒時限，逾時）
- `spacelab.spec.mjs:301:5 › SpaceLab 無障礙（axe，僅限 SpaceLab 殼層） › settings 無 serious／critical 違規` — E-04（axe 在軟體渲染下貼近 30 秒時限，逾時）

E-01／E-02／E-03／E-04 的說明與原始失敗證據見 `DEFECT_REGISTER.md`；E-04 的四項是 30 秒測試時限逾時（非斷言錯誤），其中 13 頁巡覽變慢是 Batch D 造成的。本輪沒有為了通過而重試、放寬時限或刪改既有測試。

## 先前版本的執行紀錄（同一輪，供追溯）

- `763f62d` 完整 E2E：93 通過／3 失敗（E-01、E-02、日地事件測試：倒回後 30 秒內未追上）；smoke 9/9。記錄：`e2e-full-763f62d.log`、`smoke-763f62d.log`。
- `cf45b0a` SpaceLab 整檔：26 通過／1 失敗（同一個日地事件測試，`data-synced` 30 秒內為 false）。記錄：`e2e-spacelab-cf45b0a-run2.log`。之後以 D-46 修正。
- `a7b277f` 完整 E2E：95 通過／2 失敗（E-01、新寫的太陽風 CME 測試：暫停後取基準值的時序競態）；smoke 9/9。記錄：`e2e-full-a7b277f.log`。之後以 D-47 修正測試（斷言未放寬），單獨重複 3 次通過（`e2e-windcme-96e5310-x3.log`）。
- `96e5310` 完整 E2E：95 通過／2 失敗（E-01、E-02，皆既有）；smoke 9/9。錄影、360° 截圖與 QA verify 於此版本（或其後的純文件提交）進行。
- `3976405`（E-01 修正）完整 E2E：96 通過／1 失敗（新寫的太陽磁場測試：一個預設 5 秒的畫面輪詢逾時；E-01、E-02 通過）；smoke 9/9。之後以 D-49 修正測試。
- `f5ac316` 完整 E2E：開發者為修正檔尾空行而中止（非失敗），記錄檔名標示 ABORTED。
- `440bb05` SpaceLab 整檔：26 通過／1 失敗（axe aurora-ionosphere，已於 `763f62d` 修正）。

## 主要 chunk（gzip kB）

| chunk | 大小 | gzip |
|---|---|---|
| index | 974.97 | 276.63 |
| SpaceLabShell | 258.06 | 97.13 |
| content | 87.9 | 19.67 |
| sunAtmosphere | 23.15 | 9.85 |
| assessmentStems | 17.47 | 3.4 |
| labLayers | 15.04 | 4.61 |
| sunFieldLines | 1.91 | 0.89 |
| sunwardOverlay | 1.52 | 0.72 |

## 錄影（功能證據）

| 檔案 | 秒數 | rAF 幀數 | 平均 rAF FPS（含錄影負擔，非驗收數據） | 頁面錯誤 |
|---|---|---|---|---|
| `01-solar-wind-near.webm` | 32 | 1909 | 59.7 | 0 |
| `02-solar-wind-helio-cme.webm` | 36 | 2140 | 59.4 | 0 |
| `03-magnetosphere-quiet-compress-recover.webm` | 60 | 3557 | 59.3 | 0 |
| `04-sun-earth-event.webm` | 72 | 4288 | 59.5 | 0 |
| `05-sun-magnetic-winding-eruption.webm` | 50 | 2999 | 60 | 0 |
| `06-sun-interior-cutaway.webm` | 32 | 1919 | 59.9 | 0 |
| `07-aurora-then-ionosphere.webm` | 40 | 2401 | 60 | 0 |

錄影、360° 截圖與幀時間探測是在 `96e5310` 的程式碼上進行的；之後到受測版本的應用程式差異只有 E-01 的 3 行 CSS（其餘為測試檔與文件）。

renderer：`ANGLE (AMD, AMD Radeon 740M Graphics (0x00001901) Direct3D11 vs_5_0 ps_5_0, D3D11)`；視口 1280×720；位置：`SpaceLab-Resources/handoff/batch-d-evidence/video/`。

## 瀏覽器目視檢查（診斷用）

環境：Claude 預覽窗格、ANGLE AMD Radeon 740M、rAF 被節流（除錯時在頁面內以計時器代替，未改原始碼）。六個實驗皆可渲染；截圖 01–21 在 `SpaceLab-Resources/handoff/batch-d-evidence/`。這些不是正式視覺驗收。

<!-- MISSION1-HISTORY -->
# 前一輪（整合任務）驗證報告——歷史紀錄，數值未更新

- 產生時間：2026-12-18T06:55:20+08:00（Asia/Taipei）
- 分支：`feature/spacelab-autonomous-full`
- 程式碼版本（web／server／shared 最後一次變更）：`91296582aef30d392795ff815d4f7812fdaf0107`
- 自動回歸執行於：`3ab79528fc7072cda60bf015787d13bb472ba9ac`（2026-12-18T06:37:16+08:00 → 2026-12-18T06:38:18+08:00）
- 本檔由 `SpaceLab-Resources/scripts/write_state.py` 依記錄檔產生；記錄檔在儲存庫外的 `SpaceLab-Resources/handoff/integrated-evidence/`。
- PASS 僅指所列自動化檢查通過，不含獨立人工驗收。

| 項目 | 方法 | 結果 | 細節 |
|---|---|---|---|
| TypeScript typecheck | `npm run typecheck` | **PASS** | exit 0 |
| Vitest（全部） | `npx vitest run` | **PASS** | 54/54 檔、593/593 測試通過 |
| 生產建置 | `npm run build` | **PASS** | 主 chunk gzip 276.46 kB |
| A10 首屏主 chunk 增量 | 對照 P1C1 報告記載基準 256.9 kB | **PASS** | +19.56 kB（門檻 ≤ 20；基準建置未重跑） |
| 發行檢查（CI 同款） | DATA_SOURCES／授權聲明存在於 dist | **PASS** | exit 0 |
| dist 不含答案／評估集 | grep dist | **PASS** | 命中 0 檔 |
| `git diff --check` | 32b8da7..HEAD | **PASS** | exit 0 |
| 後端 pytest | `server/.venv` `python -m pytest -q` | **PASS** | 366 通過、0 失敗 |
| Playwright E2E（chromium、SwiftShader、單工） | `playwright.spacelab.config.mjs` | **FAIL** | 85 通過、3 失敗（於 `3ab7952`） |
| 真實前後端煙霧測試 | `tests/smoke`（FastAPI＋Vite） | **PASS** | 9/9 通過（於 `9129658`，最後一次程式與測試變更） |
| Playwright firefox／edge | — | **NOT_RUN** | 只跑 chromium |
| Docker 建置與 HTTP 煙霧 | — | **NOT_RUN** | 本機沒有 docker |
| 遠端 CI | — | **NOT_RUN** | 未 push |
| A2 High 1080p P95／P99 | RTX 4050 | **NOT_RUN** | 本輪環境無效：WebGL 為 AMD Radeon 740M、rAF 被節流（鎖定螢幕） |
| A3 Ultra P95 | RTX 4050 | **NOT_RUN** | 同上 |
| A4 10 分鐘穩定與漂移 | RTX 4050 | **NOT_RUN** | 同上 |
| A5 畫質人工評分 | 獨立人工 | **FAIL** | 繼承 P1C.1 的未通過；本輪未修、未重評 |
| QA 工具自測 | v1.0.1-compat `unittest` | **PASS** | 101 項通過、6 項略過（需 FFmpeg，記 NOT_RUN） |
| 科學一手文獻核對 | — | **NOT_RUN** | 公式來源多為 secondary |
| AI 助手 dev 評估 | 人工評分規準 | **NOT_RUN** | test 評估集未接觸 |
| 安全：秘密掃描／相依／二進位素材／對外連線 | diff 掃描、`npm audit --omit=dev` | **PASS** | 0 命中；相依未變更；0 vulnerabilities；spacelab／science 無 fetch |
| 授權：教材文字 | 負責人確認 | **MANUAL_REVIEW_REQUIRED** | 教材包公開授權待確認 |
| 獨立人工驗收 | — | **NOT_RUN** | 無任何人工批准 |

## E2E 失敗項目

- `phase1.spec.mjs:222 正式場景整合（SceneController） › 真實／展示尺度切換後場景持續繪製`
- `spacelab.spec.mjs:33 SpaceLab 殼層 › 未知頁面與惡意 hash 回到首頁，不注入標記`
- `ui.spec.mjs:224 Phase 2A AI 對話（Mock API） › iPad 橫向尺寸下 AI 輸入可直接操作，詳細來源可在獨立頁捲動`

- `ui.spec.mjs:224`：P1C.1 基準 `87e2026` 以相同訊息失敗（既有缺陷 E-01）。
- `spacelab.spec.mjs:33`（E-03，**未解**）：最後兩次完整執行（`9129658`、`3ab7952`，程式碼相同）皆於 `page.evaluate` 卡到 30 秒逾時；先前兩次完整執行通過；單獨重複 6 次與 13 項子集執行皆通過。原因未定位，無法排除為本輪最後一批變更造成的退化。
- 四次有效的完整執行：`0eab7d7` 86/2（222、224）；`0dfaa16` 86/2（222、224）；`9129658` 86/2（33、224）；`3ab7952` 85/3（222、33、224）。
- `phase1.spec.mjs:222`（若列於上）：時序敏感，軟體渲染下兩版都會偶發。整檔執行：基準版 `87e2026` 失敗（18/19）、候選版通過（19/19）；單測重複：候選版 3/5 → 修正後 7/8，基準版 5/5。兩版啟動階段的停頓位置與長度相同（`e2e-phase1-222-frame-gap-probe.txt`）。列為既有缺陷 E-02。

## 主要 chunk（gzip kB）

| chunk | 大小 | gzip |
|---|---|---|
| index | 974.44 | 276.46 |
| SpaceLabShell | 171.11 | 65.12 |
| content | 87.9 | 19.67 |
| sunAtmosphere | 23.15 | 9.85 |
| assessmentStems | 17.47 | 3.4 |
| sunFieldLines | 1.91 | 0.89 |
| sunwardOverlay | 1.5 | 0.71 |

## 瀏覽器實測（診斷用，非正式 GPU／畫質證據）

環境：預覽瀏覽器，WebGL renderer = ANGLE AMD Radeon 740M，視窗 1024×768、DPR 1.25，`requestAnimationFrame` 被節流。以下只確認功能正確性。

- 13 個頁面皆可渲染，無錯誤邊界、無 console.error（後端未啟動時只有 `/api` 的 502）。
- 太陽磁力線：148 條（109 閉合、39 計算域截斷、0 略過），15157 線段，掛在太陽網格下；關閉雙極 → 64 條；離開頁面後清除。
- 磁層：n=5、v=400、Bz=0 → 動壓 1.34 nPa、磁層頂 10.90 R_E、弓形震波 14.08 R_E；n=20、v=800、Bz=−15 → 21.41 nPa、5.73 R_E（同步軌道在磁層頂外）。
- 粒子：1 MeV 質子 L=3、45° → 數值最大磁緯 22.80°（解析 23.13°），|u| 漂移 3e-15；3° → 沉降到 100 km。
- 3D 磁層圖層：5648 線段；圖層 +X 與地球→太陽方向 cos = 1.000；+Z = 黃道北；離開頁面後移除。
- 3D 捕獲粒子軌跡（Boris）：10 MeV 質子、L=3、60° → 32510 步、物理時間 93.9 s、向西掃過 374.5°（解析漂移週期近似的 1.02 倍對應 367°）、速率相對誤差上限 1.8e-14；線段 5648 → 21903。
- 3D 磁層日側壓縮選項：開啟後線段 5648 → 10693、無頁面錯誤（切換約 49 ms，整合顯示卡、非正式量測）。
- 3D Parker 圖層：日地距離 0.9841 AU（12 月近日點附近）、地球處螺旋角 46.5°、足點 W60°；金色磁力線最近取樣點距地球 1.85 R☉。
- 3D CME 圖層：v₀=1200、w=400、γ=0.5e-7 → 模型抵達 60.9 h、到達速率 482 km/s；圓錐軸對準地球（cos = 1.000）；清除後移除。
- Dst：600 km/s、Bz=−15 nT、8 h → VBs 9.00 mV/m、Q −37.4 nT/h、τ 4.9 h、Dst 極小 −147 nT（強烈磁暴）。
