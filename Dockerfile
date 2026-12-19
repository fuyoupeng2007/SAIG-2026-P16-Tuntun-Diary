FROM node:24-bookworm-slim AS web
WORKDIR /build
COPY frontend/ .
RUN npm ci --no-audit --no-fund && npm run build
FROM python:3.14-alpine
WORKDIR /app
COPY backend/requirements.txt .
RUN apk upgrade --no-cache sqlite-libs && python -c "import sqlite3; assert sqlite3.sqlite_version_info >= (3,51,3)" && pip install --no-cache-dir fastapi uvicorn httpx
COPY backend/ backend/
COPY site16.py .
COPY --from=web /build/dist frontend/dist
RUN mkdir -p data .cache && chown -R 10001:10001 data .cache
USER 10001
CMD ["sh","-c","python -m uvicorn site16:app --host 0.0.0.0 --port ${PORT:-8080}"]

