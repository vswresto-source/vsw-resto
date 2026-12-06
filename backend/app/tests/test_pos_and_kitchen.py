import sys
import os
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.services.kitchen_service import kitchen_service
from app.services.pos_service import pos_service
from app.api.v1.router import dispatch_v1_route

class TestPOSAndKitchen(unittest.TestCase):
    """Test suite for Kitchen Display System and POS Financial Reconciliation (Phase 7)."""

    def test_get_kitchen_tickets(self):
        tickets = kitchen_service.get_kitchen_tickets("rest_demo_annapurna")
        self.assertGreaterEqual(len(tickets), 1)
        for t in tickets:
            self.assertIn(t.get("status"), ("pending", "accepted", "preparing"))

    def test_bulk_prep_queue_aggregation(self):
        queue = kitchen_service.get_bulk_prep_queue("rest_demo_annapurna")
        self.assertGreaterEqual(queue["active_ticket_count"], 1)
        bulk_items = queue["bulk_items"]
        self.assertGreaterEqual(len(bulk_items), 1)

        # Check item structure
        first_item = bulk_items[0]
        self.assertIn("item_name", first_item)
        self.assertGreaterEqual(first_item["total_quantity"], 1)
        self.assertIn("table_numbers", first_item)

    def test_waiter_assignment_to_order(self):
        updated = pos_service.assign_waiter_to_order(
            order_id="ord_demo_live_01",
            waiter_id="staff_waiter_ramesh",
            waiter_name="Ramesh Kumar (W-01)",
        )
        self.assertEqual(updated["assigned_waiter_name"], "Ramesh Kumar (W-01)")

    def test_pos_daily_financial_reconciliation(self):
        recon = pos_service.get_daily_reconciliation("rest_demo_annapurna")
        self.assertEqual(recon["restaurant_id"], "rest_demo_annapurna")
        self.assertGreaterEqual(recon["total_orders"], 1)
        self.assertGreaterEqual(recon["gross_sales_paise"], 0)
        self.assertGreaterEqual(recon["gst_collected_paise"], 0)
        # Verify integer paise types
        self.assertIsInstance(recon["gross_sales_paise"], int)
        self.assertIsInstance(recon["gst_collected_paise"], int)

    def test_dispatch_kitchen_and_pos_endpoints(self):
        # 1. GET /api/v1/kitchen/bulk-prep
        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/kitchen/bulk-prep",
            {},
            headers={"Authorization": "mock-staff-token"},
            query_params={"restaurant_id": "rest_demo_annapurna"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertIn("bulk_items", res["data"])

        # 2. GET /api/v1/pos/reconciliation
        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/pos/reconciliation",
            {},
            headers={"Authorization": "mock-owner-token"},
            query_params={"restaurant_id": "rest_demo_annapurna"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertEqual(res["data"]["restaurant_id"], "rest_demo_annapurna")


if __name__ == "__main__":
    unittest.main()
