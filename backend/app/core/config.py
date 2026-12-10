# """
# Core application settings and environment configuration.
# Supports Pydantic Settings when installed, with a reliable standard library fallback.
# """

# import os
# from typing import List

# try:
#     from pydantic_settings import BaseSettings
#     from pydantic import Field

#     class Settings(BaseSettings):
#         ENVIRONMENT: str = Field(default="development")
#         DEBUG: bool = Field(default=True)
#         APP_NAME: str = Field(default="VSW Restaurant OS Backend")
#         APP_VERSION: str = Field(default="1.0.0")
#         API_V1_PREFIX: str = Field(default="/api/v1")
#         HOST: str = Field(default="0.0.0.0")
#         PORT: int = Field(default=8080)
        
#         ALLOWED_ORIGINS: List[str] = Field(
#             default=[
#                 "http://localhost:3000",
#                 "http://127.0.0.1:3000",
#                 "https://ais-dev-mco7zf5kwrr4yzq6pxscwh-106316615649.asia-east1.run.app",
#             ]
#         )
        



#         # PostgreSQL Database URL
#         DATABASE_URL: str = Field(
#             default="postgresql+psycopg2://vsw_user:vsw_password@localhost:5432/vsw_restaurant_os"
#         )
        
#         # Firebase Admin Configuration
#         FIREBASE_PROJECT_ID: str = Field(default="my-qr--management")
#         FIREBASE_CREDENTIALS_PATH: str = Field(default="")
        
#         # PhonePe UPI Gateway
#         PHONEPE_MERCHANT_ID: str = Field(default="M22O8Z9EXAMPLE")
#         PHONEPE_SALT_KEY: str = Field(default="f196a6d6-example-salt-key-phonepe")
#         PHONEPE_SALT_INDEX: int = Field(default=1)
#         PHONEPE_ENV: str = Field(default="UAT")
#         PHONEPE_CALLBACK_URL: str = Field(
#             default="https://api.vswrestaurantos.com/api/v1/payments/phonepe/callback"
#         )
        
#         # Security
#         JWT_SECRET_KEY: str = Field(default="vsw-super-secret-jwt-key")
#         JWT_ALGORITHM: str = Field(default="HS256")
#         QR_TOKEN_SALT: str = Field(default="vsw-table-qr-salt")
        
#         # Currency defaults
#         DEFAULT_CURRENCY: str = Field(default="INR")
#         DEFAULT_GST_PERCENT: float = Field(default=5.0)

#         class Config:
#             env_file = ".env"
#             extra = "ignore"

# except ImportError:
#     # Standard library fallback if pydantic-settings is not installed in the execution environment
#     class Settings:  # type: ignore
#         def __init__(self):
#             self.ENVIRONMENT = os.getenv("ENVIRONMENT", "development")
#             self.DEBUG = os.getenv("DEBUG", "True").lower() in ("true", "1")
#             self.APP_NAME = os.getenv("APP_NAME", "VSW Restaurant OS Backend")
#             self.APP_VERSION = os.getenv("APP_VERSION", "1.0.0")
#             self.API_V1_PREFIX = os.getenv("API_V1_PREFIX", "/api/v1")
#             self.HOST = os.getenv("HOST", "0.0.0.0")
#             self.PORT = int(os.getenv("PORT", "8080"))
#             origins = os.getenv("ALLOWED_ORIGINS", "")
#             self.ALLOWED_ORIGINS = (
#                 [o.strip() for o in origins.split(",") if o.strip()]
#                 if origins
#                 else [
#                     "http://localhost:3000",
#                     "http://127.0.0.1:3000",
#                     "https://ais-dev-mco7zf5kwrr4yzq6pxscwh-106316615649.asia-east1.run.app",
#                 ]
#             )
#             self.DATABASE_URL = os.getenv(
#                 "DATABASE_URL",
#                 "postgresql+psycopg2://vsw_user:vsw_password@localhost:5432/vsw_restaurant_os",
#             )
#             self.FIREBASE_PROJECT_ID = os.getenv(
#                 "FIREBASE_PROJECT_ID",
#                 "my-qr--management",
#             )
#             self.FIREBASE_CREDENTIALS_PATH = os.getenv("FIREBASE_CREDENTIALS_PATH", "")
#             self.PHONEPE_MERCHANT_ID = os.getenv("PHONEPE_MERCHANT_ID", "M22O8Z9EXAMPLE")
#             self.PHONEPE_SALT_KEY = os.getenv("PHONEPE_SALT_KEY", "f196a6d6-example-salt-key-phonepe")
#             self.PHONEPE_SALT_INDEX = int(os.getenv("PHONEPE_SALT_INDEX", "1"))
#             self.PHONEPE_ENV = os.getenv("PHONEPE_ENV", "UAT")
#             self.PHONEPE_CALLBACK_URL = os.getenv(
#                 "PHONEPE_CALLBACK_URL",
#                 "https://api.vswrestaurantos.com/api/v1/payments/phonepe/callback",
#             )
#             self.JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "vsw-super-secret-jwt-key")
#             self.JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
#             self.QR_TOKEN_SALT = os.getenv("QR_TOKEN_SALT", "vsw-table-qr-salt")
#             self.DEFAULT_CURRENCY = os.getenv("DEFAULT_CURRENCY", "INR")
#             self.DEFAULT_GST_PERCENT = float(os.getenv("DEFAULT_GST_PERCENT", "5.0"))


