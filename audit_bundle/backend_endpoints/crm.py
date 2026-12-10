"""
CRM Promo Code & Discount Endpoints for VSW Restaurant OS.
"""

from typing import List, Dict, Any, Optional
from app.services.crm_service import crm_service
from app.core.exceptions import VSWBaseException

try:
    from fastapi import APIRouter, Depends, Query, status
    from app.schemas.crm import PromoCreate, PromoResponse, ValidatePromoRequest, ValidatePromoResponse
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/crm", tags=["CRM & Promo Discounts"])

    @router.get("/promos", response_model=List[PromoResponse])
    async def list_promos(
        restaurant_id: str = Query("rest_demo_annapurna"),
        active_only: bool = Query(True),
        user: UserContext = Depends(get_current_user),
    ) -> List[PromoResponse]:
        """Lists active promotional discounts and coupons for the restaurant."""
        require_tenant_access(restaurant_id, user, allowed_roles=["owner", "admin", "manager"])
        results = crm_service.list_promos(restaurant_id, active_only)
        return [PromoResponse(**p) for p in results]

    @router.post("/promos", response_model=PromoResponse, status_code=status.HTTP_201_CREATED)
    async def create_promo(
        payload: PromoCreate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> PromoResponse:
        """Configures a new promo code with integer paise minimums and caps."""
        require_tenant_access(payload.restaurant_id, user, allowed_roles=["owner", "admin", "manager"])
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        created = crm_service.create_promo(payload.restaurant_id, data)
        return PromoResponse(**created)

    @router.post("/validate-promo", response_model=ValidatePromoResponse)
    async def validate_promo(
        payload: ValidatePromoRequest = ...,
    ) -> ValidatePromoResponse:
        """Validates promo code against table order subtotal in integer paise."""
        result = crm_service.validate_promo(
            restaurant_id=payload.restaurant_id,
            code=payload.code,
            subtotal_paise=payload.subtotal_paise,
        )
        return ValidatePromoResponse(**result)

except ImportError:
    router = None  # type: ignore


def handle_crm_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/crm routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}
    rest_id = query_params.get("restaurant_id", "rest_demo_annapurna")

    try:
        # GET /api/v1/crm/promos
        if clean_path == "/api/v1/crm/promos" and method == "GET":
            active_only = query_params.get("active_only", "").lower() not in ("false", "0")
            promos = crm_service.list_promos(rest_id, active_only)
            return 200, {"success": True, "data": promos}

        # POST /api/v1/crm/promos
        if clean_path == "/api/v1/crm/promos" and method == "POST":
            created = crm_service.create_promo(body.get("restaurant_id", rest_id), body)
            return 201, {"success": True, "data": created}

        # POST /api/v1/crm/validate or /api/v1/crm/validate-promo
        if clean_path in ("/api/v1/crm/validate", "/api/v1/crm/validate-promo") and method == "POST":
            subtotal = int(body.get("order_total_paise") or body.get("subtotal_paise", 0))
            res = crm_service.validate_promo(
                restaurant_id=body.get("restaurant_id", rest_id),
                code=body.get("code", ""),
                subtotal_paise=subtotal,
            )
            return 200, {"success": True, "data": res}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
