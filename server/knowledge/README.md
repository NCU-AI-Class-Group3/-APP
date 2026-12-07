# Astro Map RAG 知識庫與研究保全資產

本目錄保存 Phase 2A 前置研究（`C-phase2a-prep` @ `584ff06`）已定案的靜態知識庫與模型鎖定檔；評估集已移至專案共用目錄 `shared/eval/` 作為單一正式來源（不留複本）。

## 檔案清單

| 檔案 | 說明 | 鎖定 SHA-256（前 8 碼） |
| --- | --- | --- |
| `server/knowledge/knowledge.jsonl` | 85 筆具來源與授權的天文知識紀錄（zh-TW 30、en 55） | `0a90476e` |
| `server/knowledge/manifest.json` | 知識庫摘要與分類統計 | — |
| `server/knowledge/models.lock.json` | `intfloat/multilingual-e5-small` ONNX 版本鎖定（revision `614241f`） | — |
| `shared/eval/qa.jsonl` | 72 題評估集單一正式來源（dev 36／test 36） | `62b791b7` |
| `shared/eval/SPLIT_LOCK.json` | 評估集切分與雜湊鎖定檔 | — |

## 授權與資料準則

- 每筆知識紀錄皆須對齊 `app.schemas.KnowledgeRecord`（PR #24 / Issue #19），具備 `sourceTitle`、`sourceUrl`、`retrievedAt`（合法 `YYYY-MM-DD` 或含時區 ISO-8601 時間戳）、`license`、`licenseId`、`evidence`、`version`。
- 載入器（`app.rag.loader`）嚴格採用受控授權白名單（`us-gov-public-domain`、`jpl-ssd-citation`、`naif-free-use`、`cc-by-4.0`、`own-wording`），拒絕任何 `unverified`、未核准授權或缺少來源欄位的紀錄。
- `shared/eval/qa.jsonl` 的 `test` 切分已封存，正式檢索與拒答設計完全鎖定前**不得**用於調參或提前評估。
- 術語表天體中英對照預設由 `app.rag.glossary.resolve_body_names()` 讀取 `shared/catalog/bodyCatalog.json`，並保留初始化時以 `body_names` 參數注入的介面（供 C1 接線使用）。

## 模型與本機快取（不進 Git）

- ONNX 模型檔與預計算文件向量快取均存放於 `.cache/` 或 `server/data/cache/`（已列入 `.gitignore`），不得提交進 Git。
- 下載並驗證模型：
  ```powershell
  python server/scripts/fetch_rag_model.py
  ```
- 預計算文件向量與建立本機快取：
  ```powershell
  python server/scripts/build_rag_index.py --quantization fp32
  ```

## 依賴套件版本需求（待整合統一納入 `server/requirements.txt`）

目前不直接修改共用 `server/requirements.txt`，以下為經前置研究驗證的相容版本（Python 3.13）：

| 套件 | 驗證版本 | 用途 |
| --- | --- | --- |
| `numpy` | `==2.5.5`（建議 `>=2.0,<3`） | 向量矩陣運算與快取載入 |
| `onnxruntime` | `==1.32.0`（建議 `>=1.20,<2`） | `multilingual-e5-small` ONNX CPU 推論 |
| `tokenizers` | `==0.23.3`（建議 `>=0.20,<1`） | XLM-R 快速分詞器（讀取 `tokenizer.json`） |

> 無上述套件的 CI 環境仍可完整執行知識庫載入驗證、BM25、術語表擴充、RRF 融合、模擬 Embedding、快取讀寫與失效判定以及 `KnowledgeBase` adapter 測試。
