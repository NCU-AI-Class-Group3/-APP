"""資料缺失、API 失敗、格式異常與快取機制測試（全部離線，以 mock 模擬遠端）。"""
import copy
import json

import pytest
import requests

from astrocore import horizons
from astrocore.cache import FileCache, SourceUnavailable
from astrocore.horizons import HorizonsError, parse_vectors


# ---------- 快取 ----------
def test_cache_fresh_hit_does_not_refetch(tmp_path):
    c = FileCache("t", ttl_s=100, root=tmp_path)
    calls = []
    c.get_or_fetch({"q": 1}, lambda: calls.append(1) or {"v": 1}, now=1000)
    r = c.get_or_fetch({"q": 1}, lambda: calls.append(1) or {"v": 2}, now=1050)
    assert r.from_cache and not r.stale and r.payload == {"v": 1} and len(calls) == 1


def test_cache_expired_and_source_down_returns_stale(tmp_path):
    c = FileCache("t", ttl_s=10, root=tmp_path)
    c.get_or_fetch({"q": 1}, lambda: {"v": 1})
    def boom():
        raise requests.ConnectionError("offline")
    r = c.get_or_fetch({"q": 1}, boom, now=10**12)
    assert r.stale and r.payload == {"v": 1}


def test_no_cache_and_source_down_raises(tmp_path):
    c = FileCache("t", ttl_s=10, root=tmp_path)
    with pytest.raises(SourceUnavailable):
        c.get_or_fetch({"q": 2}, lambda: (_ for _ in ()).throw(TimeoutError("timeout")))


def test_corrupt_cache_file_is_ignored(tmp_path):
    c = FileCache("t", ttl_s=1e9, root=tmp_path)
    key = c.make_key({"q": 3})
    (c.dir / f"{key}.json").write_text("{not json", encoding="utf-8")
    r = c.get_or_fetch({"q": 3}, lambda: {"v": 3})
    assert not r.from_cache and r.payload == {"v": 3}


def test_cache_key_is_order_independent():
    assert FileCache.make_key({"a": 1, "b": 2}) == FileCache.make_key({"b": 2, "a": 1})


# ---------- Horizons 解析 ----------
def test_parse_valid(horizons_icrf):
    out = parse_vectors(horizons_icrf)
    assert len(out["states"]) == 2
    s = out["states"][0]
    assert s.jd_tdb == pytest.approx(2461375.5)
    assert 1.3e8 < sum(c * c for c in s.position_km) ** 0.5 < 2.5e8  # 火星日距 km


def test_parse_error_payload():
    with pytest.raises(HorizonsError, match="Horizons error"):
        parse_vectors({"error": "Cannot interpret date"})


def test_parse_missing_block(horizons_icrf):
    bad = copy.deepcopy(horizons_icrf)
    bad["result"] = "No matches found."
    with pytest.raises(HorizonsError, match="no ephemeris block"):
        parse_vectors(bad)


def test_parse_wrong_units(horizons_icrf):
    bad = copy.deepcopy(horizons_icrf)
    bad["result"] = bad["result"].replace("Output units    : KM-S", "Output units    : AU-D")
    with pytest.raises(HorizonsError, match="KM-S"):
        parse_vectors(bad)


def test_parse_bad_row(horizons_icrf):
    bad = copy.deepcopy(horizons_icrf)
    head, rest = bad["result"].split("$$SOE", 1)
    bad["result"] = head + "$$SOE\n2461375.5, A.D. 2026, 1.0, 2.0,\n$$EOE" + rest.split("$$EOE", 1)[1]
    with pytest.raises(HorizonsError, match="row width"):
        parse_vectors(bad)


def test_parse_nan(horizons_icrf):
    bad = copy.deepcopy(horizons_icrf)
    head, rest = bad["result"].split("$$SOE", 1)
    block, tail = rest.split("$$EOE", 1)
    first = block.strip().splitlines()[0].split(",")
    first[2] = " nan"
    bad["result"] = head + "$$SOE\n" + ",".join(first) + "\n$$EOE" + tail
    with pytest.raises(HorizonsError, match="non-finite"):
        parse_vectors(bad)


def test_untested_version_warns(horizons_icrf):
    p = copy.deepcopy(horizons_icrf)
    p["signature"]["version"] = "9.9"
    with pytest.warns(UserWarning):
        parse_vectors(p)


class _FakeResp:
    def __init__(self, status, payload):
        self.status_code, self._payload, self.text = status, payload, json.dumps(payload)[:300]

    def json(self):
        return self._payload


class _FakeSession:
    def __init__(self, responses):
        self.responses, self.calls = list(responses), 0

    def get(self, *a, **k):
        self.calls += 1
        r = self.responses.pop(0)
        if isinstance(r, Exception):
            raise r
        return r


def test_fetch_retries_then_succeeds(tmp_path, horizons_icrf, monkeypatch):
    monkeypatch.setattr(horizons.time, "sleep", lambda s: None)
    sess = _FakeSession([requests.Timeout("t"), _FakeResp(503, {}), _FakeResp(200, horizons_icrf)])
    out = horizons.fetch_vectors("499", "500@10", "a", "b", "1 d", cache=FileCache("h", 100, tmp_path), session=sess)
    assert sess.calls == 3 and not out["cache"]["from_cache"]


def test_malformed_response_is_not_cached(tmp_path, monkeypatch):
    monkeypatch.setattr(horizons.time, "sleep", lambda s: None)
    cache = FileCache("h", 100, tmp_path)
    sess = _FakeSession([_FakeResp(200, {"result": "garbage"})] * 3)
    with pytest.raises(SourceUnavailable):
        horizons.fetch_vectors("499", "500@10", "a", "b", "1 d", cache=cache, session=sess)
    assert list(cache.dir.glob("*.json")) == []


def test_offline_falls_back_to_stale_cache(tmp_path, horizons_icrf, monkeypatch):
    monkeypatch.setattr(horizons.time, "sleep", lambda s: None)
    cache = FileCache("h", ttl_s=0, root=tmp_path)  # 立即過期
    horizons.fetch_vectors("499", "500@10", "a", "b", "1 d", cache=cache,
                           session=_FakeSession([_FakeResp(200, horizons_icrf)]))
    down = _FakeSession([requests.ConnectionError("offline")] * 3)
    out = horizons.fetch_vectors("499", "500@10", "a", "b", "1 d", cache=cache, session=down)
    assert out["cache"]["stale"] is True and len(out["states"]) == 2
