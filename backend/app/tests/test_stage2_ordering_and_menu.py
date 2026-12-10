"""
Stage 2 — Core Restaurant Operations Verification Suite.
Covers Alembic 003 migration cycle, PostgreSQL/SQLAlchemy persistence for restaurants,
branches, categories, menu items, QR tables, QR rotation, server-authoritative customer
ordering (integer paise math, sold-out 86 rejection, cross-tenant table/item rejection),
public token-scoped order tracking, and multi-tenant isolation on Stage 2 CRUD endpoints.
"""

import os
import subprocess
import sys
import tempfile
import unittest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect

BACKEND_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if BACKEND_ROOT not in sys.path:
    sys.path.insert(0, BACKEND_ROOT)

from app.core.security import limiter
from app.database.session import SessionLocal
from app.integrations.firebase_auth import MOCK_TOKENS
from app.main import app
from app.models.menu import MenuCategory, MenuItem
from app.models.order import Order, OrderItem
from app.models.restaurant import Restaurant
from app.models.table import RestaurantTable


class TestStage2OrderingAndMenu(unittest.TestCase):
    """End-to-end verification tests for Stage 2 operations."""

    def setUp(self) -> None:
        self.client = TestClient(app)
        try:
            limiter._storage.reset()
        except Exception:
            pass

    def test_alembic_003_migration_columns_and_indexes(self):
        """Verify 001 -> 002 -> 003 -> base -> head Alembic cycle creates Stage 2 columns & indexes."""
        fd, migration_db_path = tempfile.mkstemp(prefix="vsw_alembic_stage2_", suffix=".db")
        os.close(fd)
        alembic_bin = os.path.join(os.path.dirname(sys.executable), "alembic")
        alembic_ini = os.path.join(BACKEND_ROOT, "alembic.ini")
        db_url = f"sqlite:///{migration_db_path}"
        sub_env = {
            **os.environ,
            "ENVIRONMENT": "test",
            "ALLOW_MOCK_AUTH": "true",
            "TEST_DATABASE_URL": db_url,
            "DATABASE_URL": db_url,
        }
        try:
            res_up = subprocess.run(
                [alembic_bin, "-c", alembic_ini, "upgrade", "head"],
                cwd=BACKEND_ROOT,
                env=sub_env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res_up.returncode, 0, f"alembic upgrade head failed: {res_up.stderr}\n{res_up.stdout}")

            eng = create_engine(db_url)
            insp = inspect(eng)

            menu_cols = {c["name"] for c in insp.get_columns("menu_items")}
            self.assertIn("is_low_stock", menu_cols)
            self.assertIn("stock_count", menu_cols)

            table_cols = {c["name"] for c in insp.get_columns("restaurant_tables")}
            self.assertIn("branch_id", table_cols)

            order_cols = {c["name"] for c in insp.get_columns("orders")}
            for expected_col in ("branch_id", "assigned_waiter_id", "assigned_waiter_name", "picked_up_by_waiter_at", "served_at"):
                self.assertIn(expected_col, order_cols)

            order_indexes = {idx["name"] for idx in insp.get_indexes("orders")}
            self.assertIn("ix_orders_restaurant_created", order_indexes)

            res_down = subprocess.run(
                [alembic_bin, "-c", alembic_ini, "downgrade", "base"],
                cwd=BACKEND_ROOT,
                env=sub_env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res_down.returncode, 0, f"alembic downgrade base failed: {res_down.stderr}\n{res_down.stdout}")

            res_reup = subprocess.run(
                [alembic_bin, "-c", alembic_ini, "upgrade", "head"],
                cwd=BACKEND_ROOT,
                env=sub_env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res_reup.returncode, 0, f"alembic re-upgrade head failed: {res_reup.stderr}\n{res_reup.stdout}")
            eng.dispose()
        finally:
            if os.path.exists(migration_db_path):
                os.remove(migration_db_path)

    def test_full_onboarding_menu_table_qr_and_server_authoritative_order_flow(self):
        """
        Verify complete Stage 2 flow:
        1. Owner registers restaurant -> persists Restaurant, Main Branch, Categories, QR Tables
        2. Owner creates custom category, dishes (integer paise), toggles low stock / 86 sold out
        3. Owner creates, updates, rotates QR token on a table, verifies old QR rejects & new QR resolves
        4. Public restaurant metadata endpoint hides owner PII
        5. Customer places order: server overrides client price_paise, rejects 86'd items,
           rejects cross-tenant items/tables, computes GST in paise, persists Order & OrderItems
        6. Public order tracking requires valid customer_session_token (401/403 on wrong/missing token)
        7. Cross-tenant owner gets 403 on menu/table/restaurant PUT & DELETE
        """
        owner_token = "mock-stage2-owner-a"
        intruder_token = "mock-stage2-owner-b"
        MOCK_TOKENS[owner_token] = {
            "uid": "usr_stage2_owner_a",
            "email": "udupi.owner@kitchen.in",
            "email_verified": True,
            "name": "Karthik Shenoy",
            "roles": ["owner"],
            "tenant_roles": {},
            "branch_scopes": {},
            "is_super_admin": False,
        }
        MOCK_TOKENS[intruder_token] = {
            "uid": "usr_stage2_owner_b",
            "email": "intruder@other.in",
            "email_verified": True,
            "name": "Other Owner",
            "roles": ["owner"],
            "tenant_roles": {},
            "branch_scopes": {},
            "is_super_admin": False,
        }

        try:
            # 1. Register restaurant
            reg_res = self.client.post(
                "/api/v1/restaurants/register",
                json={
                    "id": "rest_stage2_udupi",
                    "name": "Udupi Sri Krishna Sagar",
                    "tagline": "Pure Veg Tiffins & Meals",
                    "owner_name": "Karthik Shenoy",
                    "owner_email": "udupi.owner@kitchen.in",
                    "phone": "9845099887",
                    "address": "18 Gandhi Bazaar Main Rd",
                    "city": "Bengaluru",
                    "state": "Karnataka",
                    "pin_code": "560004",
                    "gst_percentage": 5.0,
                    "phonepe_upi_vpa": "udupi.sagar@ybl",
                    "payment_policy": "hybrid",
                    "plan_id": "growth",
                    "table_count": 2,
                    "seed_starter_menu": True,
                },
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            self.assertEqual(reg_res.status_code, 201, reg_res.text)
            reg_data = reg_res.json()
            self.assertEqual(reg_data["seeded_tables_count"], 2)
            self.assertEqual(reg_data["seeded_categories_count"], 4)

            # 2. Public restaurant metadata (no owner PII leaked)
            pub_res = self.client.get("/api/v1/restaurants/public/rest_stage2_udupi")
            self.assertEqual(pub_res.status_code, 200)
            pub_json = pub_res.json()
            self.assertEqual(pub_json["name"], "Udupi Sri Krishna Sagar")
            self.assertEqual(pub_json["phonepe_upi_vpa"], "udupi.sagar@ybl")
            self.assertNotIn("owner_email", pub_json)
            self.assertNotIn("owner_id", pub_json)

            # 3. Create custom category & two dishes (1 available, 1 marked sold out)
            cat_res = self.client.post(
                "/api/v1/menu/categories",
                json={
                    "restaurant_id": "rest_stage2_udupi",
                    "name": "Filter Coffee & Sweets",
                    "description": "Traditional South Indian specials",
                    "sort_order": 5,
                },
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            self.assertEqual(cat_res.status_code, 201, cat_res.text)
            cat_id = cat_res.json()["id"]

            dosa_res = self.client.post(
                "/api/v1/menu/items",
                json={
                    "restaurant_id": "rest_stage2_udupi",
                    "category_id": cat_id,
                    "name": "Rava Kesari Bath",
                    "description": "Saffron semolina halwa with cashews",
                    "price_paise": 9500,
                    "is_veg": True,
                    "is_spicy": False,
                },
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            self.assertEqual(dosa_res.status_code, 201, dosa_res.text)
            kesari_id = dosa_res.json()["id"]

            soldout_res = self.client.post(
                "/api/v1/menu/items",
                json={
                    "restaurant_id": "rest_stage2_udupi",
                    "category_id": cat_id,
                    "name": "Kesar Badam Milk",
                    "price_paise": 8000,
                    "is_veg": True,
                    "is_available": False,
                },
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            self.assertEqual(soldout_res.status_code, 201)
            soldout_id = soldout_res.json()["id"]

            # Low stock update persists in SQLAlchemy
            stock_res = self.client.patch(
                f"/api/v1/menu/items/{kesari_id}/stock",
                json={"status": "low_stock", "stock_count": 4},
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            self.assertEqual(stock_res.status_code, 200)
            self.assertTrue(stock_res.json()["is_low_stock"])
            self.assertEqual(stock_res.json()["stock_count"], 4)

            # 4. Create table, update capacity, rotate QR token
            tbl_res = self.client.post(
                "/api/v1/tables",
                json={
                    "restaurant_id": "rest_stage2_udupi",
                    "table_number": "VIP-1",
                    "capacity": 6,
                    "section": "AC Hall",
                },
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            self.assertEqual(tbl_res.status_code, 201, tbl_res.text)
            tbl_data = tbl_res.json()
            table_id = tbl_data["id"]
            old_qr = tbl_data["qr_token"]

            upd_tbl = self.client.put(
                f"/api/v1/tables/{table_id}",
                json={"capacity": 8, "section": "VIP AC Room"},
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            self.assertEqual(upd_tbl.status_code, 200)
            self.assertEqual(upd_tbl.json()["capacity"], 8)

            rot_res = self.client.post(
                f"/api/v1/tables/{table_id}/regenerate-qr",
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            self.assertEqual(rot_res.status_code, 200)
            new_qr = rot_res.json()["qr_token"]
            self.assertNotEqual(old_qr, new_qr)

            # Old QR fails, new QR resolves
            self.assertEqual(self.client.get(f"/api/v1/tables/qr/{old_qr}").status_code, 404)
            qr_ok = self.client.get(f"/api/v1/tables/qr/{new_qr}")
            self.assertEqual(qr_ok.status_code, 200)
            self.assertEqual(qr_ok.json()["restaurant_id"], "rest_stage2_udupi")
            self.assertEqual(qr_ok.json()["table_number"], "VIP-1")

            # 5. Customer Order Creation — server-authoritative checks
            # 5a. Reject old/revoked QR token
            bad_qr_order = self.client.post(
                "/api/v1/orders",
                json={
                    "restaurant_id": "rest_stage2_udupi",
                    "table_id": table_id,
                    "qr_token": old_qr,
                    "items": [{"menu_item_id": kesari_id, "name": "Rava Kesari Bath", "price_paise": 9500, "quantity": 1}],
                },
            )
            self.assertEqual(bad_qr_order.status_code, 422)

            # 5b. Reject sold-out (86'd) dish
            soldout_order = self.client.post(
                "/api/v1/orders",
                json={
                    "restaurant_id": "rest_stage2_udupi",
                    "table_id": table_id,
                    "qr_token": new_qr,
                    "items": [{"menu_item_id": soldout_id, "name": "Kesar Badam Milk", "price_paise": 8000, "quantity": 1}],
                },
            )
            self.assertEqual(soldout_order.status_code, 422)

            # 5c. Reject cross-tenant item injection
            cross_item_order = self.client.post(
                "/api/v1/orders",
                json={
                    "restaurant_id": "rest_stage2_udupi",
                    "table_id": table_id,
                    "qr_token": new_qr,
                    "items": [{"menu_item_id": "item_paneer_butter", "name": "Paneer Butter Masala", "price_paise": 100, "quantity": 1}],
                },
            )
            self.assertEqual(cross_item_order.status_code, 422)

            # 5d. Price manipulation ignored — client sends 100 paise (₹1) for ₹95 item x 2 -> server charges 19000 + 950 GST = 19950
            valid_order = self.client.post(
                "/api/v1/orders",
                json={
                    "restaurant_id": "rest_stage2_udupi",
                    "table_id": table_id,
                    "qr_token": new_qr,
                    "customer_name": "Meera Nair",
                    "customer_phone": "9845077665",
                    "items": [
                        {
                            "menu_item_id": kesari_id,
                            "name": "Tampered Dish Name",
                            "price_paise": 100,
                            "quantity": 2,
                            "notes": "Extra ghee",
                        }
                    ],
                    "payment_method": "phonepe_upi",
                },
            )
            self.assertEqual(valid_order.status_code, 201, valid_order.text)
            ord_json = valid_order.json()
            order_id = ord_json["id"]
            sess_token = ord_json["customer_session_token"]
            self.assertEqual(ord_json["subtotal_paise"], 19000)
            self.assertEqual(ord_json["gst_paise"], 950)
            self.assertEqual(ord_json["total_paise"], 19950)
            self.assertEqual(ord_json["items"][0]["name"], "Rava Kesari Bath")
            self.assertEqual(ord_json["items"][0]["price_paise"], 9500)

            # Verify direct SQLAlchemy persistence across fresh session
            db = SessionLocal()
            try:
                self.assertIsNotNone(db.query(Restaurant).filter(Restaurant.id == "rest_stage2_udupi").first())
                self.assertIsNotNone(db.query(MenuCategory).filter(MenuCategory.id == cat_id).first())
                self.assertIsNotNone(db.query(MenuItem).filter(MenuItem.id == kesari_id).first())
                self.assertIsNotNone(db.query(RestaurantTable).filter(RestaurantTable.id == table_id).first())
                db_order = db.query(Order).filter(Order.id == order_id).first()
                self.assertIsNotNone(db_order)
                self.assertEqual(db_order.total_paise, 19950)
                db_lines = db.query(OrderItem).filter(OrderItem.order_id == order_id).all()
                self.assertEqual(len(db_lines), 1)
                self.assertEqual(db_lines[0].price_paise, 9500)
            finally:
                db.close()

            # 6. Public customer tracking scoped by session token
            wrong_track = self.client.get(f"/api/v1/orders/track/{order_id}?token=wrong_token_123")
            self.assertEqual(wrong_track.status_code, 401)
            ok_track = self.client.get(f"/api/v1/orders/track/{order_id}?token={sess_token}")
            self.assertEqual(ok_track.status_code, 200)
            self.assertEqual(ok_track.json()["id"], order_id)
            self.assertEqual(ok_track.json()["total_paise"], 19950)

            # Verify PhonePe payment callback marks order phonepe_upi_paid in DB
            pp_res = self.client.post(
                "/api/v1/payments/phonepe/verify",
                json={
                    "order_id": order_id,
                    "idempotency_key": f"pp_stage2_{order_id}",
                    "amount_paise": 19950,
                    "provider_transaction_id": "TXN_STAGE2_PP999",
                    "status": "SUCCESS",
                },
            )
            self.assertEqual(pp_res.status_code, 200)
            self.assertEqual(pp_res.json()["payment_status"], "phonepe_upi_paid")

            tracked_after_pay = self.client.get(f"/api/v1/orders/track/{order_id}?token={sess_token}")
            self.assertEqual(tracked_after_pay.json()["payment_status"], "phonepe_upi_paid")
            self.assertEqual(tracked_after_pay.json()["upi_transaction_id"], "TXN_STAGE2_PP999")

            # 7. Cross-tenant isolation on Stage 2 CRUD routes
            for method, url, payload in (
                ("PUT", f"/api/v1/menu/categories/{cat_id}", {"name": "Hacked"}),
                ("DELETE", f"/api/v1/menu/categories/{cat_id}", None),
                ("PUT", f"/api/v1/menu/items/{kesari_id}", {"price_paise": 1}),
                ("DELETE", f"/api/v1/menu/items/{kesari_id}", None),
                ("PUT", f"/api/v1/tables/{table_id}", {"capacity": 99}),
                ("DELETE", f"/api/v1/tables/{table_id}", None),
                ("DELETE", "/api/v1/restaurants/rest_stage2_udupi", None),
            ):
                resp = self.client.request(
                    method,
                    url,
                    json=payload,
                    headers={"Authorization": f"Bearer {intruder_token}"},
                )
                self.assertEqual(resp.status_code, 403, f"Expected 403 for {method} {url}, got {resp.status_code}")

            # Owner can soft-delete dish, table, category, and restaurant cleanly
            self.assertEqual(
                self.client.delete(
                    f"/api/v1/menu/items/{soldout_id}",
                    headers={"Authorization": f"Bearer {owner_token}"},
                ).status_code,
                200,
            )
            self.assertEqual(
                self.client.delete(
                    f"/api/v1/tables/{table_id}",
                    headers={"Authorization": f"Bearer {owner_token}"},
                ).status_code,
                200,
            )
            # Soft-deleted table QR token no longer resolves
            self.assertEqual(self.client.get(f"/api/v1/tables/qr/{new_qr}").status_code, 404)

            self.assertEqual(
                self.client.delete(
                    "/api/v1/restaurants/rest_stage2_udupi",
                    headers={"Authorization": f"Bearer {owner_token}"},
                ).status_code,
                200,
            )
            self.assertEqual(
                self.client.get("/api/v1/restaurants/public/rest_stage2_udupi").status_code,
                404,
            )
        finally:
            MOCK_TOKENS.pop(owner_token, None)
            MOCK_TOKENS.pop(intruder_token, None)


if __name__ == "__main__":
    unittest.main()
