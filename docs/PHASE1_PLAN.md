# PHASE1_PLAN — Solar System Explorer（太陽系探索器）

狀態：**計畫（尚未開始）**。啟動條件見 [TEAM_WORKFLOW.md](TEAM_WORKFLOW.md) §7；A 宣布後才開始。
各成員的完整提示詞：[`docs/handoff/PHASE1_A.md`](handoff/PHASE1_A.md)、[`B`](handoff/PHASE1_B.md)、[`C`](handoff/PHASE1_C.md)、[`D`](handoff/PHASE1_D.md)。

## 1. 目標

建立具有**可追溯科學資料、真實時間控制及可操作 3D 場景**的最小可行太陽系探索產品：太陽、八大行星、月球以真實星曆運動；使用者可搜尋、選取、聚焦飛行、控制時間，資訊面板顯示來源與精度；AI 指令與 UI 走同一條 Command → 場景事件流程。

## 2. Phase 0 結束時的實際產品狀態（起點）

| 項目 | 狀態 |
| --- | --- |
| 星曆 | Mock 圓軌道，4 個天體（`mock-circular`） |
| 3D | B 的相機核心、SceneInput、選取、camera-relative floating origin；仍以 R3F `SceneCanvas` 為宿主 |
| UI | D 的 React 元件（TopBar、BodyList、InfoPanel、AiPanel、TimeBar、SettingsDialog）、搜尋、時間控制、E2E |
| AI | 規則式 Mock（`mock-rules`），可產生 `focus`／`setScale`／`setPaused` |
| 契約 | INTERFACES v1（`sources`／`provenance`／`precision`／`stale`／`aliases`、SceneController v1、ChatResponse.kind） |
| 已提前開出的 Phase 1 PR | #12（C：AstronomyEngineProvider）、#13（B：SceneController，依舊草案） |

## 3. 分工

| 成員 | 範圍 | 主要交付 |
| --- | --- | --- |
| A Core & AI | 契約維護、整合、CI、API、AI Command | 審查與整合 #12／#13 後續 PR；bundle 拆分；`shared/fixtures` 結構；AI `requestId` 與 `kind`；CI 全綠 |
| B 3D Scene | `web/src/render/`、`web/src/terrain/` | SceneController v1；接 C 的 provider；太陽＋八大行星＋月球；軌道線；聚焦飛行與事件；展示／真實尺度 |
| C Scientific Data | `web/src/ephemeris/`、`web/src/data/`、`server/app/astro/`、`server/app/rag/` | AstronomyEngineProvider（`jdTdb` 直接輸入、`coverage`、`provenance`／`precision`）；天體目錄（常數、自轉、`aliases`、`sources`）；Kepler 參考移交；Horizons 回歸 |
| D UI/UX & QA | `web/src/ui/`、`web/e2e/` | 真實資料接到現有 UI；來源／精度／過期顯示；別名搜尋；依 `flight` 事件顯示工具狀態；真實後端 E2E 回歸；Firefox |

## 4. 開發順序與里程碑

| 里程碑 | 內容 | 依賴 | 完成判定 |
| --- | --- | --- | --- |
| M0（第 0 週） | Phase 0 PR #3、#7、#9、#10 合併進 `development/all`；CI 全綠；建立 Phase 1 共同基準 commit | 管理員核准 | `development/all` 的 CI run 三個 job 成功 |
| M1（第 1 週） | C：provider + 目錄合併；B：SceneController v1 骨架（mount/update/dispose、select、loadState） | M0 | 單元測試＋Horizons 回歸通過 |
| M2（第 2 週） | B：場景改讀 C 的 provider、軌道線、flight 事件；D：資訊面板顯示 `sources`／`provenance`、別名搜尋 | M1 | E2E（Mock 後端）＋Smoke（真實後端）通過 |
| M3（第 3 週） | D：工具狀態依 `flight arrived`；A：bundle 拆分、App 只在變化時 `update`；全員回歸 | M2 | 驗收標準 §5 全數通過 |

PR 規則：每個成員由自己的 `development/<模組>` 開 PR 到 `development/all`；已提前開出的 #12、#13 需先合併最新 `development/all`（含 v1 契約）再進入審查。

## 5. 驗收標準

| # | 標準 | 驗證方式 |
| --- | --- | --- |
| 1 | 8 大行星＋月球在 1900–2100（或 provider 宣告的 coverage 內）與 Horizons 方向角差 ≤ 36″（ROADMAP 門檻），且以 `jdTdb` 直接輸入 | C 的 `horizonsRegression.test.ts` |
| 2 | 每個天體的半徑、自轉、軌道週期附 `sources`；Mock 與近似值在 UI 有明確標示 | 契約測試＋E2E |
| 3 | 時間：即時～1 年/秒、暫停、倒轉、日期跳轉；1080p ≥ 60 FPS（RTX 4050 級） | E2E＋手動效能紀錄 |
| 4 | 聚焦飛行：`started` → `arrived`；新焦點取代時 `cancelled(superseded)`；`reducedMotion` 立即到位 | B 的單元測試＋E2E |
| 5 | AI 「帶我去火星」：工具狀態只在 `arrived` 後顯示完成 | 真實後端 Smoke |
| 6 | 展示／真實尺度皆可聚焦每個天體，無抖動、無 NaN | B 的測試＋手動 |
| 7 | 安全與無障礙：XSS 回歸、axe serious/critical = 0、鍵盤操作 | D 的 E2E |
| 8 | CI（web、server、e2e）在 `development/all` 全綠 | GitHub Actions run URL |

## 6. Phase 1 不做（保留於後續 Phase，不刪除）

大型 Gaia 星表、完整系外行星探索、月球／火星地表登陸、高擬真地形、完整混合式向量 RAG、多 Agent、多人連線、進階太空船動力學、真實 LLM 串接（Phase 3）、後端 Horizons／DE440s 正式服務（Phase 2）。
