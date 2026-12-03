"""重建並驗證不納入 Git 的 NAIF 核心（de440s.bsp 等）。

用法：
  python scripts/verify_kernels.py            # 缺檔時下載，然後驗證
  python scripts/verify_kernels.py --offline  # 只驗證既有檔案，不連網
驗證項目：檔案大小、MD5（de440s 對照 NAIF 官方 aa_checksums.txt；其他對照 C 的下載紀錄）、SHA-256、
de440s 的涵蓋時間與 segment 清單。任何不符即以非 0 結束。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from astrocore import naif  # noqa: E402

MANIFEST = ROOT / "data" / "kernels.manifest.json"


def digests(path: Path) -> tuple[str, str]:
    md5, sha = hashlib.md5(), hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            md5.update(chunk)
            sha.update(chunk)
    return md5.hexdigest(), sha.hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true")
    args = ap.parse_args()
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    failures = 0
    for k in manifest["kernels"]:
        path = naif.KERNEL_DIR / k["name"]
        if not path.exists():
            if args.offline:
                print(f"[MISSING] {k['name']}")
                failures += 1
                continue
            path = naif.ensure_kernel(k["name"])
        size = path.stat().st_size
        md5, sha = digests(path)
        expected_md5 = k.get("official_md5") or k.get("recorded_md5")
        ok = size == k["size_bytes"] and md5 == expected_md5 and sha == k["recorded_sha256"]
        basis = "official md5" if k.get("official_md5") else "recorded checksums"
        print(f"[{'OK' if ok else 'FAIL'}] {k['name']:14s} size={size} md5={md5} ({basis})")
        failures += 0 if ok else 1
        if k["name"] == "de440s.bsp" and ok:
            from jplephem.spk import SPK

            spk = SPK.open(str(path))
            jd = [spk.segments[0].start_jd, spk.segments[0].end_jd]
            segs = sorted(f"{s.center}->{s.target}" for s in spk.segments)
            cov_ok = jd == k["coverage_jd_tdb"] and segs == sorted(k["segments"])
            print(f"[{'OK' if cov_ok else 'FAIL'}] de440s coverage JD_TDB {jd}, {len(segs)} segments")
            failures += 0 if cov_ok else 1
            spk.close()
    print("all kernels verified" if failures == 0 else f"{failures} check(s) failed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
