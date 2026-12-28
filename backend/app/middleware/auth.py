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
    from fastapi import Depends, Header, Security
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

        # Dev/test mock tokens are not backed by DB sessions; skip session check.
        from app.core.config import settings
        _is_mock = raw_token.startswith("mock-")
        _env = str(getattr(settings, "ENVIRONMENT", "")).lower()
        _allow_mock = bool(getattr(settings, "ALLOW_MOCK_AUTH", False)) and _env in {
            "development", "dev", "test", "testing"
        }

        if _is_mock and _allow_mock:
            # Trust the mock user entirely. Skip DB checks.
            return user

        # Require a matching, active, non-expired database session.
        from app.repositories.auth_repo import auth_repository
        if auth_repository.is_token_revoked(raw_token):
            raise UnauthorizedException(
                "Session is missing, expired, or revoked. Please sign in again."
            )

        # Confirm that the canonical database user still exists and is active.
        db_user = auth_repository.get_user_by_uid(user.user_id)
        if not db_user or not db_user.get("is_active", False):
            raise UnauthorizedException("User account is unavailable.")

        return user

except ImportError:
    def get_current_user(*args, **kwargs):  # type: ignore
        pass


def require_roles(allowed_roles: List[str]) -> Callable[[UserContext], UserContext]:
    """Dependency factory enforcing user has at least one of the specified roles or super-admin."""
    def role_checker(user: UserContext = Depends(get_current_user)) -> UserContext:
        if user.is_super_admin:
            return user
        user_roles = set(user.roles)
        if not user_roles.intersection(set(allowed_roles)):
            raise ForbiddenException(
                f"Action requires one of roles: {', '.join(allowed_roles)}. User has: {', '.join(user.roles)}"
            )
        return user
    return role_checker


def require_tenant_access(
    restaurant_id: str,
    user: UserContext,
    allowed_roles: Optional[List[str]] = None,
    branch_id: Optional[str] = None,
) -> None:
    """
    Enforces tenant isolation: verifies that the authenticated user owns or belongs
    to the specified restaurant_id (and branch_id if branch-scoped).
    Super admins bypass tenant restriction.
    """
    if user.is_super_admin:
        return

    tenant_role = user.tenant_roles.get(restaurant_id)
    scoped_branch_id: Optional[str] = getattr(user, "branch_scopes", {}).get(restaurant_id)

    if not tenant_role:
        try:
            from app.repositories.restaurant_repo import restaurant_repository
            tenant_role = restaurant_repository.get_user_role(user.user_id, restaurant_id)
        except Exception:
            tenant_role = None

    # Fallback: check DB restaurant_members for real Firebase users
    if not tenant_role or (branch_id and scoped_branch_id is None):
        try:
            from app.database.session import SessionLocal
            from app.models.restaurant import RestaurantMember
            db = SessionLocal()
            try:
                member = (
                    db.query(RestaurantMember)
                    .filter(
                        RestaurantMember.restaurant_id == restaurant_id,
                        RestaurantMember.user_id == user.user_id,
                        RestaurantMember.is_active.is_(True),
                        RestaurantMember.is_deleted.is_(False),
                    )
                    .first()
                )
                if member:
                    if not tenant_role:
                        tenant_role = member.role
                    if scoped_branch_id is None and member.branch_id:
                        scoped_branch_id = member.branch_id
            finally:
                db.close()
        except Exception as exc:
            import logging
            logging.getLogger(__name__).warning("DB tenant lookup failed: %s", exc)

    if not tenant_role:
        raise TenantMismatchException(
            f"User '{user.email}' is not authorized to access restaurant tenant '{restaurant_id}'."
        )

    if branch_id and scoped_branch_id and branch_id != scoped_branch_id:
        raise ForbiddenException(
            f"User '{user.email}' is scoped to branch '{scoped_branch_id}' and cannot access branch '{branch_id}'."
        )

    if allowed_roles and tenant_role not in allowed_roles:
        raise ForbiddenException(
            f"Role '{tenant_role}' is not permitted to perform this operation on tenant '{restaurant_id}'."
        )