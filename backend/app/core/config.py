import json
import os
from typing import List
from urllib.parse import urlparse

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


def validate_production_settings(settings):
    if settings.ENVIRONMENT.lower() not in ("production", "prod"):
        return

    if settings.DEBUG:
        raise ValueError("DEBUG must be false in production")
    if not settings.DATABASE_URL:
        raise ValueError("DATABASE_URL is required")
    parsed = urlparse(settings.DATABASE_URL)
    if parsed.scheme not in (
        "postgres", "postgresql",
        "postgresql+psycopg2", "postgresql+psycopg"
    ):
        raise ValueError("Production requires PostgreSQL")
    if not parsed.hostname or parsed.hostname.lower() in (
        "localhost", "127.0.0.1", "0.0.0.0"
    ):
        raise ValueError("Production database must use a remote host")
    if len(settings.JWT_SECRET_KEY) < 32:
        raise ValueError("JWT_SECRET_KEY must be at least 32 characters")
    if len(settings.QR_TOKEN_SALT) < 32:
        raise ValueError("QR_TOKEN_SALT must be at least 32 characters")
    if settings.ALLOW_MOCK_AUTH:
        raise ValueError("Mock authentication is forbidden in production")
    if not settings.ALLOWED_ORIGINS:
        raise ValueError("Production CORS origins are required")
    if any(not origin.startswith("https://") for origin in settings.ALLOWED_ORIGINS):
        raise ValueError("Production CORS origins must use HTTPS")


try:
    from pydantic import Field, field_validator
    from pydantic_settings import BaseSettings, SettingsConfigDict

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
        PHONEPE_MERCHANT_ID: str = ""
        PHONEPE_SALT_KEY: str = ""
        PHONEPE_SALT_INDEX: int = 1
        PHONEPE_ENV: str = "UAT"
        PHONEPE_CALLBACK_URL: str = (
            "https://vsw-resto.onrender.com/api/v1/payments/phonepe/callback"
        )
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

        @field_validator("ALLOWED_ORIGINS", mode="before")
        @classmethod
        def validate_origins(cls, value):
            return parse_allowed_origins(value)

        def __init__(self, **values):
            super().__init__(**values)
            validate_production_settings(self)

except ImportError:
    class Settings:
        def __init__(self):
            self.ENVIRONMENT = os.getenv("ENVIRONMENT", "development")
            self.DEBUG = os.getenv("DEBUG", "True").lower() in ("true", "1", "yes")
            self.APP_NAME = os.getenv("APP_NAME", "VSW Restaurant OS Backend")
            self.APP_VERSION = os.getenv("APP_VERSION", "1.0.0")
            self.API_V1_PREFIX = os.getenv("API_V1_PREFIX", "/api/v1")
            self.HOST = os.getenv("HOST", "0.0.0.0")
            self.PORT = int(os.getenv("PORT", "8080"))
            self.ALLOWED_ORIGINS = parse_allowed_origins(os.getenv("ALLOWED_ORIGINS"))
            self.DATABASE_URL = os.getenv("DATABASE_URL", "")
            self.RATE_LIMIT_DEFAULT = os.getenv("RATE_LIMIT_DEFAULT", "100/minute")
            self.RATE_LIMIT_ENABLED = os.getenv("RATE_LIMIT_ENABLED", "true").lower() in ("true", "1", "yes")
            self.ALLOW_MOCK_AUTH = os.getenv("ALLOW_MOCK_AUTH", "false").lower() in ("true", "1", "yes")
            self.SESSION_TTL_HOURS = int(os.getenv("SESSION_TTL_HOURS", "24"))
            if not 1 <= self.SESSION_TTL_HOURS <= 720:
                raise ValueError("SESSION_TTL_HOURS must be between 1 and 720")
            self.FIREBASE_PROJECT_ID = os.getenv("FIREBASE_PROJECT_ID", "my-qr--management")
            self.FIREBASE_CREDENTIALS_PATH = os.getenv("FIREBASE_CREDENTIALS_PATH", "")
            self.PHONEPE_MERCHANT_ID = os.getenv("PHONEPE_MERCHANT_ID", "")
            self.PHONEPE_SALT_KEY = os.getenv("PHONEPE_SALT_KEY", "")
            self.PHONEPE_SALT_INDEX = int(os.getenv("PHONEPE_SALT_INDEX", "1"))
            self.PHONEPE_ENV = os.getenv("PHONEPE_ENV", "UAT")
            self.PHONEPE_CALLBACK_URL = os.getenv("PHONEPE_CALLBACK_URL", "")
            self.JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "")
            self.JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
            self.QR_TOKEN_SALT = os.getenv("QR_TOKEN_SALT", "")
            self.DEFAULT_CURRENCY = os.getenv("DEFAULT_CURRENCY", "INR")
            self.DEFAULT_GST_PERCENT = float(os.getenv("DEFAULT_GST_PERCENT", "5.0"))
            validate_production_settings(self)

settings = Settings()
