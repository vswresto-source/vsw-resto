"""
Stage 3 Automated Integration Test Suite:
- Alembic 004 migration parity (waiters.pin_hash, service_calls, order_status_history, kds_pin_hash)
- PostgreSQL-backed Waiter CRUD, Argon2id PIN login & HMAC staff tokens + session revocation
- Kitchen Terminal PIN setup, KDS PIN login, ticket transitions, and OrderStatusHistory audit log
- Persistent Customer Table Service Buzzer Calls & Waiter resolution
- FastAPI WebSocket Floor Sync (/ws/floor) and Customer Order Tracking (/ws/orders/{id})
"""

import os
import subprocess
import sys
import tempfile
import uuid

from fastapi.testclient import TestClient

BACKEND_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
if BACKEND_ROOT not in sys.path:
    sys.path.insert(0, BACKEND_ROOT)

from app.main import app  # noqa: E402
from app.repositories.restaurant_repo import restaurant_repository  # noqa: E402

client = TestClient(app)


def _create_isolated_tenant(owner_uid: str = "owner_stage3_b", suffix: str = "") -> str:
    rest_id = f"rest_st3_{uuid.uuid4().hex[:8]}{suffix}"
    restaurant_repository.create(
        data={
            "id": rest_id,
            "name": f"Stage3 Bistro {rest_id[-4:]}",
            "owner_name": "Bistro Owner",
            "phone": "+91 98000 11122",
            "address": "MG Road",
            "city": "Pune",
            "state": "Maharashtra",
            "pin_code": "411001",
        },
        owner_id=owner_uid,
        owner_email=f"{owner_uid}@bistro.in",
    )
    return rest_id


