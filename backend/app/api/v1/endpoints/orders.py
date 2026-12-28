"""
Order Management API endpoints.
Provides /api/v1/orders for creation, listing, details, and live kitchen state transitions.
"""

from typing import Dict, Any, List, Optional
from app.schemas.order import (
    CustomerOrderCreatedResponse,
    OrderCreate,
    OrderResponse,
    OrderStatusUpdate,
)
from app.services.order_service import order_service
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.exceptions import VSWBaseException, UnauthorizedException

try:
    from fastapi import APIRouter, Depends, Header, Path, Query
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/orders", tags=["6. Order Management & Kitchen Transmission"])

    @router.post("", response_model=CustomerOrderCreatedResponse, status_code=201)
    async def create_order(
        payload: OrderCreate,
    ) -> CustomerOrderCreatedResponse:
        """
        Creates a customer or POS dine-in order.
        Computes integer paise arithmetic and validates table QR token.
        """
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        created = order_service.create_order(data)
        return CustomerOrderCreatedResponse(**created)

    @router.get("/track/{order_id}", response_model=OrderResponse)
    async def track_customer_order(
        order_id: str = Path(...),
        token: str = Query(..., min_length=20, max_length=64),
    ) -> OrderResponse:
        """Return a customer order only when its unguessable tracking token matches."""
        return OrderResponse(**order_service.track_order(order_id, token))

    @router.get("", response_model=List[OrderResponse])
    async def list_orders(
        restaurant_id: str = Query(...),
        status: Optional[str] = Query(None),
        payment_status: Optional[str] = Query(None),
        table_number: Optional[str] = Query(None),
        user: UserContext = Depends(get_current_user),
    ) -> List[OrderResponse]:
        """Lists active and past orders for a restaurant."""
        require_tenant_access(restaurant_id, user)
        orders = order_service.list_orders(
            restaurant_id=restaurant_id,
            status=status,
            payment_status=payment_status,
            table_number=table_number,
        )
        return [OrderResponse(**o) for o in orders]

    @router.get("/{order_id}", response_model=OrderResponse)
    async def get_order_details(
        order_id: str = Path(...),
        user: UserContext = Depends(get_current_user),
    ) -> OrderResponse:
        """Gets full order details including line items and paise calculations."""
        order = order_service.get_order(order_id)
        require_tenant_access(order["restaurant_id"], user)
        return OrderResponse(**order)

    @router.patch("/{order_id}/status", response_model=OrderResponse)
    async def update_order_status(
        order_id: str = Path(...),
        payload: OrderStatusUpdate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> OrderResponse:
        """Transitions order status (pending -> accepted -> preparing -> ready -> served)."""
        existing = order_service.get_order(order_id)
        require_tenant_access(
            existing["restaurant_id"],
            user,
            allowed_roles=["owner", "admin", "manager", "chef", "waiter", "staff"],
        )
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        updated = order_service.update_order_status(
            order_id=order_id,
            status=data["status"],
            cancellation_reason=data.get("cancellation_reason"),
            assigned_waiter_name=data.get("assigned_waiter_name"),
        )
        return OrderResponse(**updated)

except ImportError:
    router = None  # type: ignore


def handle_orders_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/orders routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}

    try:
        # POST /api/v1/orders (Can be called by customer via QR scan or by staff)
        if clean_path == "/api/v1/orders" and method == "POST":
            created = order_service.create_order(body)
            return 201, {"success": True, "data": created}

        # GET /api/v1/orders/track/{order_id}
        if clean_path.startswith("/api/v1/orders/track/") and method == "GET":
            order_id = clean_path.rsplit("/", 1)[-1]
            tracked = order_service.track_order(
                order_id,
                query_params.get("token", ""),
            )
            tracked.pop("customer_session_token", None)
            return 200, {"success": True, "data": tracked}

        # Authenticated endpoints
        auth_header = headers.get("Authorization", headers.get("authorization", "mock-owner-token"))
        user = verify_firebase_id_token(auth_header)

        # GET /api/v1/orders
        if clean_path == "/api/v1/orders" and method == "GET":
            rest_id = query_params.get("restaurant_id", "rest_demo_annapurna")
            status = query_params.get("status")
            payment_status = query_params.get("payment_status")
            table_number = query_params.get("table_number")
            orders = order_service.list_orders(rest_id, status, payment_status, table_number)
            return 200, {"success": True, "data": orders}

        # PATCH /api/v1/orders/{order_id}/status
        if clean_path.endswith("/status") and method in ("PATCH", "PUT"):
            parts = clean_path.split("/")
            order_id = parts[4]
            status = body.get("status", "accepted")
            cancellation_reason = body.get("cancellation_reason")
            waiter_name = body.get("assigned_waiter_name")
            updated = order_service.update_order_status(order_id, status, cancellation_reason, waiter_name)
            return 200, {"success": True, "data": updated}

        # GET /api/v1/orders/{order_id}
        parts = clean_path.split("/")
        if len(parts) == 5 and parts[3] == "orders" and method == "GET":
            order_id = parts[4]
            order = order_service.get_order(order_id)
            order.pop("customer_session_token", None)
            return 200, {"success": True, "data": order}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
