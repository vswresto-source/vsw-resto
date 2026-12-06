import sys
import os
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.services.admin_service import admin_service
from app.services.reporting_service import reporting_service
from app.api.v1.router import dispatch_v1_route

class TestAdminAndReports(unittest.TestCase):
    """Test suite for SaaS Super-Admin, Subscriptions, and Analytics Reporting (Phase 9)."""

    def test_saas_platform_stats(self):
        stats = admin_service.get_platform_stats()
        self.assertGreaterEqual(stats["total_tenants"], 1)
        self.assertGreaterEqual(stats["active_tenants"], 1)
        self.assertGreaterEqual(stats["gross_gmv_paise"], 0)
        self.assertIsInstance(stats["gross_gmv_paise"], int)
        self.assertEqual(stats["system_status"], "operational")

    def test_subscription_plans_catalog(self):
        plans = admin_service.list_subscription_plans()
        self.assertEqual(len(plans), 3)
        plan_ids = [p["plan_id"] for p in plans]
        self.assertIn("plan_starter", plan_ids)
        self.assertIn("plan_pro", plan_ids)
        self.assertIn("plan_enterprise", plan_ids)

    def test_tenant_subscription(self):
        sub = admin_service.get_tenant_subscription("rest_demo_annapurna")
        self.assertEqual(sub["restaurant_id"], "rest_demo_annapurna")
        self.assertEqual(sub["status"], "ACTIVE")
        self.assertGreater(sub["max_tables"], 0)

    def test_sales_analytics_reporting(self):
        res = reporting_service.get_sales_analytics("rest_demo_annapurna")
        self.assertEqual(res["restaurant_id"], "rest_demo_annapurna")
        self.assertGreaterEqual(res["total_orders"], 1)
        self.assertGreaterEqual(res["gross_revenue_paise"], 0)
        self.assertGreaterEqual(res["net_revenue_paise"], 0)
        self.assertGreaterEqual(res["gst_collected_paise"], 0)
        self.assertIsInstance(res["average_order_value_paise"], int)
        self.assertIsInstance(res["top_selling_items"], list)

    def test_admin_route_forbidden_for_regular_staff(self):
        # Staff user trying to access /api/v1/admin/stats should get 403 Forbidden
        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/admin/stats",
            {},
            headers={"Authorization": "mock-staff-token"},
        )
        self.assertEqual(code, 403)
        self.assertFalse(res["success"])

    def test_admin_route_accessible_by_super_admin(self):
        # Super admin user accessing /api/v1/admin/stats
        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/admin/stats",
            {},
            headers={"Authorization": "mock-admin-token"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertIn("gross_gmv_paise", res["data"])

    def test_dispatch_subscriptions_and_reports(self):
        # GET /api/v1/subscriptions/plans
        code, res = dispatch_v1_route("GET", "/api/v1/subscriptions/plans", {})
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertEqual(len(res["data"]), 3)

        # GET /api/v1/reports/sales-summary
        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/reports/sales-summary",
            {},
            headers={"Authorization": "mock-owner-token"},
            query_params={"restaurant_id": "rest_demo_annapurna"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertIn("average_order_value_paise", res["data"])


if __name__ == "__main__":
    unittest.main()
