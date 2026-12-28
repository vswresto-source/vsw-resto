"""
Restaurant and Branch API endpoints.
Provides /api/v1/restaurants and /api/v1/branches.
"""

from typing import Dict, Any, List, Optional
from app.schemas.restaurant import (
    RestaurantCreate,
    RestaurantUpdate,
    RestaurantResponse,
    RestaurantRegistrationResponse,
    BranchCreate,
    BranchResponse,
)
from app.services.restaurant_service import restaurant_service
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.exceptions import (
    VSWBaseException,
    UnauthorizedException,
    ForbiddenException,
    ResourceNotFoundException,
)


def _public_restaurant_info(restaurant_id: str) -> Dict[str, Any]:
    restaurant = restaurant_service.get_public_restaurant(restaurant_id)
    if not restaurant.get("is_active", False):
        raise ResourceNotFoundException("Restaurant", restaurant_id)

    return {
        "id": restaurant["id"],
        "name": restaurant["name"],
        "tagline": restaurant.get("tagline"),
        "city": restaurant.get("city"),
        "state": restaurant.get("state"),
        "currency": restaurant.get("currency", "INR"),
        "gst_percentage": restaurant.get("gst_percentage", 5.0),
        "cuisine_type": restaurant.get("cuisine_type"),
        "outlet_type": restaurant.get("outlet_type"),
        "phonepe_upi_vpa": restaurant.get("phonepe_upi_vpa"),
        "payment_policy": restaurant.get("payment_policy", "hybrid"),
        "enable_waiter_calling": restaurant.get("enable_waiter_calling", True),
        "is_active": True,
    }

