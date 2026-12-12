"""
Authentication and Multi-Tenant Authorization Middleware.
Enforces Firebase identity, persistent session validation,
tenant isolation, and RBAC role verification.
"""

from typing import Optional, List, Callable

from app.core.exceptions import (
    UnauthorizedException,
    TenantMismatchException,
    ForbiddenException,
)
from app.schemas.auth import UserContext
from app.integrations.firebase_auth import verify_firebase_id_token

try:
    from fastapi import Header, Security
    from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

    security_bearer = HTTPBearer(auto_error=False)

    async def get_current_user(
        credentials: Optional[HTTPAuthorizationCredentials] = Security(security_bearer),
        authorization: Optional[str] = Header(None),
    ) -> UserContext:
        """
        Verify Firebase identity and require an active persistent DB session.
        """
        raw_token = None

        if credentials and credentials.credentials:
            raw_token = credentials.credentials
        elif authorization:
            parts = authorization.strip().split(None, 1)

            if len(parts) != 2 or parts[0].lower() != "bearer":
                raise UnauthorizedException(
                    "A valid Bearer authorization header is required."
                )

            raw_token = parts[1].strip()

        if not raw_token:
            raise UnauthorizedException(
                "Authorization bearer token is required."
            )

        # Verify the Firebase identity first.
        user = verify_firebase_id_token(raw_token)

        # Require a matching, active, non-expired database session.
        from app.repositories.auth_repo import auth_repository

        if auth_repository.is_token_revoked(raw_token):
            raise UnauthorizedException(
                "Session is missing, expired, or revoked. Please sign in again."
            )

        # Confirm that the canonical database user still exists and is active.
        db_user = auth_repository.get_user_by_uid(user.user_id)

        if not db_user or not db_user.get("is_active", False):
            raise UnauthorizedException(
                "User account is unavailable or inactive."
            )

        # Super-admin status comes from the database, not a client-provided role.
        if hasattr(user, "model_dump"):
            user_data = user.model_dump()
        else:
            user_data = user.dict()

        user_data["is_super_admin"] = bool(
            db_user.get("is_super_admin", False)
        )

        return UserContext(**user_data)

except ImportError:
    def get_current_user(*args, **kwargs):  # type: ignore
        raise RuntimeError("FastAPI is required for authentication middleware.")


def require_roles(
    allowed_roles: List[str],
) -> Callable[[UserContext], UserContext]:
    """Require at least one permitted role or canonical super-admin status."""

    def role_checker(user: UserContext) -> UserContext:
        if user.is_super_admin:
            return user

        user_roles = set(user.roles or [])

        if not user_roles.intersection(set(allowed_roles)):
            raise ForbiddenException(
                f"Action requires one of roles: {', '.join(allowed_roles)}."
            )

        return user

    return role_checker


def require_tenant_access(
    restaurant_id: str,
    user: UserContext,
    allowed_roles: Optional[List[str]] = None,
) -> None:
    """
    Verify that the authenticated user belongs to the requested restaurant.
    """

    if user.is_super_admin:
        return

    tenant_role = user.tenant_roles.get(restaurant_id)

    if not tenant_role:
        try:
            from app.repositories.restaurant_repo import restaurant_repository

            tenant_role = restaurant_repository.get_user_role(
                user.user_id,
                restaurant_id,
            )
        except Exception:
            tenant_role = None

    if not tenant_role:
        raise TenantMismatchException(
            f"User '{user.email}' is not authorized to access "
            f"restaurant tenant '{restaurant_id}'."
        )

    if allowed_roles and tenant_role not in allowed_roles:
        raise ForbiddenException(
            f"Role '{tenant_role}' is not permitted for this operation."
        )
