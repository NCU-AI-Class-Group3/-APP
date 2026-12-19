"""教學評量批改（Batch K2）。題目為測試自建的合成題，不含教師題庫內容。"""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.assessment.grader import choice_options, convert, grade, normalize_unit, parse_quantity
from app.assessment.router import KeyStore, get_key_store, load_keys
from app.main import create_app

NUMERIC = {
    "id": "T-CALC-01", "type": "calculation", "answer": "47.0 deg", "explanation": "合成題解析",
    "numeric_answer": {"value": 47.0, "unit": "deg", "absolute_tolerance": 0.5},
    "grading": {"max_points": 4, "criteria": [{"criterion": "公式"}, {"criterion": "單位"}]},
}
BASIC = {
    "id": "T-BASIC-01", "type": "basic", "answer": "太陽風", "explanation": "合成題解析",
    "common_errors": [{"answer": "太陽光壓", "feedback": "把粒子流與輻射壓混為一談"}],
    "grading": {"max_points": 2, "criteria": [{"criterion": "概念正確"}]},
}
OPEN = {"id": "T-OPEN-01", "type": "open", "answer": "（開放）", "explanation": "x", "grading": {"max_points": 5, "criteria": [{"criterion": "論證"}]}}


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("47.0 deg", (47.0, "deg")), ("47°", (47.0, "deg")), ("4.3e-12 J", (4.3e-12, "j")),
        ("4.3×10^-12 焦耳", (4.3e-12, "j")), ("1.5 x 10^8 km", (1.5e8, "km")), ("答案是 -3.2 nT", (-3.2, "nt")),
        ("1,234.5 m", (1234.5, "m")), ("3,5 h", (3.5, "h")), ("0.25", (0.25, None)), ("１２ 公里", (12.0, "km")),
        ("1361 W/m^2", (1361.0, "w/m2")),
    ],
)
def test_parse_quantity(text: str, expected: tuple[float, str | None]) -> None:
    got = parse_quantity(text)
    assert got is not None
    assert got[0] == pytest.approx(expected[0], rel=1e-12)
    assert got[1] == expected[1]


def test_parse_quantity_rejects_text_without_number() -> None:
    assert parse_quantity("不知道") is None


def test_unit_conversion() -> None:
    assert convert(1.0, "au", "km") == pytest.approx(149_597_870.7)
    assert convert(180.0, "deg", "rad") == pytest.approx(3.141592653589793)
    assert convert(2.0, "h", "min") == pytest.approx(120.0)
    assert convert(1.0, "g", "nt") == pytest.approx(1e5)
    assert convert(1.0, "km", "s") is None
    assert convert(1.0, "furlong", "m") is None
    assert normalize_unit("  ") is None


def test_numeric_within_and_outside_tolerance() -> None:
    assert grade(NUMERIC, "47.4 deg").result == "correct"
    assert grade(NUMERIC, "47.5 deg").result == "correct"  # 邊界含在內
    assert grade(NUMERIC, "47.6 deg").result == "incorrect"
    assert grade(NUMERIC, "47.4 deg").score == 4


def test_numeric_unit_conversion_missing_and_mismatch() -> None:
    assert grade(NUMERIC, "0.8203 rad").result == "correct"
    missing = grade(NUMERIC, "47.0")
    assert (missing.result, missing.score, missing.expected_unit) == ("unit_missing", 0, "deg")
    assert grade(NUMERIC, "47.0 km").result == "unit_mismatch"
    assert grade(NUMERIC, "四十七度").result == "unparseable"


def test_dimensionless_answer_needs_no_unit() -> None:
    q = {**NUMERIC, "numeric_answer": {"value": 0.25, "unit": "1", "absolute_tolerance": 0.01}}
    assert grade(q, "0.25").result == "correct"
    assert grade(q, "25 %").result == "correct"


def test_short_answer_is_conservative() -> None:
    assert grade(BASIC, "是太陽風造成的").result == "correct"
    wrong = grade(BASIC, "太陽光壓")
    assert wrong.result == "incorrect" and "輻射壓" in wrong.feedback
    unsure = grade(BASIC, "某種帶電粒子")
    assert unsure.result == "needs_review" and unsure.rubric == ["概念正確"]
    assert grade(OPEN, "任何內容").result == "needs_review"
    assert grade(BASIC, "   ").result == "unparseable"


def test_choice_mode_is_exact_and_deterministic() -> None:
    opts = choice_options(BASIC)
    assert sorted(opts) == sorted(["太陽風", "太陽光壓"]) and opts == choice_options(BASIC)
    assert grade(BASIC, "太陽風", as_choice=True).result == "correct"
    assert grade(BASIC, "太陽光壓", as_choice=True).result == "incorrect"


@pytest.fixture
def keys_dir(tmp_path: Path) -> Path:
    (tmp_path / "M1.json").write_text(json.dumps([NUMERIC, BASIC, OPEN], ensure_ascii=False), encoding="utf-8")
    (tmp_path / "M2.json").write_text("{not json", encoding="utf-8")
    return tmp_path


def _client(store: KeyStore) -> TestClient:
    app = create_app()
    app.dependency_overrides[get_key_store] = lambda: store
    return TestClient(app)


def test_api_unconfigured_degrades() -> None:
    client = _client(load_keys(None))
    status = client.get("/api/assessment/status").json()
    assert status["available"] is False and status["questionCount"] == 0 and status["reason"]
    assert client.post("/api/assessment/grade", json={"questionId": "T-CALC-01", "answer": "1"}).status_code == 503
    assert client.get("/api/assessment/options/T-BASIC-01").status_code == 503


def test_api_grades_and_never_lists_answers(keys_dir: Path) -> None:
    client = _client(load_keys(keys_dir))
    assert client.get("/api/assessment/status").json() == {"available": True, "questionCount": 3, "reason": None}
    r = client.post("/api/assessment/grade", json={"questionId": "T-CALC-01", "answer": "47.2 deg"})
    assert r.status_code == 200
    body = r.json()
    assert body["result"] == "correct" and body["maxScore"] == 4 and body["expectedUnit"] == "deg" and body["explanation"] == "合成題解析"
    assert "answer" not in body and "numericAnswer" not in body
    # 無法解析時不洩漏解析
    assert client.post("/api/assessment/grade", json={"questionId": "T-CALC-01", "answer": "?"}).json()["explanation"] == ""
    assert client.get("/api/assessment/options/T-BASIC-01").json()["options"] == choice_options(BASIC)
    assert client.get("/api/assessment/options/T-CALC-01").json()["options"] == []
    assert client.post("/api/assessment/grade", json={"questionId": "NOPE", "answer": "1"}).status_code == 404
    assert client.post("/api/assessment/grade", json={"questionId": "../x", "answer": "1"}).status_code == 422
    assert client.post("/api/assessment/grade", json={"questionId": "T-CALC-01", "answer": "x" * 501}).status_code == 422
    # 沒有列出整份題庫的端點
    paths = [p for p in client.get("/openapi.json").json()["paths"] if p.startswith("/api/assessment")]
    assert sorted(paths) == ["/api/assessment/grade", "/api/assessment/options/{question_id}", "/api/assessment/status"]
