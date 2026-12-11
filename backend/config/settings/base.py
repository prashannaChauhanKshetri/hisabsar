"""Settings shared by every environment. Secrets and hosts come from environment variables only
(plan §10.2: no secrets in git). See .env.example at the repo root for the variables."""

from datetime import timedelta
from pathlib import Path
from typing import Any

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
    "apps.catalog",
    "apps.inventory",
    "apps.sales",
    "apps.cashbook",
    "apps.reports",
    "apps.purchasing",
    "apps.parties",
]

AUTH_USER_MODEL = "accounts.User"

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "apps.core.middleware.NoStoreMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    # Everything below runs inside one transaction scoped to the request's shop.
    "apps.tenancy.middleware.TenantMiddleware",
    # Last (django-axes requirement): turns a locked-out login into our 429 problem response.
    "axes.middleware.AxesMiddleware",
]

# django-axes first: it only refuses locked-out email + IP pairs (it never logs anyone in). Then
# Django's ModelBackend checks the password. Without the second line no login can ever succeed.
AUTHENTICATION_BACKENDS = [
    "axes.backends.AxesStandaloneBackend",
    "django.contrib.auth.backends.ModelBackend",
]

ROOT_URLCONF = "config.urls"

# Only the public catalog pages (/shop) use templates; the app itself is the React frontend.
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "APP_DIRS": True,
        "OPTIONS": {"context_processors": []},
    }
]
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
    # Known leaks (Q22): sends 5 characters of the hash, never the password; 2 s, then skipped.
    {"NAME": "apps.accounts.passwords.LeakedPasswordValidator", "OPTIONS": {"timeout": 2.0}},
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
AXES_USERNAME_CALLABLE = "apps.accounts.lockout.axes_username"

# Store UTC; "today", BS dates and fiscal years are worked out in Nepal time (ADR 0008).
USE_TZ = True
TIME_ZONE = "Asia/Kathmandu"
LANGUAGE_CODE = "en"
USE_I18N = False  # UI text is translated in the frontend; the API returns stable codes

# Uploaded files (product photos, P5). On this machine and the server's disk for now; Cloudflare R2
# replaces the default storage at deploy time (Phase 0c) without code changes, since all code goes
# through `default_storage`.
MEDIA_ROOT = env.path("MEDIA_ROOT", default=BASE_DIR / "media")
MEDIA_URL = "/media/"
STORAGES: dict[str, dict[str, Any]] = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"}
}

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

# `make schema` writes the OpenAPI document to frontend/openapi.yaml, and Orval generates the
# frontend's typed hooks from it. Paths are relative to the /api/v1 server, as the frontend expects.
SPECTACULAR_SETTINGS = {
    "TITLE": "Hisabsar API",
    "DESCRIPTION": "Generated from the Django code (make schema). Do not edit by hand.",
    "VERSION": "0.1.0",
    "OAS_VERSION": "3.1.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "SERVERS": [{"url": "/api/v1"}],
    "SCHEMA_PATH_PREFIX": "/api/v1",
    "SCHEMA_PATH_PREFIX_TRIM": True,
    "COMPONENT_SPLIT_REQUEST": True,
    "ENUM_NAME_OVERRIDES": {
        "ProblemCode": "apps.core.problems.PROBLEM_CODES",
        "MovementKind": "apps.inventory.models.StockMovement.Kind",
        "AdjustmentReason": "apps.inventory.models.StockAdjustment.Reason",
        "StockShow": "apps.inventory.selectors.STOCK_FILTERS",
        "OptionKindEnum": "apps.catalog.models.OptionValue.Kind",
        "PushRefusalCode": "apps.sales.services.REFUSAL_CODES",
        "VatMode": "apps.sales.models.Sale.VatMode",
        "DiscountType": "apps.sales.models.Sale.DiscountType",
        "SaleStatus": "apps.sales.models.Sale.Status",
        "PaymentMethod": "apps.sales.models.Payment.Method",
        "PushResultStatusEnum": "apps.sales.services.PUSH_STATUSES",
        "CashDayStatus": "apps.cashbook.models.CashSession.Status",
        "CashMovementKind": "apps.cashbook.models.CashMovement.Kind",
        "CashStepKind": "apps.cashbook.services.CASH_STEP_KINDS",
        "ImportColumn": "apps.catalog.api.imports.COLUMNS",
        "ImportProblemCode": "apps.catalog.services.IMPORT_PROBLEM_CODES",
        "SupplierShow": "apps.purchasing.selectors.SUPPLIER_FILTERS",
        # Cash, QR or bank: paying a supplier or receiving credit back (the same three).
        "MoneyMethod": "apps.purchasing.models.PaymentMethod",
        "SupplierLedgerKind": "apps.purchasing.models.SupplierLedgerEntry.Kind",
        "PurchaseStatus": "apps.purchasing.models.Purchase.Status",
        "CustomerShow": "apps.parties.selectors.CUSTOMER_FILTERS",
        "CustomerLedgerKind": "apps.parties.models.CustomerLedgerEntry.Kind",
        "CashRefusalCode": "apps.cashbook.services.CASH_REFUSALS",
    },
}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "INFO"},
}
