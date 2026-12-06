"""
Multi-Unit Branch Endpoints for VSW Restaurant OS.
"""

from typing import List, Dict, Any, Optional
from app.services.branch_service import branch_service
from app.core.exceptions import VSWBaseException

try:
    from fastapi import APIRouter, Depends, Query, Path, status
    from app.schemas.branch import BranchCreate, BranchUpdate, BranchResponse
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/branches", tags=["Multi-Outlet Branches"])

    @router.get("", response_model=List[BranchResponse])
    async def list_branches(
        restaurant_id: str = Query("rest_demo_annapurna"),
        active_only: bool = Query(True),
        user: UserContext = Depends(get_current_user),
    ) -> List[BranchResponse]:
        """Lists all outlet branches associated with the restaurant."""
        require_tenant_access(restaurant_id, user, allowed_roles=["owner", "admin", "manager"])
        results = branch_service.list_branches(restaurant_id, active_only)
        return [BranchResponse(**b) for b in results]

    @router.post("", response_model=BranchResponse, status_code=status.HTTP_201_CREATED)
    async def create_branch(
        payload: BranchCreate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> BranchResponse:
        """Registers a new branch location under the restaurant group."""
        require_tenant_access(payload.restaurant_id, user, allowed_roles=["owner", "admin"])
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        created = branch_service.create_branch(payload.restaurant_id, data)
        return BranchResponse(**created)

    @router.get("/{branch_id}", response_model=BranchResponse)
    async def get_branch(
        branch_id: str = Path(...),
        user: UserContext = Depends(get_current_user),
    ) -> BranchResponse:
        """Fetches branch address, contact details, and main branch status."""
        b = branch_service.get_branch(branch_id)
        return BranchResponse(**b)

    @router.put("/{branch_id}", response_model=BranchResponse)
    async def update_branch(
        branch_id: str = Path(...),
        payload: BranchUpdate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> BranchResponse:
        """Updates branch address, phone, or active status."""
        updates = payload.model_dump(exclude_unset=True) if hasattr(payload, "model_dump") else payload.dict(exclude_unset=True)
        updated = branch_service.update_branch(branch_id, updates)
        return BranchResponse(**updated)

except ImportError:
    router = None  # type: ignore


def handle_branches_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/branches routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}
    rest_id = query_params.get("restaurant_id", "rest_demo_annapurna")

    try:
        # GET /api/v1/branches
        if clean_path == "/api/v1/branches" and method == "GET":
            active_only = query_params.get("active_only", "").lower() not in ("false", "0")
            branches = branch_service.list_branches(rest_id, active_only)
            return 200, {"success": True, "data": branches}

        # POST /api/v1/branches
        if clean_path == "/api/v1/branches" and method == "POST":
            created = branch_service.create_branch(body.get("restaurant_id", rest_id), body)
            return 201, {"success": True, "data": created}

        # GET /api/v1/branches/{id}
        if clean_path.startswith("/api/v1/branches/") and method == "GET":
            bid = clean_path.split("/")[-1]
            b = branch_service.get_branch(bid)
            return 200, {"success": True, "data": b}

        # PUT /api/v1/branches/{id}
        if clean_path.startswith("/api/v1/branches/") and method in ("PUT", "PATCH"):
            bid = clean_path.split("/")[-1]
            updated = branch_service.update_branch(bid, body)
            return 200, {"success": True, "data": updated}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
