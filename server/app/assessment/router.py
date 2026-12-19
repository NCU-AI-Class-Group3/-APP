"""教學評量 API（Batch K2）：/api/assessment/*。

教師題庫（Education Pack 的 assessments/M1…M8.json，含答案）由 `ASTRO_ASSESSMENT_KEYS_DIR` 指定的私有目錄載入；
未設定或讀不到時，狀態端點回報 available=false，批改端點回 503，前端改用自我檢核模式。
沒有任何端點會列出整份題庫或在作答前回傳答案；解析只隨單題批改結果回傳。
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from app.assessment.grader import Grade, choice_options, grade
from app.config import get_settings

router = APIRouter(prefix="/assessment", tags=["assessment"])


class _Model(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class AssessmentStatus(_Model):
    available: bool
    question_count: int
    reason: str | None = None


class GradeRequest(_Model):
    question_id: str = Field(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9_-]+$")
    answer: str = Field(max_length=500)
    as_choice: bool = False


class GradeResponse(_Model):
    question_id: str
    result: str
    score: float
    max_score: float
    feedback: str
    #: 解析（作答後才回傳）
    explanation: str
    expected_unit: str | None = None
    rubric: list[str] = []


class OptionsResponse(_Model):
    question_id: str
    #: 空陣列＝此題不提供選項模式（計算題、實作題、開放題）
    options: list[str]


class KeyStore:
    def __init__(self, questions: dict[str, dict[str, Any]], reason: str | None = None) -> None:
        self.questions = questions
        self.reason = reason


def load_keys(directory: Path | None) -> KeyStore:
    if directory is None:
        return KeyStore({}, "未設定 ASTRO_ASSESSMENT_KEYS_DIR（教師題庫為私有資料，不隨程式散布）")
    if not directory.is_dir():
        return KeyStore({}, "教師題庫目錄不存在")
    questions: dict[str, dict[str, Any]] = {}
    for path in sorted(directory.glob("M*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        for q in data if isinstance(data, list) else []:
            if isinstance(q, dict) and isinstance(q.get("id"), str) and "answer" in q:
                questions[q["id"]] = q
    return KeyStore(questions, None if questions else "教師題庫目錄內沒有可用的題目檔")


@lru_cache(maxsize=1)
def _cached(directory: str | None) -> KeyStore:
    return load_keys(Path(directory) if directory else None)


def get_key_store() -> KeyStore:
    d = get_settings().assessment_keys_dir
    return _cached(str(d) if d else None)


Store = Annotated[KeyStore, Depends(get_key_store)]


@router.get("/status", response_model=AssessmentStatus, response_model_by_alias=True)
def status(store: Store) -> AssessmentStatus:
    return AssessmentStatus(available=bool(store.questions), question_count=len(store.questions), reason=store.reason)


def _question(store: KeyStore, question_id: str) -> dict[str, Any]:
    if not store.questions:
        raise HTTPException(status_code=503, detail=store.reason or "教師題庫不可用")
    q = store.questions.get(question_id)
    if q is None:
        raise HTTPException(status_code=404, detail="Unknown question")
    return q


@router.get("/options/{question_id}", response_model=OptionsResponse, response_model_by_alias=True)
def options(question_id: str, store: Store) -> OptionsResponse:
    q = _question(store, question_id)
    auto = q.get("type") in ("basic", "reasoning") and "numeric_answer" not in q
    return OptionsResponse(question_id=question_id, options=choice_options(q) if auto else [])


@router.post("/grade", response_model=GradeResponse, response_model_by_alias=True)
def grade_answer(body: GradeRequest, store: Store) -> GradeResponse:
    q = _question(store, body.question_id)
    g: Grade = grade(q, body.answer, as_choice=body.as_choice)
    return GradeResponse(
        question_id=body.question_id, result=g.result, score=g.score, max_score=g.max_score, feedback=g.feedback,
        explanation=str(q.get("explanation", "")) if g.result != "unparseable" else "", expected_unit=g.expected_unit, rubric=g.rubric,
    )
