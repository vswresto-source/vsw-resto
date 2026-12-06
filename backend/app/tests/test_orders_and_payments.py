import sys
import os
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.services.order_service import order_service
from app.services.payment_service import payment_service
from app.api.v1.router import dispatch_v1_route
from app.core.exceptions import ValidationException

class TestOrdersAndPayments(unittest.TestCase):
    """Test suite for Order Lifecycles and PhonePe UPI / Counter Payments (Phase 6)."""

    def test_order_creation_with_integer_paise_math(self):
        order_payload = {
            "restaurant_id": "rest_demo_annapurna",
            "table_id": "tbl_anna_02",
            "table_number": "2",
            "qr_token": "qr_anna_tbl_02_secure77k",
            "customer_name": "Pooja Hegde",
            "customer_phone": "+91 91234 56789",
            "items": [
                {
                    "menu_item_id": "item_paneer_butter",
                    "name": "Paneer Butter Masala",
                    "price_paise": 26000,
                    "quantity": 1,
                    "is_veg": True,
                },
                {
                    "menu_item_id": "item_butter_naan",
                    "name": "Butter Garlic Naan",
                    "price_paise": 6500,
                    "quantity": 2,
                    "is_veg": True,
                },
            ],
            "payment_method": "phonepe_upi",
        }

        created = order_service.create_order(order_payload)
        self.assertTrue(created["id"].startswith("ord_"))
        self.assertTrue(created["order_number"].startswith("VSW-ORD-"))
        self.assertEqual(created["subtotal_paise"], 39000) # 26000 + 13000
        # 5% of 39000 = 1950 paise
        self.assertEqual(created["gst_paise"], 1950)
        self.assertEqual(created["total_paise"], 40950)
        # 1 coin per 10000 paise spent
        self.assertEqual(created["coins_earned"], 4)
        self.assertEqual(created["status"], "pending")
        self.assertEqual(created["payment_status"], "counter_unpaid")

    def test_order_empty_items_rejected(self):
        with self.assertRaises(ValidationException):
            order_service.create_order({
                "restaurant_id": "rest_demo_annapurna",
                "table_id": "tbl_anna_02",
                "qr_token": "qr_anna_tbl_02_secure77k",
                "items": [],
            })

    def test_order_status_transitions(self):
        # Update existing demo order
        updated = order_service.update_order_status("ord_demo_live_01", "ready")
        self.assertEqual(updated["status"], "ready")

        updated2 = order_service.update_order_status(
            "ord_demo_live_01",
            "served",
            assigned_waiter_name="Ramesh Kumar (W-01)"
        )
        self.assertEqual(updated2["status"], "served")
        self.assertEqual(updated2["assigned_waiter_name"], "Ramesh Kumar (W-01)")

    def test_phonepe_payment_initiation(self):
        res = payment_service.initiate_phonepe_payment(
            order_id="ord_demo_live_01",
            restaurant_id="rest_demo_annapurna",
            amount_paise=57750,
            idempotency_key="idemp_test_phonepe_001",
            customer_phone="+91 98450 12345",
        )
        self.assertTrue(res["success"])
        self.assertIn("upi://pay?", res["upi_intent_string"])
        self.assertIn("am=577.50", res["upi_intent_string"])
        self.assertTrue("annapurna.resto%40ybl" in res["upi_intent_string"] or "annapurna.resto@ybl" in res["upi_intent_string"])

    def test_phonepe_payment_verification_and_idempotency(self):
        idemp_key = "idemp_verify_callback_99"
        # First verification
        res = payment_service.verify_phonepe_callback(
            order_id="ord_demo_live_01",
            idempotency_key=idemp_key,
            amount_paise=57750,
            provider_transaction_id="TXN_PHONEPE_123456",
            status="SUCCESS",
        )
        self.assertTrue(res["success"])
        self.assertEqual(res["payment_status"], "phonepe_upi_paid")

        # Second call with SAME idempotency key must not double process
        res2 = payment_service.verify_phonepe_callback(
            order_id="ord_demo_live_01",
            idempotency_key=idemp_key,
            amount_paise=57750,
            provider_transaction_id="TXN_PHONEPE_123456",
            status="SUCCESS",
        )
        self.assertTrue(res2["success"])
        self.assertIn("already verified", res2["message"].lower())

    def test_counter_payment_collection(self):
        # Create a fresh order for cash collection
        order = order_service.create_order({
            "restaurant_id": "rest_demo_annapurna",
            "table_id": "tbl_anna_01",
            "table_number": "1",
            "qr_token": "qr_anna_tbl_01_secure98x",
            "items": [
                {
                    "menu_item_id": "item_crispy_corn",
                    "name": "Crispy Chilli Corn",
                    "price_paise": 18000,
                    "quantity": 1,
                    "is_veg": True,
                }
            ],
            "payment_method": "counter_cash",
        })
        self.assertEqual(order["payment_status"], "counter_unpaid")

        # Waiter collects cash at table
        collect_res = payment_service.collect_counter_payment(
            order_id=order["id"],
            restaurant_id="rest_demo_annapurna",
            amount_paise=order["total_paise"],
            payment_method="counter_cash",
            collected_by_staff_id="staff_waiter_ramesh",
        )
        self.assertTrue(collect_res["success"])
        self.assertEqual(collect_res["payment_status"], "counter_collected")

        # Check order is updated
        updated_order = order_service.get_order(order["id"])
        self.assertEqual(updated_order["payment_status"], "counter_collected")
        self.assertEqual(updated_order["payment_method"], "counter_cash")

    def test_dispatch_order_and_payment_routes(self):
        # Dispatch GET /api/v1/orders
        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/orders",
            {},
            headers={"Authorization": "mock-owner-token"},
            query_params={"restaurant_id": "rest_demo_annapurna"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertGreaterEqual(len(res["data"]), 1)

        # Dispatch POST /api/v1/payments/counter-collect
        code, res = dispatch_v1_route(
            "POST",
            "/api/v1/payments/counter-collect",
            {
                "order_id": "ord_demo_live_01",
                "restaurant_id": "rest_demo_annapurna",
                "amount_paise": 57750,
                "payment_method": "counter_upi",
            },
            headers={"Authorization": "mock-staff-token"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertEqual(res["data"]["payment_status"], "counter_collected")


if __name__ == "__main__":
    unittest.main()
