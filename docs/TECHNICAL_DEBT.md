# TECHNICAL_DEBT — 技術債清單

更新：2026-12-02（Phase 1 結案）。狀態欄：✅ 已解決（附解決版本）、🟡 部分、⏳ 未處理。

## 科學與資料

| ID | 項目 | 影響範圍 | 優先 | 負責 | Phase | 驗收條件 |
| --- | --- | --- | --- | --- | --- | --- |
| TD-S1 | Kepler（Table 1）誤差超出 JPL 名目值（火星黃經、土星徑向、天王星、海王星），原因未明 | 參考／降級星曆 | P3 | C | 2 | 找出原因（原點、擬合基準或取樣），或在文件中定案「只作展示」並移除名目值比較 |
| TD-S2 🟡（C 的 provider 已直接用 jdTdb；B 的 `ephemerisReference/astronomyEngine.test.ts` 仍經 `Date`） | astronomy-engine 時間輸入：B 的 `astronomyEngine.test.ts` 經 `Date`，含 6.4 s ΔT 差 | 星曆精度驗證 | P1 | C（provider）、B（測試檔） | 1 | provider 與測試皆以 `AstroTime.FromTerrestrialTime(jdTdb − 2451545)`；Horizons 回歸 8 行星＋月球通過 |
| TD-S3 ✅ Phase 1（C 的目錄：pck00011 自轉週期＋逆行旗標；B 讀目錄） | 自轉週期與軸向：B 的 `bodyAppearance.ts` 暫代值未核對，海王星差 0.9% | 自轉動畫 | P2 | C 提供數值、B 改讀 `CelestialBody` | 1 | 值來自 pck00011／IAU WGCCRE 並附 `sources` |
| TD-S4 🟡（coverage = C 的 Horizons 驗證區間 1850–2150；astronomy-engine 官方範圍仍未查證） | astronomy-engine 有效範圍未查證 | `coverage()`、降級 | P1 | C | 1 | 官方文件範圍寫入 provider 並有測試 |
| TD-S5 | DE440s 只驗證單一日期 | 後端高精度 | P2 | C | 2 | ≥ 3 個日期 × 10 目標回歸 |
| TD-S6 ✅ Phase 1（`createEphemerisProvider()` = astronomy-engine：太陽、八大行星、月球） | 科學 Provider 尚未接入正式 App（仍為 4 個 Mock 天體） | 全部 | P1 | C、B | 1 | `createEphemerisProvider()` 回傳 astronomy-engine provider；場景顯示太陽＋八大行星＋月球 |
| TD-S7 ⏳（目錄與 fixture 仍無 `aliases`） | `shared/fixtures/bodies.json` 尚無 `aliases`、`sources`、`provenance` | 搜尋、資訊面板 | P2 | C（內容） | 1 | 欄位齊全並通過契約測試 |

## 授權與資料

| ID | 項目 | 影響範圍 | 優先 | 負責 | Phase | 驗收條件 |
| --- | --- | --- | --- | --- | --- | --- |
| TD-L1 | Gaia 資料的授權需依實際資料集再核對（C 的研究紀錄有非商業限制疑慮） | 未來星表 | P2 | C | 2 | 每個 Gaia 資料集授權寫入 DATA_SOURCES 再使用 |
| TD-L2 | PDS 各資料集與貼圖授權尚有未確認項目 | 貼圖、地形 | P2 | C、B | 1（貼圖）／4（地形） | 未確認授權的素材不得進入公開版本；`public/textures/` 每張貼圖有來源 |
| TD-L3 | Exoplanet Archive 致謝文字、NAIF SPICE 與 DE440s 下載完整性（checksum） | 後端資料 | P3 | C | 2 | 致謝放入 About；`verify_kernels.py` 在 CI 外手動執行並記錄 |
| TD-L4 | `DATA_SOURCES.md` 需納入 A 對 #8 的定案（84381.448″、provenance 拆分） | 文件 | P2 | C | 1（#7 合併後） | 文件與 INTERFACES 一致 |

## 前端、3D 與 UI

