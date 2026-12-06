"""
Waiter Management & Floor Service Routing Endpoints for VSW Restaurant OS.
"""

from typing import List, Dict, Any, Optional
from app.services.waiter_service import waiter_service
from app.core.exceptions import VSWBaseException

try:
    from fastapi import APIRouter, Depends, Query, Path, status
    from app.schemas.waiter import (
        WaiterCreate,
        WaiterUpdate,
        WaiterResponse,
        WaiterAssignOrderRequest,
        ServiceCallRequest,
        ServiceCallResponse,
    )
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/waiters", tags=["Waiters & Floor Service"])

    @router.get("", response_model=List[WaiterResponse])
    async def list_waiters(
        restaurant_id: str = Query("rest_demo_annapurna"),
        active_only: bool = Query(True),
        user: UserContext = Depends(get_current_user),
    ) -> List[WaiterResponse]:
        """Lists active waiters for the restaurant with served order counts."""
        require_tenant_access(restaurant_id, user, allowed_roles=["owner", "admin", "manager", "cashier", "waiter"])
        results = waiter_service.list_waiters(restaurant_id, active_only)
        return [WaiterResponse(**w) for w in results]

    @router.post("", response_model=WaiterResponse, status_code=status.HTTP_201_CREATED)
    async def create_waiter(
        payload: WaiterCreate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> WaiterResponse:
        """Registers a new floor waiter with employee code and assigned sections."""
        require_tenant_access(payload.restaurant_id, user, allowed_roles=["owner", "admin", "manager"])
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        created = waiter_service.create_waiter(payload.restaurant_id, data)
        return WaiterResponse(**created)

    @router.put("/{waiter_id}", response_model=WaiterResponse)
    async def update_waiter(
        waiter_id: str = Path(...),
        payload: WaiterUpdate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> WaiterResponse:
        """Updates waiter contact info or floor section assignments."""
        updates = payload.model_dump(exclude_unset=True) if hasattr(payload, "model_dump") else payload.dict(exclude_unset=True)
        updated = waiter_service.update_waiter(waiter_id, updates)
        return WaiterResponse(**updated)

    @router.delete("/{waiter_id}")
    async def delete_waiter(
        waiter_id: str = Path(...),
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Removes a waiter from the floor staff registry."""
        waiter_service.delete_waiter(waiter_id)
        return {"success": True, "message": f"Waiter '{waiter_id}' removed."}

    @router.post("/assign-order")
    async def assign_waiter_to_order(
        payload: WaiterAssignOrderRequest = ...,
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Assigns a floor waiter to an active order ticket."""
        return waiter_service.assign_to_order(
            restaurant_id=user.restaurant_id or "rest_demo_annapurna",
            order_id=payload.order_id,
            waiter_id=payload.waiter_id,
        )

    @router.post("/mark-served")
    async def mark_order_served(
        payload: WaiterAssignOrderRequest = ...,
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Marks an order ticket as served by the waiter and increments their metric."""
        return waiter_service.mark_order_served(payload.order_id, payload.waiter_id)

    @router.post("/service-call", response_model=ServiceCallResponse)
    async def call_waiter_from_table(
        payload: ServiceCallRequest = ...,
    ) -> ServiceCallResponse:
        """Customer buzzer from table QR menu to request service or water."""
        record = waiter_service.call_waiter_from_table(
            restaurant_id=payload.restaurant_id,
            table_number=payload.table_number,
            service_type=payload.service_type,
            notes=payload.notes,
        )
        return ServiceCallResponse(**record)

    @router.get("/service-calls")
    async def list_service_calls(
        restaurant_id: str = Query("rest_demo_annapurna"),
        pending_only: bool = Query(True),
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Lists active buzzer requests for restaurant floor staff."""
        calls = waiter_service.list_service_calls(restaurant_id, pending_only)
        return {"success": True, "data": calls}

    @router.patch("/service-calls/{call_id}/resolve")
    async def resolve_service_call(
        call_id: str = Path(...),
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Resolves an acknowledged table service request."""
        resolved = waiter_service.resolve_service_call(call_id)
        return {"success": True, "data": resolved}

except ImportError:
    router = None  # type: ignore


def handle_waiters_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/waiters routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}
    rest_id = query_params.get("restaurant_id", "rest_demo_annapurna")

    try:
        # GET /api/v1/waiters
        if clean_path == "/api/v1/waiters" and method == "GET":
            active_only = query_params.get("active_only", "").lower() not in ("false", "0")
            waiters = waiter_service.list_waiters(rest_id, active_only)
            return 200, {"success": True, "data": waiters}

        # POST /api/v1/waiters
        if clean_path == "/api/v1/waiters" and method == "POST":
            created = waiter_service.create_waiter(body.get("restaurant_id", rest_id), body)
            return 201, {"success": True, "data": created}

        # POST /api/v1/waiters/assign-order
        if clean_path == "/api/v1/waiters/assign-order" and method == "POST":
            res = waiter_service.assign_to_order(
                restaurant_id=body.get("restaurant_id", rest_id),
                order_id=body.get("order_id", ""),
                waiter_id=body.get("waiter_id", ""),
            )
            return 200, {"success": True, "data": res}

        # POST /api/v1/waiters/mark-served
        if clean_path == "/api/v1/waiters/mark-served" and method == "POST":
            res = waiter_service.mark_order_served(
                order_id=body.get("order_id", ""),
                waiter_id=body.get("waiter_id"),
            )
            return 200, {"success": True, "data": res}

        # POST /api/v1/waiters/service-call
        if clean_path == "/api/v1/waiters/service-call" and method == "POST":
            call = waiter_service.call_waiter_from_table(
                restaurant_id=body.get("restaurant_id", rest_id),
                table_number=body.get("table_number", "1"),
                service_type=body.get("service_type", "waiter"),
                notes=body.get("notes"),
            )
            return 201, {"success": True, "data": call}

        # GET /api/v1/waiters/service-calls
        if clean_path == "/api/v1/waiters/service-calls" and method == "GET":
            pending_only = query_params.get("pending_only", "").lower() not in ("false", "0")
            calls = waiter_service.list_service_calls(rest_id, pending_only)
            return 200, {"success": True, "data": calls}

        # PATCH /api/v1/waiters/service-calls/{call_id}/resolve
        if "/service-calls/" in clean_path and clean_path.endswith("/resolve") and method in ("PATCH", "PUT", "POST"):
            parts = clean_path.split("/")
            call_id = parts[parts.index("service-calls") + 1]
            resolved = waiter_service.resolve_service_call(call_id)
            return 200, {"success": True, "data": resolved}

        # PUT /api/v1/waiters/{id}
        if clean_path.startswith("/api/v1/waiters/") and method in ("PUT", "PATCH"):
            waiter_id = clean_path.split("/")[-1]
            updated = waiter_service.update_waiter(waiter_id, body)
            return 200, {"success": True, "data": updated}

        # DELETE /api/v1/waiters/{id}
        if clean_path.startswith("/api/v1/waiters/") and method == "DELETE":
            waiter_id = clean_path.split("/")[-1]
            waiter_service.delete_waiter(waiter_id)
            return 200, {"success": True, "message": f"Waiter '{waiter_id}' removed."}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
