# HANDOVER_AB — A／B 開發成果交接與責任轉移

日期：2026-12-06  
基準：`development/all` `5c26b19`（Phase 1 結案 `fdc843c` + PR #18 merge commit）  
來源盤點：GitHub Issue [#20](https://github.com/NCU-AI-Class-Group6/-APP/issues/20)（C 審查）

因原四人小組（A/B/C/D）僅餘 **C** 與 **D** 繼續開發，本文件記錄 A、B 既有成果的接手歸屬與技術債處置。**所有既有成果與 Git 歷史完整保留，不重寫專案、不刪除歷史分支。**

## 1. 分支盤點摘要（不重複 Issue #20 細節）

| 分支 | 最新 SHA | 處置 |
| --- | --- | --- |
| `feature/core-p2-contracts`（A，PR #18） | `d3053dc` | 已於 2026-12-06 以 merge commit `5c26b19` 合併進 `development/all`（CI 全綠），原分支保留 |
| `development/integration-phase0`（A） | `8033805` | 早期 Phase 0 試合併分支，無獨有非 merge commit，保留不刪、不另行合併 |
| `development/core`、`feature/core-p1-*`（A） | `2790736`、`6f840f9`、`738bcb1` | 已在 `development/all` 歷史中 |
| `development/3d`、`feature/3d-p1-scene-controller`（B） | `025041c`、`e161812` | 已在 `development/all` 歷史中 |
| `copilot/app`（PR #1） | `9e16725` | 早期 2D 原型，未合併，維持現狀由管理員決定 |

未推送之本機實驗（A 的電腦未安裝 Ollama、無真實 LLM 實測紀錄；B 無原始效能量測檔）無法取得，後續由 C/D 依實測重新建立紀錄。

## 2. 責任轉移對照（雙人分工定案）

完整目錄權限見 [TEAM_WORKFLOW.md](TEAM_WORKFLOW.md) 與 [AGENTS.md](../AGENTS.md)。

| 原負責模組 | 新負責人 | 說明 |
| --- | --- | --- |
| `server/app/main.py`、`config.py`、`fixtures.py`、`.env.example`、`server/app/ai/`、`server/tests/test_<模組>.py` | **C** | 後端組裝、設定、LLM／Agent 實作與後端模組測試 |
| `server/requirements*.txt` | **C 維護（D 審查）** | C 負責後端依賴更新；新增依賴須經 D 審查 |
| `server/app/schemas.py`、`server/tests/test_contracts.py`、`test_phase2_contracts.py`、`test_health.py` | **D** | 跨模組共用契約與前後端一致性測試 |
| `web/src/contracts/`、`core/`、`app/`、`services/`、`mocks/`、`App.tsx`、`main.tsx`、`render/`、`ui/`、`web/e2e/`、`tests/smoke/`、`.github/`、前端依賴 | **D** | 前端、3D、應用狀態、API Client、CI/CD 與整合 |
| `shared/catalog/`、`shared/eval/`、`shared/fixtures/` | **D 結構／C 內容** | 位置與 Schema 由 D 管理，資料內容由 C 維護 |
| `docs/PHASE2_PLAN.md` §4 模型查核 | **C** | Phase 2A 實測 Gemini／Ollama／e5-small 後更新 |

## 3. A 的 AI／後端技術債（A1～A6 → 納入 C 的 Phase 2A）

詳見 Issue [#20](https://github.com/NCU-AI-Class-Group6/-APP/issues/20) §2.3 與 [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md)，均在 C 接管的 `server/app/ai/`、`config.py` 與後端測試範圍內，由 **C 於 Phase 2A 修正**：

| ID | 嚴重度 | 摘要 | 2A 處置 |
| --- | --- | --- | --- |
| **A1** | 中 | `RuleBasedAgent` `_GO` 正則單字「去」誤觸（「火星過去有水嗎？」判為飛行） | 改為明確意圖片語＋否定上下文，補中文誤判測試 |
| **A2** | 中 | 詞重疊檢索未判斷證據是否支持回答（不相關問題誤回 `answered`） | 依證據判斷實作 `insufficient-evidence`（不單靠分數門檻） |
| **A3** | 低 | 指令與問句並存（「暫停一下，月球多大？」）時忽略問句 | 補齊雙重回應（僅在明確要求操作時執行指令） |
| **A4** | 低 | `ASTRO_GEMINI_API_KEY` 僅含空白時仍判為 `enabled=True` | 判斷前先 strip 空白，空白視為 `missing-api-key` |
| **A5** | 低 | `llm_timeout_s`、`llm_max_output_tokens`、`llm_providers` 缺少範圍與重複檢查 | 於 `config.py`／`llm.py` 加入 Pydantic 驗證 |
| **A6** | 低 | 引用追溯測試只二次呼叫 `kb.search`，未驗證 Agent 實際收到的結果 | 伺服器端強制過濾 `sources ⊆ 本次檢索結果`，並以 spy `KnowledgeBase` 測試 |

## 4. B 的天文運算參考實作技術債（B1～B3 → 保留並歸 D 依優先級處理）

位於 `web/src/render/ephemerisReference/`、`bodyExtras.ts`、`bodyAppearance.ts`（不影響正式 App 主星曆路徑），歸 **D** 維護，**非 Phase 2A 阻擋，列為低優先級後續處理**：

| ID | 嚴重度 | 摘要 | 處置方向 |
| --- | --- | --- | --- |
| **B1** | 低 | `kepler.ts` L46 用 `365.25` 儒略年算軌道週期，與正式目錄差 `1.9×10⁻⁵` | 備援改用 GM☉／Gauss 常數或移除備援改「無資料」 |
| **B2** | 低 | `astronomyEngine.test.ts` L23 經 `Date` 呼叫（含 ~6.4 s ΔT 差）且 L18 比對 `Body.EMB` | 改用 `AstroTime.FromTerrestrialTime()` 並註明本體／EMB 基準 |
| **B3** | 資訊 | `bodyAppearance.ts` 海王星暫代自轉 `16.11 h` vs 正式目錄 `15.966 h` | 僅備援用；後續可改讀目錄並移除暫代表 |

## 5. 交接定案與待決對照

- **已於 Phase 2A Baseline 定案**：
  - 雙人目錄權限與交接規範（`AGENTS.md`、`TEAM_WORKFLOW.md`、`CONTRIBUTING.md`、`CLAUDE.md`）。
  - Issue #19 開工前契約（`GET /api/ai/status` DTO、`allowCloud`、`postChatResult`、知識庫 `evidence`/`licenseId`/`additionalSources`/`version`/`sourceUpdatedAt`/`contentHash`、`shared/catalog/bodyCatalog.json`、`shared/eval/qa.jsonl`、`KnowledgeBase.search` 僅於後端新增篩選參數）。
  - RAG 策略：採最佳化混合 RRF（fp32 預設、qint8 選用，模型檔不進 Git），CI 測 BM25／RRF／模擬 Embedding，真實 ONNX／LLM／Neon 另行驗證；雲端預設關閉、Neon 維持選用。
- **延後／非阻擋事項**：
  - Phase 1.1 軌道修復、B1–B3、TD-P1-3（`ephemerisReference/` 移交）、TD-F3（bundle 拆分）、真實 LLM／RAG 實作（C 的 `feature/backend-p2a`）、Phase 2B/2C。
  - PHASE2_PLAN §8 專案負責人決策（是否同意開啟雲端免費用量、金鑰歸屬、Ollama 安裝範圍）仍於雲端預設關閉狀態下待後續決定。
