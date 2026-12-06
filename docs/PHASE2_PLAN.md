# PHASE2_PLAN — AI 助理與 RAG

狀態：**M0（共同架構與契約 v2.1，PR #18 審查中）**。基準：`main` `226e008`（v0.1.0）、`development/all` `fdc843c`。M0 合併且 CI 通過後，A 公布 Phase 2 共同基準 SHA，2A 才開始。
契約細節：[INTERFACES.md](INTERFACES.md) §12。

## 1. 已定案方向（專案負責人）

雲端與本機混合；先科學問答，再場景操作與自主導覽；經審核的靜態知識庫為主，RAG 與官方科學 API 為輔；不新增付費訂閱、不自動產生付費用量；保留 Phase 1 全部功能。

## 2. 範圍

| 子階段 | 內容 | 不含 |
| --- | --- | --- |
| **2A** 天文知識問答 | LLM 客戶端（Gemini、Ollama）與降級；靜態知識庫（JSONL→SQLite）；檢索方法比較（BM25、dense、混合）後定案；有引用的回答；`insufficient-evidence`；多輪對話；前後端單一天體目錄 | Tool Calling、場景操作由 LLM 產生 |
| **2B** 科學工具與場景操作 | 唯讀科學工具 `getBodyInfo`／`getDistance`／`compareBodies`／`getSceneContext`；LLM Tool Calling → 既有 Command 驗證流程；官方科學 API（需指定日期、即時計算時） | 自主多步驟 |
| **2C** 多步驟探索與自主導覽 | 使用者啟動、可隨時停止的導覽；每一步走 Command 並等真實 `arrived`；最終驗收 | — |

## 3. 資料流

```
D AiPanel ──prepareChatRequest({message, history, context=buildChatContext(), requestId})──▶ POST /api/ai/chat
                                                     │ (A) 413 >32KiB（實際本體）；422 超過字數（code point）／輪數／孤立 surrogate
                                                     ▼
                     (A) Agent：選 provider（plan_providers）──失敗──▶ 降級下一個 ──▶ RuleBasedAgent
                          │  ▲                                               （model.fallback=true, fallbackReason）
              (C) KnowledgeBase.search ─┘  └─(2B) 唯讀科學工具（C 的目錄／星曆）
                                                     ▼
ChatResponse{reply, answerStatus, sources[id 可追溯], model, commands, suggestedCommands, requestId, error}
   （validator：非正常回答／帶 error → 無 commands、suggestedCommands；commands 只限 kind=action）
                                                     ▼
D：顯示引用／模型／降級／錯誤；commands → parseCommand → 天體存在檢查 → dispatch(requestId)
B：SceneController → flight started/arrived → SceneHub → D FlightTracker：**只有 arrived 才顯示完成**
```

## 4. 模型查核（2026-12-03，官方文件；**未實測**）

| 候選 | 查核結果 | 待 2A 實測 |
| --- | --- | --- |
| `gemini-3.1-flash-lite` | Gemini API 模型清單列為 **Stable**；定價頁列有 **Free Tier**（輸入、輸出免費）。**免費方案的內容「會被用於改善 Google 產品」**。付費價格 $0.25／1M 輸入、$1.50／1M 輸出（不啟用帳單即不產生費用）。 | 免費額度 RPM／RPD（官方速率頁未列出免費數字，需在 AI Studio 帳號頁確認）；繁中品質；JSON 結構化輸出 |
| `gemini-3.5-flash-lite` | 同為 Stable、有免費方案；官方建議新專案使用 3.5 Flash-Lite 或 Gemini 4 系列。 | 與 3.1 比較品質、延遲、額度 |
| Structured Outputs／Function Calling | 官方頁面說明 Gemini 3／4 系列支援；「結構化輸出＋工具」組合為 **preview**，列出的型號**不含 Flash-Lite**。 | 實測 Flash-Lite 是否可同時用 JSON schema 與 function calling；不行時改為兩段呼叫 |
| Ollama `qwen3:4b` | 下載 **2.5 GB**、context **256K**；qwen3 模型頁標示 tools、thinking。 | 本機（RTX 4050 6 GB）延遲與繁中品質；A 的電腦未安裝 Ollama |
| `intfloat/multilingual-e5-small`（C 的 embedding 候選） | **MIT**、約 118M 參數、384 維、最長 512 tokens（需 `query:`／`passage:` 前綴）。 | 與 BM25 在中文問答集上比較 |
| RuleBasedAgent | 已實作；無模型環境永遠可用；CI 一律使用。 | — |

