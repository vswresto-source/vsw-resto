
"""
Authentication and Identity verification endpoints.
Provides /api/v1/auth/verify, /api/v1/auth/me, and /api/v1/auth/tenants.
"""

from typing import Dict, Any, List
import logging

from app.schemas.auth import (
    UserContext,
    TokenVerifyRequest,
    TokenVerifyResponse,
    TenantMembership,
)
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.security import limiter
from app.repositories.restaurant_repo import restaurant_repository
from app.core.exceptions import UnauthorizedException

logger = logging.getLogger(__name__)


def _resolve_memberships_dicts(user: UserContext) -> List[Dict[str, Any]]:
    memberships: List[Dict[str, Any]] = []
    seen_ids = set()

    for rest_id, role in user.tenant_roles.items():
        rest = restaurant_repository.get_by_id(rest_id)
        rest_name = rest["name"] if rest else rest_id

        memberships.append({
            "restaurant_id": rest_id,
            "restaurant_name": rest_name,
            "role": role,
            "is_active": True,
        })
        seen_ids.add(rest_id)

    for rest_id, role in restaurant_repository.get_tenant_roles_for_user(
        user.user_id
    ).items():
        if rest_id not in seen_ids:
            rest = restaurant_repository.get_by_id(rest_id)

            memberships.append({
                "restaurant_id": rest_id,
                "restaurant_name": rest["name"] if rest else rest_id,
                "role": role,
                "is_active": True,
            })
            seen_ids.add(rest_id)

    return memberships


def _create_persistent_login(raw_token: str, user: UserContext):
    """Persist the verified Firebase user and create a database session."""
    from app.repositories.auth_repo import auth_repository
    from app.core.security import record_audit_log
    from app.database.session import db_session_scope

    if not user.email:
        raise UnauthorizedException("A verified account email is required.")

    original_roles = list(user.roles)
    original_tenant_roles = dict(user.tenant_roles)

    with db_session_scope() as db:
        db_user = auth_repository.upsert_user(
            firebase_uid=user.user_id,
            email=user.email,
            email_verified=user.email_verified,
            display_name=user.display_name,
            is_super_admin=None,
            db=db,
        )

        canonical_user = auth_repository.get_user_by_uid(
            user.user_id,
            db=db,
        )

        if not canonical_user or not canonical_user.get("is_active", False):
            raise UnauthorizedException("User account is unavailable.")

        session = auth_repository.create_session(
            user_id=db_user["id"],
            firebase_uid=user.user_id,
            raw_token=raw_token,
            db=db,
        )

        record_audit_log(
            action="auth.login",
            actor_uid=user.uid,
            actor_email=user.email,
            restaurant_id=session.get("active_restaurant_id"),
            db=db,
        )

    user_data = (
        user.model_dump()
        if hasattr(user, "model_dump")
        else user.dict()
    )

    user_data["is_super_admin"] = bool(
        canonical_user.get("is_super_admin", False)
    )
    user_data["roles"] = original_roles
    user_data["tenant_roles"] = original_tenant_roles

    return UserContext(**user_data), session


