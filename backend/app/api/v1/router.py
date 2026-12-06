"""
Version 1 API router for VSW Restaurant OS.
Mounts all 17 domain services under the /api/v1 namespace.
Includes unified FastAPI router and zero-dependency standard library dispatcher.
"""

from typing import Any, Callable, Dict, Tuple, Optional
from app.api.v1.endpoints.health import get_health_status
from app.api.v1.endpoints.auth import handle_auth_dispatch
from app.api.v1.endpoints.restaurants import handle_restaurants_dispatch
from app.api.v1.endpoints.tables import handle_tables_dispatch
from app.api.v1.endpoints.menu import handle_menu_dispatch
from app.api.v1.endpoints.orders import handle_orders_dispatch
from app.api.v1.endpoints.payments import handle_payments_dispatch
from app.api.v1.endpoints.kitchen import handle_kitchen_dispatch
from app.api.v1.endpoints.pos import handle_pos_dispatch
from app.api.v1.endpoints.rewards import handle_rewards_dispatch
from app.api.v1.endpoints.inventory import handle_inventory_dispatch
from app.api.v1.endpoints.admin import handle_admin_dispatch
from app.api.v1.endpoints.subscriptions import handle_subscriptions_dispatch
from app.api.v1.endpoints.reports import handle_reports_dispatch
from app.api.v1.endpoints.waiters import handle_waiters_dispatch
from app.api.v1.endpoints.customers import handle_customers_dispatch
from app.api.v1.endpoints.crm import handle_crm_dispatch
from app.api.v1.endpoints.branches import handle_branches_dispatch
from app.core.config import settings

try:
    from fastapi import APIRouter
    from app.api.v1.endpoints.auth import router as auth_router
    from app.api.v1.endpoints.restaurants import router as restaurants_router
    from app.api.v1.endpoints.tables import router as tables_router
    from app.api.v1.endpoints.menu import router as menu_router
    from app.api.v1.endpoints.orders import router as orders_router
    from app.api.v1.endpoints.payments import router as payments_router
    from app.api.v1.endpoints.kitchen import router as kitchen_router
    from app.api.v1.endpoints.pos import router as pos_router
    from app.api.v1.endpoints.rewards import router as rewards_router
    from app.api.v1.endpoints.inventory import router as inventory_router
    from app.api.v1.endpoints.admin import router as admin_router
    from app.api.v1.endpoints.subscriptions import router as subscriptions_router
    from app.api.v1.endpoints.reports import router as reports_router
    from app.api.v1.endpoints.waiters import router as waiters_router
    from app.api.v1.endpoints.customers import router as customers_router
    from app.api.v1.endpoints.crm import router as crm_router
    from app.api.v1.endpoints.branches import router as branches_router

    api_v1_router = APIRouter(prefix=settings.API_V1_PREFIX)

    @api_v1_router.get("/health", tags=["Health & Diagnostics"])
    async def api_health() -> Dict[str, Any]:
        """Health check and service status diagnostic endpoint."""
        return get_health_status()

    # Mount domain service routers
    if auth_router:
        api_v1_router.include_router(auth_router)
    if restaurants_router:
        api_v1_router.include_router(restaurants_router)
    if tables_router:
        api_v1_router.include_router(tables_router)
    if menu_router:
        api_v1_router.include_router(menu_router)
    if orders_router:
        api_v1_router.include_router(orders_router)
    if payments_router:
        api_v1_router.include_router(payments_router)
    if kitchen_router:
        api_v1_router.include_router(kitchen_router)
    if pos_router:
        api_v1_router.include_router(pos_router)
    if rewards_router:
        api_v1_router.include_router(rewards_router)
    if inventory_router:
        api_v1_router.include_router(inventory_router)
    if admin_router:
        api_v1_router.include_router(admin_router)
    if subscriptions_router:
        api_v1_router.include_router(subscriptions_router)
    if reports_router:
        api_v1_router.include_router(reports_router)
    if waiters_router:
        api_v1_router.include_router(waiters_router)
    if customers_router:
        api_v1_router.include_router(customers_router)
    if crm_router:
        api_v1_router.include_router(crm_router)
    if branches_router:
        api_v1_router.include_router(branches_router)

