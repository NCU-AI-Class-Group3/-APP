"""依 server/knowledge/models.lock.json 下載或驗證 e5-small ONNX 模型至本機快取。

僅使用 Python 標準函式庫；模型檔案存於 .cache/，不進 Git。

用法：
  python server/scripts/fetch_rag_model.py                      # 下載 fp32 與 tokenizer（預設）並驗證 sha256
  python server/scripts/fetch_rag_model.py --quantization all   # 同時下載 fp32 與 qint8
  python server/scripts/fetch_rag_model.py --verify             # 僅驗證本機快取雜湊
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.request
from pathlib import Path

SERVER_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = SERVER_ROOT.parent
DEFAULT_LOCK_PATH = SERVER_ROOT / "knowledge" / "models.lock.json"
DEFAULT_CACHE_DIR = REPO_ROOT / ".cache" / "models" / "e5-small-614241f"


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _select_files(lock: dict, quantization: str) -> list[str]:
    files = ["onnx/tokenizer.json"]
    if quantization in ("fp32", "all"):
        files.append(lock["default"])
    if quantization in ("qint8", "all"):
        files.append(lock["optionalLowMemory"])
    return files


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="下載或驗證 Astro Map RAG ONNX 模型")
    parser.add_argument("--lock", type=Path, default=DEFAULT_LOCK_PATH, help="models.lock.json 路徑")
    parser.add_argument("--cache-dir", type=Path, default=DEFAULT_CACHE_DIR, help="本機模型快取目錄")
    parser.add_argument(
        "--quantization",
        choices=("fp32", "qint8", "all"),
        default="fp32",
        help="要下載／驗證的量化模式（預設 fp32）",
    )
    parser.add_argument("--verify", action="store_true", help="僅驗證檔案大小與 SHA-256，不下載")
    args = parser.parse_args(argv)

    lock = json.loads(args.lock.read_text(encoding="utf-8"))
    base_url = f"https://huggingface.co/{lock['model']}/resolve/{lock['revision']}/"
    selected = _select_files(lock, args.quantization)

    failed = 0
    for rel in selected:
        meta = lock["files"][rel]
        target = args.cache_dir / rel
        if not target.is_file() and not args.verify:
            target.parent.mkdir(parents=True, exist_ok=True)
            req = urllib.request.Request(base_url + rel, headers={"User-Agent": "astro-map-edu"})
            with urllib.request.urlopen(req, timeout=900) as resp, target.open("wb") as out:
                while chunk := resp.read(1 << 20):
                    out.write(chunk)

        ok = (
            target.is_file()
            and target.stat().st_size == meta["bytes"]
            and _sha256(target) == meta["sha256"]
        )
        print(f"[{'OK' if ok else 'FAIL'}] {rel}")
        if not ok:
            failed += 1

    for rel in ("onnx/config.json", "onnx/special_tokens_map.json", "onnx/tokenizer_config.json"):
        target = args.cache_dir / rel
        if not target.is_file() and not args.verify:
            target.parent.mkdir(parents=True, exist_ok=True)
            urllib.request.urlretrieve(base_url + rel, target)

    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
