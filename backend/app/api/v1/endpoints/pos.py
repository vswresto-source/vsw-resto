"""
POS and Waiter Management API endpoints.
Provides /api/v1/pos/waiter-assign and /api/v1/pos/reconciliation for daily audits.
"""

from typing import Dict, Any, Optional
from app.schemas.pos_kitchen import WaiterAssignmentRequest, POSReconciliationResponse
from app.schemas.order import OrderResponse
from app.services.pos_service import pos_service
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.exceptions import VSWBaseException, UnauthorizedException

try:
    from fastapi import APIRouter, Depends, Header, Path, Query
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/pos", tags=["8. POS & Billing"])

    @router.post("/waiter-assign", response_model=OrderResponse)
    async def assign_waiter(
        payload: WaiterAssignmentRequest,
        user: UserContext = Depends(get_current_user),
    ) -> OrderResponse:
        """Assigns a floor waiter to an active dining order."""
        updated = pos_service.assign_waiter_to_order(
            order_id=payload.order_id,
            waiter_id=payload.waiter_id,
            waiter_name=payload.waiter_name,
        )
        return OrderResponse(**updated)

    @router.get("/reconciliation", response_model=POSReconciliationResponse)
    async def get_reconciliation(
        restaurant_id: str = Query(...),
        date: Optional[str] = Query(None),
        user: UserContext = Depends(get_current_user),
    ) -> POSReconciliationResponse:
        """Returns daily sales totals, GST breakdown, and settlement split."""
        require_tenant_access(restaurant_id, user)
        res = pos_service.get_daily_reconciliation(restaurant_id, date)
        return POSReconciliationResponse(**res)

except ImportError:
    router = None  # type: ignore


def handle_pos_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/pos routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}
    rest_id = query_params.get("restaurant_id", "rest_demo_annapurna")

    auth_header = headers.get("Authorization", headers.get("authorization", "mock-staff-token"))
    try:
        user = verify_firebase_id_token(auth_header)
    except UnauthorizedException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    try:
        # POST /api/v1/pos/waiter-assign
        if clean_path == "/api/v1/pos/waiter-assign" and method == "POST":
            updated = pos_service.assign_waiter_to_order(
                order_id=body["order_id"],
                waiter_id=body["waiter_id"],
                waiter_name=body["waiter_name"],
            )
            return 200, {"success": True, "data": updated}

        # GET /api/v1/pos/reconciliation
        if clean_path == "/api/v1/pos/reconciliation" and method == "GET":
            target_date = query_params.get("date")
            res = pos_service.get_daily_reconciliation(rest_id, target_date)
            return 200, {"success": True, "data": res}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
