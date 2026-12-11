# Hisabsar API: Django + Gunicorn (Phase 0c). Built on the Mac or in CI, never on the server.
#   docker buildx build --platform linux/amd64 -f infra/api.Dockerfile -t hisabsar-api:TAG .
FROM python:3.13-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    DJANGO_SETTINGS_MODULE=config.settings.prod \
    TZ=Asia/Kathmandu

COPY --from=ghcr.io/astral-sh/uv:0.9.25 /uv /usr/local/bin/uv

WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY backend/ ./
ENV PATH="/app/.venv/bin:$PATH"

RUN useradd --system --uid 1000 --home /app hisabsar && chown -R hisabsar /app
USER hisabsar

EXPOSE 8000
# Workers from WEB_CONCURRENCY (.env, default 2). A worker is replaced after about 1000 requests,
# so a slow memory leak can never fill the server.
CMD ["gunicorn", "config.wsgi", "--bind", "0.0.0.0:8000", \
     "--max-requests", "1000", "--max-requests-jitter", "100", \
     "--timeout", "30", "--access-logfile", "-"]