def test_alembic_004_upgrade_and_downgrade():
    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as tf:
        temp_db = tf.name
    try:
        env = dict(os.environ)
        env["DATABASE_URL"] = f"sqlite:///{temp_db}"
        env["TEST_DATABASE_URL"] = f"sqlite:///{temp_db}"

        up = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            cwd=BACKEND_ROOT,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        assert up.returncode == 0, f"alembic upgrade head failed: {up.stderr}\n{up.stdout}"

        down = subprocess.run(
            [alembic_bin, "downgrade", "003_stage2_operations_and_ordering"],
            cwd=BACKEND_ROOT,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        assert down.returncode == 0, f"alembic downgrade failed: {down.stderr}\n{down.stdout}"

        reup = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            cwd=BACKEND_ROOT,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        assert reup.returncode == 0, f"alembic re-upgrade failed: {reup.stderr}\n{reup.stdout}"
    finally:
        if os.path.exists(temp_db):
            os.remove(temp_db)


def test_waiter_crud_pin_token_rbac_and_logout_revocation():
    owner_headers = {"Authorization": "Bearer mock-owner-token"}
    other_rest_id = _create_isolated_tenant("owner_other_waiter_test")

    # 1. Owner creates a waiter with custom PIN
    create_res = client.post(
        "/api/v1/waiters",
        json={
            "restaurant_id": "rest_demo_annapurna",
            "name": "Deepak Verma",
            "phone": "+91 98220 44556",
            "employee_code": "EMP-309",
            "pin_code": "5678",
            "assigned_sections": ["Terrace", "Main Dining Hall"],
        },
        headers=owner_headers,
    )
    assert create_res.status_code == 201, create_res.text
    waiter_data = create_res.json()
    assert waiter_data["employee_code"] == "EMP-309"
    assert waiter_data["has_pin"] is True
    assert "pin_hash" not in waiter_data
    assert "pin_code" not in waiter_data

    # 2. Wrong PIN rejected
    bad_login = client.post(
        "/api/v1/auth/waiter-login",
        json={
            "restaurant_id": "rest_demo_annapurna",
            "employee_code": "EMP-309",
            "pin_code": "0000",
        },
    )
    assert bad_login.status_code == 401

    # 3. Valid PIN issues signed vsw_staff token
    ok_login = client.post(
        "/api/v1/auth/waiter-login",
        json={
            "restaurant_id": "rest_demo_annapurna",
            "employee_code": "EMP-309",
            "pin_code": "5678",
        },
    )
    assert ok_login.status_code == 200, ok_login.text
    body = ok_login.json()
    staff_token = body["access_token"]
    assert staff_token.startswith("vsw_staff.")
    assert body["session_id"]
    assert body["role"] == "waiter"
    assert body["user"]["is_super_admin"] is False

    staff_headers = {"Authorization": f"Bearer {staff_token}"}

    # 4. Staff token works for own tenant waiters & orders
    me_res = client.get("/api/v1/auth/me", headers=staff_headers)
    assert me_res.status_code == 200
    assert me_res.json()["tenant_roles"]["rest_demo_annapurna"] == "waiter"

    orders_res = client.get(
        "/api/v1/orders?restaurant_id=rest_demo_annapurna", headers=staff_headers
    )
    assert orders_res.status_code == 200

    # 5. Staff token blocked from another restaurant & Super Admin routes (403)
    cross_res = client.get(
        f"/api/v1/orders?restaurant_id={other_rest_id}", headers=staff_headers
    )
    assert cross_res.status_code == 403

    admin_res = client.get("/api/v1/admin/stats", headers=staff_headers)
    assert admin_res.status_code == 403

    # 6. Logout revokes the staff token immediately
    logout_res = client.post(
        "/api/v1/auth/logout",
        json={"session_id": body["session_id"]},
        headers=staff_headers,
    )
    assert logout_res.status_code == 200
    revoked_res = client.get(
        "/api/v1/orders?restaurant_id=rest_demo_annapurna", headers=staff_headers
    )
    assert revoked_res.status_code == 401


def test_kitchen_pin_login_ticket_lifecycle_and_history():
    owner_headers = {"Authorization": "Bearer mock-owner-token"}
    waiter_headers = {"Authorization": "Bearer mock-staff-token"}
    other_rest_id = _create_isolated_tenant("owner_other_kds_test")

    public_restaurant = client.get(
        "/api/v1/restaurants/public/rest_demo_annapurna"
    )
    assert public_restaurant.status_code == 200
    assert public_restaurant.json()["id"] == "rest_demo_annapurna"
    assert client.get(
        "/api/v1/restaurants/public/demo_annapurna_restaurant"
    ).status_code == 404

    table_qr = client.get("/api/v1/tables/qr/qr_anna_tbl_02_secure77k")
    assert table_qr.status_code == 200
    assert table_qr.json()["restaurant_id"] == "rest_demo_annapurna"
    assert table_qr.json()["branch_id"] == "branch_annapurna_main"
    assert table_qr.json()["table_id"] == "tbl_anna_02"
    assert table_qr.json()["table_number"] == "2"
    assert client.get(
        "/api/v1/tables/qr/vsw_t_anna_02_3m8x1"
    ).status_code == 404

    menu_items = client.get(
        "/api/v1/menu/items?restaurant_id=rest_demo_annapurna"
    )
    assert menu_items.status_code == 200
    assert menu_items.json()
    assert all(
        item["restaurant_id"] == "rest_demo_annapurna"
        for item in menu_items.json()
    )

    # 1. Waiter cannot set Kitchen Terminal PIN (403)
    forbidden_pin = client.put(
        "/api/v1/restaurants/rest_demo_annapurna/kitchen-pin",
        json={"pin_code": "4321"},
        headers=waiter_headers,
    )
    assert forbidden_pin.status_code == 403

    # 2. Owner sets Kitchen Terminal PIN
    set_pin = client.put(
        "/api/v1/restaurants/rest_demo_annapurna/kitchen-pin",
        json={"pin_code": "7890"},
        headers=owner_headers,
    )
    assert set_pin.status_code == 200, set_pin.text
    assert set_pin.json()["has_kds_pin"] is True

    # 3. Wrong KDS PIN fails
    bad_kds = client.post(
        "/api/v1/auth/kitchen-login",
        json={"restaurant_id": "rest_demo_annapurna", "pin_code": "1111"},
    )
    assert bad_kds.status_code == 401

    # 4. Valid KDS PIN succeeds & issues kitchen token
    ok_kds = client.post(
        "/api/v1/auth/kitchen-login",
        json={
            "restaurant_id": "rest_demo_annapurna",
            "pin_code": "7890",
            "station_name": "Tandoor Display",
        },
    )
    assert ok_kds.status_code == 200, ok_kds.text
    kds_body = ok_kds.json()
    kds_token = kds_body["access_token"]
    assert kds_token.startswith("vsw_staff.")
    assert kds_body["role"] == "kitchen"
    kds_headers = {"Authorization": f"Bearer {kds_token}"}

    # Restore demo KDS PIN back to 1234 for any subsequent tests
    client.put(
        "/api/v1/restaurants/rest_demo_annapurna/kitchen-pin",
        json={"pin_code": "1234"},
        headers=owner_headers,
    )

    # 5. Cross-tenant KDS access blocked (403)
    cross_kds = client.get(
        f"/api/v1/kitchen/tickets?restaurant_id={other_rest_id}", headers=kds_headers
    )
    assert cross_kds.status_code == 403

    # 6. Place a new order as public customer and push it through full KDS -> Waiter workflow
    ord_res = client.post(
        "/api/v1/orders",
        json={
            "restaurant_id": "rest_demo_annapurna",
            "table_id": "tbl_anna_03",
            "qr_token": "qr_anna_tbl_03_secure34q",
            "customer_name": "Meera Nair",
            "customer_phone": "+91 98111 22334",
            "items": [
                {
                    "menu_item_id": "item_masala_dosa",
                    "name": "Ghee Roast Masala Dosa",
                    "price_paise": 14000,
                    "quantity": 2,
                },
                {
                    "menu_item_id": "item_masala_chai",
                    "name": "Kulhad Masala Chai",
                    "price_paise": 4000,
                    "quantity": 2,
                },
            ],
            "payment_method": "counter_cash",
        },
    )
    assert ord_res.status_code == 201, ord_res.text
    order = ord_res.json()
    order_id = order["id"]

    # Kitchen views ticket & bulk-prep queue
    tickets_res = client.get(
        "/api/v1/kitchen/tickets?restaurant_id=rest_demo_annapurna", headers=kds_headers
    )
    assert tickets_res.status_code == 200
    assert any(t["id"] == order_id for t in tickets_res.json())

    bulk_res = client.get(
        "/api/v1/kitchen/bulk-prep?restaurant_id=rest_demo_annapurna", headers=kds_headers
    )
    assert bulk_res.status_code == 200
    assert bulk_res.json()["active_ticket_count"] >= 1

    # Kitchen advances order: pending -> accepted -> preparing -> ready
    for next_st in ("accepted", "preparing", "ready"):
        step_res = client.patch(
            f"/api/v1/orders/{order_id}/status",
            json={"status": next_st},
            headers=kds_headers,
        )
        assert step_res.status_code == 200, step_res.text
        assert step_res.json()["status"] == next_st

    # Waiter assigns self and marks served
    assign_res = client.post(
        "/api/v1/waiters/assign-order",
        json={"order_id": order_id, "waiter_id": "wtr_1"},
        headers=waiter_headers,
    )
    assert assign_res.status_code == 200, assign_res.text
    assert assign_res.json()["waiter_name"] == "Rajesh Kumar"

    serve_res = client.post(
        "/api/v1/waiters/mark-served",
        json={"order_id": order_id, "waiter_id": "wtr_1"},
        headers=waiter_headers,
    )
    assert serve_res.status_code == 200, serve_res.text
    assert serve_res.json()["status"] == "served"

    # Order status history audit log reflects every transition
    hist_res = client.get(f"/api/v1/orders/{order_id}/history", headers=owner_headers)
    assert hist_res.status_code == 200, hist_res.text
    statuses = [entry["to_status"] for entry in hist_res.json()["data"]]
    assert statuses == ["pending", "accepted", "preparing", "ready", "served"]


def test_persistent_service_calls_and_websocket_live_floor_sync():
    owner_headers = {"Authorization": "Bearer mock-owner-token"}
    other_rest_id = _create_isolated_tenant("owner_ws_isolated")

    # Obtain signed KDS and Waiter tokens for live WebSocket subscriptions
    kds_login = client.post(
        "/api/v1/auth/kitchen-login",
        json={"restaurant_id": "rest_demo_annapurna", "pin_code": "1234"},
    )
    assert kds_login.status_code == 200
    kds_token = kds_login.json()["access_token"]

    waiter_login = client.post(
        "/api/v1/auth/waiter-login",
        json={
            "restaurant_id": "rest_demo_annapurna",
            "employee_code": "EMP-101",
            "pin_code": "1234",
        },
    )
    assert waiter_login.status_code == 200
    waiter_token = waiter_login.json()["access_token"]

    # Unauthorized WS connection rejected cleanly
    rejected = False
    try:
        with client.websocket_connect(
            "/api/v1/ws/floor?restaurant_id=rest_demo_annapurna&token=forged_token"
        ) as ws:
            ws.receive_json()
    except Exception:
        rejected = True
    assert rejected is True

    # Cross-tenant WS connection rejected cleanly
    cross_rejected = False
    try:
        with client.websocket_connect(
            f"/api/v1/ws/floor?restaurant_id={other_rest_id}&token={waiter_token}"
        ) as ws:
            ws.receive_json()
    except Exception:
        cross_rejected = True
    assert cross_rejected is True

    # Connected KDS + Waiter WS sockets receive real-time customer orders, ready pings, stock toggles, and service buzzers
    with client.websocket_connect(
        f"/api/v1/ws/floor?restaurant_id=rest_demo_annapurna&token={kds_token}&channel=kitchen"
    ) as kds_ws, client.websocket_connect(
        f"/api/v1/ws/floor?restaurant_id=rest_demo_annapurna&token={waiter_token}&channel=waiter"
    ) as waiter_ws:
        kds_ready = kds_ws.receive_json()
        waiter_ready = waiter_ws.receive_json()
        assert kds_ready["event"] == "connection:ready"
        assert waiter_ready["event"] == "connection:ready"

        # A. Customer places order -> KDS receives `order:created`
        ord_res = client.post(
            "/api/v1/orders",
            json={
                "restaurant_id": "rest_demo_annapurna",
                "table_id": "tbl_anna_04",
                "qr_token": "qr_anna_tbl_04_secure12w",
                "customer_name": "Karan Malhotra",
                "items": [
                    {
                        "menu_item_id": "item_paneer_tikka",
                        "name": "Paneer Tikka Shashlik",
                        "price_paise": 22000,
                        "quantity": 1,
                    }
                ],
                "payment_method": "phonepe_upi",
            },
        )
        assert ord_res.status_code == 201
        created_order = ord_res.json()
        order_id = created_order["id"]
        cust_token = created_order["customer_session_token"]

        kds_ev = kds_ws.receive_json()
        waiter_ev = waiter_ws.receive_json()
        assert kds_ev["event"] == "order:created"
        assert kds_ev["data"]["id"] == order_id
        assert waiter_ev["event"] == "order:created"

        # Customer tracking WS subscribes with valid session token
        with client.websocket_connect(
            f"/api/v1/ws/orders/{order_id}?token={cust_token}"
        ) as cust_ws:
            snap = cust_ws.receive_json()
            assert snap["event"] == "order:snapshot"
            assert snap["data"]["id"] == order_id

            # B. Kitchen marks order READY -> broadcasts order:updated + order:ready to floor & customer
            ready_res = client.patch(
                f"/api/v1/orders/{order_id}/status",
                json={"status": "ready"},
                headers={"Authorization": f"Bearer {kds_token}"},
            )
            assert ready_res.status_code == 200

            cust_update = cust_ws.receive_json()
            assert cust_update["event"] == "order:ready"
            assert cust_update["data"]["status"] == "ready"

            waiter_events = [waiter_ws.receive_json()["event"], waiter_ws.receive_json()["event"]]
            assert "order:updated" in waiter_events
            assert "order:ready" in waiter_events
            # Drain KDS events too
            _ = [kds_ws.receive_json(), kds_ws.receive_json()]

        # C. Customer presses "Call Waiter" buzzer -> persisted & broadcast as service_call:created
        buzz_res = client.post(
            "/api/v1/waiters/service-call",
            json={
                "restaurant_id": "rest_demo_annapurna",
                "table_id": "tbl_anna_04",
                "table_number": "4",
                "service_type": "water",
                "notes": "2 glasses chilled water",
            },
        )
        assert buzz_res.status_code == 201 or buzz_res.status_code == 200, buzz_res.text
        call_data = buzz_res.json()
        call_id = call_data["id"]

        waiter_buzz = waiter_ws.receive_json()
        assert waiter_buzz["event"] == "service_call:created"
        assert waiter_buzz["data"]["id"] == call_id
        assert waiter_buzz["data"]["table_number"] == "4"
        _ = kds_ws.receive_json()

        # Verify persisted in GET /waiters/service-calls
        list_calls = client.get(
            "/api/v1/waiters/service-calls?restaurant_id=rest_demo_annapurna",
            headers={"Authorization": f"Bearer {waiter_token}"},
        )
        assert list_calls.status_code == 200
        assert any(c["id"] == call_id for c in list_calls.json()["data"])

        # Waiter resolves service call -> persisted & broadcast as service_call:resolved
        resolve_res = client.patch(
            f"/api/v1/waiters/service-calls/{call_id}/resolve",
            headers={"Authorization": f"Bearer {waiter_token}"},
        )
        assert resolve_res.status_code == 200
        assert resolve_res.json()["data"]["status"] == "resolved"

        waiter_resolved = waiter_ws.receive_json()
        assert waiter_resolved["event"] == "service_call:resolved"
        assert waiter_resolved["data"]["id"] == call_id
        _ = kds_ws.receive_json()

        # D. Quick-86 Stock toggle -> broadcasts menu:stock_updated
        stock_res = client.patch(
            "/api/v1/menu/items/item_paneer_tikka/stock",
            json={
                "restaurant_id": "rest_demo_annapurna",
                "status": "out_of_stock",
                "stock_count": 0,
            },
            headers=owner_headers,
        )
        assert stock_res.status_code == 200
        stock_ev = waiter_ws.receive_json()
        assert stock_ev["event"] == "menu:stock_updated"
        assert stock_ev["data"]["id"] == "item_paneer_tikka"
        assert stock_ev["data"]["is_available"] is False
        _ = kds_ws.receive_json()

        # Restore item availability for test isolation
        client.patch(
            "/api/v1/menu/items/item_paneer_tikka/stock",
            json={"restaurant_id": "rest_demo_annapurna", "status": "in_stock"},
            headers=owner_headers,
        )
