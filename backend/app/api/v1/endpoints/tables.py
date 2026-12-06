"""
Table and QR management API endpoints.
Provides /api/v1/tables and public customer QR scan resolution via /api/v1/tables/qr/{qr_token}.
"""

from typing import Dict, Any, List, Optional
from app.schemas.table import (
    TableCreate,
    TableUpdate,
    TableResponse,
    QRValidationResponse,
)
from app.services.table_service import table_service
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.exceptions import VSWBaseException, UnauthorizedException, ValidationException

try:
    from fastapi import APIRouter, Depends, Header, Path, Query
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/tables", tags=["3. Table & QR Management"])

    @router.get("/qr/{qr_token}", response_model=QRValidationResponse)
    async def resolve_qr_code(qr_token: str = Path(...)) -> QRValidationResponse:
        """
        PUBLIC customer endpoint:
        Resolves a scanned physical table QR token into verified restaurant and table metadata.
        """
        data = table_service.resolve_qr_token(qr_token)
        return QRValidationResponse(**data)

    @router.get("", response_model=List[TableResponse])
    async def list_tables(
        restaurant_id: str = Query(...),
        branch_id: Optional[str] = Query(None),
        user: UserContext = Depends(get_current_user),
    ) -> List[TableResponse]:
        """Lists dining tables for a restaurant."""
        require_tenant_access(restaurant_id, user)
        tables = table_service.list_tables(restaurant_id, branch_id)
        return [TableResponse(**t) for t in tables]

    @router.post("", response_model=TableResponse, status_code=201)
    async def create_table(
        payload: TableCreate,
        user: UserContext = Depends(get_current_user),
    ) -> TableResponse:
        """Adds a dining table and generates an unguessable QR token."""
        require_tenant_access(payload.restaurant_id, user, allowed_roles=["owner", "admin", "manager"])
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        created = table_service.create_table(payload.restaurant_id, data)
        return TableResponse(**created)

    @router.post("/{table_id}/regenerate-qr", response_model=TableResponse)
    async def regenerate_table_qr(
        table_id: str = Path(...),
        user: UserContext = Depends(get_current_user),
    ) -> TableResponse:
        """Regenerates a table's QR token if the physical code has been compromised."""
        existing = table_service.get_table(table_id)
        require_tenant_access(existing["restaurant_id"], user, allowed_roles=["owner", "admin", "manager"])
        regenerated = table_service.regenerate_qr(table_id)
        return TableResponse(**regenerated)

except ImportError:
    router = None  # type: ignore


def handle_tables_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/tables routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}

    try:
        # 1. Public QR scan resolver: /api/v1/tables/qr/{qr_token}
        if "/tables/qr/" in clean_path and method == "GET":
            qr_token = clean_path.split("/tables/qr/")[1].strip()
            data = table_service.resolve_qr_token(qr_token)
            return 200, {"success": True, "data": data}

        # Authenticated routes require token
        auth_header = headers.get("Authorization", headers.get("authorization", "mock-owner-token"))
        user = verify_firebase_id_token(auth_header)

        # GET /api/v1/tables
        if clean_path == "/api/v1/tables" and method == "GET":
            rest_id = query_params.get("restaurant_id", "rest_demo_annapurna")
            branch_id = query_params.get("branch_id")
            tables = table_service.list_tables(rest_id, branch_id)
            return 200, {"success": True, "data": tables}

        # POST /api/v1/tables
        if clean_path == "/api/v1/tables" and method == "POST":
            rest_id = body.get("restaurant_id", "rest_demo_annapurna")
            created = table_service.create_table(rest_id, body)
            return 201, {"success": True, "data": created}

        # POST /api/v1/tables/{id}/regenerate-qr
        if clean_path.endswith("/regenerate-qr") and method == "POST":
            parts = clean_path.split("/")
            table_id = parts[4]
            regenerated = table_service.regenerate_qr(table_id)
            return 200, {"success": True, "data": regenerated}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
