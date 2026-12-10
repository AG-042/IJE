"""Settings for the IJE API."""

import os
from datetime import timedelta
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from psycopg.conninfo import conninfo_to_dict

BASE_DIR = Path(__file__).resolve().parent.parent

ON_VERCEL = os.environ.get("VERCEL") == "1"
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
if not SECRET_KEY:
    if ON_VERCEL:
        raise ImproperlyConfigured("Set DJANGO_SECRET_KEY before deploying IJE.")
    SECRET_KEY = "unsafe-development-secret-key-change-before-production"

DEBUG = not ON_VERCEL and os.environ.get("DJANGO_DEBUG", "true").lower() == "true"
ALLOWED_HOSTS = [
    host.strip()
    for host in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
    if host.strip()
]
if ON_VERCEL:
    # Only the frontend service can reach Django in the Vercel route table.
    ALLOWED_HOSTS.append(".services.vercel-infra.com")
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "accounts",
    "health",
    "learning",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "ije_api.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "ije_api.wsgi.application"
ASGI_APPLICATION = "ije_api.asgi.application"

def database_settings():
    url = os.environ.get("DATABASE_URL")
    if url:
        config = conninfo_to_dict(url)
        database = {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": config.pop("dbname", ""),
            "USER": config.pop("user", ""),
            "PASSWORD": config.pop("password", ""),
            "HOST": config.pop("host", ""),
            "PORT": config.pop("port", ""),
        }
        if ON_VERCEL:
            if config.setdefault("sslmode", "require") not in (
                "require", "verify-ca", "verify-full"
            ):
                raise ImproperlyConfigured("Vercel Postgres must use TLS.")
        database["OPTIONS"] = config
        return database

    if ON_VERCEL:
        raise ImproperlyConfigured("Connect the preview PostgreSQL database first.")
    return {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("POSTGRES_DB", "ije"),
        "USER": os.environ.get("POSTGRES_USER", "ije"),
        "PASSWORD": os.environ.get("POSTGRES_PASSWORD", "ije-development-password"),
        "HOST": os.environ.get("POSTGRES_HOST", "localhost"),
        "PORT": os.environ.get("POSTGRES_PORT", "5432"),
    }


DATABASES = {"default": database_settings()}


AUTH_USER_MODEL = "accounts.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_THROTTLE_RATES": {
        "goal_interpretation": os.environ.get(
            "GOAL_INTERPRETATION_THROTTLE", "30/hour"
        ),
        "curriculum_generation": os.environ.get(
            "CURRICULUM_GENERATION_THROTTLE", "5/hour"
        ),
        "lesson_coach": "60/hour",
        "lesson_generation": os.environ.get("LESSON_GENERATION_THROTTLE", "20/hour"),
    },
    "EXCEPTION_HANDLER": "ije_api.exceptions.api_exception_handler",
}

GOAL_INTERPRETATION_PROVIDER = os.environ.get(
    "GOAL_INTERPRETATION_PROVIDER", "deterministic"
).lower()
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "")
OPENAI_MODEL = os.environ.get("OPENAI_MODEL", "gpt-6-luna")
OPENAI_REASONING_EFFORT = os.environ.get("OPENAI_REASONING_EFFORT", "low")
OPENAI_TIMEOUT_SECONDS = float(os.environ.get("OPENAI_TIMEOUT_SECONDS", "20"))
CURRICULUM_GENERATION_PROVIDER = os.environ.get(
    "CURRICULUM_GENERATION_PROVIDER", "deterministic"
).lower()
CURRICULUM_MODEL = os.environ.get("CURRICULUM_MODEL", "gpt-6-sol")
CURRICULUM_REASONING_EFFORT = os.environ.get(
    "CURRICULUM_REASONING_EFFORT", "medium"
)
CURRICULUM_TIMEOUT_SECONDS = float(
    os.environ.get("CURRICULUM_TIMEOUT_SECONDS", "60")
)
CURRICULUM_MAX_OUTPUT_TOKENS = int(
    os.environ.get("CURRICULUM_MAX_OUTPUT_TOKENS", "12000")
)
LESSON_GENERATION_PROVIDER = os.environ.get(
    "LESSON_GENERATION_PROVIDER", "deterministic"
).lower()
LESSON_MODEL = os.environ.get("LESSON_MODEL", "gpt-6-sol")
LESSON_REASONING_EFFORT = os.environ.get("LESSON_REASONING_EFFORT", "medium")
LESSON_TIMEOUT_SECONDS = float(os.environ.get("LESSON_TIMEOUT_SECONDS", "60"))
LESSON_MAX_OUTPUT_TOKENS = int(os.environ.get("LESSON_MAX_OUTPUT_TOKENS", "6000"))
GOOGLE_OAUTH_CLIENT_ID = os.environ.get("GOOGLE_OAUTH_CLIENT_ID", "")

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
}

CORS_ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.environ.get(
        "CORS_ALLOWED_ORIGINS", "http://localhost:3000,http://localhost:3001"
    ).split(",")
    if origin.strip()
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Screenshot reviews are off on public deployments until a pilot is explicitly configured.
CAPCUT_PILOT_ENABLED = bool(OPENAI_API_KEY) and (
    os.environ.get("VERCEL_ENV") == "preview" or os.environ.get("IJE_CAPCUT_PILOT") == "1"
)
CAPCUT_PILOT_MODEL = os.environ.get("IJE_CAPCUT_PILOT_MODEL", OPENAI_MODEL)

# Enable only on the isolated invite-only pilot.
PILOT_ACCESS_REQUIRED = os.environ.get("IJE_INVITE_ONLY") == "1"
PILOT_TOTAL_AI_CALLS = 100
PILOT_LEARNER_AI_CALLS = 20


# The isolated tester project gets the same coach behind the invite gate.
COACH_BRANCH_PREVIEW = (
    os.environ.get("VERCEL_ENV") == "preview"
    and os.environ.get("VERCEL_GIT_COMMIT_REF") == "dot/ije-lesson-coach"
)
LESSON_COACH_ENABLED = (
    COACH_BRANCH_PREVIEW or PILOT_ACCESS_REQUIRED or os.environ.get("IJE_LESSON_COACH") == "1"
)
LESSON_COACH_AI_ENABLED = LESSON_COACH_ENABLED and bool(OPENAI_API_KEY) and (
    PILOT_ACCESS_REQUIRED or os.environ.get("IJE_LESSON_COACH_AI") == "1"
)
