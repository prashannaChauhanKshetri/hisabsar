"""Tests: same database engine as production (PostgreSQL, needed for row-level security)."""

from .base import *  # noqa: F403
from .base import env

SECRET_KEY = "test-only-not-secret"  # noqa: S105
ALLOWED_HOSTS = [".localhost", "testserver"]
DATABASES = {
    "default": {
        **env.db(
            "DATABASE_URL",
            default="postgres://hisabsar_owner:hisabsar_owner@localhost:5433/hisabsar",
        ),
        "ATOMIC_REQUESTS": True,
    }
}
# Argon2 is slow on purpose; tests do not need that protection.
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
