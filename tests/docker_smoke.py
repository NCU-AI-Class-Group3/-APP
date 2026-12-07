"""HTTP smoke checks for the production Docker image; uses only Python's standard library."""

import json
import re
import sys
from urllib.error import HTTPError
from urllib.parse import urljoin
from urllib.request import Request, urlopen


def get(url: str) -> tuple[int, bytes]:
    try:
        with urlopen(url, timeout=10) as response:
            return response.status, response.read()
    except HTTPError as error:
        return error.code, error.read()


def get_json(url: str) -> dict:
    status, body = get(url)
    assert status == 200, f"GET {url} returned HTTP {status}"
    return json.loads(body)


def main(base_url: str) -> None:
    base_url = base_url.rstrip("/") + "/"
    status, homepage = get(base_url)
    assert status == 200, f"homepage returned HTTP {status}"
    script = re.search(rb'<script[^>]+src="([^"]+\.js)"', homepage)
    assert script, "production JavaScript asset not found in homepage"
    asset_url = urljoin(base_url, script.group(1).decode("utf-8"))
    assert get(asset_url)[0] == 200, "production JavaScript asset is not available"
    assert get(asset_url + ".map")[0] == 404, "source map must not be accessible"

    health = get_json(urljoin(base_url, "api/health"))
    assert health.get("status") == "ok", "health endpoint is not healthy"

    catalog = get_json(urljoin(base_url, "api/bodies"))
    assert catalog.get("source") == "shared-catalog", "unexpected body catalog source"
    assert len(catalog.get("bodies", [])) == 10, "expected exactly ten catalog bodies"

    ai_status = get_json(urljoin(base_url, "api/ai/status"))
    providers = ai_status.get("providers", [])
    assert ai_status.get("cloudEnabled") is False, "cloud AI must be disabled"
    assert not any(provider.get("provider") == "ollama" for provider in providers), "Ollama must be disabled"
    rules = next((provider for provider in providers if provider.get("provider") == "rules"), None)
    assert rules and rules.get("enabled") is True, "rules provider must be enabled"

    payload = json.dumps({"message": "火星有多大？", "allowCloud": False}, ensure_ascii=False).encode()
    request = Request(
        urljoin(base_url, "api/ai/chat"),
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urlopen(request, timeout=25) as response:
        answer = json.loads(response.read())
    assert answer.get("answerStatus") == "answered", "rules chat did not answer the supported question"
    assert answer.get("model", {}).get("provider") == "rules", "expected a rules-based response"
    assert answer.get("sources"), "supported answer must include a source"
    assert not answer.get("commands"), "science question must not produce scene commands"

    print("PASS: homepage, asset, source-map 404, health, 10-body catalog, AI status, rules chat")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: python tests/docker_smoke.py BASE_URL")
    main(sys.argv[1])
