"""
Cryptographic password/PIN hashing (Argon2id), token digesting, rate limiting, and audit logging.
"""

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any, Dict, Optional

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError, InvalidHashError
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("vsw.security")

_password_hasher = PasswordHasher(
    time_cost=2,
    memory_cost=65536,
    parallelism=2,
    hash_len=32,
    salt_len=16,
)

limiter = Limiter(
    key_func=get_remote_address,
    default_limits=[settings.RATE_LIMIT_DEFAULT],
    enabled=settings.RATE_LIMIT_ENABLED,
)


def hash_secret(plain_text: str) -> str:
    """Hashes a password or staff PIN using Argon2id."""
    if not plain_text:
        raise ValueError("Secret to hash cannot be empty.")
    return _password_hasher.hash(plain_text)


def verify_secret(plain_text: str, hashed_value: str) -> bool:
    """Verifies a password or staff PIN against an Argon2id hash."""
    if not plain_text or not hashed_value:
        return False
    try:
        return _password_hasher.verify(hashed_value, plain_text)
    except (VerifyMismatchError, InvalidHashError):
        return False


def digest_token(raw_token: str) -> str:
    """Computes a keyed SHA-256 hex digest for session/token storage without saving raw secrets."""
    key = settings.JWT_SECRET_KEY.encode("utf-8")
    return hmac.new(key, raw_token.encode("utf-8"), hashlib.sha256).hexdigest()


def generate_secure_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(val: str) -> bytes:
    padding = "=" * (-len(val) % 4)
    return base64.urlsafe_b64decode(val + padding)


def sign_staff_token(
    *,
    uid: str,
    sub_type: str,
    staff_id: str,
    restaurant_id: str,
    role: str,
    display_name: str,
    email: str,
    branch_id: Optional[str] = None,
    ttl_seconds: Optional[int] = None,
) -> str:
    """Issues an HMAC-SHA256 signed bearer token with explicit `vsw_staff.` prefix."""
    now = int(time.time())
    ttl = ttl_seconds if ttl_seconds is not None else settings.SESSION_TTL_HOURS * 3600
    payload = {
        "uid": uid,
        "sub_type": sub_type,
        "staff_id": staff_id,
        "restaurant_id": restaurant_id,
        "branch_id": branch_id,
        "role": role,
        "display_name": display_name,
        "email": email,
        "iat": now,
        "exp": now + ttl,
        "jti": secrets.token_hex(8),
    }
    payload_bytes = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    payload_b64 = _b64url_encode(payload_bytes)
    sig = hmac.new(
        settings.JWT_SECRET_KEY.encode("utf-8"),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).digest()
    return f"vsw_staff.{payload_b64}.{_b64url_encode(sig)}"


def verify_staff_token(raw_token: str) -> Optional[Dict[str, Any]]:
    """Verifies signature and expiration of a `vsw_staff.` token. Returns payload or None."""
    if not raw_token or not raw_token.startswith("vsw_staff."):
        return None
    parts = raw_token.split(".")
    if len(parts) != 3:
        return None
    _, payload_b64, sig_b64 = parts
    try:
        expected_sig = hmac.new(
            settings.JWT_SECRET_KEY.encode("utf-8"),
            payload_b64.encode("ascii"),
            hashlib.sha256,
        ).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return None
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if not isinstance(payload, dict):
            return None
        exp = int(payload.get("exp", 0))
        if exp <= int(time.time()):
            return None
        if payload.get("sub_type") not in ("waiter", "kitchen"):
            return None
        if not payload.get("restaurant_id") or not payload.get("uid"):
            return None
        return payload
    except Exception:
        return None


def record_audit_log(
    action: str,
    actor_uid: Optional[str] = None,
    actor_email: Optional[str] = None,
    restaurant_id: Optional[str] = None,
    target_type: Optional[str] = None,
    target_id: Optional[str] = None,
    ip_address: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
    db=None,
) -> None:
    """Persists an immutable security/admin audit record to PostgreSQL."""
    try:
        from app.database.session import SessionLocal
        from app.models.auth import AuditLog

        own_session = db is None
        session = db if db is not None else (SessionLocal() if SessionLocal else None)
        if session is None:
            return
        try:
            entry = AuditLog(
                actor_uid=actor_uid,
                actor_email=actor_email,
                restaurant_id=restaurant_id,
                action=action,
                target_type=target_type,
                target_id=target_id,
                ip_address=ip_address,
                metadata_json=json.dumps(metadata or {}, default=str),
            )
            session.add(entry)
            if own_session:
                session.commit()
        except Exception as err:
            if own_session:
                session.rollback()
            logger.warning("audit_log_write_failed", action=action, error=str(err))
        finally:
            if own_session:
                session.close()
    except Exception as err:
        logger.warning("audit_log_unavailable", action=action, error=str(err))