| ID | 項目 | 影響範圍 | 優先 | 負責 | Phase | 驗收條件 |
| --- | --- | --- | --- | --- | --- | --- |
| TD-F1 ✅ Phase 1（B 的 SceneController v1；R3F／drei 已移除） | SceneController v1 尚未實作，R3F `SceneCanvas` 仍是宿主；B 的 PR #13 依據舊草案 | 3D 架構 | P1 | B | 1 | 依 INTERFACES §5 v1 實作（`command()`、`requestId`、`failed`、`reducedMotion`），宿主改為 create/mount/update/dispose |
| TD-F2 ✅ Phase 1（D 的 FlightTracker 只在同 requestId 的 arrived 顯示完成；smoke S4 逐幀驗證） | 完整飛行事件：D 的 focus-only adapter 在 Mock 下顯示「✔ 已完成」 | AI 工具狀態 | P1 | D（UI）、B（事件） | 1 | 工具狀態只在同 `requestId` 的 `flight arrived` 後顯示完成 |
| TD-F3 🟡（R3F 移除後 1,179 → 895 KB；仍 > 500 KB，未 code splitting） | Bundle 約 1,179 KB（gzip 327 KB），無 code splitting／lazy loading | 首屏載入 | P2 | A | 1 | 主 chunk < 500 KB；3D 與 dev harness 動態載入 |
| TD-F4 ⏳（App 仍訂閱 simTimeJdTdb，每幀 re-render） | App 每幀因時鐘 re-render | 效能 | P2 | A、B | 1 | controller 接上後由 App 只在狀態變化時 `update` |
| TD-F5 | 3D 資源（貼圖）載入策略 | 效能 | P2 | B | 1 | 2K 預設、漸進載入、失敗時 `loadState: error` |
| TD-F6 | B 的 dev harness（`render/dev/`）與研究文件在正式 `src/` 下 | 建置邊界 | P3 | B | 1 | harness 不進正式 bundle（bundleGuard 測試已防護，持續保留） |
| TD-F7 ✅ Phase 1（R3F 移除，警告消失） | `THREE.Clock` 棄用警告（R3F 內部） | console | P3 | B | 1 | 移除 R3F 後消失 |

## 測試、CI 與 AI

| ID | 項目 | 影響範圍 | 優先 | 負責 | Phase | 驗收條件 |
| --- | --- | --- | --- | --- | --- | --- |
| TD-T1 | 真實 LLM 推論未驗證（後端只有規則式 Mock） | AI | P2 | A | 3 | Gemini／Ollama 串接，以 `agent_cases.json`（≥ 20 條）與 30 題問答測試集驗證 |
| TD-T2 | RAG 測試集只有 14 題、embedding 未實測 | AI 回答品質 | P2 | C | 3 | ≥ 30 題；embedding 方案實測並與 BM25 比較 |
| TD-T3 🟡（Phase 1：Playwright Firefox 已下載，但在 A 的電腦無法啟動 `spawn UNKNOWN`；WebKit、觸控、螢幕閱讀器未驗證） | Firefox、WebKit、實體觸控、螢幕閱讀器未驗證 | 相容性、無障礙 | P2 | D | 1（Firefox）／5（其餘） | Playwright firefox 專案通過；手動 NVDA 檢查紀錄 |
| TD-T4 | Edge 只在本機執行（CI 為 ubuntu） | 瀏覽器 | P3 | D | 5 | 視需要加入 Windows runner |
| TD-T5 ✅（Phase 0 `ef8e362`、Phase 1 PR #15 皆有成功 run；Phase 1 最終見 PROJECT_STATUS） | CI 尚未在 Phase 0 整合版本上執行過（目前唯一成功 run 是 B 的 Phase 1 分支） | 品質閘門 | P1 | A | 0／1 | `development/all` 合併後 CI（web、server、e2e）全綠，並記錄 run URL |
| TD-T6 | Starlette TestClient 建議改用 `httpx2` | 測試警告 | P3 | A | 1 | 警告消失 |
| TD-T7 | 免費組織私人 repo 無法設定分支保護與 rulesets | 治理 | P2 | 管理員 | — | 以 CONTRIBUTING 規範＋review 代替；若改公開或升級方案再啟用 |
| TD-T8 | B 的部分 commit 作者為 `compat <compat@example.invalid>`（`025041c` 及 PR #13 的提交） | Git 歷史作者 | P3 | B | 1 | 之後的 commit 使用 B 的 GitHub 帳號；既有歷史不改寫，於 PHASE0_ACCEPTANCE 記錄 |

## Phase 1 新增

| ID | 項目 | 影響範圍 | 優先 | 負責 | Phase | 驗收條件 |
| --- | --- | --- | --- | --- | --- | --- |
| TD-P1-1 | `#14` 先於 `#15` 合併造成 `development/all` 型別錯誤（CI run 46823918545）；以 PR「Phase 1 final」修正 | 整合流程 | P1 | A | 1 | 依賴 PR 的合併順序寫入 CONTRIBUTING（有依賴時 base 先合併） |
| TD-P1-2 | 展示尺度下 `camera.altitudeKm` 以場景距離換算，只供參考（半徑經對數放大） | 相機高度顯示 | P3 | B、D | 3 | 展示尺度 UI 標示「示意」，或改為只在真實尺度顯示 |
| TD-P1-3 | Kepler 參考實作仍在 `web/src/render/ephemerisReference/`（#8 D9 移交 C 未執行） | 目錄邊界 | P3 | B、C | 2 | `git mv` 至 `web/src/ephemeris/reference/` |
| TD-P1-4 | 後端 `/api/bodies` 仍是 Phase 0 Mock（4 天體），與前端正式目錄（10 天體）不同 | 後端資料 | P2 | C、A | 2 | 後端改讀同一份目錄或標示為 Mock |
| TD-P1-5 | Claude 預覽面板隱藏時 `requestAnimationFrame` 暫停，無法在該環境持續觀察 3D | 開發工具 | P3 | — | — | 以 Playwright（headless Chromium）做互動驗收（已採用） |

