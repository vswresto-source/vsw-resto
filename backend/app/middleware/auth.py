"""
Authentication and Multi-Tenant Authorization Middleware.
Enforces tenant isolation, RBAC role verification, and bearer token validation.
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
    from fastapi import Request, Header, Depends, Security
    from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

    security_bearer = HTTPBearer(auto_error=False)

    async def get_current_user(
        credentials: Optional[HTTPAuthorizationCredentials] = Security(security_bearer),
        authorization: Optional[str] = Header(None),
    ) -> UserContext:
        """FastAPI dependency to extract and verify the Firebase user context."""
        raw_token = None
        if credentials and credentials.credentials:
            raw_token = credentials.credentials
        elif authorization:
            raw_token = authorization

        if not raw_token:
            raise UnauthorizedException("Authorization bearer token is required.")

        return verify_firebase_id_token(raw_token)

except ImportError:
    def get_current_user(*args, **kwargs):  # type: ignore
        pass


def require_roles(allowed_roles: List[str]) -> Callable[[UserContext], UserContext]:
    """Dependency factory enforcing user has at least one of the specified roles or super-admin."""
    def role_checker(user: UserContext) -> UserContext:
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
) -> None:
    """
    Enforces tenant isolation: verifies that the authenticated user owns or belongs
    to the specified restaurant_id. Super admins bypass tenant restriction.
    """
    if user.is_super_admin:
        return

    tenant_role = user.tenant_roles.get(restaurant_id)
    if not tenant_role:
        try:
            from app.repositories.restaurant_repo import restaurant_repository
            tenant_role = restaurant_repository.get_user_role(user.user_id, restaurant_id)
        except Exception:
            tenant_role = None

    if not tenant_role:
        raise TenantMismatchException(
            f"User '{user.email}' is not authorized to access restaurant tenant '{restaurant_id}'."
        )

    if allowed_roles and tenant_role not in allowed_roles:
        raise ForbiddenException(
            f"Role '{tenant_role}' is not permitted to perform this operation on tenant '{restaurant_id}'."
        )