try:
    from fastapi import APIRouter, Depends, Header, Path, Query
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/restaurants", tags=["2. Restaurant & Branch Management"])

    @router.get("", response_model=List[RestaurantResponse])
    async def list_restaurants(
        user: UserContext = Depends(get_current_user),
    ) -> List[RestaurantResponse]:
        """Lists all restaurants accessible by the current authenticated user."""
        data = restaurant_service.list_restaurants_for_user(
            user_id=user.user_id,
            is_super_admin=user.is_super_admin,
        )
        return [RestaurantResponse(**r) for r in data]

    @router.post("/register", response_model=RestaurantRegistrationResponse, status_code=201)
    async def register_restaurant(
        payload: RestaurantCreate,
        user: UserContext = Depends(get_current_user),
    ) -> RestaurantRegistrationResponse:
        """Full restaurant registration: provisions restaurant, main branch, owner role, starter tables, categories, and subscription."""
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        result = restaurant_service.register_restaurant(
            data=data,
            owner_id=user.user_id,
            owner_email=data.get("owner_email") or user.email,
        )
        return RestaurantRegistrationResponse(**result)

    @router.get("/public/{restaurant_id}")
    async def get_public_restaurant(
        restaurant_id: str = Path(...),
    ) -> Dict[str, Any]:
        """Returns public restaurant and payment configuration without owner data."""
        return _public_restaurant_info(restaurant_id)

    @router.post("", response_model=RestaurantResponse, status_code=201)
    async def create_restaurant(
        payload: RestaurantCreate,
        user: UserContext = Depends(get_current_user),
    ) -> RestaurantResponse:
        """Registers a new restaurant organization and sets the caller as owner."""
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        created = restaurant_service.create_restaurant(
            data=data,
            owner_id=user.user_id,
            owner_email=data.get("owner_email") or user.email,
        )
        return RestaurantResponse(**created)

    @router.get("/{restaurant_id}", response_model=RestaurantResponse)
    async def get_restaurant(
        restaurant_id: str = Path(...),
        user: UserContext = Depends(get_current_user),
    ) -> RestaurantResponse:
        """Gets single restaurant details, enforcing tenant-level access."""
        require_tenant_access(restaurant_id, user)
        restaurant = restaurant_service.get_restaurant(restaurant_id)
        return RestaurantResponse(**restaurant)

    @router.put("/{restaurant_id}", response_model=RestaurantResponse)
    async def update_restaurant(
        restaurant_id: str = Path(...),
        payload: RestaurantUpdate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> RestaurantResponse:
        """Updates restaurant metadata, UPI VPA, GST, or payment policy."""
        require_tenant_access(restaurant_id, user, allowed_roles=["owner", "admin"])
        updates = payload.model_dump(exclude_unset=True) if hasattr(payload, "model_dump") else payload.dict(exclude_unset=True)
        updated = restaurant_service.update_restaurant(restaurant_id, updates)
        return RestaurantResponse(**updated)

    @router.get("/{restaurant_id}/branches", response_model=List[BranchResponse])
    async def list_branches(
        restaurant_id: str = Path(...),
        user: UserContext = Depends(get_current_user),
    ) -> List[BranchResponse]:
        """Lists branches for a given restaurant."""
        require_tenant_access(restaurant_id, user)
        branches = restaurant_service.list_branches(restaurant_id)
        return [BranchResponse(**b) for b in branches]

    @router.post("/{restaurant_id}/branches", response_model=BranchResponse, status_code=201)
    async def create_branch(
        restaurant_id: str = Path(...),
        payload: BranchCreate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> BranchResponse:
        """Adds a new branch location for the restaurant."""
        require_tenant_access(restaurant_id, user, allowed_roles=["owner", "admin", "manager"])
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        branch = restaurant_service.create_branch(restaurant_id, data)
        return BranchResponse(**branch)

except ImportError:
    router = None  # type: ignore


def handle_restaurants_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/restaurants routes."""
    clean_path = path.rstrip("/")

    parts = clean_path.split("/")
    if (
        method == "GET"
        and len(parts) == 6
        and parts[3] == "restaurants"
        and parts[4] == "public"
    ):
        try:
            return 200, {
                "success": True,
                "data": _public_restaurant_info(parts[5]),
            }
        except VSWBaseException as e:
            return e.status_code, {"success": False, "error": e.to_dict()}

    auth_header = headers.get("Authorization", headers.get("authorization", "mock-owner-token"))

    try:
        user = verify_firebase_id_token(auth_header)
    except UnauthorizedException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    try:
        # GET /api/v1/restaurants
        if clean_path == "/api/v1/restaurants" and method == "GET":
            items = restaurant_service.list_restaurants_for_user(user.user_id, user.is_super_admin)
            return 200, {"success": True, "data": items}

        # POST /api/v1/restaurants/register
        if clean_path == "/api/v1/restaurants/register" and method == "POST":
            owner_email = body.get("owner_email") or user.email
            result = restaurant_service.register_restaurant(body, user.user_id, owner_email)
            return 201, {"success": True, "data": result}

        # POST /api/v1/restaurants
        if clean_path == "/api/v1/restaurants" and method == "POST":
            owner_email = body.get("owner_email") or user.email
            created = restaurant_service.create_restaurant(body, user.user_id, owner_email)
            return 201, {"success": True, "data": created}

        # Sub-routes: /api/v1/restaurants/{id} ...
        parts = clean_path.split("/")
        if len(parts) >= 5 and parts[3] == "restaurants":
            rest_id = parts[4]

            # GET /api/v1/restaurants/{id}/branches
            if len(parts) == 6 and parts[5] == "branches" and method == "GET":
                branches = restaurant_service.list_branches(rest_id)
                return 200, {"success": True, "data": branches}

            # POST /api/v1/restaurants/{id}/branches
            if len(parts) == 6 and parts[5] == "branches" and method == "POST":
                branch = restaurant_service.create_branch(rest_id, body)
                return 201, {"success": True, "data": branch}

            # GET /api/v1/restaurants/{id}
            if len(parts) == 5 and method == "GET":
                rest = restaurant_service.get_restaurant(rest_id)
                return 200, {"success": True, "data": rest}

            # PUT /api/v1/restaurants/{id}
            if len(parts) == 5 and method in ("PUT", "PATCH"):
                updated = restaurant_service.update_restaurant(rest_id, body)
                return 200, {"success": True, "data": updated}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
