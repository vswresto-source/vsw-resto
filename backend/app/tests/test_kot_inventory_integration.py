"""
Automated Integration Tests for KOT <-> Inventory 360 Auto-Calculations:
- Automatic raw material stock deduction when KOT enters kitchen workflow ('on_accept' and 'on_create')
- Strict idempotency across status progression (accepted -> preparing -> ready -> served)
- Automatic stock reversal when KOT is cancelled or rejected
- Recipe BOM food costing (COGS in integer paise), gross profit %, and max buildable portions
- Auto-86 out-of-stock dish synchronization and Auto-Restore on stock reversal or replenishment
- Live Kitchen Bulk Prep ingredient requirement forecast & KOT summary API endpoints
"""

import os
import sys
import uuid

from fastapi.testclient import TestClient

BACKEND_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
if BACKEND_ROOT not in sys.path:
    sys.path.insert(0, BACKEND_ROOT)

from app.main import app  # noqa: E402
from app.repositories.menu_repo import menu_repository  # noqa: E402
from app.services.inventory_service import inventory_service  # noqa: E402
from app.services.recipe_service import recipe_service  # noqa: E402

client = TestClient(app)


def test_kot_on_accept_auto_deduct_idempotency_auto86_and_reversal():
    headers = {"Authorization": "Bearer mock-owner-token"}
    staff_headers = {"Authorization": "Bearer mock-staff-token"}
    rest_id = "rest_demo_annapurna"
    suffix = uuid.uuid4().hex[:6]

    # 1. Create raw material with exact stock (1.0 kg) and threshold
    mat = inventory_service.create_inventory_item(
        rest_id,
        {
            "name": f"KOT Saffron Cream {suffix}",
            "sku": f"KOT-SAF-{suffix}".upper(),
            "category_id": "cat_dairy",
            "base_unit": "kg",
            "purchase_unit": "kg",
            "consumption_unit": "g",
            "opening_stock": 1.0,
            "current_stock": 1.0,
            "min_stock_level": 0.3,
            "reorder_level": 0.5,
            "avg_purchase_cost_paise": 50000,  # Rs 500.00 / kg
        },
    )
    mat_id = mat["id"]

    # 2. Create dedicated menu dish priced at Rs 400.00 (40000 paise)
    dish = menu_repository.create_item(
        {
            "restaurant_id": rest_id,
            "category_id": "cat_main_course",
            "name": f"KOT Saffron Paneer {suffix}",
            "description": "Test dish for KOT auto-calculations",
            "price_paise": 40000,
            "is_veg": True,
            "is_available": True,
        }
    )
    dish_id = dish["id"]

    # 3. Link Dish Recipe BOM: 400 g (0.4 kg) per portion => max 2 portions from 1.0 kg stock
    recipe_res = client.post(
        f"/api/v1/inventory/recipes/{dish_id}",
        json={
            "restaurant_id": rest_id,
            "name": f"Recipe {dish['name']}",
            "yield_portions": 1.0,
            "prep_loss_percent": 0.0,
            "ingredients": [{"material_id": mat_id, "quantity": 400, "unit": "g"}],
        },
        headers=headers,
    )
    assert recipe_res.status_code == 200, recipe_res.text
    rec_data = recipe_res.json()
    assert rec_data["theoretical_cost_paise"] == 20000  # 0.4 kg * 50000 paise
    assert rec_data["gross_profit_paise"] == 20000
    assert rec_data["food_cost_percent"] == 50.0
    assert rec_data["max_portions_possible"] == 2

    # Ensure config is on_accept + auto_86 enabled
    cfg_res = client.put(
        "/api/v1/inventory/kot-config",
        json={
            "restaurant_id": rest_id,
            "kot_auto_deduct_inventory": True,
            "kot_deduction_stage": "on_accept",
            "auto_86_on_stockout": True,
        },
        headers=headers,
    )
    assert cfg_res.status_code == 200, cfg_res.text

    # 4. Customer creates order for 2 portions (will consume 0.8 kg, leaving 0.2 kg -> < 1 portion -> Auto-86!)
    order_res = client.post(
        "/api/v1/orders",
        json={
            "restaurant_id": rest_id,
            "table_id": "tbl_anna_01",
            "qr_token": "qr_anna_tbl_01_secure98x",
            "customer_name": "KOT Test Guest",
            "items": [{"menu_item_id": dish_id, "quantity": 2}],
        },
    )
    assert order_res.status_code == 201, order_res.text
    order = order_res.json()
    order_id = order["id"]

    # On 'pending' creation with on_accept stage, stock MUST NOT yet be deducted
    assert inventory_service.get_inventory_item(mat_id)["current_stock"] == 1.0

    # Bulk Prep forecast MUST show pending KOT requirement (0.8 kg needed)
    bulk_res = client.get(
        "/api/v1/kitchen/bulk-prep",
        params={"restaurant_id": rest_id},
        headers=staff_headers,
    )
    assert bulk_res.status_code == 200, bulk_res.text
    bulk_data = bulk_res.json()
    assert bulk_data["estimated_cogs_paise"] >= 40000
    matching_req = [r for r in bulk_data["ingredient_requirements"] if r["material_id"] == mat_id]
    assert len(matching_req) == 1
    assert matching_req[0]["required_qty"] == 0.8

    # 5. Kitchen accepts KOT -> stock deducts 0.8 kg -> 0.2 kg remains -> Dish auto-86'd
    acc_res = client.patch(
        f"/api/v1/orders/{order_id}/status",
        json={"status": "accepted"},
        headers=staff_headers,
    )
    assert acc_res.status_code == 200, acc_res.text
    post_acc_stock = inventory_service.get_inventory_item(mat_id)["current_stock"]
    assert abs(post_acc_stock - 0.2) < 1e-4

    # Verify Auto-86 marked menu item unavailable
    refreshed_dish = menu_repository.get_item_by_id(dish_id)
    assert refreshed_dish is not None
    assert refreshed_dish["is_available"] is False
    assert refreshed_dish["stock_count"] == 0

    # 6. Progress through preparing -> ready -> served -> MUST be strictly idempotent
    for st in ("preparing", "ready", "served"):
        step_res = client.patch(
            f"/api/v1/orders/{order_id}/status",
            json={"status": st},
            headers=staff_headers,
        )
        assert step_res.status_code == 200, step_res.text
        assert abs(inventory_service.get_inventory_item(mat_id)["current_stock"] - 0.2) < 1e-4

    # Verify KOT summary & per-order consumption inspection
    summary_res = client.get(
        "/api/v1/inventory/kot-summary",
        params={"restaurant_id": rest_id},
        headers=headers,
    )
    assert summary_res.status_code == 200, summary_res.text
    summary = summary_res.json()
    assert order_id in summary["consumed_order_ids"]

    ord_cons = client.get(
        f"/api/v1/inventory/orders/{order_id}/consumption",
        params={"restaurant_id": rest_id},
        headers=headers,
    )
    assert ord_cons.status_code == 200, ord_cons.text
    assert ord_cons.json()["status"] == "CONSUMED"
    assert ord_cons.json()["total_cogs_paise"] == 40000

    # 7. Cancel KOT -> Stock MUST reverse back to 1.0 kg & Dish MUST auto-restore!
    cancel_res = client.patch(
        f"/api/v1/orders/{order_id}/status",
        json={"status": "cancelled", "cancellation_reason": "Guest changed table preference"},
        headers=headers,
    )
    assert cancel_res.status_code == 200, cancel_res.text
    restored_stock = inventory_service.get_inventory_item(mat_id)["current_stock"]
    assert abs(restored_stock - 1.0) < 1e-4

    restored_dish = menu_repository.get_item_by_id(dish_id)
    assert restored_dish is not None
    assert restored_dish["is_available"] is True

    # Cleanup test recipe so global seeded tests remain unaffected
    del_res = client.delete(
        f"/api/v1/inventory/recipes/{dish_id}",
        params={"restaurant_id": rest_id},
        headers=headers,
    )
    assert del_res.status_code == 200


