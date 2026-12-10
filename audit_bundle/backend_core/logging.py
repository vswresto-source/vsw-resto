"""
Structured JSON logging setup for VSW Restaurant OS.
Redacts sensitive authentication tokens, passwords, and payment secrets before emission.
"""

import logging
import sys
from typing import Any, Dict

import structlog

_SENSITIVE_KEYS = {
    "authorization",
    "id_token",
    "token",
    "access_token",
    "refresh_token",
    "password",
    "pin",
    "pin_code",
    "pin_hash",
    "secret",
    "jwt_secret_key",
    "qr_token_salt",
    "salt_key",
    "phonepe_salt_key",
    "database_url",
}


def redact_sensitive_fields(_logger: Any, _method_name: str, event_dict: Dict[str, Any]) -> Dict[str, Any]:
    """Structlog processor that masks secrets and authorization credentials."""
    for key in list(event_dict.keys()):
        if key.lower() in _SENSITIVE_KEYS:
            event_dict[key] = "[REDACTED]"
        elif isinstance(event_dict[key], dict):
            event_dict[key] = {
                sub_k: ("[REDACTED]" if str(sub_k).lower() in _SENSITIVE_KEYS else sub_v)
                for sub_k, sub_v in event_dict[key].items()
            }
    return event_dict


def configure_logging(level: str = "INFO") -> None:
    """Configures structured JSON logging via structlog and stdlib logging."""
    numeric_level = getattr(logging, level.upper(), logging.INFO)
    logging.basicConfig(
        format="%(message)s",
        stream=sys.stdout,
        level=numeric_level,
        force=True,
    )

    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso", utc=True),
            redact_sensitive_fields,
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(numeric_level),
        context_class=dict,
        logger_factory=structlog.PrintLoggerFactory(file=sys.stdout),
        cache_logger_on_first_use=True,
    )


def get_logger(name: str = "vsw.backend"):
    return structlog.get_logger(name)