# settings = Settings()






"""
Core application settings and environment configuration.

VSW QR Restaurant OS
Supports Pydantic Settings with a standard-library fallback.

Production configuration:
- Vercel frontend: https://vsw-resto.vercel.app
- Render backend: https://vsw-resto.onrender.com
- Database: PostgreSQL

"""

import json
import os
from typing import List
from urllib.parse import urlparse


DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

PRODUCTION_ORIGIN = "https://vsw-resto.vercel.app"


def parse_allowed_origins(value) -> List[str]:
    """
    Accept either:
      - JSON array: ["https://example.com"]
      - Comma-separated string: https://a.com,https://b.com
      - Python list
    """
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
                raise ValueError(
                    "ALLOWED_ORIGINS must be a valid JSON array "
                    'or comma-separated URLs.'
                ) from exc
        else:
            origins = value.split(",")
    else:
        raise ValueError("ALLOWED_ORIGINS must be a list or string.")

    if not isinstance(origins, list):
        raise ValueError("ALLOWED_ORIGINS must contain a JSON array.")

    cleaned = []

    for origin in origins:
        if not isinstance(origin, str):
            raise ValueError("Every allowed origin must be a string.")

        origin = origin.strip().rstrip("/")

        if not origin:
            continue

        if origin == "*":
            raise ValueError(
                "Wildcard CORS is not permitted. Specify explicit origins."
            )

        parsed = urlparse(origin)

        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValueError(f"Invalid CORS origin: {origin}")

        if parsed.path or parsed.query or parsed.fragment:
            raise ValueError(
                f"CORS origin must not contain a path or query: {origin}"
            )

        cleaned.append(origin)

    if not cleaned:
        raise ValueError("At least one allowed CORS origin is required.")

    return list(dict.fromkeys(cleaned))


def validate_production_settings(settings):
    """Fail safely when production security settings are incomplete."""

    if settings.ENVIRONMENT.lower() not in ("production", "prod"):
        return

    if settings.DEBUG:
        raise ValueError("DEBUG must be false in production.")

    if not settings.DATABASE_URL:
        raise ValueError("DATABASE_URL is required in production.")

    if "localhost" in settings.DATABASE_URL or "vsw_password" in settings.DATABASE_URL:
        raise ValueError(
            "Production DATABASE_URL cannot use local development credentials."
        )

    if len(settings.JWT_SECRET_KEY) < 32:
        raise ValueError("JWT_SECRET_KEY must be at least 32 characters.")

    if len(settings.QR_TOKEN_SALT) < 32:
        raise ValueError("QR_TOKEN_SALT must be at least 32 characters.")

    if settings.JWT_SECRET_KEY == "vsw-super-secret-jwt-key":
        raise ValueError("Replace the default JWT secret in production.")

    if settings.QR_TOKEN_SALT == "vsw-table-qr-salt":
        raise ValueError("Replace the default QR token salt in production.")

    if not settings.ALLOWED_ORIGINS:
        raise ValueError("Production CORS origins must be configured.")

    if "*" in settings.ALLOWED_ORIGINS:
        raise ValueError("Wildcard CORS is not allowed in production.")


