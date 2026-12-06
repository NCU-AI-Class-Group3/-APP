"""Phase 2A 後端既有缺陷回歸測試（Issue #20 A1～A6）。

本測試檔只驗證後端規則式 Agent、LLM 設定與檢索來源追蹤，不需要 API Key、網路或外部模型。
"""

import pytest
from pydantic import SecretStr, ValidationError

from app.ai.llm import plan_providers
from app.config import Settings


# ---- A4：只有空白的 API Key 不得視為有效設定 ------------------------------------


@pytest.mark.parametrize("raw_key", ["", "   ", "\t\n  "])
def test_a4_whitespace_api_key_is_treated_as_missing(raw_key: str) -> None:
    settings = Settings(_env_file=None, ai_cloud_enabled=True, gemini_api_key=raw_key)
    assert settings.gemini_api_key is None
    gemini_plan = plan_providers(settings)[0]
    assert gemini_plan.provider == "gemini"
    assert gemini_plan.enabled is False
    assert gemini_plan.reason == "missing-api-key"


def test_a4_plan_providers_rejects_whitespace_secret_even_via_model_construct() -> None:
    """即使呼叫端繞過 Settings 驗證，plan_providers 仍不得將空白金鑰視為有效。"""
    settings = Settings.model_construct(
        llm_providers="gemini,ollama",
        ai_cloud_enabled=True,
        gemini_api_key=SecretStr("   \t "),
        gemini_model="gemini-3.1-flash-lite",
        ollama_base_url="   ",
        ollama_model="qwen3:4b",
    )
    plans = plan_providers(settings)
    assert (plans[0].provider, plans[0].enabled, plans[0].reason) == ("gemini", False, "missing-api-key")
    assert (plans[1].provider, plans[1].enabled, plans[1].reason) == ("ollama", False, "no-base-url")


# ---- A5：逾時、輸出 Token 上限、provider 重複與非法設定驗證 -----------------------


@pytest.mark.parametrize("bad_timeout", [-1.0, 0.0, 301.0, float("inf"), float("nan")])
def test_a5_invalid_timeout_is_rejected(bad_timeout: float) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, llm_timeout_s=bad_timeout)


@pytest.mark.parametrize("bad_tokens", [-10, 0, 65537])
def test_a5_invalid_max_output_tokens_is_rejected(bad_tokens: int) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, llm_max_output_tokens=bad_tokens)


@pytest.mark.parametrize(
    "bad_providers",
    [
        "gemini,gemini",
        "ollama, gemini, ollama",
        "openai",
        "",
        "   ",
        "gemini,",
        ",ollama",
    ],
)
def test_a5_duplicate_or_invalid_providers_are_rejected(bad_providers: str) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, llm_providers=bad_providers)


def test_a5_plan_providers_rejects_duplicate_even_via_model_construct() -> None:
    settings = Settings.model_construct(
        llm_providers="gemini,gemini",
        ai_cloud_enabled=False,
        gemini_api_key=None,
        gemini_model="gemini-3.1-flash-lite",
        ollama_base_url=None,
        ollama_model="qwen3:4b",
    )
    with pytest.raises(ValueError, match="duplicate"):
        plan_providers(settings)


@pytest.mark.parametrize(
    "kwargs",
    [
        {"gemini_model": "   "},
        {"ollama_model": ""},
        {"ollama_base_url": "ftp://127.0.0.1:11434"},
        {"ollama_base_url": "not-a-url"},
    ],
)
def test_a5_blank_model_or_invalid_ollama_url_is_rejected(kwargs: dict) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **kwargs)


def test_a5_valid_boundary_settings_are_accepted() -> None:
    settings = Settings(
        _env_file=None,
        llm_providers="ollama, gemini",
        llm_timeout_s=0.5,
        llm_max_output_tokens=1,
        ollama_base_url="  http://127.0.0.1:11434  ",
    )
    assert settings.llm_providers == "ollama,gemini"
    assert settings.ollama_base_url == "http://127.0.0.1:11434"
    plans = plan_providers(settings)
    assert [(p.provider, p.enabled) for p in plans] == [("ollama", True), ("gemini", False)]
