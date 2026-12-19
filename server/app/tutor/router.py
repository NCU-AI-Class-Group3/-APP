"""場景感知教學助手 API（Batch K）：/api/tutor/*。

- POST /tutor/ask：場景快照＋問題 → 回答、事實、段落、建議動作（本機模型；失敗降級為規則式）。
- POST /tutor/quiz：依場景／模組出一題原創練習題（不含答案）。
- POST /tutor/quiz/grade：批改；提示逐步揭露，解析只在答對或用完提示後回傳。
- GET  /tutor/status：本機模型設定與教材數量（不連線、不含任何金鑰）。
練習題不是教師題庫的正式評量；正式批改仍走 /api/assessment/*（私有題庫）。
"""

from __future__ import annotations

import random
import threading
from collections import OrderedDict
from functools import cache
from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import Field

from app.ai.fallback import build_fallback_chain
from app.config import get_settings
from app.tutor import quiz
from app.tutor.scene import SceneSnapshot, _Model
from app.tutor.service import AskRequest, AskResponse, TutorService

router = APIRouter(prefix="/tutor", tags=["tutor"])


@cache
def get_tutor() -> TutorService:
    settings = get_settings()
    try:
        from app.rag.knowledge import get_knowledge_base

        kb = get_knowledge_base()
    except Exception:  # noqa: BLE001 - 知識庫不可用時仍可回答場景問題
        kb = None
    return TutorService(kb, build_fallback_chain(settings), settings)


@router.post("/ask", response_model=AskResponse, response_model_by_alias=True, response_model_exclude_none=True)
def ask(req: AskRequest) -> AskResponse:
    return get_tutor().ask(req)


@router.get("/status")
def status() -> dict[str, Any]:
    return {**get_tutor().status(), "templates": len(quiz.TEMPLATES), "modules": sorted({t.module_id for t in quiz.TEMPLATES})}


@router.post("/warm")
def warm() -> dict[str, Any]:
    """開始在背景載入本機模型（助手面板打開時呼叫）。"""
    return {"state": get_tutor().warm()}


class QuizRequest(_Model):
    scene: SceneSnapshot | None = None
    module_id: str | None = Field(default=None, pattern=r"^M[1-8]$")
    concept_id: str | None = Field(default=None, max_length=24)
    template_id: str | None = Field(default=None, max_length=32)
    level: Literal["basic", "advanced", "derivation"] = "basic"
    exclude: list[str] = Field(default_factory=list, max_length=16)
    seed: int | None = Field(default=None, ge=0, le=2**31)
    #: true＝同概念的變式題（不沿用場景參數）
    variant: bool = False


class QuizResponse(_Model):
    token: str
    template_id: str
    module_id: str
    concept_id: str
    level: str
    title: str
    prompt: str
    kind: str
    unit: str | None = None
    options: list[str] = []
    hint_count: int
    page: str | None = None
    source_ids: list[str] = []
    scene_based: bool
    #: 練習題（非正式評量）
    practice: bool = True
    #: 變式題：同概念、數字與原實驗不同（不取材自目前場景）
    variant: bool = False
    stamp: dict[str, Any] = {}


@router.post("/quiz", response_model=QuizResponse, response_model_by_alias=True, response_model_exclude_none=True)
def make_quiz(req: QuizRequest) -> QuizResponse:
    rng = random.Random(req.seed)
    scene = None if req.variant else req.scene
    if scene is not None and scene.event is not None and not scene.event.hits_earth:
        # 沒有掃過地球的事件：它的數值沒有作用在地球上，不拿來出「抵達地球」的場景題，改出獨立題目
        scene = scene.model_copy(update={"event": None, "comparison": None})
    if req.template_id:
        tpl = next((t for t in quiz.TEMPLATES if t.id == req.template_id), None)
        if tpl is None:
            raise HTTPException(status_code=404, detail="Unknown template")
    else:
        tpl = quiz.choose(scene, req.module_id, req.level, req.exclude, rng, req.concept_id)
    params = tpl.params(scene, rng)
    if not req.variant:
        params.pop("var", None)  # 「變式」只在使用者要求同概念換數字時標示
    built = tpl.build(params)
    s = req.scene
    used_scene = scene is not None and tpl.scene_based and (scene.event is not None or tpl.id == "m1-light-time")
    # 建題快照：題目鎖住的事件、A／B 身分與目前顯示、時間、終點距離與契約版本（批改只用 token 內的參數）
    stamp: dict[str, Any] = {} if s is None else {"v": s.version, "jd": s.jd_tdb, "focus": s.focus_id, "page": s.page, **({"event": s.event.id, "t": s.event.t_s} if s.event else {})}
    if s is not None and s.event is not None and used_scene:
        stamp["contract"] = quiz.EVENT_CONTRACT
        if s.event.earth_distance_rsun is not None:
            stamp["earthRsun"] = s.event.earth_distance_rsun
        if s.comparison is not None:
            c = s.comparison
            stamp["ab"] = {"a": c.a_event_id, "b": c.b_event_id, "shown": quiz.active_run(c, s.event), "key": c.changed_key}
    if req.variant:
        stamp["variant"] = True
    return QuizResponse(
        token=quiz.make_token(tpl.id, params, stamp), template_id=tpl.id, module_id=tpl.module_id, concept_id=tpl.concept_id, level=tpl.level,
        title=tpl.title, prompt=built.prompt, kind=built.kind, unit=quiz.UNIT_LABEL.get(built.unit, built.unit) if built.unit else None,
        options=list(built.options), hint_count=len(built.hints), page=tpl.page, source_ids=list(tpl.source_ids), scene_based=used_scene, variant=bool(req.variant), stamp=stamp,
    )


class GradeRequest(_Model):
    token: str = Field(min_length=8, max_length=2000)
    answer: str = Field(max_length=200)
    attempt: int = Field(default=1, ge=1, le=9)
    #: 同一次送出的識別碼；重送會得到同一個結果（不重複計分）
    submission_id: str = Field(min_length=4, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")


class GradeResponse(_Model):
    submission_id: str
    template_id: str
    module_id: str
    concept_id: str
    result: str
    feedback: str
    hint: str | None = None
    reveal: bool
    explanation: str | None = None
    correct_text: str | None = None
    duplicate: bool = False
    practice: bool = True


_SEEN: OrderedDict[str, GradeResponse] = OrderedDict()
_LOCK = threading.Lock()


@router.post("/quiz/grade", response_model=GradeResponse, response_model_by_alias=True)
def grade_quiz(req: GradeRequest) -> GradeResponse:
    with _LOCK:
        prev = _SEEN.get(req.submission_id)
    if prev is not None:
        return prev.model_copy(update={"duplicate": True})
    parsed = quiz.read_token(req.token)
    if parsed is None:
        raise HTTPException(status_code=400, detail="Invalid quiz token")
    tpl, params, _ = parsed
    g = quiz.grade(tpl, params, req.answer, req.attempt)
    resp = GradeResponse(
        submission_id=req.submission_id, template_id=tpl.id, module_id=tpl.module_id, concept_id=tpl.concept_id, result=g.result,
        feedback=g.feedback, hint=g.hint, reveal=g.reveal, explanation=g.explanation, correct_text=g.correct_text,
    )
    if g.result != "unparseable":
        with _LOCK:
            _SEEN[req.submission_id] = resp
            while len(_SEEN) > 2000:
                _SEEN.popitem(last=False)
    return resp
