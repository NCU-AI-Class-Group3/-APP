"""啟動後端並接上本機 Ollama（Batch K；只用本機推論，不啟用雲端）。

用法（在 repo 根目錄，PowerShell）：
    server\\.venv\\Scripts\\python.exe server\\scripts\\run_local_ai.py [--port 8000] [--model qwen3.5:4b]

已存在的環境變數優先；這裡只補預設值：
- ASTRO_LLM_PROVIDERS=ollama、ASTRO_AI_CLOUD_ENABLED=false
- ASTRO_OLLAMA_BASE_URL=http://127.0.0.1:11434、ASTRO_OLLAMA_MODEL（--model）
- ASTRO_ASSESSMENT_KEYS_DIR：若 `--keys` 指定或 SPACELAB_KEYS_DIR 有設才帶入（教師題庫是私有資料）
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--model", default="qwen3.5:4b")
    ap.add_argument("--keys", default=os.environ.get("SPACELAB_KEYS_DIR", ""))
    ap.add_argument("--no-model", action="store_true", help="不接本機模型（只用規則式）")
    args = ap.parse_args()
    env = os.environ
    env["ASTRO_AI_CLOUD_ENABLED"] = "false"
    if args.no_model:
        env.pop("ASTRO_OLLAMA_BASE_URL", None)
    else:
        env.setdefault("ASTRO_LLM_PROVIDERS", "ollama")
        env.setdefault("ASTRO_OLLAMA_BASE_URL", "http://127.0.0.1:11434")
        env.setdefault("ASTRO_OLLAMA_MODEL", args.model)
        env.setdefault("ASTRO_LLM_TIMEOUT_S", "20")
        env.setdefault("ASTRO_LLM_TOTAL_BUDGET_S", "22")
    if args.keys and Path(args.keys).is_dir():
        env.setdefault("ASTRO_ASSESSMENT_KEYS_DIR", args.keys)
    env.setdefault("ASTRO_CORS_ORIGINS", ",".join(f"http://{h}:{p}" for h in ("localhost", "127.0.0.1") for p in (5173, 5193, 5194, 4183, 4184)))
    server_dir = Path(__file__).resolve().parents[1]
    os.chdir(server_dir)
    sys.path.insert(0, str(server_dir))
    import uvicorn

    uvicorn.run("app.main:app", host="127.0.0.1", port=args.port, log_level="info")


if __name__ == "__main__":
    main()
