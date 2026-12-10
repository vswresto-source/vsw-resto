
from typing import Dict, Any, List, Optional
from app.schemas.menu import (
    CategoryCreate,
    CategoryUpdate,
    CategoryResponse,
    MenuItemCreate,
    MenuItemUpdate,
    MenuItemAvailabilityUpdate,
    MenuItemStockUpdate,
    MenuItemResponse,
)
from app.services.menu_service import menu_service
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.exceptions import VSWBaseException, UnauthorizedException

try:
    from fastapi import APIRouter, Depends, Header, Path, Query
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/menu", tags=["4. Menu & Category Management"])

    # 1. Categories
    @router.get("/categories", response_model=List[CategoryResponse])
    async def list_categories(
        restaurant_id: str = Query(...),
    ) -> List[CategoryResponse]:
        """Lists active menu categories for a restaurant (Public / Dine-In)."""
        data = menu_service.list_categories(restaurant_id)
        return [CategoryResponse(**c) for c in data]

    @router.post("/categories", response_model=CategoryResponse, status_code=201)
    async def create_category(
        payload: CategoryCreate,
        user: UserContext = Depends(get_current_user),
    ) -> CategoryResponse:
        """Creates a new menu category."""
        require_tenant_access(payload.restaurant_id, user, allowed_roles=["owner", "admin", "manager"])
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        created = menu_service.create_category(payload.restaurant_id, data)
        return CategoryResponse(**created)

    @router.put("/categories/{category_id}", response_model=CategoryResponse)
    async def update_category(
        category_id: str = Path(...),
        payload: CategoryUpdate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> CategoryResponse:
        """Updates category name, description, or sort order."""
        updates = payload.model_dump(exclude_unset=True) if hasattr(payload, "model_dump") else payload.dict(exclude_unset=True)
        updated = menu_service.update_category(category_id, updates)
        return CategoryResponse(**updated)

    # 2. Items
    @router.get("/items", response_model=List[MenuItemResponse])
    async def list_items(
        restaurant_id: str = Query(...),
        category_id: Optional[str] = Query(None),
        available_only: bool = Query(False),
    ) -> List[MenuItemResponse]:
        """Lists dishes for a restaurant with strict integer paise pricing."""
        items = menu_service.list_items(
            restaurant_id=restaurant_id,
            category_id=category_id,
            available_only=available_only,
        )
        return [MenuItemResponse(**i) for i in items]

    @router.post("/items", response_model=MenuItemResponse, status_code=201)
    async def create_item(
        payload: MenuItemCreate,
        user: UserContext = Depends(get_current_user),
    ) -> MenuItemResponse:
        """Creates a menu dish with integer paise pricing."""
        require_tenant_access(payload.restaurant_id, user, allowed_roles=["owner", "admin", "manager"])
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        created = menu_service.create_item(payload.restaurant_id, data)
        return MenuItemResponse(**created)

    @router.put("/items/{item_id}", response_model=MenuItemResponse)
    async def update_item(
        item_id: str = Path(...),
        payload: MenuItemUpdate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> MenuItemResponse:
        """Updates item details, spice level, or integer paise pricing."""
        updates = payload.model_dump(exclude_unset=True) if hasattr(payload, "model_dump") else payload.dict(exclude_unset=True)
        updated = menu_service.update_item(item_id, updates)
        return MenuItemResponse(**updated)

    @router.patch("/items/{item_id}/availability", response_model=MenuItemResponse)
    async def toggle_availability(
        item_id: str = Path(...),
        payload: MenuItemAvailabilityUpdate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> MenuItemResponse:
        """Instantly toggles a dish in-stock or 86 out-of-stock."""
        updated = menu_service.set_availability(item_id, payload.is_available)
        return MenuItemResponse(**updated)

    @router.patch("/items/{item_id}/stock", response_model=MenuItemResponse)
    async def set_item_stock(
        item_id: str = Path(...),
        payload: MenuItemStockUpdate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> MenuItemResponse:
        """Sets item stock to 'in_stock', 'low_stock', or 'out_of_stock'."""
        updated = menu_service.set_stock_status(item_id, payload.status, payload.stock_count)
        return MenuItemResponse(**updated)

except ImportError:
    router = None  # type: ignore


def handle_menu_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/menu routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}
    rest_id = query_params.get("restaurant_id", "rest_demo_annapurna")

    try:
        # GET /api/v1/menu/categories
        if clean_path == "/api/v1/menu/categories" and method == "GET":
            cats = menu_service.list_categories(rest_id)
            return 200, {"success": True, "data": cats}

        # POST /api/v1/menu/categories
        if clean_path == "/api/v1/menu/categories" and method == "POST":
            created = menu_service.create_category(body.get("restaurant_id", rest_id), body)
            return 201, {"success": True, "data": created}

        # PUT /api/v1/menu/categories/{id}
        if clean_path.startswith("/api/v1/menu/categories/") and method in ("PUT", "PATCH"):
            cat_id = clean_path.split("/")[-1]
            updated = menu_service.update_category(cat_id, body)
            return 200, {"success": True, "data": updated}

        # GET /api/v1/menu/items
        if clean_path == "/api/v1/menu/items" and method == "GET":
            cat_id = query_params.get("category_id")
            avail_only = query_params.get("available_only", "").lower() in ("true", "1")
            items = menu_service.list_items(rest_id, cat_id, avail_only)
            return 200, {"success": True, "data": items}

        # POST /api/v1/menu/items
        if clean_path == "/api/v1/menu/items" and method == "POST":
            created = menu_service.create_item(body.get("restaurant_id", rest_id), body)
            return 201, {"success": True, "data": created}

        # PATCH /api/v1/menu/items/{id}/stock
        if clean_path.endswith("/stock") and method in ("PATCH", "PUT", "POST"):
            parts = clean_path.split("/")
            item_id = parts[5] # /api/v1/menu/items/{id}/stock
            status = body.get("status", "in_stock")
            stock_count = body.get("stock_count")
            updated = menu_service.set_stock_status(item_id, status, stock_count)
            return 200, {"success": True, "data": updated}

        # PATCH /api/v1/menu/items/{id}/availability
        if clean_path.endswith("/availability") and method in ("PATCH", "PUT"):
            parts = clean_path.split("/")
            item_id = parts[5] # /api/v1/menu/items/{id}/availability
            is_avail = body.get("is_available", True)
            updated = menu_service.set_availability(item_id, is_avail)
            return 200, {"success": True, "data": updated}

        # PUT /api/v1/menu/items/{id}
        if clean_path.startswith("/api/v1/menu/items/") and method in ("PUT", "PATCH"):
            item_id = clean_path.split("/")[-1]
            updated = menu_service.update_item(item_id, body)
            return 200, {"success": True, "data": updated}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
