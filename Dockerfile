FROM node:24-slim AS web-build

WORKDIR /workspace/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY shared/catalog/ /workspace/shared/catalog/
COPY shared/fixtures/ /workspace/shared/fixtures/
COPY web/ ./
ARG VITE_API_BASE=/api
ENV VITE_API_BASE=${VITE_API_BASE}
RUN npm run build

FROM python:3.13-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ASTRO_RAG_MODE=bm25 \
    ASTRO_LLM_PROVIDERS=gemini \
    ASTRO_AI_CLOUD_ENABLED=false

WORKDIR /app
COPY server/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir --disable-pip-version-check -r /tmp/requirements.txt
COPY server/app/ /app/server/app/
COPY server/knowledge/ /app/server/knowledge/
COPY shared/catalog/ /app/shared/catalog/
COPY shared/fixtures/ /app/shared/fixtures/
COPY --from=web-build /workspace/web/dist/ /app/web/dist/

WORKDIR /app/server
EXPOSE 10000
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port \"${PORT:-10000}\" --workers 1 --limit-concurrency 32 --timeout-keep-alive 5"]