try:
    from pydantic import Field, field_validator
    from pydantic_settings import BaseSettings, SettingsConfigDict

    class Settings(BaseSettings):

        ENVIRONMENT: str = Field(default="development")
        DEBUG: bool = Field(default=True)

        APP_NAME: str = Field(default="VSW Restaurant OS Backend")
        APP_VERSION: str = Field(default="1.0.0")

        API_V1_PREFIX: str = Field(default="/api/v1")

        HOST: str = Field(default="0.0.0.0")
        PORT: int = Field(default=8080)

        ALLOWED_ORIGINS: List[str] = Field(
            default_factory=lambda: DEFAULT_ALLOWED_ORIGINS.copy()
        )

        DATABASE_URL: str = Field(default="")

        RATE_LIMIT_DEFAULT: str = Field(default="100/minute")
        RATE_LIMIT_ENABLED: bool = Field(default=True)

        FIREBASE_PROJECT_ID: str = Field(default="my-qr--management")
        FIREBASE_CREDENTIALS_PATH: str = Field(default="")

        PHONEPE_MERCHANT_ID: str = Field(default="")
        PHONEPE_SALT_KEY: str = Field(default="")
        PHONEPE_SALT_INDEX: int = Field(default=1)
        PHONEPE_ENV: str = Field(default="UAT")

        PHONEPE_CALLBACK_URL: str = Field(
            default="https://vsw-resto.onrender.com/api/v1/payments/phonepe/callback"
        )

        JWT_SECRET_KEY: str = Field(default="")
        JWT_ALGORITHM: str = Field(default="HS256")

        QR_TOKEN_SALT: str = Field(default="")
        SESSION_TTL_HOURS: int = Field(default=24)

        DEFAULT_CURRENCY: str = Field(default="INR")
        DEFAULT_GST_PERCENT: float = Field(default=5.0)

        model_config = SettingsConfigDict(
            env_file=".env",
            env_file_encoding="utf-8",
            extra="ignore",
            enable_decoding=False,
        )

        @field_validator("ALLOWED_ORIGINS", mode="before")
        @classmethod
        def validate_allowed_origins(cls, value):
            return parse_allowed_origins(value)

        def __init__(self, **values):
            super().__init__(**values)
            validate_production_settings(self)

except ImportError:

    class Settings:
        """Standard library fallback when Pydantic Settings is unavailable."""

        def __init__(self):

            self.ENVIRONMENT = os.getenv("ENVIRONMENT", "development")

            self.DEBUG = os.getenv("DEBUG", "True").lower() in (
                "true", "1", "yes"
            )

            self.APP_NAME = os.getenv(
                "APP_NAME", "VSW Restaurant OS Backend"
            )

            self.APP_VERSION = os.getenv("APP_VERSION", "1.0.0")

            self.API_V1_PREFIX = os.getenv(
                "API_V1_PREFIX", "/api/v1"
            )

            self.HOST = os.getenv("HOST", "0.0.0.0")
            self.PORT = int(os.getenv("PORT", "8080"))

            self.ALLOWED_ORIGINS = parse_allowed_origins(
                os.getenv("ALLOWED_ORIGINS")
            )

            self.DATABASE_URL = os.getenv("DATABASE_URL", "")

            self.FIREBASE_PROJECT_ID = os.getenv(
                "FIREBASE_PROJECT_ID", "my-qr--management"
            )

            self.FIREBASE_CREDENTIALS_PATH = os.getenv(
                "FIREBASE_CREDENTIALS_PATH", ""
            )

            self.PHONEPE_MERCHANT_ID = os.getenv(
                "PHONEPE_MERCHANT_ID", ""
            )

            self.PHONEPE_SALT_KEY = os.getenv(
                "PHONEPE_SALT_KEY", ""
            )

            self.PHONEPE_SALT_INDEX = int(
                os.getenv("PHONEPE_SALT_INDEX", "1")
            )

            self.PHONEPE_ENV = os.getenv("PHONEPE_ENV", "UAT")

            self.PHONEPE_CALLBACK_URL = os.getenv(
                "PHONEPE_CALLBACK_URL",
                "https://vsw-resto.onrender.com/api/v1/payments/phonepe/callback",
            )

            self.JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "")
            self.JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")

            self.QR_TOKEN_SALT = os.getenv("QR_TOKEN_SALT", "")

            self.DEFAULT_CURRENCY = os.getenv(
                "DEFAULT_CURRENCY", "INR"
            )

            self.DEFAULT_GST_PERCENT = float(
                os.getenv("DEFAULT_GST_PERCENT", "5.0")
            )

            validate_production_settings(self)


settings = Settings()