## Phase 2 M0 新增

| ID | 項目 | 影響範圍 | 優先 | 負責 | Phase | 驗收條件 |
| --- | --- | --- | --- | --- | --- | --- |
| TD-P2-1 | `POST /api/ai/chat` 為同步端點：前端 abort 後後端仍跑完目前的模型呼叫（最多 `ASTRO_LLM_TIMEOUT_S`） | 雲端用量、資源 | P2 | C（後端）、D（前端） | 2A | 評估非同步端點＋斷線偵測；UI 文案只寫「已停止等待」 |
| TD-P2-2 🟡（2A baseline 已補齊 `postChatResult`、AI Status DTO、`allowCloud` 與契約測試；C 實作 `/api/ai/status` 後端端點後結案） | 尚無具型別的 API 結果（`postChat` 失敗一律 `null`）與 `GET /api/ai/status` | D 的錯誤／雲端狀態顯示 | P1 | D（契約／client）、C（後端端點） | 2A | 依 PHASE2_PLAN §9 R4、R5 實作並有測試 |
| TD-P2-3 | HTTP 413／422 本體為 FastAPI `{"detail"}` 格式，不是 `ChatError` | 前端錯誤對照 | P3 | D | 2A | 前端依狀態碼對照（R4）；如需統一格式另議 |
| TD-P2-4 ✅（PR #18 已由 C、D Approve 並合併；交接見 `HANDOVER_AB.md`） | B、C 尚未審查 M0 契約 | 契約完整性 | P1 | B、C | M0 | C、D 在 PR #18 留下審查意見，阻擋事項處理完畢 |

## A／B 交接納入技術債（Issue #20／`HANDOVER_AB.md`）

| ID | 項目 | 影響範圍 | 優先 | 負責 | Phase | 驗收條件 |
| --- | --- | --- | --- | --- | --- | --- |
| TD-H-A1 | `RuleBasedAgent` `_GO` 正則單字「去」誤判（「火星過去有水嗎？」） | `server/app/ai/agent.py` | P1 | C | 2A | 改為明確意圖片語＋否定上下文；補中文誤判測試 |
| TD-H-A2 | Mock 檢索只要字詞重疊即回 `answered`（不相關題誤命中） | `server/app/ai/agent.py`、`rag/` | P1 | C | 2A | 依證據支持判定 `insufficient-evidence`（不單靠分數門檻） |
| TD-H-A3 | 指令＋問句並存（「暫停一下，月球多大？」）忽略問句 | `server/app/ai/agent.py` | P3 | C | 2A | 指令與問題並存時兩者皆回應 |
| TD-H-A4 | `ASTRO_GEMINI_API_KEY` 空白字串仍判 `enabled=True` | `server/app/ai/llm.py`、`config.py` | P3 | C | 2A | 去除空白後判斷；回報 `missing-api-key` |
| TD-H-A5 | `llm_timeout_s`、`llm_max_output_tokens`、`llm_providers` 缺範圍與重複檢查 | `server/app/config.py`、`llm.py` | P3 | C | 2A | 加入 Pydantic 範圍驗證與重複檢查 |
| TD-H-A6 | 引用追溯測試二次呼叫 `search`，未驗證 Agent 實際收到結果 | `server/app/ai/agent.py`、測試 | P2 | C | 2A | Agent 端過濾 `sources ⊆ 實際檢索結果`，並以 spy `KnowledgeBase` 測試 |
| TD-H-B1 | `kepler.ts` L46 用 `365.25` 儒略年計算週期（與目錄差 `1.9×10⁻⁵`） | `web/src/render/ephemerisReference/kepler.ts` | P3 | D | 非阻擋 | 備援改用 GM☉／Gauss 常數，或移除備援改「無資料」 |
| TD-H-B2 | `astronomyEngine.test.ts` L23 經 `Date`（含 ~6.4 s ΔT 差）且 L18 比對 `Body.EMB` | `web/src/render/ephemerisReference/astronomyEngine.test.ts` | P3 | D | 非阻擋 | 改用 `AstroTime.FromTerrestrialTime()` 並註明本體／EMB 基準 |
| TD-H-B3 | `bodyAppearance.ts` 海王星自轉暫代 `16.11 h` vs 正式目錄 `15.966 h` | `web/src/render/bodyAppearance.ts` | P3 | D | 非阻擋 | 僅備援用；後續改讀目錄並移除暫代表 |
