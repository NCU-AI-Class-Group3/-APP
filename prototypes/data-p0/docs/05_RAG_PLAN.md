# 05 — RAG 天文知識庫規劃（C 負責資料與檢索；LLM／Agent 由 A 負責）

## 範圍

C 提供：語料收集與清理 → 切分 → Metadata → 索引（關鍵字＋向量）→ `search()` 介面＋引用資訊。
C **不**負責：LLM Provider、Prompt、Agent 工具呼叫、對話 UI。

## 1. 語料來源（優先順序）

| 層級 | 來源 | 授權狀態 | 用法 |
|---|---|---|---|
| A. 結構化事實卡 | 本專案管線 JSON（NAIF、Horizons、Exoplanet Archive） | 依各來源（見 01） | **數值問題唯一依據**；由程式生成文字，不複製文章 |
| B. NASA 科普頁 | science.nasa.gov 行星概況 | ⚠ NASA 自製文字一般可用、需標示來源；頁面中第三方圖文除外——**每頁需確認** | 概念說明 |
| C. JPL SSD／NAIF 文件 | 時間尺度、座標系說明 | ⚠ 需逐頁確認 | 技術名詞解釋 |
| D. ESA 頁面 | Gaia 等 | ⚠ ESA 內容授權各異，預設不收 | 視需要 |

原則：不爬整站；每份文件記錄 URL、擷取日、授權判斷與判斷依據；無法確認授權者不收錄。

## 2. 清理與標準化

HTML → 純文字（移除導覽、頁尾、圖說版權列）、Unicode NFC、全形半形統一、數字與單位保留原樣、移除追蹤參數。保存原文 hash 以偵測更新。

## 3. 切分

- 事實卡：一個天體 × 主題（物理／自轉公轉／資料限制）一個 chunk。
- 文章：依標題階層切分，目標 300–500 中文字、重疊約 15%。
- **每個 chunk 以天體名稱開頭（contextual header）**——PoC 實測：沒有這一步時系外行星公轉問題完全檢索不到；加上後 Recall@3 由 0.857 → 1.000。

## 4. Metadata

`chunk_id, body_id, category, system_id, topic, lang, sources[{id,title,url,retrieved_at,license}], precision_class, data_updated_at, content_hash`

## 5. 檢索方案

| 元件 | 建議（免費／本機） | 狀態 |
|---|---|---|
| 關鍵字 | BM25（中文字元 bigram＋英數整詞） | ✅ PoC 已實作 |
| Embedding | 多語模型，候選 `BAAI/bge-m3`、`intfloat/multilingual-e5-small`（較小） | ⚠ 僅研究，未下載測試 |
| 向量庫 | 小規模（< 10 萬 chunk）：SQLite + `sqlite-vec` 或 FAISS / Chroma 本機 | ⚠ 僅研究 |
| 混合 | BM25 與向量分數 Reciprocal Rank Fusion | ⚠ 規劃 |
| 重排 | 選用 `bge-reranker` | ⚠ 規劃 |

選型理由：繁中問題（「木星有多重」）與語料用詞（「質量」）不同時，純 BM25 會漏，需 embedding；而天體名、編號（TRAPPIST-1 e）用 BM25 最穩，故採混合。

## 6. PoC 實測（`scripts/eval_rag_poc.py`）

14 題人工標註、39 個 chunk：**Recall@1 = 0.786，Recall@3 = 1.000，MRR = 0.869**。
未排第一的 3 題都屬「同天體不同主題」的排序問題（例：「木星有多重」排到第 3）——是同義詞問題，正是 embedding 能補的部分。
限制：題數極少、語料由我們自己生成，**不能代表正式系統表現**；Phase 3 需擴充到 ≥100 題並加入無答案題。

## 7. 防止捏造

1. 數值類問題只能引用事實卡 chunk（`precision_class` 非 `display_only`）。
2. `search()` 回傳分數；低於門檻回傳空結果，Agent 應回答「資料庫無此資訊」（PoC 中無關問題回傳 0 筆）。
3. 每個答案必須附 `sources[].url` 與 `retrieved_at`；近似模型結果必須附「近似」標示。
4. 評估集加入「誘導題」（例：不存在的衛星），檢查拒答率。
5. 資料更新：重跑管線 → 比對 `content_hash` → 只重建變更 chunk；索引記錄版本與建立時間。

## 8. 提供給 A 的介面（提案）

```ts
search(query: string, opts?: { k?: number; body_id?: string; category?: string; min_score?: number })
  : Promise<{ chunk_id: string; score: number; text: string;
              metadata: { body_id: string; sources: SourceRef[]; precision_class: string; data_updated_at: string } }[]>
```
後端實作形式（Python 服務 / Node 函式 / HTTP endpoint）由 A 決定。