所有模型名稱、順序、逾時、輸出上限皆在 `server/.env`（`ASTRO_GEMINI_MODEL` 等），核心程式不寫死。**雲端預設關閉**（`ASTRO_AI_CLOUD_ENABLED=false`）。

## 5. 四人介面與模組邊界

| 成員 | 分支 | 擁有 | Phase 2 介面 |
| --- | --- | --- | --- |
| A | `feature/core-p2-ai-agent` | `server/app/ai/`、`schemas.py`、`config.py`、`web/src/contracts/`、`app/`、`services/`、App、CI | `LlmClient.generate`、provider 降級、`ChatResponse` v2、`buildChatContext`、`prepareChatRequest`／`trimHistory`、契約測試 |
| B | `feature/3d-p2-ai-tools` | `web/src/render/` | `getSceneContext` 所需的場景資訊（相機、可見天體）；既有 SceneEvent 相容；導覽時的飛行事件 |
| C | `feature/data-p2-rag` | `server/app/rag/`、`server/app/astro/`、`web/src/data/`、`web/src/ephemeris/`、知識庫內容 | `KnowledgeRecord`（JSONL）、`KnowledgeBase.search`、檢索評估、**單一天體目錄**（前後端共用，修正後移除 xfail 測試）、唯讀科學工具的資料來源 |
| D | `feature/ui-p2-ai-assistant` | `web/src/ui/`、`web/e2e/` | AI 面板：多輪、引用（id／取得日期／授權）、`answerStatus`、`model`（含降級）、`error`、取消（AbortController）、操作狀態；E2E |

共用契約由 A 修改；其他成員以 Issue 提出。

## 6. 驗收標準

| 項目 | 最低（ROADMAP） | 進階目標 |
| --- | --- | --- |
| 天文問答題數 | 30 | 60 |
| 正確且引用支持答案 | ≥ 80% | ≥ 90% |
| 自然語言指令 | 20 條 | 50 條 |
| 指令成功率 | ≥ 85% | ≥ 95% |
| 虛構引用來源 | 0 | 0 |
| 不合法指令攔截率（測試集內） | 100% | 100% |
| 錯誤的飛行完成回報 | 0 | 0 |
| 前後端天體目錄一致性 | 100% | 100% |
| 無模型環境 | RuleBasedAgent 可正常操作 | — |
| Phase 1 回歸 | 全部通過 | — |

評估集格式（2A 由 A／C 建立）：問答 `shared/eval/qa.jsonl`（`id, question, expectedFacts[], acceptableSourceIds[], bodyId`）；指令 `shared/fixtures/agent_cases.json` 擴充（`expected: Command[] | null`，含不合法輸入）。

## 7. CI 策略

- 一般 CI（每個 PR）：只用 RuleBasedAgent 與 Mock／fixture，**不需要任何 API Key、不連外部模型**；pytest 預設排除 `llm_eval` 標記。
- 真實 LLM 評估：`pytest -m llm_eval`，在有金鑰或本機 Ollama 的電腦手動執行，結果另記於 PROJECT_STATUS（模型、日期、題數、分數），**不與 CI 結果合併**。
- 契約一致性：`server/tests/test_phase2_contracts.py` 比對 Python 與 TypeScript 的限制與列舉。

## 8. 需專案負責人決定的事項

