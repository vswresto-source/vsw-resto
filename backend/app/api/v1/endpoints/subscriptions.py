"""
Subscription Management API endpoints.
Provides /api/v1/subscriptions/current and /api/v1/subscriptions/plans.
"""

from typing import Dict, Any, List, Optional
from app.schemas.admin_reporting import (
    SubscriptionResponse,
    SubscriptionPlan,
    SubscribeRequest,
    SubscriptionEnrollResponse,
)
from app.services.admin_service import admin_service
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.exceptions import VSWBaseException, UnauthorizedException, ValidationException

try:
    from fastapi import APIRouter, Depends, Header, Query, status
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/subscriptions", tags=["15. Subscription Management"])

    @router.get("/plans", response_model=List[SubscriptionPlan])
    async def get_plans() -> List[SubscriptionPlan]:
        """Lists available SaaS tiers: Starter, Growth, Professional."""
        plans = admin_service.list_subscription_plans()
        return [SubscriptionPlan(**p) for p in plans]

    @router.get("/current", response_model=SubscriptionResponse)
    async def get_current_subscription(
        restaurant_id: str = Query(...),
        user: UserContext = Depends(get_current_user),
    ) -> SubscriptionResponse:
        """Returns active subscription plan and resource quotas for a restaurant."""
        require_tenant_access(restaurant_id, user)
        sub = admin_service.get_tenant_subscription(restaurant_id)
        return SubscriptionResponse(**sub)

    @router.post("/subscribe", response_model=SubscriptionEnrollResponse, status_code=status.HTTP_200_OK)
    async def subscribe_plan(
        payload: SubscribeRequest,
        user: UserContext = Depends(get_current_user),
    ) -> SubscriptionEnrollResponse:
        """Enrolls or upgrades a restaurant into a chosen subscription tier with instant access."""
        require_tenant_access(payload.restaurant_id, user)
        sub = admin_service.subscribe_tenant(
            restaurant_id=payload.restaurant_id,
            plan_id=payload.plan_id,
            payment_method=payload.payment_method,
            upi_transaction_id=payload.upi_transaction_id,
            billing_cycle=payload.billing_cycle,
            amount_paid_paise=payload.amount_paid_paise,
        )
        return SubscriptionEnrollResponse(
            success=True,
            message=f"Successfully subscribed {sub['plan_name']} plan! All plan features are now active.",
            subscription=sub,
        )

except ImportError:
    router = None  # type: ignore


def handle_subscriptions_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/subscriptions routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}
    rest_id = query_params.get("restaurant_id", "rest_demo_annapurna")

    try:
        # GET /api/v1/subscriptions/plans
        if clean_path == "/api/v1/subscriptions/plans" and method == "GET":
            plans = admin_service.list_subscription_plans()
            return 200, {"success": True, "data": plans}

        # GET /api/v1/subscriptions/current
        if clean_path == "/api/v1/subscriptions/current" and method == "GET":
            sub = admin_service.get_tenant_subscription(rest_id)
            return 200, {"success": True, "data": sub}

        # POST /api/v1/subscriptions/subscribe
        if clean_path == "/api/v1/subscriptions/subscribe" and method == "POST":
            target_rest = body.get("restaurant_id", rest_id)
            plan_id = body.get("plan_id")
            if not plan_id:
                raise ValidationException("plan_id is required for subscription enrollment.")

            sub = admin_service.subscribe_tenant(
                restaurant_id=target_rest,
                plan_id=plan_id,
                payment_method=body.get("payment_method", "phonepe_upi"),
                upi_transaction_id=body.get("upi_transaction_id"),
                billing_cycle=body.get("billing_cycle", "monthly"),
                amount_paid_paise=body.get("amount_paid_paise"),
            )
            return 200, {
                "success": True,
                "message": f"Successfully enrolled in {sub['plan_name']}. Immediate plan access activated.",
                "data": sub,
            }

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
