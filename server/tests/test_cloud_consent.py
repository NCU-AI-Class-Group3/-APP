"""雲端授權不追溯：本次 allowCloud=true 不授權任何先前的歷史訊息。"""

import json

import httpx
import pytest

from tests.test_ai_service import CLOUD, Models, ask, good, service

OLD_USER = "舊問題-PRIVATE-U 火星有多大？"
OLD_ASSISTANT = "舊回答-PRIVATE-A"
HISTORY = [{"role": "user", "content": OLD_USER}, {"role": "assistant", "content": OLD_ASSISTANT}]


class Recorder:
    def __init__(self, models: Models) -> None:
        self.models = models
        self.bodies: dict[str, list[str]] = {"gemini": [], "ollama": []}

    def __call__(self, request: httpx.Request) -> httpx.Response:
        name = "gemini" if "googleapis" in request.url.host else "ollama"
        self.bodies[name].append(json.dumps(json.loads(request.content), ensure_ascii=False))
        return self.models(request)


def setup(**replies):
    recorder = Recorder(Models(**(replies or {"gemini": good, "ollama": good})))
    return recorder, service(recorder, **CLOUD)


@pytest.mark.parametrize("flag", [{"allowCloud": True}, {}])
def test_cloud_never_receives_history(flag):
    recorder, svc = setup()
    res = ask(svc, "火星有多大？", history=HISTORY, **flag)
    assert res.model.provider == "gemini"
    (sent,) = recorder.bodies["gemini"]
    assert "PRIVATE" not in sent
    assert [c["role"] for c in json.loads(sent)["contents"]] == ["user"]


def test_turn_denied_earlier_is_not_sent_when_cloud_is_allowed_later():
    recorder, svc = setup()
    first = ask(svc, "火星有多大？", allowCloud=False)
    assert first.model.provider == "ollama" and recorder.bodies["gemini"] == []
    history = [{"role": "user", "content": "DENIED-TURN 太陽的半徑"}, {"role": "assistant", "content": "DENIED-REPLY"}]
    ask(svc, "火星有多大？", history=history, allowCloud=True)
    (sent,) = recorder.bodies["gemini"]
    assert "DENIED" not in sent


@pytest.mark.parametrize("message", ["它的質量呢", "它多大？"])
def test_follow_up_resolved_from_history_does_not_use_cloud(message):
    recorder, svc = setup()
    res = ask(svc, message, history=HISTORY, allowCloud=True)
    assert recorder.bodies["gemini"] == []
    assert (res.model.provider, res.model.fallback_reason) == ("ollama", "cloud-disabled")


def test_follow_up_without_local_model_stays_on_rules():
    recorder = Recorder(Models(gemini=good))
    svc = service(recorder, ai_cloud_enabled=True, gemini_api_key="k")
    res = ask(svc, "它多大？", history=HISTORY, allowCloud=True)
    assert recorder.bodies["gemini"] == [] and res.model.provider == "rules" and res.sources


def test_context_selected_body_is_current_request_and_may_use_cloud():
    recorder, svc = setup()
    res = ask(svc, "它多大？", context={"selectedId": "mars"}, allowCloud=True)
    assert res.model.provider == "gemini" and len(recorder.bodies["gemini"]) == 1


def test_history_stays_off_cloud_but_reaches_local_after_cloud_failure():
    recorder, svc = setup(gemini=lambda ids: 503, ollama=good)
    res = ask(svc, "火星有多大？", history=HISTORY, allowCloud=True)
    assert res.model.provider == "ollama"
    assert "PRIVATE" not in recorder.bodies["gemini"][0]
    assert "PRIVATE-U" in recorder.bodies["ollama"][0] and "PRIVATE-A" in recorder.bodies["ollama"][0]
