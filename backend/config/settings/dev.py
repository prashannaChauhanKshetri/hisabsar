"""Local development: Postgres in Docker (infra/docker-compose.dev.yml), Django from uv."""

from .base import *  # noqa: F403
from .base import BASE_DIR, env

# Optional local overrides; real environment variables win (see .env.example).
env.read_env(BASE_DIR / ".env")

DEBUG = True
# *.localhost: the shop comes from the subdomain (femina.localhost), as in production.
ALLOWED_HOSTS = [".localhost", "localhost", "127.0.0.1"]
CSRF_TRUSTED_ORIGINS = ["http://*.localhost:5173"]
SECRET_KEY = env("DJANGO_SECRET_KEY", default="dev-only-not-secret")
DATABASES = {
    "default": {
        **env.db(
            "DATABASE_URL",
            default="postgres://hisabsar_app:hisabsar_app@localhost:5433/hisabsar",
        ),
        # One transaction per request: row-level security uses `SET LOCAL app.tenant_id`, which
        # lasts exactly as long as the request's transaction (plan §6).
        "ATOMIC_REQUESTS": True,
    }
}
