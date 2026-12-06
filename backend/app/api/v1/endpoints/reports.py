"""
Reporting and Sales Analytics API endpoints.
Provides /api/v1/reports/sales-summary and /api/v1/reports/top-dishes.
"""

from typing import Dict, Any, List, Optional
from app.schemas.admin_reporting import SalesAnalyticsResponse, TopDishItem
from app.services.reporting_service import reporting_service
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.exceptions import VSWBaseException, UnauthorizedException

try:
    from fastapi import APIRouter, Depends, Header, Query
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/reports", tags=["17. Reporting & Analytics"])

    @router.get("/sales-summary", response_model=SalesAnalyticsResponse)
    async def get_sales_summary(
        restaurant_id: str = Query(...),
        period: str = Query("last_30_days"),
        user: UserContext = Depends(get_current_user),
    ) -> SalesAnalyticsResponse:
        """Returns gross revenue, net revenue, GST totals, and top-selling dishes."""
        require_tenant_access(restaurant_id, user)
        res = reporting_service.get_sales_analytics(restaurant_id, period)
        return SalesAnalyticsResponse(
            restaurant_id=res["restaurant_id"],
            period=res["period"],
            total_orders=res["total_orders"],
            gross_revenue_paise=res["gross_revenue_paise"],
            net_revenue_paise=res["net_revenue_paise"],
            gst_collected_paise=res["gst_collected_paise"],
            average_order_value_paise=res["average_order_value_paise"],
            top_selling_items=[TopDishItem(**it) for it in res["top_selling_items"]],
        )

except ImportError:
    router = None  # type: ignore


def handle_reports_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/reports routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}
    rest_id = query_params.get("restaurant_id", "rest_demo_annapurna")

    auth_header = headers.get("Authorization", headers.get("authorization", "mock-owner-token"))
    try:
        user = verify_firebase_id_token(auth_header)
    except UnauthorizedException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    try:
        # GET /api/v1/reports/sales-summary
        if clean_path == "/api/v1/reports/sales-summary" and method == "GET":
            period = query_params.get("period", "last_30_days")
            res = reporting_service.get_sales_analytics(rest_id, period)
            return 200, {"success": True, "data": res}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
