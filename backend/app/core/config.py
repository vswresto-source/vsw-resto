import json
import os
from typing import List
from urllib.parse import urlparse

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://vsw-resto.vercel.app",
]

def parse_allowed_origins(value) -> List[str]:
    if value is None or value == "":
        return DEFAULT_ALLOWED_ORIGINS.copy()

    if isinstance(value, list):
        origins = value
    elif isinstance(value, str):
        value = value.strip()
        if value.startswith("["):
            try:
                origins = json.loads(value)
            except json.JSONDecodeError as exc:
                raise ValueError("Invalid ALLOWED_ORIGINS JSON") from exc
        else:
            origins = value.split(",")
    else:
        raise ValueError("ALLOWED_ORIGINS must be a list or string")

    if not isinstance(origins, list):
        raise ValueError("ALLOWED_ORIGINS must be a list")

    cleaned = []
    for origin in origins:
        if not isinstance(origin, str):
            raise ValueError("Every CORS origin must be a string")
        origin = origin.strip().rstrip("/")
        if not origin:
            continue
        if origin == "*":
            raise ValueError("Wildcard CORS is forbidden")
        parsed = urlparse(origin)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValueError(f"Invalid CORS origin: {origin}")
        if parsed.path or parsed.query or parsed.fragment:
            raise ValueError(f"CORS origin cannot contain a path: {origin}")
        cleaned.append(origin)

    if not cleaned:
        raise ValueError("At least one CORS origin is required")
    return list(dict.fromkeys(cleaned))


def _parse_database_url(db_url: str):
    """Parse SQLAlchemy DB URL safely even if password contains special characters."""
    try:
        from sqlalchemy.engine.url import make_url
        parsed = make_url(db_url)
        return parsed.drivername, parsed.host, parsed.password
    except Exception:
        parsed = urlparse(db_url)
        try:
            password = parsed.password
        except Exception:
            password = None
        try:
            hostname = parsed.hostname
        except Exception:
            hostname = None
        return parsed.scheme, hostname, password


def validate_production_settings(settings):
    if settings.ENVIRONMENT.lower() not in ("production", "prod"):
        return

    if settings.DEBUG:
        raise ValueError("DEBUG must be false in production")
    
    if not settings.DATABASE_URL:
        raise ValueError("DATABASE_URL is required")
        
    scheme, hostname, password = _parse_database_url(settings.DATABASE_URL)
    if scheme not in (
        "postgres", "postgresql",
        "postgresql+psycopg2", "postgresql+psycopg"
    ):
        raise ValueError("Production requires PostgreSQL")

    if not hostname:
        raise ValueError("Production database host is missing")
        
    if hostname.lower() in ("localhost", "127.0.0.1", "0.0.0.0"):
        weak = {"postgres", "vsw_password", "password", "root", None}
        if password in weak or not password:
            raise ValueError("Production localhost database cannot use weak default password")

    if len(settings.JWT_SECRET_KEY) < 32:
        raise ValueError("JWT_SECRET_KEY must be at least 32 characters")
    if len(settings.QR_TOKEN_SALT) < 24:
        raise ValueError("QR_TOKEN_SALT must be at least 24 characters")
    if settings.ALLOW_MOCK_AUTH:
        raise ValueError("Mock authentication is forbidden in production")
    if not settings.ALLOWED_ORIGINS:
        raise ValueError("Production CORS origins are required")
    if any(not origin.startswith("https://") for origin in settings.ALLOWED_ORIGINS):
        raise ValueError("Production CORS origins must use HTTPS")


class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    APP_NAME: str = "VSW Restaurant OS Backend"
    APP_VERSION: str = "1.0.0"
    API_V1_PREFIX: str = "/api/v1"
    HOST: str = "0.0.0.0"
    PORT: int = 8080
    ALLOWED_ORIGINS: List[str] = Field(
        default_factory=lambda: DEFAULT_ALLOWED_ORIGINS.copy()
    )
    DATABASE_URL: str = ""
    RATE_LIMIT_DEFAULT: str = "100/minute"
    RATE_LIMIT_ENABLED: bool = True
    ALLOW_MOCK_AUTH: bool = False
    SESSION_TTL_HOURS: int = Field(default=24, ge=1, le=720)
    FIREBASE_PROJECT_ID: str = "my-qr--management"
    FIREBASE_CREDENTIALS_PATH: str = ""
    FIREBASE_FIRESTORE_DATABASE_ID: str = ""
    PHONEPE_CLIENT_ID: str = ""
    PHONEPE_CLIENT_SECRET: str = ""
    PHONEPE_CLIENT_VERSION: str = ""
    PHONEPE_ENV: str = "SANDBOX"
    PHONEPE_REDIRECT_URL: str = ""
    JWT_SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    QR_TOKEN_SALT: str = ""
    DEFAULT_CURRENCY: str = "INR"
    DEFAULT_GST_PERCENT: float = 5.0

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("DEBUG", mode="before")
    @classmethod
    def coerce_debug_flag(cls, value):
        if isinstance(value, bool):
            return value
        if isinstance(value, (int, float)):
            return bool(value)
        if isinstance(value, str):
            norm = value.strip().lower()
            if norm in ("true", "1", "yes", "on"):
                return True
            if norm in ("false", "0", "no", "off", ""):
                return False
            # Host shells/tools sometimes export DEBUG=WARN/INFO/ERROR for log levels.
            if norm in ("warn", "warning", "info", "error", "critical", "debug"):
                return False
        return value

    @field_validator("ALLOWED_ORIGINS", mode="before")
    @classmethod
    def validate_origins(cls, value):
        return parse_allowed_origins(value)

    @field_validator("PHONEPE_ENV", mode="before")
    @classmethod
    def validate_phonepe_environment(cls, value):
        normalized = str(value).strip().upper()
        if normalized not in ("SANDBOX", "UAT", "PRODUCTION", "PROD"):
            raise ValueError("PHONEPE_ENV must be SANDBOX or PRODUCTION")
        return "PRODUCTION" if normalized in ("PRODUCTION", "PROD") else "SANDBOX"

    @model_validator(mode='after')
    def check_production_settings(self):
        phonepe_credentials = (
            self.PHONEPE_CLIENT_ID,
            self.PHONEPE_CLIENT_SECRET,
            self.PHONEPE_CLIENT_VERSION,
        )
        if any(phonepe_credentials) and (
            not all(phonepe_credentials) or not self.PHONEPE_REDIRECT_URL
        ):
            raise ValueError(
                "PHONEPE_CLIENT_ID, PHONEPE_CLIENT_SECRET, "
                "PHONEPE_CLIENT_VERSION, and PHONEPE_REDIRECT_URL must be set together"
            )

        if self.PHONEPE_REDIRECT_URL:
            phonepe_redirect = urlparse(self.PHONEPE_REDIRECT_URL)
            if phonepe_redirect.scheme not in ("http", "https") or not phonepe_redirect.netloc:
                raise ValueError("PHONEPE_REDIRECT_URL must be an absolute HTTP(S) URL")
            if (
                "{restaurant_id}" not in self.PHONEPE_REDIRECT_URL
                or "{order_id}" not in self.PHONEPE_REDIRECT_URL
            ):
                raise ValueError(
                    "PHONEPE_REDIRECT_URL must include {restaurant_id} and {order_id}"
                )
            if self.PHONEPE_ENV == "PRODUCTION" and phonepe_redirect.scheme != "https":
                raise ValueError("Production PhonePe redirect URLs must use HTTPS")

        validate_production_settings(self)
        return self

settings = Settings()