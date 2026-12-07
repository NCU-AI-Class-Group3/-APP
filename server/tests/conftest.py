"""測試環境：不受開發者 server/.env 影響，不呼叫任何模型。

既有契約測試以 shared/fixtures 的示範知識庫為基準，因此預設 rag_mode=fixture；
正式知識庫的整合行為由 test_ai_service.py 明確建立後驗證。
"""

import os

os.environ.update(
    ASTRO_RAG_MODE="fixture",
    ASTRO_AI_CLOUD_ENABLED="false",
    ASTRO_GEMINI_API_KEY="",
    ASTRO_OLLAMA_BASE_URL="",
)
