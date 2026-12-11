"""Production (one EC2 server behind Cloudflare and Caddy, Phase 0c, ADR 0019).

Caddy terminates TLS and sets the security headers; every setting below comes from the server's
`.env` (infra/env.example), never from git.
"""

from .base import *  # noqa: F403
from .base import env

SECRET_KEY = env("DJANGO_SECRET_KEY")  # required: no default in production
ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS")
CSRF_TRUSTED_ORIGINS = env.list("DJANGO_CSRF_TRUSTED_ORIGINS")
DATABASES = {"default": {**env.db("DATABASE_URL"), "ATOMIC_REQUESTS": True, "CONN_MAX_AGE": 60}}

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Product photos and the shop logo in Cloudflare R2 (apps/core/storage.py explains the addresses).
STORAGES = {
    "default": {
        "BACKEND": "apps.core.storage.MediaStorage",
        "OPTIONS": {
            "endpoint_url": env("R2_ENDPOINT"),
            "bucket_name": env("R2_MEDIA_BUCKET"),
            "access_key": env("R2_MEDIA_ACCESS_KEY_ID"),
            "secret_key": env("R2_MEDIA_SECRET_ACCESS_KEY"),
            "region_name": "auto",
            "signature_version": "s3v4",
            # Every upload gets a new name, so a copy can be kept for a year.
            "object_parameters": {"CacheControl": "public, max-age=31536000, immutable"},
            "file_overwrite": False,
            "default_acl": None,
            "querystring_auth": False,
        },
    }
}

# One line per log record on stdout; Docker keeps them (docker compose logs api).
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"plain": {"format": "%(asctime)s %(levelname)s %(name)s %(message)s"}},
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "plain"}},
    "root": {"handlers": ["console"], "level": "INFO"},
    "loggers": {"django.request": {"level": "WARNING"}},
}
