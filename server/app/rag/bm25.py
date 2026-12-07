"""BM25 檢索器（中文字元 unigram＋bigram、英數整詞）與術語表查詢擴充。

本模組僅使用 Python 標準函式庫，無須 numpy 或 ONNX 即可於一般 CI 執行。
"""

from __future__ import annotations

import math
import re
from collections import Counter
from collections.abc import Sequence

from app.rag.glossary import DEFAULT_BODY_NAMES_ZH_EN, GLOSSARY_ZH_EN
from app.rag.models import RagHit, RagRecord

_CJK = re.compile(r"[\u3400-\u9fff\uf900-\ufaff]+")
_WORD = re.compile(r"[a-z0-9]+(?:[.,][0-9]+)*", re.IGNORECASE)
_EN_STOP = frozenset(
    "the a an of is what how does do in on at to for and or by with its it from are was be as".split()
)
_ZH_STOP = frozenset("的是有多少嗎呢什麼麼個和與在了要幾")


def tokenize(text: str, *, bigram_only: bool = False) -> list[str]:
    """將中英文混合文字切分為 BM25 token 序列。

    - 英數：轉小寫並保留含小數點／千分位數值，過濾常見英文停用詞。
    - 中文：輸出過濾停用詞後的單字（unigram，除非 bigram_only=True）以及連續雙字（bigram）。
    """
    toks = [w.lower() for w in _WORD.findall(text) if w.lower() not in _EN_STOP]
    for run in _CJK.findall(text):
        if not bigram_only:
            toks.extend(c for c in run if c not in _ZH_STOP)
        toks.extend(run[i : i + 2] for i in range(len(run) - 1))
    return toks


class BM25Retriever:
    """Okapi BM25 檢索器（與前置研究公式與預設超參數一致）。"""

    name = "bm25"

    def __init__(
        self,
        records: Sequence[RagRecord],
        *,
        k1: float = 1.2,
        b: float = 0.75,
        bigram_only: bool = False,
    ) -> None:
        self._records = tuple(records)
        self._ids = [r.id for r in self._records]
        self._by_id = {r.id: r for r in self._records}
        self.bigram_only = bigram_only
        self.k1 = k1
        self.b = b

        self._tf = [Counter(tokenize(r.document_text(), bigram_only=bigram_only)) for r in self._records]
        self._doc_lens = [sum(tf.values()) for tf in self._tf]
        n = len(self._records)
        self._avg_len = (sum(self._doc_lens) / n) if n else 0.0

        df: Counter[str] = Counter()
        for tf in self._tf:
            for term in tf:
                df[term] += 1
        self._idf = {t: math.log(1.0 + (n - f + 0.5) / (f + 0.5)) for t, f in df.items()}

    def search(self, query: str, k: int = 10) -> list[RagHit]:
        if k <= 0 or not self._records or self._avg_len <= 0:
            return []
        q_tokens = tokenize(query, bigram_only=self.bigram_only)
        if not q_tokens:
            return []

        scored: list[tuple[float, int]] = []
        for idx, tf in enumerate(self._tf):
            score = 0.0
            doc_len = self._doc_lens[idx]
            denom_base = self.k1 * (1.0 - self.b + self.b * doc_len / self._avg_len)
            for term in q_tokens:
                freq = tf.get(term)
                if freq:
                    score += self._idf[term] * freq * (self.k1 + 1.0) / (freq + denom_base)
            if score > 0.0:
                scored.append((score, idx))

        scored.sort(key=lambda item: (-item[0], self._ids[item[1]]))
        return [
            RagHit(
                id=self._ids[idx],
                score=float(score),
                retriever=self.name,
                record=self._records[idx],
            )
            for score, idx in scored[:k]
        ]


class ExpandedBM25Retriever(BM25Retriever):
    """以天文術語表與天體名稱對照擴充查詢的 BM25（只擴充查詢，不修改索引）。"""

    name = "bm25+glossary"

    def __init__(
        self,
        records: Sequence[RagRecord],
        *,
        glossary: dict[str, str] | None = None,
        body_names: dict[str, str] | None = None,
        k1: float = 1.2,
        b: float = 0.75,
        bigram_only: bool = False,
    ) -> None:
        super().__init__(records, k1=k1, b=b, bigram_only=bigram_only)
        merged = {
            **(GLOSSARY_ZH_EN if glossary is None else glossary),
            **(DEFAULT_BODY_NAMES_ZH_EN if body_names is None else body_names),
        }
        self._terms = sorted(merged.items(), key=lambda x: (-len(x[0]), x[0]))

    def expand(self, query: str) -> str:
        """若查詢含中文術語或天體名，附加對應英文詞彙。"""
        extra = [en for zh, en in self._terms if zh in query]
        return f"{query} {' '.join(extra)}" if extra else query

    def search(self, query: str, k: int = 10) -> list[RagHit]:
        return super().search(self.expand(query), k=k)
