# PHASE0_ACCEPTANCE — Phase 0 最終整合與共同驗收

驗收者：A（Duckkiller0915）｜日期：2026-12-01｜正式 Repository：<https://github.com/NCU-AI-Class-Group6/-APP>

## 0. 判定：**CONDITIONAL PASS**

程式、共用契約與全部共同測試在**四分支試整合版本**上通過，CI 在該版本（`8033805`）實際執行並**全部成功**（§6，run 46678980361）。尚未成為正式驗收的原因都是**外部核准**，不是程式或契約問題：

| 未完成 | 負責 | 解除條件 |
| --- | --- | --- |
| PR #3、#7、#9、#10 合併進 `development/all` | 管理員（LYQjimmy）核准；#9、#10 需先由作者轉 Ready | 依 §3 順序以 merge commit 合併，合併後 `development/all` CI 全綠 |
| 正式共同基準 commit | A | 上一項完成後公布 SHA |
| B 的帳號對照 | 使用者 | 確認 Ryanchen0505 = B |
| 發布到 `main`（PR #2） | 使用者 | 使用者明確授權後才合併；不是 Phase 1 前置條件 |

**可安全啟動的 Phase 1 工作**：依 handoff 閱讀與規劃；C 在 `feature/data-p1-ephemeris` 依 v1 契約調整 provider；B 依 v1 調整 SceneController 原型（皆不合併）。
**仍被阻擋**：任何 Phase 1 PR 合併進 `development/all`（需先有正式共同基準）。

## 1. Phase 0 目標

建立可重現的共同專案、模組邊界、共用契約、Mock 與測試，使四人可平行開發；完成各模組的 Phase 0 技術驗證並整合；確立科學、場景與 AI 契約；制定 Phase 1 計畫。

## 2. 四位成員成果

| 成員 | 分支／PR | 成果 | 整合狀態 |
| --- | --- | --- | --- |
| A（Duckkiller0915） | `development/core` `cedc5e8`／PR #3 | 共同架構、Zustand、Command、EphemerisProvider、REST、規則式 AI、CI、契約 v1（Issue #8、#11 定案）、真實後端 Smoke、全部文件 | 試整合 ✅；待核准合併 |
| B（Ryanchen0505，待確認） | `development/3d` `025041c`／PR #9（Draft） | camera-relative 場景、相機核心、SceneInput、picking、近地表診斷、bundle guard、Kepler／astronomy-engine／Horizons 研究 | 試整合 ✅；A 已核可；待轉 Ready 與管理員核准 |
| C（geoffreysugs） | `development/data` `2a7b4ab`／PR #7 | 16 個資料端點實測、Schema、單位／時間／座標驗證、Kepler、DE440s、資料管線、BM25 RAG、授權研究、Provider 移植計畫（全部在 `prototypes/data-p0/`） | 試整合 ✅；A 已核可；待管理員核准 |
| D（LYQjimmy） | `development/ui` `dc86d36`／PR #10（Draft） | React UI 元件、搜尋、時間控制、安全渲染、無障礙、響應式、Playwright E2E | 試整合 ✅；A 已核可；待轉 Ready 與管理員核准 |

**B、C 已提前開出 Phase 1 PR**（#12 `a357e73`、#13 `e161812`）：不屬於 Phase 0、未審查、未合併；#13 依舊草案，需依 v1 調整。

## 3. PR 審查與整合

| PR | 方向 | 處理 |
| --- | --- | --- |
| #1 | `copilot/app` → `main` | 唯讀比較：獨立 2D canvas 星圖（20 顆亮星、地平座標），與正式架構無關且與 `main` 衝突。**建議關閉**（保留分支）；「觀測者星空視角」可列入後續 backlog。由使用者決定 |
| #2 | `development/all` → `main` | 保持未合併，等待使用者授權發布 |
| #3 | core → all | 本輪更新至 `cedc5e8`；CI 見 §6 |
| #4／#5／#6 | ui／data／3d → `main` | **已關閉**並留言（分別由 #10／#7／#9 取代；head 相同，無獨有修改；分支未刪除） |
| #7、#9、#10 | 模組 → all | A 完整 diff 審查並 **Approve**（範圍、契約、依賴、安全、作者、測試）；審查留言在各 PR |

**審查重點**：無人修改他人目錄或 `web/package.json`；研究依賴隔離；無金鑰、`.env`、大型星曆檔；最大檔為 D 的截圖（130 KB）與 lockfile（92 KB）；作者保留——C、D 正確；**B 的 `025041c` 作者為 `compat <compat@example.invalid>`**（不改寫歷史，記為 TD-T8）。

