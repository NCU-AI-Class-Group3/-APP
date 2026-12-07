"""API 契約測試：確保端點格式與 web/src/contracts 一致（camelCase、必要欄位）。"""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.ai.router import get_agent
from app.fixtures import load_fixture
from app.main import app
from app.schemas import ChatRequest

client = TestClient(app)
REPO = Path(__file__).resolve().parents[2]


def test_bodies_endpoint_returns_catalog_in_camel_case() -> None:
    res = client.get("/api/bodies")
    assert res.status_code == 200
    data = res.json()
    ids = [b["id"] for b in data["bodies"]]
    assert data["source"] in {"mock-static-j2000", "shared-catalog"}
    if data["source"] == "shared-catalog":
        catalog = json.loads((REPO / "shared" / "catalog" / "bodyCatalog.json").read_text(encoding="utf-8"))
        expected_ids = [b["id"] for b in catalog["bodies"]]
    else:
        expected_ids = [b["id"] for b in load_fixture("bodies")["bodies"]]
    assert ids == expected_ids
    earth = next(body for body in data["bodies"] if body["id"] == "earth")
    assert {"parentId", "meanRadiusKm", "gmKm3S2", "naifId"} <= earth.keys()
    assert earth["name"] == {"en": "Earth", "zhTW": "地球"}


def test_ephemeris_endpoint() -> None:
    res = client.get("/api/ephemeris", params={"body": "earth", "jdTdb": 2451545.0})
    assert res.status_code == 200
    data = res.json()
    assert data["frame"] == "ICRF" and data["centerId"] == "sun"
    assert data["positionKm"]["y"] == pytest.approx(132755388)
    assert data["epochJdTdb"] == 2451545.0


def test_ephemeris_unknown_body_is_404() -> None:
    assert client.get("/api/ephemeris", params={"body": "pluto", "jdTdb": 0}).status_code == 404


def test_knowledge_search_returns_sources() -> None:
    data = client.get("/api/knowledge/search", params={"q": "火星有多大", "k": 2}).json()
    assert data["passages"][0]["bodyId"] == "mars"
    assert data["passages"][0]["sourceUrl"].startswith("https://")


@pytest.mark.parametrize("case", load_fixture("agent_cases")["cases"], ids=lambda c: c["input"])
def test_agent_matches_shared_cases(case: dict) -> None:
    res = get_agent().chat(ChatRequest(message=case["input"]))
    got = [c.model_dump(by_alias=True) for c in res.commands]
    assert got == (case["expected"] or [])


def test_chat_endpoint_shape() -> None:
    data = client.post("/api/ai/chat", json={"message": "帶我去火星"}).json()
    assert data["engine"] == "mock-rules"
    assert data["commands"] == [{"type": "focus", "bodyId": "mars"}]

    answer = client.post("/api/ai/chat", json={"message": "火星有多大？"}).json()
    assert answer["commands"] == []
    assert answer["sources"] and "3390" in answer["reply"]


def test_chat_kind_and_wire_format() -> None:
    action = client.post("/api/ai/chat", json={"message": "帶我去火星"}).json()
    assert action["kind"] == "action"
    assert action["suggestedCommands"] == []
    assert "requestId" not in action["commands"][0]  # 未提供時不輸出，前端視為不存在
    assert not action["reply"].startswith("已")  # 不得宣稱場景操作已完成

    science = client.post("/api/ai/chat", json={"message": "火星有多大？"}).json()
    assert science["kind"] == "science"

    unknown = client.post("/api/ai/chat", json={"message": "xyzzy plugh"}).json()
    assert unknown["kind"] == "chat" and unknown["commands"] == [] and unknown["sources"] == []


def test_state_vector_omits_unknown_optional_fields() -> None:
    data = client.get("/api/ephemeris", params={"body": "earth", "jdTdb": 2451545.0}).json()
    for key in ("velocityKmS", "precision", "stale"):
        assert key not in data


def test_focus_command_request_id_validation() -> None:
    from pydantic import TypeAdapter, ValidationError

    from app.schemas import Command

    ta = TypeAdapter(Command)
    assert ta.validate_python({"type": "focus", "bodyId": "mars", "requestId": "ai-1"}).request_id == "ai-1"
    with pytest.raises(ValidationError):
        ta.validate_python({"type": "focus", "bodyId": "mars", "requestId": "x" * 65})


def test_chat_rejects_empty_message() -> None:
    assert client.post("/api/ai/chat", json={"message": ""}).status_code == 422