try:
    from fastapi import APIRouter, Depends, Header, Request
    from app.middleware.auth import get_current_user

    router = APIRouter(
        prefix="/auth",
        tags=["1. Authentication & Tenant Authorization"],
    )

    @router.post("/verify", response_model=TokenVerifyResponse)
    @limiter.limit("5/minute")
    async def verify_token_endpoint(
        request: Request,
        payload: TokenVerifyRequest,
    ) -> TokenVerifyResponse:
        """Verify Firebase identity and create a persistent application session."""

        user = verify_firebase_id_token(payload.id_token)
        user, session = _create_persistent_login(payload.id_token, user)

        memberships = [
            TenantMembership(**membership)
            for membership in _resolve_memberships_dicts(user)
        ]

        return TokenVerifyResponse(
            success=True,
            user=user,
            accessible_tenants=memberships,
            session_id=session.get("id"),
            needs_onboarding=(len(memberships) == 0),
        )

    @router.post("/logout")
    async def logout_endpoint(
        user: UserContext = Depends(get_current_user),
        authorization: str = Header(None),
    ) -> Dict[str, Any]:
        """Revoke the current persistent application session."""

        from app.repositories.auth_repo import auth_repository

        if not authorization:
            raise UnauthorizedException(
                "Authorization bearer token is required."
            )

        parts = authorization.strip().split(None, 1)

        if len(parts) != 2 or parts[0].lower() != "bearer":
            raise UnauthorizedException(
                "A valid Bearer token is required."
            )

        revoked = auth_repository.revoke_session(
            raw_token=parts[1].strip()
        )

        if not revoked:
            raise UnauthorizedException(
                "No active session was found."
            )

        return {
            "success": True,
            "message": "Session logged out successfully.",
        }

    @router.get("/me", response_model=UserContext)
    async def get_current_user_profile(
        user: UserContext = Depends(get_current_user),
    ) -> UserContext:
        """Returns the currently authenticated user context and roles."""
        return user

    @router.get("/tenants", response_model=List[TenantMembership])
    async def get_user_tenants(
        user: UserContext = Depends(get_current_user),
    ) -> List[TenantMembership]:
        """Returns all restaurant tenants accessible to the current user."""

        return [
            TenantMembership(**membership)
            for membership in _resolve_memberships_dicts(user)
        ]

    @router.post("/waiter-login")
    async def waiter_pin_login(
        payload: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Dedicated RBAC login for Waiter staff using Employee Code + PIN."""

        from app.repositories.waiter_repo import waiter_repository

        rest_id = str(payload.get("restaurant_id") or "").strip()

        if not rest_id:
            raise UnauthorizedException("restaurant_id is required.")

        code = str(
            payload.get("employee_code") or ""
        ).strip().upper()

        pin = str(payload.get("pin_code") or "").strip()

        waiter = waiter_repository.verify_waiter_pin(
            rest_id,
            code,
            pin,
        )

        if not waiter:
            raise UnauthorizedException(
                "Invalid waiter employee code or staff PIN."
            )

        return {
            "success": True,
            "role": "waiter",
            "waiter": waiter,
            "user": {
                "uid": waiter["id"],
                "email": f"{code.lower()}@waiter.vswresto.local",
                "email_verified": True,
                "display_name": waiter["name"],
                "is_super_admin": False,
                "roles": ["waiter", "staff"],
                "tenant_roles": {rest_id: "waiter"},
            },
        }

except ImportError:
    router = None  # type: ignore


def _extract_bearer_token(header: str) -> str:
    from app.core.config import settings

    value = (header or "").strip()

    if not value:
        raise UnauthorizedException(
            "Authorization bearer token is required."
        )

    parts = value.split(None, 1)

    # Support raw mock tokens only in development/testing.
    environment = str(settings.ENVIRONMENT).strip().lower()
    mock_allowed = (
        bool(settings.ALLOW_MOCK_AUTH)
        and environment in {"development", "dev", "test", "testing"}
    )

    if value.startswith("mock-") and mock_allowed:
        return value

    if (
        len(parts) != 2
        or parts[0].lower() != "bearer"
        or not parts[1].strip()
    ):
        raise UnauthorizedException(
            "A valid Bearer authorization header is required."
        )

    return parts[1].strip()

def _get_dispatch_user(token: str) -> UserContext:
    """
    Authenticate dispatcher requests using the same safe rules as middleware.

    Mock tokens are allowed only when explicitly enabled in development
    or testing. Real Firebase tokens require a valid persistent session.
    """

    from app.core.config import settings
    from app.repositories.auth_repo import auth_repository

    user = verify_firebase_id_token(token)

    environment = str(
        settings.ENVIRONMENT
    ).strip().lower()

    mock_allowed = (
        bool(settings.ALLOW_MOCK_AUTH)
        and environment in {
            "development",
            "dev",
            "test",
            "testing",
        }
    )

    # Development/test mock identities do not require persisted sessions.
    if token.startswith("mock-") and mock_allowed:
        return user

    # Real authentication requires an active persistent session.
    if auth_repository.is_token_revoked(token):
        raise UnauthorizedException(
            "Session is missing, expired, or revoked."
        )

    db_user = auth_repository.get_user_by_uid(user.user_id)

    if not db_user or not db_user.get("is_active", False):
        raise UnauthorizedException(
            "User account is unavailable."
        )

    user_data = (
        user.model_dump()
        if hasattr(user, "model_dump")
        else user.dict()
    )

    user_data["is_super_admin"] = bool(
        db_user.get("is_super_admin", False)
    )

    return UserContext(**user_data)


def handle_auth_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for authentication routes."""

    clean_path = path.rstrip("/")

    # Waiter login: Employee Code + PIN.
    if (
        clean_path == "/api/v1/auth/waiter-login"
        and method == "POST"
    ):
        from app.repositories.waiter_repo import waiter_repository

        rest_id = str(body.get("restaurant_id") or "")

        if not rest_id:
            return 400, {
                "success": False,
                "error": {
                    "code": "MISSING_RESTAURANT_ID",
                    "message": "restaurant_id is required.",
                },
            }

        code = str(
            body.get("employee_code") or ""
        ).strip().upper()

        pin = str(body.get("pin_code") or "").strip()

        waiter = waiter_repository.verify_waiter_pin(
            rest_id,
            code,
            pin,
        )

        if not waiter:
            return 401, {
                "success": False,
                "error": {
                    "code": "INVALID_WAITER_CREDENTIALS",
                    "message": "Invalid waiter employee code or staff PIN.",
                },
            }

        return 200, {
            "success": True,
            "role": "waiter",
            "waiter": waiter,
            "user": {
                "uid": waiter["id"],
                "email": f"{code.lower()}@waiter.vswresto.local",
                "email_verified": True,
                "display_name": waiter["name"],
                "is_super_admin": False,
                "roles": ["waiter", "staff"],
                "tenant_roles": {rest_id: "waiter"},
            },
        }

    # Firebase identity verification.
    if (
        clean_path == "/api/v1/auth/verify"
        and method == "POST"
    ):
        id_token = body.get("id_token")

        if not id_token:
            return 400, {
                "success": False,
                "error": {
                    "code": "MISSING_TOKEN",
                    "message": "id_token is required.",
                },
            }

        try:
            user = verify_firebase_id_token(id_token)

            user, session = _create_persistent_login(
                id_token,
                user,
            )

            memberships = _resolve_memberships_dicts(user)

            return 200, {
                "success": True,
                "user": (
                    user.model_dump()
                    if hasattr(user, "model_dump")
                    else user.dict()
                ),
                "accessible_tenants": memberships,
                "session_id": session.get("id"),
            }

        except UnauthorizedException as e:
            return e.status_code, {
                "success": False,
                "error": e.to_dict(),
            }

    # Current authenticated user.
    if (
        clean_path == "/api/v1/auth/me"
        and method == "GET"
    ):
        auth_header = headers.get(
            "Authorization",
            headers.get("authorization", ""),
        )

        try:
            token = _extract_bearer_token(auth_header)
            user = _get_dispatch_user(token)

            user_data = (
                user.model_dump()
                if hasattr(user, "model_dump")
                else user.dict()
            )

            return 200, user_data

        except UnauthorizedException as e:
            return e.status_code, {
                "success": False,
                "error": e.to_dict(),
            }

    # Current user's accessible restaurant tenants.
    if (
        clean_path == "/api/v1/auth/tenants"
        and method == "GET"
    ):
        auth_header = headers.get(
            "Authorization",
            headers.get("authorization", ""),
        )

        try:
            token = _extract_bearer_token(auth_header)
            user = _get_dispatch_user(token)

            memberships = _resolve_memberships_dicts(user)

            return 200, {
                "success": True,
                "data": memberships,
            }

        except UnauthorizedException as e:
            return e.status_code, {
                "success": False,
                "error": e.to_dict(),
            }

    return 404, {
        "success": False,
        "error": {
            "code": "ENDPOINT_NOT_FOUND",
            "message": f"Auth route {path} not found.",
        },
    }
