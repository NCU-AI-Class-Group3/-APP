"""NASA Exoplanet Archive TAP（pscomppars：每顆行星一列的組合參數表）。

授權／引用：需在出版物加入 Archive 標準致謝文字，並引用個別參數的原始文獻（pl_refname）。
pscomppars 的不同欄位可能來自不同文獻，故每列保留 refname 欄位。
"""
from __future__ import annotations

import requests

from .cache import FileCache

TAP_URL = "https://exoplanetarchive.ipac.caltech.edu/TAP/sync"
COLUMNS = [
    "pl_name", "hostname", "sy_dist", "pl_rade", "pl_radeerr1", "pl_radeerr2", "pl_bmasse",
    "pl_bmasseerr1", "pl_bmasseerr2", "pl_bmassprov", "pl_orbper", "pl_orbsmax", "pl_orbeccen",
    "pl_orbincl", "pl_eqt", "discoverymethod", "disc_year", "st_spectype", "st_teff", "st_rad", "st_mass",
    "ra", "dec", "pl_rade_reflink", "pl_bmasse_reflink", "pl_orbper_reflink", "disc_refname", "pl_pubdate",
]
# 註：pscomppars 沒有 pl_refname / rowupdate（實測 ORA-00904），每個參數各有 *_reflink（HTML 片段）。

_REFLINK = __import__("re").compile(r"refstr=(\S+)\s+href=(\S+)[^>]*>\s*([^<]*)</a>")


def parse_reflink(html_fragment: str | None) -> dict | None:
    """'<a refstr=X href=URL ...> Rowe et al. 2014</a>' → {'refstr','url','label','calculated'}。"""
    if not html_fragment:
        return None
    m = _REFLINK.search(html_fragment)
    if not m:
        return {"refstr": None, "url": None, "label": html_fragment.strip(), "calculated": False}
    refstr, url, label = m.groups()
    if url.startswith("/"):
        url = "https://exoplanetarchive.ipac.caltech.edu" + url
    return {"refstr": refstr, "url": url, "label": label.strip(), "calculated": refstr == "CALCULATED_VALUE"}


def _adql_quote(s: str) -> str:
    if any(c in s for c in ";\\\n"):
        raise ValueError("illegal character in planet name")
    return "'" + s.replace("'", "''") + "'"


def fetch_planets(names: list[str], cache: FileCache | None = None, timeout_s: float = 60) -> dict:
    names_sql = ",".join(_adql_quote(n) for n in names)
    query = f"select {','.join(COLUMNS)} from pscomppars where pl_name in ({names_sql})"
    params = {"query": query, "format": "json"}

    def _fetch():
        r = requests.get(TAP_URL, params=params, timeout=timeout_s,
                         headers={"User-Agent": "ncu-astro-map-phase0/0.1"})
        r.raise_for_status()
        rows = r.json()
        if not isinstance(rows, list):
            raise ValueError("unexpected TAP payload")
        return rows

    cache = cache or FileCache("exoplanet_archive", ttl_s=7 * 86400)  # 更新頻率未在 Phase 0 驗證，TTL 暫定 7 天
    res = cache.get_or_fetch(params, _fetch, meta={"source": "nasa_exoplanet_archive", "url": TAP_URL})
    return {"rows": res.payload, "query": query, "from_cache": res.from_cache, "stale": res.stale,
            "fetched_at_unix": res.fetched_at}
