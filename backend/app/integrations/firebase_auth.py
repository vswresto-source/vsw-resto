
"""
Firebase Admin Authentication Integration.
Verifies Firebase ID tokens, extracts claims, and maps user tenant authorization.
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


# ============================================================
# FIREBASE ADMIN INITIALIZATION
# ============================================================

def initialize_firebase():
    """
    Initialize Firebase Admin using the configured service account.
    Supports Render Secret Files and reuses an existing default app.
    """

    # Use the public Firebase Admin API.
    try:
        return firebase_admin.get_app()
    except ValueError:
        pass

    cred_path = settings.FIREBASE_CREDENTIALS_PATH
    project_id = settings.FIREBASE_PROJECT_ID

    if not cred_path:
        raise RuntimeError(
            "FIREBASE_CREDENTIALS_PATH is not configured."
        )

    if not os.path.isfile(cred_path):
        raise FileNotFoundError(
            f"Firebase credentials file not found: {cred_path}"
        )

    if not project_id:
        raise RuntimeError(
            "FIREBASE_PROJECT_ID is not configured."
        )

    cred = credentials.Certificate(cred_path)

    return firebase_admin.initialize_app(
        cred,
        {"projectId": project_id},
    )


# ============================================================
# DEVELOPMENT MOCK TOKENS
# ============================================================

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


def _is_development_environment() -> bool:
    """Mock authentication is permitted only outside production."""
    environment = str(
        getattr(settings, "ENVIRONMENT", "production")
    ).strip().lower()

    return environment in {
        "development",
        "dev",
        "test",
        "testing",
    }


# ============================================================
# FIREBASE TOKEN VERIFICATION
# ============================================================

def verify_firebase_id_token(id_token: str) -> UserContext:
    """
    Verify a Firebase Authentication ID token and return UserContext.
    Rejects invalid tokens and Firebase configuration failures.
    """

    if not id_token or not isinstance(id_token, str):
        raise UnauthorizedException(
            "Authorization token is missing or malformed."
        )

    clean_token = id_token.strip()

    if clean_token.lower().startswith("bearer "):
        clean_token = clean_token[7:].strip()

    if not clean_token:
        raise UnauthorizedException(
            "Authorization token is empty."
        )

    # Mock tokens are strictly restricted to development/testing.
    if _is_development_environment() and clean_token in MOCK_TOKENS:
        data = MOCK_TOKENS[clean_token]

        return UserContext(
            uid=data["uid"],
            email=data["email"],
            email_verified=data["email_verified"],
            display_name=data["name"],
            is_super_admin=data["is_super_admin"],
            roles=data["roles"],
            tenant_roles=data["tenant_roles"],
        )

    # Initialize Firebase Admin.
    try:
        app = initialize_firebase()

    except Exception as e:
        logger.exception(
            "Firebase Admin initialization failed: %s",
            type(e).__name__,
        )

        raise UnauthorizedException(
            f"Firebase configuration error: {type(e).__name__}: {e}"
        ) from e

    # Verify the actual Firebase ID token.
    try:
        decoded = firebase_auth.verify_id_token(
            clean_token,
            app=app,
            check_revoked=True,
        )

    except Exception as e:
        logger.warning(
            "Firebase token verification failed: %s",
            type(e).__name__,
        )

        raise UnauthorizedException(
            f"Firebase token verification failed: {e}"
        ) from e

    uid = str(decoded.get("uid") or decoded.get("sub") or "")

    if not uid:
        raise UnauthorizedException(
            "Firebase token does not contain a valid user ID."
        )

    email = str(
        decoded.get("email") or f"{uid}@firebase.user"
    )

    email_verified = bool(
        decoded.get("email_verified", False)
    )

    name = decoded.get("name")

    is_super_admin = bool(
        decoded.get("super_admin", False)
        or email.lower() in {
            "v1suwagaraj@gmail.com",
            "admin@vswrestaurantos.com",
        }
    )

    roles = ["user"]

    if is_super_admin:
        roles.append("super_admin")

    # Load tenant authorization from verified claims and repository.
    claims_roles = decoded.get("tenant_roles") or {}

    if not isinstance(claims_roles, dict):
        raise UnauthorizedException(
            "Invalid tenant authorization claims."
        )

    merged_tenant_roles = dict(claims_roles)

    try:
        from app.repositories.restaurant_repo import (
            restaurant_repository,
        )

        repository_roles = (
            restaurant_repository.get_tenant_roles_for_user(uid)
        )

        if isinstance(repository_roles, dict):
            merged_tenant_roles.update(repository_roles)

    except Exception:
        logger.exception(
            "Failed to load tenant roles for uid=%s",
            uid,
        )

    if merged_tenant_roles and "owner" not in roles:
        roles.append("owner")

    return UserContext(
        uid=uid,
        email=email,
        email_verified=email_verified,
        display_name=name,
        is_super_admin=is_super_admin,
        roles=roles,
        tenant_roles=merged_tenant_roles,
    )