def test_kot_on_create_stage_deducts_immediately():
    headers = {"Authorization": "Bearer mock-owner-token"}
    rest_id = "rest_demo_annapurna"
    suffix = uuid.uuid4().hex[:6]

    mat = inventory_service.create_inventory_item(
        rest_id,
        {
            "name": f"Immediate Flour {suffix}",
            "sku": f"KOT-FLR-{suffix}".upper(),
            "category_id": "cat_dry_grains",
            "base_unit": "kg",
            "purchase_unit": "kg",
            "consumption_unit": "g",
            "opening_stock": 5.0,
            "current_stock": 5.0,
            "min_stock_level": 1.0,
            "reorder_level": 2.0,
            "avg_purchase_cost_paise": 6000,
        },
    )
    dish = menu_repository.create_item(
        {
            "restaurant_id": rest_id,
            "category_id": "cat_tandoor_breads",
            "name": f"KOT Tandoori Roti {suffix}",
            "price_paise": 4000,
            "is_veg": True,
            "is_available": True,
        }
    )

    recipe_service.create_or_update_recipe(
        rest_id,
        dish["id"],
        {
            "name": "Tandoori Roti BOM",
            "yield_portions": 1.0,
            "ingredients": [{"material_id": mat["id"], "quantity": 100, "unit": "g"}],
        },
    )

    client.put(
        "/api/v1/inventory/kot-config",
        json={
            "restaurant_id": rest_id,
            "kot_auto_deduct_inventory": True,
            "kot_deduction_stage": "on_create",
        },
        headers=headers,
    )

    try:
        order_res = client.post(
            "/api/v1/orders",
            json={
                "restaurant_id": rest_id,
                "table_id": "tbl_anna_02",
                "qr_token": "qr_anna_tbl_02_secure77k",
                "customer_name": "Immediate Guest",
                "items": [{"menu_item_id": dish["id"], "quantity": 4}],
            },
        )
        assert order_res.status_code == 201, order_res.text
        # 4 * 0.1 kg = 0.4 kg deducted immediately on creation -> 4.6 kg remaining
        post_stock = inventory_service.get_inventory_item(mat["id"])["current_stock"]
        assert abs(post_stock - 4.6) < 1e-4
    finally:
        # Restore default 'on_accept' config for subsequent tests
        client.put(
            "/api/v1/inventory/kot-config",
            json={
                "restaurant_id": rest_id,
                "kot_auto_deduct_inventory": True,
                "kot_deduction_stage": "on_accept",
                "auto_86_on_stockout": True,
            },
            headers=headers,
        )
        recipe_service.delete_recipe(dish["id"])
