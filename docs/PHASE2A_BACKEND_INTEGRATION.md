# Phase 2A 後端整合（C，`feature/backend-p2a`）

基準 `d3ec9c9`。納入 #21 `309d86f`、#23 `ed455ec`、#22 `cb27702`。#25（天體目錄）尚未納入。

## 流程
- 明確場景指令 → 規則式處理（不呼叫模型）。
- 科學問題 → 檢索（k=5）→ 無結果或缺少提及的天體 → `insufficient-evidence`（不呼叫模型）
  → Gemini → Ollama →（失敗／停用）規則式。單次逾時 `ASTRO_LLM_TIMEOUT_S`、整體 `ASTRO_LLM_TOTAL_BUDGET_S`（20 s）。
- 模型輸出 `{sufficient, answer, citations}`；引用必須是本次送出的段落 id，否則視為 `invalid-response` 並降級。
- `allowCloud=false` 略過 Gemini；`true` 不會開啟停用的雲端。
- 規則式回答須通過證據規則（`app/ai/evidence.py`）：天體一致＋屬性詞，否則拒答。
- `GET /api/ai/status`：設定＋最近一次實際呼叫結果，不主動探測。

## 依賴
- `requirements.txt`：新增 `httpx`。
- `requirements-rag.txt`（選用）：`numpy`、`onnxruntime`、`tokenizers`；未安裝或無模型時自動 BM25。

## 限制
- 指令與問題同句時，問題部分只由規則式回答，不呼叫模型。
- 證據規則偏向拒答（前置研究 dev 量測值有限）；本次另補「多大／多遠／多熱／週期」口語詞，未重新量測，封存 test 集未使用。
- `tests/conftest.py` 讓既有測試使用 `rag_mode=fixture`（示範知識庫），因 `test_contracts.py` 斷言該 fixture 的數值；正式知識庫行為由 `test_ai_service.py` 驗證。
- 真實 Gemini、Ollama、ONNX 路徑未在本分支執行過；Playwright E2E 未在本機執行。
- 模型回答是否真的被引用段落支持，目前只驗證 id，未做內容查核（待 test 評估）。

## 待辦
- #25 通過 CI 後納入（本機試合併：無衝突，pytest 278 passed、0 xfailed）。其 E2E 目前失敗於 `tests/smoke` S1（斷言舊 Mock 天體清單），需 D 協調。
- D：`web/e2e` 逾時顯示、`allowCloud` UI、`/api/ai/status` 顯示。
- 設定與評估鎖定後，才對封存 test 集評估一次。
