"""
Comprehensive VSW Inventory 360 API Endpoints.
Covers:
- Phase 1: Units, Conversions, Categories, Raw Materials, Suppliers, Balances, Valuation
- Phase 2: Purchase Orders, Goods Receiving Notes (GRN), 3-Way Matching
- Phase 3: Recipe BOM Builder, Food Costing, Automated Stock Consumption, Cancellation Reversal
- Phase 4: Wastage Vouchers, Physical Stock Counting Audits with Variance Calculation
- Phase 5: Inter-Branch Stock Transfers, Dashboard KPI Aggregates, and 12 Analytical Reports
"""

from typing import Dict, Any, List, Optional
from app.schemas.rewards_crm import (
    InventoryItemCreate,
    InventoryItemResponse,
    StockAdjustmentRequest,
)
from app.schemas.inventory import (
    UnitResponse,
    UnitConversionCreate,
    ConvertQuantityRequest,
    ConvertQuantityResponse,
    InventoryCategoryCreate,
    InventoryCategoryUpdate,
    InventoryCategoryResponse,
    RawMaterialCreate,
    RawMaterialUpdate,
    RawMaterialResponse,
    SupplierCreate,
    SupplierUpdate,
    SupplierResponse,
    SupplierItemMapRequest,
    SupplierItemResponse,
    StockAdjustmentVoucherRequest,
    StockAdjustmentVoucherResponse,
)
from app.services.inventory_service import inventory_service
from app.services.unit_conversion_service import unit_conversion_service
from app.services.supplier_service import supplier_service
from app.services.purchase_service import purchase_service
from app.services.recipe_service import recipe_service
from app.services.stock_operation_service import stock_operation_service
from app.services.inventory_report_service import inventory_report_service
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.exceptions import VSWBaseException, UnauthorizedException

