"""
Kitchen Display System (KDS) API endpoints.
Provides /api/v1/kitchen/tickets and /api/v1/kitchen/bulk-prep for kitchen staff and head chefs.
"""

from typing import Dict, Any, List, Optional
from app.schemas.pos_kitchen import KDSQueueResponse, BulkPrepItem
from app.schemas.order import OrderResponse
from app.services.kitchen_service import kitchen_service
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.exceptions import VSWBaseException, UnauthorizedException

try:
    from fastapi import APIRouter, Depends, Header, Path, Query
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/kitchen", tags=["9. Kitchen Display System (KDS)"])

    @router.get("/tickets", response_model=List[OrderResponse])
    async def get_kitchen_tickets(
        restaurant_id: str = Query(...),
        user: UserContext = Depends(get_current_user),
    ) -> List[OrderResponse]:
        """Returns all live tickets currently requiring preparation in the kitchen."""
        require_tenant_access(restaurant_id, user)
        tickets = kitchen_service.get_kitchen_tickets(restaurant_id)
        return [OrderResponse(**t) for t in tickets]

    @router.get("/bulk-prep", response_model=KDSQueueResponse)
    async def get_bulk_prep(
        restaurant_id: str = Query(...),
        user: UserContext = Depends(get_current_user),
    ) -> KDSQueueResponse:
        """Returns aggregated dish prep queue for chefs to cook in bulk."""
        require_tenant_access(restaurant_id, user)
        res = kitchen_service.get_bulk_prep_queue(restaurant_id)
        return KDSQueueResponse(
            active_ticket_count=res["active_ticket_count"],
            bulk_items=[BulkPrepItem(**it) for it in res["bulk_items"]],
        )

except ImportError:
    router = None  # type: ignore


def handle_kitchen_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/kitchen routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}
    rest_id = query_params.get("restaurant_id", "rest_demo_annapurna")

    auth_header = headers.get("Authorization", headers.get("authorization", "mock-staff-token"))
    try:
        user = verify_firebase_id_token(auth_header)
    except UnauthorizedException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    try:
        # GET /api/v1/kitchen/tickets
        if clean_path == "/api/v1/kitchen/tickets" and method == "GET":
            tickets = kitchen_service.get_kitchen_tickets(rest_id)
            return 200, {"success": True, "data": tickets}

        # GET /api/v1/kitchen/bulk-prep
        if clean_path == "/api/v1/kitchen/bulk-prep" and method == "GET":
            res = kitchen_service.get_bulk_prep_queue(rest_id)
            return 200, {"success": True, "data": res}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
