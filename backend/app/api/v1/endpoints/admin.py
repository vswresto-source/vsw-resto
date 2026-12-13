"""
SaaS Super-Admin API endpoints.
Provides /api/v1/admin/stats and /api/v1/admin/restaurants.
Requires SaaS super-admin privileges.
"""

from typing import Dict, Any, List
from app.schemas.admin_reporting import SaaSPlatformStatsResponse
from app.schemas.restaurant import RestaurantResponse
from app.services.admin_service import admin_service
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.exceptions import VSWBaseException, UnauthorizedException, ForbiddenException

try:
    from fastapi import APIRouter, Depends, Header
    from app.middleware.auth import get_current_user, require_roles
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/admin", tags=["16. SaaS Super-Admin"])

    @router.get("/stats", response_model=SaaSPlatformStatsResponse)
    async def get_platform_stats(
        user: UserContext = Depends(require_roles(["super_admin"])),
    ) -> SaaSPlatformStatsResponse:
        """Returns platform-wide tenant counts, global GMV, and system health."""
        stats = admin_service.get_platform_stats()
        return SaaSPlatformStatsResponse(**stats)

    @router.get("/restaurants", response_model=List[RestaurantResponse])
    async def list_all_restaurants(
        user: UserContext = Depends(require_roles(["super_admin"])),
    ) -> List[RestaurantResponse]:
        """Lists all tenant organizations across the entire SaaS platform."""
        tenants = admin_service.list_all_tenants()
        return [RestaurantResponse(**t) for t in tenants]

    @router.patch("/restaurants/{restaurant_id}/status")
    async def toggle_restaurant_status(
        restaurant_id: str,
        payload: Dict[str, Any],
        user: UserContext = Depends(require_roles(["super_admin"])),
    ) -> Dict[str, Any]:
        """Activates or suspends any restaurant outlet across the platform."""
        updated = admin_service.set_tenant_status(restaurant_id, bool(payload.get("is_active", True)))
        return {"success": True, "data": updated}

    @router.post("/restaurants/{restaurant_id}/plan")
    async def override_restaurant_plan(
        restaurant_id: str,
        payload: Dict[str, Any],
        user: UserContext = Depends(require_roles(["super_admin"])),
    ) -> Dict[str, Any]:
        """Overrides subscription plan for any restaurant with immediate activation."""
        sub = admin_service.override_tenant_plan(restaurant_id, str(payload.get("plan_id", "pro")))
        return {"success": True, "data": sub}

    @router.get("/rbac/members")
    async def list_rbac_members(
        restaurant_id: str = None,
        user: UserContext = Depends(require_roles(["super_admin"])),
    ) -> Dict[str, Any]:
        """Lists RBAC role assignments across all tenants or a specific restaurant."""
        return {"success": True, "data": admin_service.list_rbac_members(restaurant_id)}

    @router.post("/rbac/members")
    async def assign_rbac_member(
        payload: Dict[str, Any],
        user: UserContext = Depends(require_roles(["super_admin"])),
    ) -> Dict[str, Any]:
        """Assigns or updates an RBAC role (owner, manager, kitchen, waiter, cashier) for a user."""
        member = admin_service.assign_rbac_role(
            restaurant_id=str(payload.get("restaurant_id", "rest_demo_annapurna")),
            user_email=str(payload.get("user_email", "")),
            role=str(payload.get("role", "waiter")),
            user_id=payload.get("user_id"),
            display_name=payload.get("display_name"),
        )
        return {"success": True, "data": member}

    @router.delete("/rbac/members/{member_id}")
    async def revoke_rbac_member(
        member_id: str,
        user: UserContext = Depends(require_roles(["super_admin"])),
    ) -> Dict[str, Any]:
        """Revokes an RBAC membership assignment."""
        admin_service.revoke_rbac_role(member_id)
        return {"success": True, "message": f"RBAC member '{member_id}' revoked."}

except ImportError:
    router = None  # type: ignore


def handle_admin_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Dict[str, str] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/admin routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}

    auth_header = headers.get("Authorization", headers.get("authorization", ""))
    if not auth_header:
        return 401, {"success": False, "error": {"code": "UNAUTHORIZED", "message": "Authorization header required."}}

    try:
        user = verify_firebase_id_token(auth_header)
        if not user.is_super_admin and "super_admin" not in user.roles:
            raise ForbiddenException("Super-admin privileges required for platform management.")
    except (UnauthorizedException, ForbiddenException) as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    try:
        # GET /api/v1/admin/stats
        if clean_path == "/api/v1/admin/stats" and method == "GET":
            stats = admin_service.get_platform_stats()
            return 200, {"success": True, "data": stats}

        # GET /api/v1/admin/restaurants
        if clean_path == "/api/v1/admin/restaurants" and method == "GET":
            tenants = admin_service.list_all_tenants()
            return 200, {"success": True, "data": tenants}

        # PATCH /api/v1/admin/restaurants/{id}/status
        if clean_path.startswith("/api/v1/admin/restaurants/") and clean_path.endswith("/status") and method in ("PATCH", "PUT", "POST"):
            rest_id = clean_path.split("/")[-2]
            updated = admin_service.set_tenant_status(rest_id, bool(body.get("is_active", True)))
            return 200, {"success": True, "data": updated}

        # POST /api/v1/admin/restaurants/{id}/plan
        if clean_path.startswith("/api/v1/admin/restaurants/") and clean_path.endswith("/plan") and method == "POST":
            rest_id = clean_path.split("/")[-2]
            sub = admin_service.override_tenant_plan(rest_id, str(body.get("plan_id", "pro")))
            return 200, {"success": True, "data": sub}

        # GET /api/v1/admin/rbac/members
        if clean_path == "/api/v1/admin/rbac/members" and method == "GET":
            members = admin_service.list_rbac_members(query_params.get("restaurant_id"))
            return 200, {"success": True, "data": members}

        # POST /api/v1/admin/rbac/members
        if clean_path == "/api/v1/admin/rbac/members" and method == "POST":
            member = admin_service.assign_rbac_role(
                restaurant_id=str(body.get("restaurant_id", "rest_demo_annapurna")),
                user_email=str(body.get("user_email", "")),
                role=str(body.get("role", "waiter")),
                user_id=body.get("user_id"),
                display_name=body.get("display_name"),
            )
            return 201, {"success": True, "data": member}

        # DELETE /api/v1/admin/rbac/members/{member_id}
        if clean_path.startswith("/api/v1/admin/rbac/members/") and method == "DELETE":
            member_id = clean_path.split("/")[-1]
            admin_service.revoke_rbac_role(member_id)
            return 200, {"success": True, "message": f"RBAC member '{member_id}' revoked."}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}

    @router.get("/audit-logs")
    async def get_audit_logs(
        authorization: str = Header(None),
    ):
        from app.integrations.firebase_auth import verify_firebase_id_token
        from app.core.exceptions import ForbiddenException, UnauthorizedException
        if not authorization:
            raise UnauthorizedException("Authorization required")
        user = verify_firebase_id_token(authorization)
        if not user.is_super_admin:
            raise ForbiddenException("Super admin access required")
        return {"success": True, "data": []}

