# Phase 2A LLM 客戶端與降級：交接（C）

分支 `feature/backend-p2a-llm`。本輪只新增檔案，未改 `agent.py`／`config.py`／`llm.py`／`schemas.py`／RAG／前端／CI。

## 新增
| 檔案 | 內容 |
| --- | --- |
| `server/app/ai/providers/gemini.py` | `GeminiClient`：REST `generateContent`；金鑰在 `x-goog-api-key` 標頭；結構化輸出用 `responseJsonSchema` |
| `server/app/ai/providers/ollama.py` | `OllamaClient`：`/api/chat`、`stream=false`、`format=<schema>`、`think=false` |
| `server/app/ai/providers/_common.py` | 錯誤分類、輕量 JSON Schema 驗證、輸出 token 夾限（≤2048）、回應 ≤256 KiB |
| `server/app/ai/fallback.py` | `FallbackChain`／`build_fallback_chain(settings)`；`FallbackOutcome` |
| `server/tests/test_llm_providers.py`、`test_llm_fallback.py` | 73 項，全用 `httpx.MockTransport`／假時鐘 |

## 行為
- 錯誤映射：429→`rate-limited`（內文含 PerDay／free_tier／billing 等→`quota-exceeded`）、402→`quota-exceeded`、401/403/404→`unavailable`（retryable=False）、5xx→`unavailable`、408/504／`httpx.TimeoutException`／總耗時超過 `timeout_s`→`timeout`、連線失敗→`unavailable`、非 JSON／缺欄位／不符 schema／被截斷（MAX_TOKENS、`done_reason=length`）／被安全封鎖→`invalid-response`。
- `LlmError.message` 僅含固定文字（如 `gemini rate-limited`），不含回應本文、URL、金鑰；`__cause__` 已切斷。`GeminiClient.__repr__` 不含金鑰。
- 降級：依 `plan_providers` 順序；停用者記錄原因並跳過；同一 provider 不重試。每個 provider 逾時 = `min(request.timeout_s, 15, 剩餘預算)`；整體預算 20 s；剩餘 < 1 s 不再呼叫（記為 `timeout`）。最壞情況總耗時 = 20 s。
- `FallbackOutcome.result is None` ⇒ 呼叫端改用 `RuleBasedAgent`；`fallback_reason` = 第一個失敗／停用 provider 的原因（對應 `ModelInfo.fallback_reason`）；`attempts` 供日誌。
- 預設設定（雲端關閉、無 Ollama URL）不建立任何客戶端、不發出 HTTP。

## 待整合（Haiku／D）
1. `llm.get_llm_clients` 仍回傳 `[]`。`agent.py` 改呼叫 `build_fallback_chain(settings).generate(LlmRequest(...))`；`result is None` 走 RuleBasedAgent，`model.fallback = outcome.fallback`、`fallbackReason = outcome.fallback_reason`。全部（含規則式）失敗才用 `chat_error_from_llm`。
2. `config.py` 建議新增 `llm_total_budget_s: float = 20.0`（目前為 `fallback.TOTAL_BUDGET_S`）及 `.env.example` 對應項；`llm_timeout_s` 已被當作單次 provider 逾時。
3. **依賴**：`httpx>=0.28,<1` 目前只在 `requirements-dev.txt`，執行期需移到 `requirements.txt`。
4. `agent.py` 是同步呼叫，最壞阻塞 20 s；前端逾時需 > 20 s（PLAN §9 R7 的 25 s）。
5. LLM 回應的引用 id 驗證、`answerStatus` 判定屬 RAG／agent 整合，本模組只保證 JSON 結構符合 `response_schema`。
6. Gemini 的 `responseJsonSchema` 與模型名稱（`gemini-3.1-flash-lite` vs `3.5-flash-lite`）未以真實 API 驗證（未授權付費／雲端呼叫）；需有人在授權下以 `llm_eval` 標記實測。Ollama 同樣未連真實本機服務。
