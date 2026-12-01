"""JPL Horizons API 用戶端（VECTORS 星曆）。

- 官方文件：https://ssd-api.jpl.nasa.gov/doc/horizons.html
- 不需 API Key；瀏覽器端 CORS 未開放（實測無 Access-Control-Allow-Origin），必須經後端代理。
- 回傳 JSON 只包一個文字欄位 result，需解析 $$SOE…$$EOE 區段。
- 檢查 signature.version；若與已測試版本不同只發出警告，仍嚴格驗證欄位。
"""
from __future__ import annotations

import csv
import io
import math
import time
import warnings
from dataclasses import dataclass, asdict

import requests

from .cache import FileCache

API_URL = "https://ssd.jpl.nasa.gov/api/horizons.api"
TESTED_API_VERSIONS = {"1.2", "1.3"}
USER_AGENT = "ncu-astro-map-phase0/0.1 (educational)"


class HorizonsError(RuntimeError):
    pass


@dataclass
class StateVector:
    jd_tdb: float
    calendar_tdb: str
    position_km: tuple[float, float, float]
    velocity_km_s: tuple[float, float, float]


def build_params(command: str, center: str, start: str, stop: str, step: str,
                 ref_plane: str = "FRAME") -> dict:
    """ref_plane: 'FRAME'（ICRF 赤道）或 'ECLIPTIC'（J2000 黃道）。時間字串一律解讀為 TDB。"""
    if ref_plane not in ("FRAME", "ECLIPTIC"):
        raise ValueError("ref_plane must be FRAME or ECLIPTIC")
    q = lambda s: f"'{s}'"  # noqa: E731
    return {
        "format": "json", "COMMAND": q(command), "OBJ_DATA": q("NO"), "MAKE_EPHEM": q("YES"),
        "EPHEM_TYPE": q("VECTORS"), "CENTER": q(center), "START_TIME": q(start), "STOP_TIME": q(stop),
        "STEP_SIZE": q(step), "VEC_TABLE": q("2"), "REF_SYSTEM": q("ICRF"), "REF_PLANE": q(ref_plane),
        "OUT_UNITS": q("KM-S"), "TIME_TYPE": q("TDB"), "VEC_CORR": q("NONE"), "CSV_FORMAT": q("YES"),
    }


def parse_vectors(payload: dict) -> dict:
    """解析 Horizons JSON → {'api_version', 'header', 'states': [StateVector...]}。格式異常時拋 HorizonsError。"""
    if not isinstance(payload, dict):
        raise HorizonsError("payload is not a JSON object")
    if "error" in payload:
        raise HorizonsError(f"Horizons error: {payload['error']}")
    version = (payload.get("signature") or {}).get("version")
    if version not in TESTED_API_VERSIONS:
        warnings.warn(f"untested Horizons API version {version!r}", stacklevel=2)
    text = payload.get("result")
    if not isinstance(text, str):
        raise HorizonsError("missing 'result' text")
    if "$$SOE" not in text or "$$EOE" not in text:
        # Horizons 會把錯誤訊息放在 result 內（例如找不到天體）
        raise HorizonsError("no ephemeris block ($$SOE/$$EOE) — " + text.strip()[:300])
    header, rest = text.split("$$SOE", 1)
    block = rest.split("$$EOE", 1)[0]
    if "Output units    : KM-S" not in header:
        raise HorizonsError("unexpected header (output units are not KM-S)")
    if "Reference frame : ICRF" in header:
        frame = "ICRF"
    elif "Reference frame : Ecliptic of J2000.0" in header:
        frame = "ECLIPJ2000"
    else:
        raise HorizonsError("unexpected header (unknown reference frame)")
    states = []
    for row in csv.reader(io.StringIO(block.strip())):
        cells = [c.strip() for c in row if c.strip() != ""]
        if not cells:
            continue
        if len(cells) != 8:
            raise HorizonsError(f"unexpected row width {len(cells)}: {row}")
        nums = [float(c) for c in (cells[0], *cells[2:8])]
        if not all(math.isfinite(n) for n in nums):
            raise HorizonsError(f"non-finite value in row: {row}")
        states.append(StateVector(nums[0], cells[1], tuple(nums[1:4]), tuple(nums[4:7])))
    if not states:
        raise HorizonsError("ephemeris block is empty")
    return {"api_version": version, "frame": frame, "header": header, "states": states}


def fetch_vectors(command: str, center: str, start: str, stop: str, step: str, ref_plane: str = "FRAME",
                  cache: FileCache | None = None, session: requests.Session | None = None,
                  retries: int = 2, timeout_s: float = 30.0) -> dict:
    """查詢並快取。回傳 parse_vectors() 結果 + cache 資訊。"""
    params = build_params(command, center, start, stop, step, ref_plane)
    sess = session or requests.Session()

    def _fetch():
        last = None
        for attempt in range(retries + 1):
            try:
                r = sess.get(API_URL, params=params, timeout=timeout_s, headers={"User-Agent": USER_AGENT})
                if r.status_code == 503 or r.status_code >= 500:
                    raise HorizonsError(f"HTTP {r.status_code}")
                if r.status_code != 200:
                    raise HorizonsError(f"HTTP {r.status_code}: {r.text[:200]}")
                payload = r.json()
                parse_vectors(payload)  # 先驗證，壞資料不寫入快取
                return payload
            except (requests.RequestException, ValueError, HorizonsError) as e:
                last = e
                if isinstance(e, HorizonsError) and "HTTP 4" in str(e):
                    break
                time.sleep(1.5 * (attempt + 1))
        raise HorizonsError(f"Horizons request failed: {last}")

    cache = cache or FileCache("horizons", ttl_s=30 * 86400)  # 星曆對過去日期不變；30 天 TTL 只為吸收 DE 版本更新
    res = cache.get_or_fetch(params, _fetch, meta={"source": "jpl_horizons", "url": API_URL})
    parsed = parse_vectors(res.payload)
    parsed["cache"] = {"key": res.key, "from_cache": res.from_cache, "stale": res.stale,
                       "fetched_at_unix": res.fetched_at}
    parsed["states"] = [asdict(s) for s in parsed["states"]]
    return parsed