except ImportError:
    api_v1_router = None  # type: ignore


def dispatch_v1_route(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Optional[Dict[str, str]] = None,
    query_params: Optional[Dict[str, str]] = None,
) -> Tuple[int, Dict[str, Any]]:
    """
    Standard library route dispatcher for /api/v1 endpoints.
    Provides immediate zero-dependency API execution.
    """
    clean_path = path.rstrip("/")
    headers = headers or {}
    query_params = query_params or {}

    # 1. Health check
    if clean_path in ("/api/v1/health", "/health") and method == "GET":
        return 200, get_health_status()

    # 2. Authentication: /api/v1/auth/*
    if clean_path.startswith("/api/v1/auth"):
        return handle_auth_dispatch(method, clean_path, body, headers)

    # 3. Tables & QR: /api/v1/tables/*
    if clean_path.startswith("/api/v1/tables"):
        return handle_tables_dispatch(method, clean_path, body, headers, query_params)

    # 4. Restaurants & Branches: /api/v1/restaurants/*
    if clean_path.startswith("/api/v1/restaurants"):
        return handle_restaurants_dispatch(method, clean_path, body, headers, query_params)

    # 5. Menu & Categories: /api/v1/menu/*
    if clean_path.startswith("/api/v1/menu"):
        return handle_menu_dispatch(method, clean_path, body, headers, query_params)

    # 6. Orders: /api/v1/orders/*
    if clean_path.startswith("/api/v1/orders"):
        return handle_orders_dispatch(method, clean_path, body, headers, query_params)

    # 7. Payments: /api/v1/payments/*
    if clean_path.startswith("/api/v1/payments"):
        return handle_payments_dispatch(method, clean_path, body, headers, query_params)

    # 8. Kitchen Display System: /api/v1/kitchen/*
    if clean_path.startswith("/api/v1/kitchen"):
        return handle_kitchen_dispatch(method, clean_path, body, headers, query_params)

    # 9. POS & Billing: /api/v1/pos/*
    if clean_path.startswith("/api/v1/pos"):
        return handle_pos_dispatch(method, clean_path, body, headers, query_params)

    # 10. Rewards: /api/v1/rewards/*
    if clean_path.startswith("/api/v1/rewards"):
        return handle_rewards_dispatch(method, clean_path, body, headers, query_params)

    # 11. Inventory: /api/v1/inventory/*
    if clean_path.startswith("/api/v1/inventory"):
        return handle_inventory_dispatch(method, clean_path, body, headers, query_params)

    # 12. SaaS Super-Admin: /api/v1/admin/*
    if clean_path.startswith("/api/v1/admin"):
        return handle_admin_dispatch(method, clean_path, body, headers, query_params)

    # 13. Subscriptions: /api/v1/subscriptions/*
    if clean_path.startswith("/api/v1/subscriptions"):
        return handle_subscriptions_dispatch(method, clean_path, body, headers, query_params)

    # 14. Reports & Analytics: /api/v1/reports/*
    if clean_path.startswith("/api/v1/reports"):
        return handle_reports_dispatch(method, clean_path, body, headers, query_params)

    # 15. Waiters & Floor Service: /api/v1/waiters/*
    if clean_path.startswith("/api/v1/waiters"):
        return handle_waiters_dispatch(method, clean_path, body, headers, query_params)

    # 16. Customers & Dining History: /api/v1/customers/*
    if clean_path.startswith("/api/v1/customers"):
        return handle_customers_dispatch(method, clean_path, body, headers, query_params)

    # 17. CRM Promo Discounts: /api/v1/crm/*
    if clean_path.startswith("/api/v1/crm"):
        return handle_crm_dispatch(method, clean_path, body, headers, query_params)

    # 18. Multi-Unit Branches: /api/v1/branches/*
    if clean_path.startswith("/api/v1/branches"):
        return handle_branches_dispatch(method, clean_path, body, headers, query_params)

    # Route not matched
    return 404, {
        "success": False,
        "error": {
            "code": "ENDPOINT_NOT_FOUND",
            "message": f"Route '{method} {path}' is not implemented on API v1.",
        },
    }