**合併順序**：建議 #3 → #7 → #9 → #10。A 已驗證三種順序（core 最先、core 最後、ui→core→3d→data）皆無衝突（本輪把 A 的 PROJECT_STATUS 段落移到不與 D 相鄰處後）。

## 4. 共同版本

| 項目 | SHA | 說明 |
| --- | --- | --- |
| 正式共同 commit（`development/all`） | **尚未建立**（目前 `1398bd3`） | 待 §0 的合併 |
| 試整合（測試執行） | `edfb40c` | `development/all` + core `8328a89` + data `2a7b4ab` + 3d `025041c` + ui `dc86d36` |
| 試整合（推送、CI） | `8033805`（分支 `development/integration-phase0`） | 與 `edfb40c` **程式完全相同**，只多 A 的文件 commit（`0b26ea8`、`cedc5e8`）；暫時分支，正式合併後可由管理員刪除 |

## 5. 測試結果（本機：Windows 11、Node 24.22、Python 3.15；Playwright 1.65.1）

| 套件 | SHA | 通過 | 失敗 | 跳過 | 環境 | Mock？ | 正式共同版本？ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TypeScript typecheck | `edfb40c`、`8033805` | ✅ 0 錯誤 | — | — | tsc 7 | — | 否（試整合） |
| Vitest（L1＋B 的 L3） | `edfb40c` | 158 | 0 | 0 | jsdom | 星曆為 Mock | 否 |
| Vitest | `8033805` | 158 | 0 | 0 | jsdom | 同上 | 否 |
| Production build（L7） | `edfb40c` | ✅ JS 1,179 KB（gzip 327 KB）、`dist/.vite/license.md` | — | — | Vite 8 | — | 否 |
| pytest（L2） | `edfb40c`、`8033805` | 19 | 0 | 0 | Python 3.15 | AI、星曆為 Mock | 否 |
| C 研究測試（L3） | `318d056`（`prototypes/` 與 `edfb40c` 相同） | 76 | 0 | 0 | 獨立 venv、`requirements-lock.txt` | fixtures | 否 |
| D 的 Playwright（L4＋L6，含 axe、XSS、五種視窗） | `edfb40c` | 86（43 × Chromium、43 × Edge） | 0 | 0 | Chromium 1255、Edge（本機） | **後端以 `page.route` 模擬** | 否 |
| 真實後端 Smoke（L5） | `edfb40c` | 5 | 0 | 0 | Chromium、FastAPI :8010、Vite :5180 | 真實 HTTP；**AI 為規則式 Mock** | 否 |
| A 單獨（`development/core`） | `8328a89` | Vitest 37、pytest 19 | 0 | 0 | — | — | — |

- 上表各列**不可加總**；Chromium／Edge 為同一批 43 項。
- 真實後端 Smoke 通過**不代表**真實 LLM 推論已驗證。
- B 自報 133/133、四分支試合併 154/154；本輪 A 在最新 commit 重跑得 158/158（多出 A 新增的 4 項契約測試）。

**人工檢查（`edfb40c`，真實後端）**：首頁載入、WebGL 2 繪製（`__ASTRO_DEBUG__.frames` 增加）、天體清單與後端 `/api/bodies` 一致、點選火星 → 資訊面板（半徑、NAIF ID、距離、星曆來源 `mock-circular`）、AI「帶我去月球」→ 真實後端回覆 `mock-rules` → 選取月球、Mock 標示（「Mock 星曆」「Mock 資料」「引擎：mock-rules（Mock）」）、手機 375 px 無水平捲動、console 僅 `THREE.Clock` 棄用警告。**發現**：工具狀態在 focus-only Mock 下顯示「✔ 已完成」（TD-F2）。尺度切換按鈕的人工點擊結果未能確認（以 D 的 E2E 涵蓋）。

## 6. CI 結果（GitHub Actions，ubuntu-24.04、Node 24、Python 3.13）

