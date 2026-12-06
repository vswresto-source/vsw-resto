"""
Core application settings and environment configuration.
Supports Pydantic Settings when installed, with a reliable standard library fallback.
"""

import os
from typing import List

try:
    from pydantic_settings import BaseSettings
    from pydantic import Field

    class Settings(BaseSettings):
        ENVIRONMENT: str = Field(default="development")
        DEBUG: bool = Field(default=True)
        APP_NAME: str = Field(default="VSW Restaurant OS Backend")
        APP_VERSION: str = Field(default="1.0.0")
        API_V1_PREFIX: str = Field(default="/api/v1")
        HOST: str = Field(default="0.0.0.0")
        PORT: int = Field(default=8080)
        
        ALLOWED_ORIGINS: List[str] = Field(
            default=[
                "http://localhost:3000",
                "http://127.0.0.1:3000",
                "https://ais-dev-mco7zf5kwrr4yzq6pxscwh-106316615649.asia-east1.run.app",
            ]
        )
        
        # PostgreSQL Database URL
        DATABASE_URL: str = Field(
            default="postgresql+psycopg2://vsw_user:vsw_password@localhost:5432/vsw_restaurant_os"
        )
        
        # Firebase Admin Configuration
        FIREBASE_PROJECT_ID: str = Field(default="my-qr--management")
        FIREBASE_CREDENTIALS_PATH: str = Field(default="")
        
        # PhonePe UPI Gateway
        PHONEPE_MERCHANT_ID: str = Field(default="M22O8Z9EXAMPLE")
        PHONEPE_SALT_KEY: str = Field(default="f196a6d6-example-salt-key-phonepe")
        PHONEPE_SALT_INDEX: int = Field(default=1)
        PHONEPE_ENV: str = Field(default="UAT")
        PHONEPE_CALLBACK_URL: str = Field(
            default="https://api.vswrestaurantos.com/api/v1/payments/phonepe/callback"
        )
        
        # Security
        JWT_SECRET_KEY: str = Field(default="vsw-super-secret-jwt-key")
        JWT_ALGORITHM: str = Field(default="HS256")
        QR_TOKEN_SALT: str = Field(default="vsw-table-qr-salt")
        
        # Currency defaults
        DEFAULT_CURRENCY: str = Field(default="INR")
        DEFAULT_GST_PERCENT: float = Field(default=5.0)

        class Config:
            env_file = ".env"
            extra = "ignore"

except ImportError:
    # Standard library fallback if pydantic-settings is not installed in the execution environment
    class Settings:  # type: ignore
        def __init__(self):
            self.ENVIRONMENT = os.getenv("ENVIRONMENT", "development")
            self.DEBUG = os.getenv("DEBUG", "True").lower() in ("true", "1")
            self.APP_NAME = os.getenv("APP_NAME", "VSW Restaurant OS Backend")
            self.APP_VERSION = os.getenv("APP_VERSION", "1.0.0")
            self.API_V1_PREFIX = os.getenv("API_V1_PREFIX", "/api/v1")
            self.HOST = os.getenv("HOST", "0.0.0.0")
            self.PORT = int(os.getenv("PORT", "8080"))
            origins = os.getenv("ALLOWED_ORIGINS", "")
            self.ALLOWED_ORIGINS = (
                [o.strip() for o in origins.split(",") if o.strip()]
                if origins
                else [
                    "http://localhost:3000",
                    "http://127.0.0.1:3000",
                    "https://ais-dev-mco7zf5kwrr4yzq6pxscwh-106316615649.asia-east1.run.app",
                ]
            )
            self.DATABASE_URL = os.getenv(
                "DATABASE_URL",
                "postgresql+psycopg2://vsw_user:vsw_password@localhost:5432/vsw_restaurant_os",
            )
            self.FIREBASE_PROJECT_ID = os.getenv(
                "FIREBASE_PROJECT_ID",
                "my-qr--management",
            )
            self.FIREBASE_CREDENTIALS_PATH = os.getenv("FIREBASE_CREDENTIALS_PATH", "")
            self.PHONEPE_MERCHANT_ID = os.getenv("PHONEPE_MERCHANT_ID", "M22O8Z9EXAMPLE")
            self.PHONEPE_SALT_KEY = os.getenv("PHONEPE_SALT_KEY", "f196a6d6-example-salt-key-phonepe")
            self.PHONEPE_SALT_INDEX = int(os.getenv("PHONEPE_SALT_INDEX", "1"))
            self.PHONEPE_ENV = os.getenv("PHONEPE_ENV", "UAT")
            self.PHONEPE_CALLBACK_URL = os.getenv(
                "PHONEPE_CALLBACK_URL",
                "https://api.vswrestaurantos.com/api/v1/payments/phonepe/callback",
            )
            self.JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "vsw-super-secret-jwt-key")
            self.JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
            self.QR_TOKEN_SALT = os.getenv("QR_TOKEN_SALT", "vsw-table-qr-salt")
            self.DEFAULT_CURRENCY = os.getenv("DEFAULT_CURRENCY", "INR")
            self.DEFAULT_GST_PERCENT = float(os.getenv("DEFAULT_GST_PERCENT", "5.0"))


settings = Settings()
