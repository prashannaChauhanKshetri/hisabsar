"""Settings shared by every environment. Secrets and hosts come from environment variables only
(plan §10.2: no secrets in git). See .env.example at the repo root for the variables."""

from datetime import timedelta
from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parents[2]

env = environ.Env()

# SECRET_KEY and DATABASES are set by each environment file: dev/test have safe local defaults,
# prod requires them from the environment.
DEBUG = False

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.auth",
    "django.contrib.sessions",
    "rest_framework",
    "drf_spectacular",
    "apps.core",
    "axes",
    "apps.accounts",
    "apps.tenancy",
    "apps.audit",
]

AUTH_USER_MODEL = "accounts.User"

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    # Everything below runs inside one transaction scoped to the request's shop.
    "apps.tenancy.middleware.TenantMiddleware",
    # Last (django-axes requirement): turns a locked-out login into our 429 problem response.
    "axes.middleware.AxesMiddleware",
]

# django-axes first, so a locked-out account is refused before the password is even checked.
AUTHENTICATION_BACKENDS = ["axes.backends.AxesBackend"]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"  # our models use UUIDv7 keys instead

# Argon2id first (plan §10.2); the others only verify hashes created elsewhere.
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]
AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 10},
    },
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
]

# Sessions: HttpOnly cookie, 12 h idle timeout (renewed on every request), plan §10.2.
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_AGE = 12 * 60 * 60
SESSION_SAVE_EVERY_REQUEST = True
# The SPA reads `csrftoken` and sends it as X-CSRFToken (frontend/src/lib/api-client.ts).
CSRF_COOKIE_HTTPONLY = False

# Login lockout (plan §10.2): 5 failures for the same email from the same IP lock that pair for
# 15 minutes. Per email + IP, so someone elsewhere cannot lock the owner out. A success resets the
# count. (Axes' own defaults are 3 failures and a permanent lock.)
AXES_FAILURE_LIMIT = 5
AXES_COOLOFF_TIME = timedelta(minutes=15)
AXES_LOCKOUT_PARAMETERS = [["username", "ip_address"]]
AXES_RESET_ON_SUCCESS = True
AXES_LOCKOUT_CALLABLE = "apps.accounts.lockout.lockout_response"

# Store UTC; "today", BS dates and fiscal years are worked out in Nepal time (ADR 0008).
USE_TZ = True
TIME_ZONE = "Asia/Kathmandu"
LANGUAGE_CODE = "en"
USE_I18N = False  # UI text is translated in the frontend; the API returns stable codes

REST_FRAMEWORK = {
    # JSON only: no browsable API (smaller attack surface, no static files to serve).
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.SessionAuthentication"],
    # Deny by default. Every view declares its own permission (plan §10.1; tested).
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    # Every error as problem+json with a stable code (apps/core/problems.py).
    "EXCEPTION_HANDLER": "apps.core.problems.problem_exception_handler",
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Hisabsar API",
    "VERSION": "0.1.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "SCHEMA_PATH_PREFIX": "/api/v1",
    "COMPONENT_SPLIT_REQUEST": True,
}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "INFO"},
}
