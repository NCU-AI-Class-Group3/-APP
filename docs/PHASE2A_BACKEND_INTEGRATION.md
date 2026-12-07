# Phase 2A 後端整合（C，`feature/backend-p2a`）

基準 `d3ec9c9`。納入 #21 `309d86f`、#23 `ed455ec`、#22 `cb27702`、#25 `9fef84e`（天體目錄）。

## 流程
- 明確場景指令 → 規則式處理（不呼叫模型）。
- 科學問題 → 檢索（k=5）→ 證據規則找不到能支持的段落 → `insufficient-evidence`（不呼叫模型）
  → Gemini → Ollama →（失敗／停用）規則式。單次逾時 `ASTRO_LLM_TIMEOUT_S`、整體 `ASTRO_LLM_TOTAL_BUDGET_S`（20 s）。
- 只把通過證據規則的段落送給模型；模型輸出 `{sufficient, answer, citations}`。引用必須是送出的段落 id，回答中的阿拉伯數字必須出現在引用段落（容許 0.5% 四捨五入），否則 `invalid-response` 並降級。
- 混合請求（操作＋問題）：維持 `kind=action`／`answered`（契約會清除非正常回答的指令），回覆分列「操作」與「科學問題（未回答）」。
- 多輪追問只從歷史取天體名稱，不串接原文。
- provider 呼叫以背景執行緒串流接收，總逾時與 256 KiB 上限在接收中生效。
- `allowCloud=false` 略過 Gemini；`true` 不會開啟停用的雲端。
- 雲端授權不追溯：Gemini 只收到本次訊息與知識庫段落，永不收到 `history`；需靠歷史判斷主題的追問不使用雲端（`fallbackReason=cloud-disabled`）。Ollama 仍收到完整歷史。
- 證據規則（`app/ai/evidence.py`，規則式與 LLM 共用）：主題一致＋屬性詞＋問題其餘實質詞彙都出現在段落。
- `GET /api/ai/status`：設定＋最近一次實際呼叫結果，不主動探測。

## 依賴
- `requirements.txt`：新增 `httpx`。
- `requirements-rag.txt`（選用）：`numpy`、`onnxruntime`、`tokenizers`；未安裝或無模型時自動 BM25。

## 限制
- 指令與問題同句時，問題部分只由規則式回答，不呼叫模型。
- 詞彙覆蓋規則偏嚴：換句話說的問法（含跨語言主題詞）可能被拒答，連 LLM 路徑也是；放寬需以 dev 集量測。
- 數字檢查不涵蓋中文數字與非數值敘述，引用相關不等於每句話都被支持。
- 逾時後背景連線在下一個區塊或分段逾時才結束。
- 因此雲端回答沒有多輪脈絡。「本機」以 provider 名稱判定：若 `ASTRO_OLLAMA_BASE_URL` 指向遠端主機或使用 Ollama 雲端模型，歷史仍會離開本機，部署時不得如此設定。
- 證據規則與口語詞未以評估集量測；回歸題為自訂，封存 test 集未使用。
- `tests/conftest.py` 讓既有測試使用 `rag_mode=fixture`（示範知識庫），因 `test_contracts.py` 斷言該 fixture 的數值；正式知識庫行為由 `test_ai_service.py` 驗證。
- 真實 Gemini、Ollama、ONNX 路徑未在本分支執行過；Playwright E2E 未在本機執行。
- 模型回答是否真的被引用段落支持，目前只驗證 id，未做內容查核（待 test 評估）。

## 待辦
- #26 與本分支在 `server/tests/test_contracts.py` 衝突：解衝突時保留 #25 的正式十天體嚴格驗證（不接受 Mock 四天體分支）。試合併依此解法 pytest 336 passed。
- D：`web/e2e` 逾時顯示、`allowCloud` UI、`/api/ai/status` 顯示。
- 設定與評估鎖定後，才對封存 test 集評估一次。

## 提案（待 D 定案，未實作）：讓雲端取得「已授權」的歷史
- A（建議）：`ChatTurn` 加選填 `cloudAllowed?: boolean`，缺省視為 false；前端在送出當下依該次勾選標記 user 與 assistant 兩則，後端只把標記為 true 的歷史送雲端。無狀態、向後相容。限制：後端信任前端標記。
- B：維持現狀（雲端永不收歷史），不改契約。
- 不建議以單一請求層旗標授權整段歷史：違反不追溯原則。
