# 驗證報告（最終）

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