1. **雲端資料使用**：Gemini 免費方案的內容會被 Google 用於改善產品。是否同意在此條件下開啟雲端（`ASTRO_AI_CLOUD_ENABLED=true`）？若同意，UI 是否需要告知使用者？
2. **首選雲端模型**：`gemini-3.1-flash-lite`（指定候選）或官方建議的 `gemini-3.5-flash-lite`？建議 2A 兩者實測後再定。
3. **金鑰歸屬**：誰的 Google 帳號申請 API Key？展示時的後端部署位置（本機或雲端）？
4. **Ollama 必要性**：是否要求每位成員安裝（2.5 GB）？或只在展示機安裝？
5. **自主導覽的範圍**（2C）：允許的最大步數與每步停留時間。
6. **雲端告知與同意方式**：使用者同意的呈現方式與文案（D 規劃一次性告知；UI 選擇不具授權效力，最終開關仍是後端設定）。

## 9. M0 審查處理（契約 v2.1）與 2A 開工前待辦

| 來源 | 項目 | 狀態 |
| --- | --- | --- |
| D B1 | 字數改為 code point、不拆 surrogate pair、孤立 surrogate（前端換 U+FFFD／後端 422 不再 500）、`prepareChatRequest` 位元組預算 28 KiB | 已處理（INTERFACES §12.1） |
| D B1 | 32 KiB 以實際讀入本體強制（chunked／不實 Content-Length） | 已處理（`app/ai/body_limit.py`） |
| D B2／R3 | `FallbackReason` 固定列舉、`LlmErrorCode`／`ProviderPlan.reason` 統一詞彙、`ChatErrorCode` 補 `quota-exceeded`、`payload-too-large`、映射表 | 已處理（INTERFACES §12.2） |
| D R7 | 非正常回答 `commands`／`suggestedCommands` 為空；`commands` 只限 `kind: action` | 已處理（INTERFACES §12.3） |
| B | 場景上下文、capabilities、座標區別、飛行事件相容性 | **待 B 審查**（PR #18 尚無 B 的意見） |
| C | `KnowledgeRecord`／`KnowledgePassage`／`KnowledgeBase`、`SourceRef` 追蹤、單一天體目錄、RAG 評估契約 | **待 C 審查**（PR #18 尚無 C 的意見） |

2A 正式實作前要完成的介面協調（M0 不實作）：

- **R4 具型別的 API Client**（A）：新增 `postChatResult(request, {signal, timeoutMs})`，回傳 `{ok:true, data} | {ok:false, kind:'aborted'|'timeout'|'offline'|'http'|'backend', status?, code?: ChatErrorCode, retryable}`；區分 aborted、timeout、offline、413、422、429、5xx 與後端 `ChatError`；`cancelled` 只存在於前端，不是後端錯誤碼。保留 `postChat()`。
- **R5 AI 狀態與雲端權限**（A＋專案負責人）：`GET /api/ai/status` 回報 `cloudEnabled`、各 provider `{provider, model, configured, enabled, reason?: ProviderDisabledReason, health?: 'unknown'|'ok'|'down'}`；有 API Key 只代表 `configured`，不得宣稱可用；不回傳金鑰。請求端選項只能縮減（`allowCloud?: false`），前端不能開啟雲端。雲端維持預設關閉。
- **R6 科學資料引用**（A、C；2B）：`SourceKind` 預留 `computation`；`retrievedAt` 定為 ISO-8601（日期或 UTC 時間）；`url` 可為空字串時 UI 不渲染連結；計算結果需記錄輸入（天體、時刻 JD TDB、星曆來源）。
- **R7 取消與逾時**（A、D）：`POST /api/ai/chat` 是同步端點，在執行緒池執行；**前端 abort 後後端仍會跑完目前的模型呼叫**（受 `ASTRO_LLM_TIMEOUT_S`=15 s 限制），UI 只能寫「已停止等待」。2A 規劃：每個 provider 單次逾時 15 s、同一 provider 不重試、整體降級預算 ≤ 20 s；前端逾時 25 s（大於後端預算）；舊回應以 `requestId` 比對後丟棄，不執行其指令。是否改為非同步端點並偵測斷線（避免雲端用量）於 2A 評估。
- **R8 非必要**：SSE 串流、句內引用、引用原始片段、自主導覽、多步驟場景操作，不阻擋 2A。