| Run | 分支／事件 | SHA | web | server | e2e | 結論 |
| --- | --- | --- | --- | --- | --- | --- |
| [46678980361](https://github.com/NCU-AI-Class-Group6/-APP/actions/runs/46678980361) | `development/integration-phase0`／push | `8033805`（四分支試整合） | ✅ typecheck、Vitest **158/158**、build | ✅ pytest **19/19** | ✅ D 的 Mock E2E **43/43**（Chromium）、真實後端 Smoke **5/5** | **success** |
| [46678972152](https://github.com/NCU-AI-Class-Group6/-APP/actions/runs/46678972152) | `development/core`／push | `cedc5e8` | ✅ | ✅ | ❌ | failure |
| [46678985291](https://github.com/NCU-AI-Class-Group6/-APP/actions/runs/46678985291) | PR #3／pull_request | `cedc5e8` | ✅ | ✅ | ❌ | failure |

**`cedc5e8` 失敗的根因（A 的 CI 設定錯誤，非程式問題）**：`e2e` job 需要 D 的 `web/e2e/`，單獨的 `development/core` 沒有該目錄（`npm ci` 找不到工作目錄）。已修正：E2E／Smoke 步驟只在 `web/e2e/package-lock.json` 存在時執行，否則輸出 notice「NOT run」（不視為通過）。修正後的 run 結果見 PROJECT_STATUS 與 PR #3 Checks。

**Actions 先前沒有任何 run 的根因**：2026-12-01 14:47Z 之前，所有符合觸發條件的 push 與 PR（例：`a846ab2`）都沒有產生 run，也沒有 check suite；`CI` workflow 在 14:47:27Z（B 的 PR #13 事件）才第一次被註冊並成功執行，之後 A 的推送正常觸發。Workflow 檔案、觸發條件、分支在這段期間都沒有改變，因此最可能是**組織或 repository 的 Actions 設定在此期間被管理員變更**。A 不是管理員，無法讀取設定（`/actions/permissions` 回 404、組織政策回 403）佐證，**此結論為推論**。其他已排除：無 `paths` 過濾、無 `[skip ci]`、推送使用一般 OAuth token（不是 `GITHUB_TOKEN`，不會抑制觸發）、YAML 可解析、所用 actions 為官方 `actions/*`。分支保護與 rulesets 在免費組織的私人 repo 不可用（API 回 403「Upgrade to GitHub Pro」）。

## 7. 科學、場景與 AI 契約

- 科學資料模型、座標、時間、Provider 與降級：[INTERFACES.md](INTERFACES.md) §1、§4；[ARCHITECTURE.md](ARCHITECTURE.md) §3（含 3.6）；驗證彙整 [SCIENTIFIC_VALIDATION.md](SCIENTIFIC_VALIDATION.md)。
- SceneController v1、SceneInput、事件、Command、AI 回覆、UI Store：INTERFACES §2、§3、§5、§6.1。
- 決議紀錄：INTERFACES §10（Issue #8、#11、B 的審查），已在 Issue #8、#11 留言。

## 8. 安全性

- 金鑰掃描（`sk-`、`ghp_`、`gho_`、`github_pat_`、AKIA、AIza、私鑰）：試整合版本 0 筆；無 `.env`、`.pem`、`.bsp`、`node_modules` 進 Git。
- 前端：不可信內容以文字渲染、只允許 http(s) 連結、Command 與 SceneCommand 皆有驗證器、天體存在性檢查；後端：輸入長度限制、未知天體 404、空訊息 422。
- CI：`permissions: contents: read`、`persist-credentials: false`。

## 9. 授權

| 項目 | 狀態 |
| --- | --- |
| astronomy-engine 2.1.19 | MIT（C 已核對上游 LICENSE）；`build.license` 在建置輸出附授權聲明 |
| 其他打包的 npm 套件 | 由 `dist/.vite/license.md` 列出（13 個套件） |
| NASA／JPL 資料（Horizons、SSD、Fact Sheets） | 公開資料；保留來源與擷取日期 |
| Exoplanet Archive | 需致謝（TD-L3） |
| Gaia、PDS 各資料集、貼圖 | **未全部確認**，未確認者不得納入公開產品（TD-L1、TD-L2） |
| NAIF SPICE／DE440s | 公開；大型檔不進 Git，需 checksum 驗證（TD-L3） |
| D 的截圖、UI 素材 | 專案自製 |

## 10. 已知限制

見 [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md)。重點：正式 App 仍是 4 個 Mock 天體；科學 Provider 未接入；SceneController v1 未實作（R3F 宿主）；Kepler 誤差原因未明；真實 LLM 未驗證；Firefox／WebKit／觸控／螢幕閱讀器未驗證；bundle 1,179 KB。

## 11. Phase 1

[PHASE1_PLAN.md](PHASE1_PLAN.md)；提示詞：[handoff/PHASE1_A.md](handoff/PHASE1_A.md)、[B](handoff/PHASE1_B.md)、[C](handoff/PHASE1_C.md)、[D](handoff/PHASE1_D.md)。
