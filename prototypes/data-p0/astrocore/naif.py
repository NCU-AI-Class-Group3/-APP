"""NASA NAIF SPICE 通用核心（generic kernels）下載與常數讀取。

使用的核心（皆為 NAIF 公開檔案，存入 .cache/naif/，不提交至 Git）：
- naif0012.tls   閏秒（LSK）
- pck00011.tpc   IAU WGCCRE 2015 自轉／形狀常數（PCK）
- gm_de440.tpc   DE440 GM 值
- de440s.bsp     DE440 精簡版行星星曆 1849–2150（SPK，約 31 MB，僅交叉驗證用）
"""
from __future__ import annotations

from pathlib import Path

import requests

from .cache import DEFAULT_CACHE_DIR

BASE = "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/"
KERNELS = {
    "naif0012.tls": BASE + "lsk/naif0012.tls",
    "pck00011.tpc": BASE + "pck/pck00011.tpc",
    "gm_de440.tpc": BASE + "pck/gm_de440.tpc",
    "de440s.bsp": BASE + "spk/planets/de440s.bsp",
}
KERNEL_DIR = DEFAULT_CACHE_DIR / "naif"


def ensure_kernel(name: str, kernel_dir: Path = KERNEL_DIR) -> Path:
    kernel_dir.mkdir(parents=True, exist_ok=True)
    path = kernel_dir / name
    if path.exists() and path.stat().st_size > 0:
        return path
    url = KERNELS[name]
    tmp = path.with_suffix(path.suffix + ".part")
    with requests.get(url, stream=True, timeout=120, headers={"User-Agent": "ncu-astro-map-phase0/0.1"}) as r:
        r.raise_for_status()
        with open(tmp, "wb") as fh:
            for chunk in r.iter_content(1 << 20):
                fh.write(chunk)
    tmp.replace(path)
    return path


def load_text_kernels() -> None:
    import spiceypy as sp

    for k in ("naif0012.tls", "pck00011.tpc", "gm_de440.tpc"):
        sp.furnsh(str(ensure_kernel(k)))


def body_constants(naif_id: int) -> dict:
    """讀取 RADII（km）、GM（km³/s²）、PM（自轉角 W0, W1 deg/day）。缺值時欄位為 None。"""
    import spiceypy as sp

    out: dict = {"naif_id": naif_id}
    for item, n in (("RADII", 3), ("GM", 1), ("PM", 3)):
        try:
            if sp.bodfnd(naif_id, item):
                _, vals = sp.bodvcd(naif_id, item, n)
                out[item] = [float(v) for v in vals]
            else:
                out[item] = None
        except Exception:  # noqa: BLE001
            out[item] = None
    return out