try:
    from fastapi import APIRouter, Depends, Header, Path, Query, status
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/inventory", tags=["11. Inventory 360"])

    # 1. Dashboard & Reports (Module 1 & 13)
    @router.get("/dashboard")
    async def get_inventory_dashboard(
        restaurant_id: str = Query("rest_demo_annapurna"),
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Real-time inventory valuation, today's purchase/consumption/wastage values, pending POs, alerts."""
        require_tenant_access(restaurant_id, user)
        return inventory_report_service.get_dashboard_summary(restaurant_id)

    @router.get("/reports/{report_type}")
    async def get_inventory_report(
        report_type: str = Path(...),
        restaurant_id: str = Query("rest_demo_annapurna"),
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Generates one of the 12 F&B analytical reports."""
        require_tenant_access(restaurant_id, user)
        return inventory_report_service.generate_report(restaurant_id, report_type)

    @router.get("/valuation")
    async def get_inventory_valuation(
        restaurant_id: str = Query("rest_demo_annapurna"),
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Calculates total inventory valuation in paise and INR with alert counts."""
        require_tenant_access(restaurant_id, user)
        return inventory_service.get_valuation(restaurant_id)

    # 2. Categories
    @router.get("/categories")
    async def list_categories(
        restaurant_id: str = Query("rest_demo_annapurna"),
        active_only: bool = Query(True),
        user: UserContext = Depends(get_current_user),
    ) -> List[Dict[str, Any]]:
        """Lists raw material inventory categories."""
        require_tenant_access(restaurant_id, user)
        return inventory_service.list_categories(restaurant_id, active_only)

    @router.post("/categories", status_code=status.HTTP_201_CREATED)
    async def create_category(
        payload: InventoryCategoryCreate,
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Creates a new inventory category."""
        require_tenant_access(payload.restaurant_id, user)
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        return inventory_service.create_category(payload.restaurant_id, data)

    @router.put("/categories/{category_id}")
    async def update_category(
        category_id: str = Path(...),
        payload: InventoryCategoryUpdate = ...,
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Updates an inventory category."""
        cat = inventory_service.get_category(category_id)
        require_tenant_access(cat.get("restaurant_id", "rest_demo_annapurna"), user)
        data = payload.model_dump(exclude_none=True) if hasattr(payload, "model_dump") else payload.dict(exclude_none=True)
        return inventory_service.update_category(category_id, data)

    # 3. Units & Conversions
    @router.get("/units")
    async def list_units(
        user: UserContext = Depends(get_current_user),
    ) -> List[Dict[str, Any]]:
        """Returns standard units classified by dimension (MASS, VOLUME, COUNT)."""
        return unit_conversion_service.list_units()

    @router.post("/units/convert", response_model=ConvertQuantityResponse)
    async def convert_unit_quantity(
        payload: ConvertQuantityRequest,
        user: UserContext = Depends(get_current_user),
    ) -> ConvertQuantityResponse:
        """Converts quantity between matching unit dimensions."""
        to_qty = unit_conversion_service.convert_quantity(
            payload.quantity, payload.from_unit, payload.to_unit
        )
        multiplier = to_qty / payload.quantity if payload.quantity != 0 else 1.0
        return ConvertQuantityResponse(
            from_quantity=payload.quantity,
            from_unit=payload.from_unit,
            to_quantity=to_qty,
            to_unit=payload.to_unit,
            multiplier=multiplier,
        )

    # 4. Raw Materials / Inventory Items
    @router.get("/items", response_model=List[InventoryItemResponse])
    async def list_inventory(
        restaurant_id: str = Query(...),
        low_stock_only: bool = Query(False),
        category_id: Optional[str] = Query(None),
        user: UserContext = Depends(get_current_user),
    ) -> List[InventoryItemResponse]:
        """Lists kitchen inventory items with real-time stock levels."""
        require_tenant_access(restaurant_id, user)
        items = inventory_service.list_inventory(restaurant_id, low_stock_only, category_id)
        return [InventoryItemResponse(**it) for it in items]

    @router.post("/items", response_model=InventoryItemResponse, status_code=201)
    async def create_inventory_item(
        payload: InventoryItemCreate,
        user: UserContext = Depends(get_current_user),
    ) -> InventoryItemResponse:
        """Adds a new raw material/ingredient to the kitchen catalog."""
        require_tenant_access(payload.restaurant_id, user)
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        created = inventory_service.create_inventory_item(payload.restaurant_id, data)
        return InventoryItemResponse(**created)

    @router.get("/items/{item_id}")
    async def get_inventory_item(
        item_id: str = Path(...),
        restaurant_id: str = Query("rest_demo_annapurna"),
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Fetches detailed specifications and thresholds for a single raw material."""
        require_tenant_access(restaurant_id, user)
        return inventory_service.get_inventory_item(item_id)

    @router.put("/items/{item_id}")
    async def update_inventory_item(
        item_id: str = Path(...),
        payload: Dict[str, Any] = ...,
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Updates raw material master attributes and threshold levels."""
        return inventory_service.update_inventory_item(item_id, payload)

    @router.delete("/items/{item_id}")
    async def delete_inventory_item(
        item_id: str = Path(...),
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Deactivates a raw material item."""
        inventory_service.delete_inventory_item(item_id)
        return {"success": True, "message": f"Inventory item '{item_id}' deactivated."}

    # 5. Suppliers
    @router.get("/suppliers")
    async def list_suppliers(
        restaurant_id: str = Query("rest_demo_annapurna"),
        active_only: bool = Query(True),
        user: UserContext = Depends(get_current_user),
    ) -> List[Dict[str, Any]]:
        """Lists active vendors and suppliers with payment terms."""
        require_tenant_access(restaurant_id, user)
        return supplier_service.list_suppliers(restaurant_id, active_only)

    @router.post("/suppliers", status_code=status.HTTP_201_CREATED)
    async def create_supplier(
        payload: SupplierCreate,
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Registers a new supplier vendor."""
        require_tenant_access(payload.restaurant_id, user)
        data = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        return supplier_service.create_supplier(payload.restaurant_id, data)

    # 6. Purchases & Goods Receiving (Module 5 & 6)
    @router.get("/purchases")
    async def list_purchase_orders(
        restaurant_id: str = Query("rest_demo_annapurna"),
        status: Optional[str] = Query(None),
        user: UserContext = Depends(get_current_user),
    ) -> List[Dict[str, Any]]:
        """Lists procurement purchase orders."""
        require_tenant_access(restaurant_id, user)
        return purchase_service.list_purchase_orders(restaurant_id, status)

    @router.post("/purchases", status_code=status.HTTP_201_CREATED)
    async def create_purchase_order(
        payload: Dict[str, Any] = ...,
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Creates a purchase order."""
        rest_id = payload.get("restaurant_id", "rest_demo_annapurna")
        require_tenant_access(rest_id, user)
        return purchase_service.create_purchase_order(rest_id, payload)

    @router.get("/goods-receipts")
    async def list_goods_receipts(
        restaurant_id: str = Query("rest_demo_annapurna"),
        user: UserContext = Depends(get_current_user),
    ) -> List[Dict[str, Any]]:
        """Lists Goods Receiving Notes (GRNs)."""
        require_tenant_access(restaurant_id, user)
        return purchase_service.list_goods_receipts(restaurant_id)

    @router.post("/goods-receipts", status_code=status.HTTP_201_CREATED)
    async def create_goods_receipt(
        payload: Dict[str, Any] = ...,
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Receives goods, verifies quantities, and credits stock to balance."""
        rest_id = payload.get("restaurant_id", "rest_demo_annapurna")
        require_tenant_access(rest_id, user)
        return purchase_service.create_goods_receipt(rest_id, payload)

    # 7. Recipes & BOM (Module 7 & 8)
    @router.get("/recipes")
    async def list_recipes(
        restaurant_id: str = Query("rest_demo_annapurna"),
        user: UserContext = Depends(get_current_user),
    ) -> List[Dict[str, Any]]:
        """Lists dish recipe BOMs with theoretical food costs."""
        require_tenant_access(restaurant_id, user)
        return recipe_service.list_recipes(restaurant_id)

    @router.get("/recipes/{menu_item_id}")
    async def get_recipe(
        menu_item_id: str = Path(...),
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Gets dish recipe BOM."""
        rec = recipe_service.get_recipe(menu_item_id)
        if not rec:
            return {"success": False, "message": "No recipe defined"}
        return rec

    @router.post("/recipes/{menu_item_id}")
    async def create_recipe(
        menu_item_id: str = Path(...),
        payload: Dict[str, Any] = ...,
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Creates or updates dish BOM."""
        rest_id = payload.get("restaurant_id", "rest_demo_annapurna")
        return recipe_service.create_or_update_recipe(rest_id, menu_item_id, payload)

    # 8. Wastage (Module 9)
    @router.get("/wastage")
    async def list_wastage(
        restaurant_id: str = Query("rest_demo_annapurna"),
        user: UserContext = Depends(get_current_user),
    ) -> List[Dict[str, Any]]:
        """Lists kitchen wastage vouchers."""
        require_tenant_access(restaurant_id, user)
        return stock_operation_service.list_wastage(restaurant_id)

    @router.post("/wastage", status_code=status.HTTP_201_CREATED)
    async def record_wastage(
        payload: Dict[str, Any] = ...,
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Records a wastage voucher and deducts stock."""
        rest_id = payload.get("restaurant_id", "rest_demo_annapurna")
        require_tenant_access(rest_id, user)
        return stock_operation_service.record_wastage(rest_id, payload)

    # 9. Stock Counts & Audits (Module 11)
    @router.get("/stock-counts")
    async def list_stock_counts(
        restaurant_id: str = Query("rest_demo_annapurna"),
        user: UserContext = Depends(get_current_user),
    ) -> List[Dict[str, Any]]:
        """Lists physical stock audit sessions."""
        require_tenant_access(restaurant_id, user)
        return stock_operation_service.list_stock_counts(restaurant_id)

    @router.post("/stock-counts/start", status_code=status.HTTP_201_CREATED)
    async def start_stock_count(
        payload: Dict[str, Any] = ...,
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Starts a physical stock count session with theoretical stock snapshots."""
        rest_id = payload.get("restaurant_id", "rest_demo_annapurna")
        require_tenant_access(rest_id, user)
        return stock_operation_service.start_stock_count_session(
            rest_id, payload.get("branch_id"), payload.get("counted_by")
        )

    # 10. Stock Transfers (Module 12)
    @router.get("/transfers")
    async def list_transfers(
        restaurant_id: str = Query("rest_demo_annapurna"),
        user: UserContext = Depends(get_current_user),
    ) -> List[Dict[str, Any]]:
        """Lists inter-branch stock transfers."""
        require_tenant_access(restaurant_id, user)
        return stock_operation_service.list_transfers(restaurant_id)

    @router.post("/transfers", status_code=status.HTTP_201_CREATED)
    async def create_transfer(
        payload: Dict[str, Any] = ...,
        user: UserContext = Depends(get_current_user),
    ) -> Dict[str, Any]:
        """Creates a stock transfer request."""
        rest_id = payload.get("restaurant_id", "rest_demo_annapurna")
        require_tenant_access(rest_id, user)
        return stock_operation_service.create_transfer_request(rest_id, payload)

    # 11. Legacy Adjustments & Low-Stock Alerts
    @router.post("/adjust", response_model=InventoryItemResponse)
    async def adjust_stock(
        payload: StockAdjustmentRequest,
        user: UserContext = Depends(get_current_user),
    ) -> InventoryItemResponse:
        """Adjusts stock for received goods, kitchen consumption, or spoilage."""
        updated = inventory_service.adjust_stock(
            item_id=payload.item_id,
            adjustment_type=payload.adjustment_type,
            quantity=payload.quantity,
            reason=payload.reason,
        )
        return InventoryItemResponse(**updated)

    @router.get("/adjustments")
    async def list_adjustments(
        item_id: Optional[str] = Query(None),
        limit: int = Query(50),
        user: UserContext = Depends(get_current_user),
    ) -> List[Dict[str, Any]]:
        """Returns historical stock movement audit trail."""
        return inventory_service.list_adjustments(item_id=item_id, limit=limit)

    @router.get("/low-stock", response_model=List[InventoryItemResponse])
    async def get_low_stock_alerts(
        restaurant_id: str = Query(...),
        user: UserContext = Depends(get_current_user),
    ) -> List[InventoryItemResponse]:
        """Returns ingredients that have fallen below their safety threshold."""
        require_tenant_access(restaurant_id, user)
        items = inventory_service.get_low_stock_alerts(restaurant_id)
        return [InventoryItemResponse(**it) for it in items]

except ImportError:
    router = None  # type: ignore


def handle_inventory_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for all /api/v1/inventory routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}
    rest_id = query_params.get("restaurant_id", "rest_demo_annapurna")

    auth_header = headers.get("Authorization", headers.get("authorization", "mock-owner-token"))
    try:
        user = verify_firebase_id_token(auth_header)
    except UnauthorizedException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    try:
        # 1. Dashboard: GET /api/v1/inventory/dashboard
        if clean_path == "/api/v1/inventory/dashboard" and method == "GET":
            dash = inventory_report_service.get_dashboard_summary(rest_id)
            return 200, {"success": True, "data": dash}

        # 2. Reports: GET /api/v1/inventory/reports/{type}
        if clean_path.startswith("/api/v1/inventory/reports/") and method == "GET":
            rt = clean_path.split("/")[-1]
            rep = inventory_report_service.generate_report(rest_id, rt, query_params)
            return 200, {"success": True, "data": rep}

        # 3. Valuation: GET /api/v1/inventory/valuation
        if clean_path == "/api/v1/inventory/valuation" and method == "GET":
            val = inventory_service.get_valuation(rest_id)
            return 200, {"success": True, "data": val}

        # 4. Purchases: GET & POST /api/v1/inventory/purchases
        if clean_path == "/api/v1/inventory/purchases" and method == "GET":
            pos = purchase_service.list_purchase_orders(rest_id, query_params.get("status"))
            return 200, {"success": True, "data": pos}

        if clean_path == "/api/v1/inventory/purchases" and method == "POST":
            po = purchase_service.create_purchase_order(body.get("restaurant_id", rest_id), body)
            return 201, {"success": True, "data": po}

        # 5. Goods Receipts: GET & POST /api/v1/inventory/goods-receipts
        if clean_path == "/api/v1/inventory/goods-receipts" and method == "GET":
            grns = purchase_service.list_goods_receipts(rest_id)
            return 200, {"success": True, "data": grns}

        if clean_path == "/api/v1/inventory/goods-receipts" and method == "POST":
            grn = purchase_service.create_goods_receipt(body.get("restaurant_id", rest_id), body)
            return 201, {"success": True, "data": grn}

        # 6. Recipes: GET & POST /api/v1/inventory/recipes
        if clean_path == "/api/v1/inventory/recipes" and method == "GET":
            recs = recipe_service.list_recipes(rest_id)
            return 200, {"success": True, "data": recs}

        if clean_path.startswith("/api/v1/inventory/recipes/") and method == "POST":
            m_id = clean_path.split("/")[-1]
            rec = recipe_service.create_or_update_recipe(body.get("restaurant_id", rest_id), m_id, body)
            return 200, {"success": True, "data": rec}

        if clean_path.startswith("/api/v1/inventory/recipes/") and method == "GET":
            m_id = clean_path.split("/")[-1]
            rec = recipe_service.get_recipe(m_id)
            return 200, {"success": True, "data": rec}

        # 7. Order Consumption: POST /api/v1/inventory/consumption/consume-order
        if clean_path == "/api/v1/inventory/consumption/consume-order" and method == "POST":
            res = recipe_service.consume_stock_for_order(
                order_id=body["order_id"],
                restaurant_id=body.get("restaurant_id", rest_id),
                order_items=body.get("order_items", []),
                order_number=body.get("order_number"),
            )
            return 200, {"success": True, "data": res}

        # 8. Order Reversal: POST /api/v1/inventory/consumption/reverse-order
        if clean_path == "/api/v1/inventory/consumption/reverse-order" and method == "POST":
            res = recipe_service.reverse_stock_consumption(
                order_id=body["order_id"],
                reason=body.get("reason", "Order Cancelled"),
            )
            return 200, {"success": True, "data": res}

        # 9. Wastage: GET & POST /api/v1/inventory/wastage
        if clean_path == "/api/v1/inventory/wastage" and method == "GET":
            w = stock_operation_service.list_wastage(rest_id)
            return 200, {"success": True, "data": w}

        if clean_path == "/api/v1/inventory/wastage" and method == "POST":
            w = stock_operation_service.record_wastage(body.get("restaurant_id", rest_id), body)
            return 201, {"success": True, "data": w}

        # 10. Stock Counts: GET & POST /api/v1/inventory/stock-counts
        if clean_path == "/api/v1/inventory/stock-counts" and method == "GET":
            c = stock_operation_service.list_stock_counts(rest_id)
            return 200, {"success": True, "data": c}

        if clean_path == "/api/v1/inventory/stock-counts/start" and method == "POST":
            c = stock_operation_service.start_stock_count_session(
                restaurant_id=body.get("restaurant_id", rest_id),
                branch_id=body.get("branch_id"),
                counted_by=body.get("counted_by"),
            )
            return 201, {"success": True, "data": c}

        # 11. Transfers: GET & POST /api/v1/inventory/transfers
        if clean_path == "/api/v1/inventory/transfers" and method == "GET":
            t = stock_operation_service.list_transfers(rest_id)
            return 200, {"success": True, "data": t}

        if clean_path == "/api/v1/inventory/transfers" and method == "POST":
            t = stock_operation_service.create_transfer_request(body.get("restaurant_id", rest_id), body)
            return 201, {"success": True, "data": t}

        # 12. Standard Categories, Units, Items, Suppliers (Phase 1)
        if clean_path == "/api/v1/inventory/categories" and method == "GET":
            cats = inventory_service.list_categories(rest_id)
            return 200, {"success": True, "data": cats}

        if clean_path == "/api/v1/inventory/units" and method == "GET":
            units = unit_conversion_service.list_units()
            return 200, {"success": True, "data": units}

        if clean_path == "/api/v1/inventory/units/convert" and method == "POST":
            qty = float(body.get("quantity", 0))
            f_u = str(body.get("from_unit", "kg"))
            t_u = str(body.get("to_unit", "g"))
            to_qty = unit_conversion_service.convert_quantity(qty, f_u, t_u)
            return 200, {"success": True, "data": {"to_quantity": to_qty, "from_unit": f_u, "to_unit": t_u}}

        if clean_path == "/api/v1/inventory/suppliers" and method == "GET":
            sups = supplier_service.list_suppliers(rest_id)
            return 200, {"success": True, "data": sups}

        if clean_path == "/api/v1/inventory/items" and method == "GET":
            low_only = query_params.get("low_stock_only", "").lower() in ("true", "1")
            cat_id = query_params.get("category_id")
            items = inventory_service.list_inventory(rest_id, low_only, cat_id)
            return 200, {"success": True, "data": items}

        if clean_path == "/api/v1/inventory/items" and method == "POST":
            created = inventory_service.create_inventory_item(body.get("restaurant_id", rest_id), body)
            return 201, {"success": True, "data": created}

        if clean_path == "/api/v1/inventory/adjust" and method == "POST":
            updated = inventory_service.adjust_stock(
                item_id=body["item_id"],
                adjustment_type=body["adjustment_type"],
                quantity=float(body["quantity"]),
                reason=body.get("reason"),
            )
            return 200, {"success": True, "data": updated}

        if clean_path == "/api/v1/inventory/low-stock" and method == "GET":
            items = inventory_service.get_low_stock_alerts(rest_id)
            return 200, {"success": True, "data": items}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
