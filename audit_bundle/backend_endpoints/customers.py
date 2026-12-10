"""
Customer Directory & Dining History Endpoints for VSW Restaurant OS.
"""

from typing import List, Dict, Any, Optional
from app.services.customer_service import customer_service
from app.core.exceptions import VSWBaseException

try:
    from fastapi import APIRouter, Depends, Query, Path
    from app.schemas.customer import CustomerCreate, CustomerResponse
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/customers", tags=["Customers & Dining History"])

    @router.get("", response_model=List[CustomerResponse])
    async def list_customers(
        restaurant_id: str = Query("rest_demo_annapurna"),
        user: UserContext = Depends(get_current_user),
    ) -> List[CustomerResponse]:
        """Lists customers who dined at this restaurant, sorted by visit frequency."""
        require_tenant_access(restaurant_id, user, allowed_roles=["owner", "admin", "manager", "cashier"])
        results = customer_service.list_customers(restaurant_id)
        return [CustomerResponse(**c) for c in results]

    @router.get("/{phone}", response_model=CustomerResponse)
    async def get_customer_by_phone(
        phone: str = Path(...),
        restaurant_id: str = Query("rest_demo_annapurna"),
        user: UserContext = Depends(get_current_user),
    ) -> CustomerResponse:
        """Looks up customer dining statistics and lifetime spend."""
        require_tenant_access(restaurant_id, user, allowed_roles=["owner", "admin", "manager", "cashier"])
        cust = customer_service.get_customer_by_phone(restaurant_id, phone)
        return CustomerResponse(**cust)

    @router.post("", response_model=CustomerResponse)
    async def register_customer(
        payload: CustomerCreate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> CustomerResponse:
        """Finds or registers a customer profile upon table checkout."""
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        cust = customer_service.register_or_update(payload.restaurant_id, data)
        return CustomerResponse(**cust)

except ImportError:
    router = None  # type: ignore


def handle_customers_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/customers routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}
    rest_id = query_params.get("restaurant_id", "rest_demo_annapurna")

    try:
        # GET /api/v1/customers
        if clean_path == "/api/v1/customers" and method == "GET":
            custs = customer_service.list_customers(rest_id)
            return 200, {"success": True, "data": custs}

        # POST /api/v1/customers
        if clean_path == "/api/v1/customers" and method == "POST":
            cust = customer_service.register_or_update(body.get("restaurant_id", rest_id), body)
            return 201, {"success": True, "data": cust}

        # GET /api/v1/customers/{phone}
        if clean_path.startswith("/api/v1/customers/") and method == "GET":
            phone = clean_path.split("/")[-1]
            cust = customer_service.get_customer_by_phone(rest_id, phone)
            return 200, {"success": True, "data": cust}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
