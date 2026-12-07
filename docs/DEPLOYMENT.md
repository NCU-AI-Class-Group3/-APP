# Astro Map v0.2.0-beta 部署

## Render：單一免費 Web Service

Repository 根目錄的 `render.yaml` 使用 `Dockerfile` 建置 React/Vite 前端與 FastAPI，並由同一個服務提供網站和 `/api/*`。服務綁定 Render 提供的 `PORT`，健康檢查為 `/api/health`。

1. 在 Render Dashboard 選擇 **New → Blueprint**，連結 `NCU-AI-Class-Group6/-APP`，分支選 `release/v0.2.0-beta`，確認服務方案為 **Free**。
2. 檢視 Blueprint 只建立 `astro-map-v0-2-beta` 一個 Web Service，再由管理員手動建立／部署；設定中的 `autoDeployTrigger: "off"` 避免分支更新自動發布。
3. 預設環境固定為 `ASTRO_RAG_MODE=bm25`、`ASTRO_AI_CLOUD_ENABLED=false`、`ASTRO_LLM_PROVIDERS=gemini`。不要設定 Gemini API Key；Ollama 不在啟用的 Provider 清單內，也不需提供 Ollama URL。Production Vite build 關閉 source map，產物不應包含 `.map`。不需要 Neon、ONNX 或模型權重。Render 部署完成後，以服務提供的 HTTPS URL 開啟網站，並確認 `/api/health` 回傳 `status: "ok"`。

容器只使用一個 Uvicorn worker，最多 32 個同時連線，keep-alive 5 秒；AI 請求本體上限 32 KiB，輸入欄位另由 Pydantic 驗證。LLM 單次逾時預設 15 秒、整體降級預算 20 秒、輸出上限 512 tokens。BM25 直接載入映像中的正式 JSONL 知識庫，不建立模型或索引快取；Render 免費方案的冷啟動與閒置休眠可能造成首次請求延遲。

正式 AI 不會因缺少雲端金鑰而偽裝成功：雲端關閉且 Ollama 停用時以規則式回答；資料不足則明確拒答。多天體回答須涵蓋所有被詢問天體，否則標示未完整回答並建議拆開詢問。此版本不包含雲端模型授權、Neon、ONNX dense retrieval 或 2B 工具呼叫。

## Cloudflare Pages：靜態前端備援

Pages 只託管前端；FastAPI 仍須由 Render 或其他 API 主機提供。

- Root directory：`web`
- Build command：`npm ci && npm run build`
- Build output directory：`dist`
- Build environment variable：`VITE_API_BASE=https://<Render 服務網域>/api`

不要在 `VITE_*` 變數放金鑰。部署 Pages 後，將其正式 HTTPS 網域加入 Render 的 `ASTRO_CORS_ORIGINS`（逗號分隔；例如 `https://<專案>.pages.dev`），否則瀏覽器會依同源政策阻擋 API 呼叫。`web/public/_redirects` 提供 SPA 靜態路由回退。

## Windows 本機單一服務啟動

從 Repository 根目錄執行：

```powershell
cd web
npm ci
npm run build
cd ..\server
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:ASTRO_RAG_MODE = "bm25"
$env:ASTRO_AI_CLOUD_ENABLED = "false"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1 --limit-concurrency 32 --timeout-keep-alive 5
```

開啟 `http://127.0.0.1:8000/`；健康檢查為 `http://127.0.0.1:8000/api/health`。開發模式仍可分別啟動 FastAPI 與 Vite，見 [README.md](../README.md)。
