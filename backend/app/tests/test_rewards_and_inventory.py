import sys
import os
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.services.reward_service import reward_service
from app.services.inventory_service import inventory_service
from app.services.order_service import order_service
from app.services.payment_service import payment_service
from app.api.v1.router import dispatch_v1_route
from app.core.exceptions import RewardInvariantException, ValidationException

class TestRewardsAndInventory(unittest.TestCase):
    """Test suite for Double-Entry Coin Ledger and Kitchen Inventory (Phase 8)."""

    def test_customer_wallet_inquiry(self):
        wallet = reward_service.get_customer_wallet("rest_demo_annapurna", "+91 98450 12345")
        self.assertEqual(wallet["restaurant_id"], "rest_demo_annapurna")
        self.assertEqual(wallet["customer_phone"], "+91 98450 12345")
        self.assertGreaterEqual(wallet["balance"], 0)

    def test_credit_coins_requires_verified_payment(self):
        # Create an unpaid order
        order = order_service.create_order({
            "restaurant_id": "rest_demo_annapurna",
            "table_id": "tbl_anna_01",
            "qr_token": "qr_anna_tbl_01_secure98x",
            "customer_phone": "+91 99999 88888",
            "items": [
                {
                    "menu_item_id": "item_crispy_corn",
                    "name": "Crispy Chilli Corn",
                    "price_paise": 18000,
                    "quantity": 1,
                }
            ],
            "payment_method": "phonepe_upi",
        })
        self.assertEqual(order["payment_status"], "counter_unpaid")

        # Crediting coins on an unpaid order must fail with RewardInvariantException
        with self.assertRaises(RewardInvariantException):
            reward_service.credit_coins_for_order(
                restaurant_id="rest_demo_annapurna",
                order_id=order["id"],
                customer_phone="+91 99999 88888",
                amount=18,
            )

        # Mark paid via counter collection
        payment_service.collect_counter_payment(
            order_id=order["id"],
            restaurant_id="rest_demo_annapurna",
            amount_paise=order["total_paise"],
            payment_method="counter_cash",
        )

        # Now credit should succeed
        res = reward_service.credit_coins_for_order(
            restaurant_id="rest_demo_annapurna",
            order_id=order["id"],
            customer_phone="+91 99999 88888",
            amount=18,
        )
        self.assertFalse(res["already_processed"])
        self.assertGreaterEqual(res["wallet"]["balance"], 18)

        # Duplicate credit on same order must be ignored idempotently
        res2 = reward_service.credit_coins_for_order(
            restaurant_id="rest_demo_annapurna",
            order_id=order["id"],
            customer_phone="+91 99999 88888",
            amount=18,
        )
        self.assertTrue(res2["already_processed"])

    def test_redeem_coins_insufficient_balance_fails(self):
        # Fresh phone with 0 balance
        empty_phone = "+91 90000 00000"
        with self.assertRaises(RewardInvariantException):
            reward_service.redeem_coins_on_order(
                restaurant_id="rest_demo_annapurna",
                order_id="ord_test_redeem_01",
                customer_phone=empty_phone,
                amount=50,
            )

    def test_redeem_coins_successful(self):
        # Demo phone has 150 balance
        phone = "+91 98450 12345"
        wallet_before = reward_service.get_customer_wallet("rest_demo_annapurna", phone)
        initial_bal = wallet_before["balance"]

        res = reward_service.redeem_coins_on_order(
            restaurant_id="rest_demo_annapurna",
            order_id="ord_demo_live_01",
            customer_phone=phone,
            amount=30,
        )
        self.assertEqual(res["wallet"]["balance"], initial_bal - 30)

    def test_inventory_stock_adjustments_and_low_stock(self):
        # Adjust stock in for paneer
        updated = inventory_service.adjust_stock(
            item_id="inv_paneer",
            adjustment_type="STOCK_IN",
            quantity=10.0,
            reason="Fresh morning delivery from Amul",
        )
        self.assertGreaterEqual(updated["current_stock"], 20.0)

        # Check low stock items
        low_items = inventory_service.get_low_stock_alerts("rest_demo_annapurna")
        self.assertGreaterEqual(len(low_items), 1)
        # Black Urad Dal was seeded low
        dal = next((it for it in low_items if it["id"] == "inv_dal"), None)
        self.assertIsNotNone(dal)
        self.assertTrue(dal["is_low_stock"])

    def test_dispatch_rewards_and_inventory_routes(self):
        # GET /api/v1/rewards/wallet/+91 98450 12345
        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/rewards/wallet/+91 98450 12345",
            {},
            query_params={"restaurant_id": "rest_demo_annapurna"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertIn("balance", res["data"])

        # GET /api/v1/inventory/low-stock
        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/inventory/low-stock",
            {},
            headers={"Authorization": "mock-owner-token"},
            query_params={"restaurant_id": "rest_demo_annapurna"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertGreaterEqual(len(res["data"]), 1)


if __name__ == "__main__":
    unittest.main()
