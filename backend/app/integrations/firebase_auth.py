"""
Firebase Admin Authentication Integration.
Verifies Firebase ID tokens and extracts trusted identity claims.

Restaurant membership and authorization are handled by the database
and authentication middleware, not by Firebase custom tenant claims.
"""

import logging
import os
from typing import Any, Dict

import firebase_admin
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials

from app.core.config import settings
from app.core.exceptions import UnauthorizedException
from app.schemas.auth import UserContext

logger = logging.getLogger(__name__)


def initialize_firebase():
    """Initialize Firebase Admin and reuse an existing default app."""

    try:
        return firebase_admin.get_app()
    except ValueError:
        pass

    cred_path = settings.FIREBASE_CREDENTIALS_PATH
    project_id = settings.FIREBASE_PROJECT_ID

    if not cred_path:
        raise RuntimeError("Firebase credentials path is not configured.")

    if not os.path.isfile(cred_path):
        raise RuntimeError("Firebase credentials file is unavailable.")

    if not project_id:
        raise RuntimeError("Firebase project ID is not configured.")

    credential = credentials.Certificate(cred_path)

    return firebase_admin.initialize_app(
        credential,
        {"projectId": project_id},
    )


# Development-only test identities.
MOCK_TOKENS: Dict[str, Dict[str, Any]] = {
    "mock-owner-token": {
        "uid": "owner_demo_annapurna",
        "email": "owner@annapurna.com",
        "email_verified": True,
        "name": "V. S. Wagaraj",
        "roles": ["owner", "admin"],
        "tenant_roles": {"rest_demo_annapurna": "owner"},
        "is_super_admin": False,
    },
    "mock-staff-token": {
        "uid": "staff_waiter_ramesh",
        "email": "ramesh.waiter@annapurna.com",
        "email_verified": True,
        "name": "Ramesh Kumar (W-01)",
        "roles": ["waiter", "staff"],
        "tenant_roles": {"rest_demo_annapurna": "waiter"},
        "is_super_admin": False,
    },
    "mock-admin-token": {
        "uid": "saas_super_admin_root",
        "email": "superadmin@vswrestaurantos.com",
        "email_verified": True,
        "name": "VSW SaaS Admin",
        "roles": ["super_admin", "admin"],
        "tenant_roles": {},
        "is_super_admin": True,
    },
}


def _mock_auth_allowed() -> bool:
    """Allow mock identities only when explicitly enabled outside production."""

    environment = str(
        getattr(settings, "ENVIRONMENT", "production")
    ).strip().lower()

    explicitly_enabled = bool(
        getattr(settings, "ALLOW_MOCK_AUTH", False)
    )

    return (
        explicitly_enabled
        and environment in {"development", "dev", "test", "testing"}
    )


def _normalize_token(id_token: str) -> str:
    if not isinstance(id_token, str):
        raise UnauthorizedException("Invalid authorization token.")

    token = id_token.strip()

    if token.lower().startswith("bearer "):
        token = token[7:].strip()

    if not token:
        raise UnauthorizedException("Authorization token is required.")

    return token


def verify_firebase_id_token(id_token: str) -> UserContext:
    """
    Verify Firebase identity and return a minimal UserContext.

    Tenant membership and database roles are intentionally not loaded here.
    """

    clean_token = _normalize_token(id_token)

    if clean_token in MOCK_TOKENS:
        if not _mock_auth_allowed():
            logger.warning("Rejected mock authentication token.")
            raise UnauthorizedException("Invalid or expired authentication token.")

        data = MOCK_TOKENS[clean_token]

        return UserContext(
            uid=data["uid"],
            email=data["email"],
            email_verified=data["email_verified"],
            display_name=data["name"],
            is_super_admin=bool(data.get("is_super_admin", False)),
            roles=list(data.get("roles", ["user"])),
            tenant_roles=dict(data.get("tenant_roles", {})),
        )

    try:
        app = initialize_firebase()

        decoded = firebase_auth.verify_id_token(
            clean_token,
            app=app,
            check_revoked=True,
        )

    except Exception as exc:
        logger.warning(
            "Firebase token verification failed: %s: %s",
            type(exc).__name__,
            str(exc) if isinstance(exc, RuntimeError) else "Details hidden",
        )
        raise UnauthorizedException(
            "Invalid or expired authentication token."
        ) from exc

    uid = str(decoded.get("uid") or decoded.get("sub") or "").strip()

    if not uid:
        raise UnauthorizedException("Authentication token has no valid user ID.")

    email = str(decoded.get("email") or "").strip()

    if not email:
        email = f"{uid}@firebase.user"

    display_name = decoded.get("name")

    # Firebase custom claims are signed by Firebase Admin.
    # Database authorization will still determine effective privileges.
    firebase_super_admin_claim = decoded.get("super_admin", False)

    if not isinstance(firebase_super_admin_claim, bool):
        firebase_super_admin_claim = False

    return UserContext(
        uid=uid,
        email=email,
        email_verified=bool(decoded.get("email_verified", False)),
        display_name=str(display_name) if display_name else None,
        is_super_admin=firebase_super_admin_claim,
        roles=["user"],
        tenant_roles={},
    )