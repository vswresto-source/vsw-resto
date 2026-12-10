"""
Authentication and Identity verification endpoints.
Provides /api/v1/auth/verify, /api/v1/auth/me, and /api/v1/auth/tenants.
"""

from typing import Dict, Any, List
from app.schemas.auth import (
    UserContext,
    TokenVerifyRequest,
    TokenVerifyResponse,
    TenantMembership,
)
from app.integrations.firebase_auth import verify_firebase_id_token
from app.repositories.restaurant_repo import restaurant_repository
from app.core.exceptions import UnauthorizedException


def _resolve_memberships_dicts(user: UserContext) -> List[Dict[str, Any]]:
    memberships: List[Dict[str, Any]] = []
    seen_ids = set()
    for rest_id, role in user.tenant_roles.items():
        rest = restaurant_repository.get_by_id(rest_id)
        rest_name = rest["name"] if rest else ("Annapurna Pure Veg (Demo)" if "annapurna" in rest_id else rest_id)
        memberships.append({
            "restaurant_id": rest_id,
            "restaurant_name": rest_name,
            "role": role,
            "is_active": True,
        })
        seen_ids.add(rest_id)

    for rest_id, role in restaurant_repository.get_tenant_roles_for_user(user.user_id).items():
        if rest_id not in seen_ids:
            rest = restaurant_repository.get_by_id(rest_id)
            memberships.append({
                "restaurant_id": rest_id,
                "restaurant_name": rest["name"] if rest else rest_id,
                "role": role,
                "is_active": True,
            })
            seen_ids.add(rest_id)

    if not memberships and ("owner" in user.roles or "admin" in user.roles):
        memberships.append({
            "restaurant_id": "rest_demo_annapurna",
            "restaurant_name": "Annapurna Pure Veg (Demo)",
            "role": "owner",
            "is_active": True,
        })
    return memberships


try:
    from fastapi import APIRouter, Depends, Header
    from app.middleware.auth import get_current_user

    router = APIRouter(prefix="/auth", tags=["1. Authentication & Tenant Authorization"])

    @router.post("/verify", response_model=TokenVerifyResponse)
    async def verify_token_endpoint(payload: TokenVerifyRequest) -> TokenVerifyResponse:
        """Verifies a Firebase ID token and returns tenant membership permissions."""
        user = verify_firebase_id_token(payload.id_token)
        memberships = [TenantMembership(**m) for m in _resolve_memberships_dicts(user)]

        return TokenVerifyResponse(
            success=True,
            user=user,
            accessible_tenants=memberships,
        )

    @router.get("/me", response_model=UserContext)
    async def get_current_user_profile(user: UserContext = Depends(get_current_user)) -> UserContext:
        """Returns the currently authenticated user context and roles."""
        return user

    @router.get("/tenants", response_model=List[TenantMembership])
    async def get_user_tenants(user: UserContext = Depends(get_current_user)) -> List[TenantMembership]:
        """Returns all restaurant tenants that this user has access to."""
        return [TenantMembership(**m) for m in _resolve_memberships_dicts(user)]

    @router.post("/waiter-login")
    async def waiter_pin_login(payload: Dict[str, Any]) -> Dict[str, Any]:
        """Dedicated RBAC login endpoint for Waiter staff using Employee Code + PIN."""
        from app.repositories.waiter_repo import waiter_repository
        rest_id = str(payload.get("restaurant_id") or "rest_demo_annapurna")
        code = str(payload.get("employee_code") or "").strip().upper()
        pin = str(payload.get("pin_code") or "").strip()
        waiter = waiter_repository.verify_waiter_pin(rest_id, code, pin)
        if not waiter:
            raise UnauthorizedException("Invalid waiter employee code or staff PIN.")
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


def handle_auth_dispatch(method: str, path: str, body: Dict[str, Any], headers: Dict[str, str]) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for authentication routes."""
    clean_path = path.rstrip("/")

    if clean_path == "/api/v1/auth/waiter-login" and method == "POST":
        from app.repositories.waiter_repo import waiter_repository
        rest_id = str(body.get("restaurant_id") or "rest_demo_annapurna")
        code = str(body.get("employee_code") or "").strip().upper()
        pin = str(body.get("pin_code") or "").strip()
        waiter = waiter_repository.verify_waiter_pin(rest_id, code, pin)
        if not waiter:
            return 401, {
                "success": False,
                "error": {"code": "INVALID_WAITER_CREDENTIALS", "message": "Invalid waiter employee code or staff PIN."},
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

    if clean_path == "/api/v1/auth/verify" and method == "POST":
        id_token = body.get("id_token")
        if not id_token:
            return 400, {"success": False, "error": {"code": "MISSING_TOKEN", "message": "id_token is required."}}
        try:
            user = verify_firebase_id_token(id_token)
            memberships = _resolve_memberships_dicts(user)
            return 200, {
                "success": True,
                "user": user.model_dump() if hasattr(user, "model_dump") else user.dict(),
                "accessible_tenants": memberships,
            }
        except UnauthorizedException as e:
            return e.status_code, {"success": False, "error": e.to_dict()}

    if clean_path == "/api/v1/auth/me" and method == "GET":
        auth_header = headers.get("Authorization", headers.get("authorization", ""))
        try:
            user = verify_firebase_id_token(auth_header)
            return 200, user.model_dump() if hasattr(user, "model_dump") else user.dict()
        except UnauthorizedException as e:
            return e.status_code, {"success": False, "error": e.to_dict()}

    if clean_path == "/api/v1/auth/tenants" and method == "GET":
        auth_header = headers.get("Authorization", headers.get("authorization", ""))
        try:
            user = verify_firebase_id_token(auth_header)
            memberships = _resolve_memberships_dicts(user)
            return 200, {"success": True, "data": memberships}
        except UnauthorizedException as e:
            return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Auth route {path} not found."}}
