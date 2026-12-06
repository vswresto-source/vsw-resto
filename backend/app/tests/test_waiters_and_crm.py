import sys
import os
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.services.waiter_service import waiter_service
from app.services.customer_service import customer_service
from app.services.crm_service import crm_service
from app.services.branch_service import branch_service
from app.services.menu_service import menu_service
from app.api.v1.router import dispatch_v1_route
from app.core.exceptions import ValidationException, ResourceNotFoundException

class TestWaitersAndCRM(unittest.TestCase):
    """Test suite for Waiters, Customers, CRM Promo Codes, Multi-Unit Branches, and Stock Status."""

    def test_waiter_listing_and_creation(self):
        # 1. Listing active waiters
        waiters = waiter_service.list_waiters("rest_demo_annapurna")
        self.assertGreaterEqual(len(waiters), 3)
        codes = [w["employee_code"] for w in waiters]
        self.assertIn("EMP-101", codes)

        # 2. Creating a new waiter
        new_waiter = waiter_service.create_waiter({
            "restaurant_id": "rest_demo_annapurna",
            "name": "Kavita Rao",
            "phone": "+91 98450 77777",
            "employee_code": "EMP-W99",
            "assigned_sections": "Balcony Lounge",
        })
        self.assertEqual(new_waiter["name"], "Kavita Rao")
        self.assertEqual(new_waiter["employee_code"], "EMP-W99")
        self.assertEqual(new_waiter["total_orders_served"], 0)

        # 3. Duplicate employee code must raise ValidationException
        with self.assertRaises(ValidationException):
            waiter_service.create_waiter({
                "restaurant_id": "rest_demo_annapurna",
                "name": "Duplicate Staff",
                "phone": "+91 98450 88888",
                "employee_code": "EMP-W99",
            })

    def test_waiter_order_assignment_and_service_increment(self):
        from app.services.order_service import order_service
        order = order_service.create_order({
            "restaurant_id": "rest_demo_annapurna",
            "table_id": "tbl_anna_01",
            "qr_token": "qr_anna_tbl_01_secure98x",
            "customer_phone": "+91 99999 11111",
            "items": [
                {
                    "menu_item_id": "item_crispy_corn",
                    "name": "Crispy Chilli Corn",
                    "price_paise": 18000,
                    "quantity": 1,
                }
            ],
            "payment_method": "counter_cash",
        })

        waiters = waiter_service.list_waiters("rest_demo_annapurna")
        waiter = waiters[0]
        initial_served = waiter["total_orders_served"]

        # Assign order to waiter
        assigned = waiter_service.assign_order_to_waiter(
            restaurant_id="rest_demo_annapurna",
            waiter_id=waiter["id"],
            order_id=order["id"],
        )
        self.assertEqual(assigned["waiter_id"], waiter["id"])
        self.assertEqual(assigned["order_id"], order["id"])
        self.assertIsNotNone(assigned.get("assigned_at"))

        # Mark served
        served = waiter_service.increment_served_count("rest_demo_annapurna", waiter["id"])
        self.assertEqual(served["total_orders_served"], initial_served + 1)

    def test_floor_service_buzzer_calls(self):
        # Create a table service buzzer call
        call = waiter_service.create_service_call({
            "restaurant_id": "rest_demo_annapurna",
            "table_id": "tbl_anna_02",
            "table_label": "T2",
            "request_type": "water",
        })
        self.assertEqual(call["status"], "pending")
        self.assertEqual(call["table_number"], "T2")

        # List pending calls
        calls = waiter_service.list_service_calls("rest_demo_annapurna", pending_only=True)
        matching = [c for c in calls if c["id"] == call["id"]]
        self.assertEqual(len(matching), 1)

        # Resolve call
        resolved = waiter_service.resolve_service_call(call["id"])
        self.assertEqual(resolved["status"], "resolved")

    def test_customer_directory_and_spend_accumulation(self):
        # Lookup existing demo customer Rahul Sharma (+91 98765 00001)
        customer = customer_service.get_customer_by_phone("rest_demo_annapurna", "9876500001")
        self.assertIsNotNone(customer)
        self.assertEqual(customer["name"], "Rahul Sharma")
        initial_spend = customer["lifetime_spend_paise"]
        initial_visits = customer["total_visits"]

        # Record a new dine-in visit with 450 INR (45000 paise)
        updated = customer_service.record_dine_in(
            restaurant_id="rest_demo_annapurna",
            phone="9876500001",
            spend_paise=45000,
            dish_names=["Masala Dosa", "Filter Coffee"],
        )
        self.assertEqual(updated["total_visits"], initial_visits + 1)
        self.assertEqual(updated["lifetime_spend_paise"], initial_spend + 45000)

    def test_crm_percentage_promo_with_cap(self):
        # VSWFEAST gives 20% off with max cap 15000 paise (₹150) on min order 40000 paise (₹400)
        # Order of ₹1000 (100000 paise) -> 20% is ₹200 (20000 paise), capped at ₹150 (15000 paise)
        result = crm_service.validate_and_calculate_discount(
            restaurant_id="rest_demo_annapurna",
            code="VSWFEAST",
            order_total_paise=100000,
        )
        self.assertTrue(result["valid"])
        self.assertEqual(result["discount_paise"], 15000)
        self.assertEqual(result["final_total_paise"], 85000)

    def test_crm_flat_paise_promo(self):
        # WELCOME50 gives ₹50 flat (5000 paise) on min order ₹300 (30000 paise)
        result = crm_service.validate_and_calculate_discount(
            restaurant_id="rest_demo_annapurna",
            code="WELCOME50",
            order_total_paise=50000,
        )
        self.assertTrue(result["valid"])
        self.assertEqual(result["discount_paise"], 5000)
        self.assertEqual(result["final_total_paise"], 45000)

    def test_crm_promo_minimum_order_threshold(self):
        # Order total ₹200 (20000 paise) is below WELCOME50's minimum ₹300 (30000 paise)
        with self.assertRaises(ValidationException):
            crm_service.validate_and_calculate_discount(
                restaurant_id="rest_demo_annapurna",
                code="WELCOME50",
                order_total_paise=20000,
            )

    def test_multi_unit_branches(self):
        branches = branch_service.list_branches("rest_demo_annapurna")
        self.assertGreaterEqual(len(branches), 2)

        # Create new branch
        new_branch = branch_service.create_branch({
            "restaurant_id": "rest_demo_annapurna",
            "name": "Annapurna Highway Express",
            "branch_code": "BLR-HWY-03",
            "city": "Bengaluru",
            "address": "Airport Road, Hebbal",
        })
        self.assertEqual(new_branch["branch_code"], "BLR-HWY-03")

        # Duplicate branch code must fail
        with self.assertRaises(ValidationException):
            branch_service.create_branch({
                "restaurant_id": "rest_demo_annapurna",
                "name": "Another Branch",
                "branch_code": "BLR-HWY-03",
            })

    def test_menu_stock_management(self):
        # Update item stock status to low_stock
        item = menu_service.set_stock_status(
            item_id="item_paneer_tikka",
            status="low_stock",
            stock_count=4,
        )
        self.assertTrue(item["is_low_stock"])
        self.assertTrue(item["is_available"])
        self.assertEqual(item["stock_count"], 4)

        # 86 out of stock
        item = menu_service.set_stock_status(
            item_id="item_paneer_tikka",
            status="out_of_stock",
            stock_count=0,
        )
        self.assertFalse(item["is_available"])
        self.assertFalse(item["is_low_stock"])
        self.assertEqual(item["stock_count"], 0)

        # Back in stock
        item = menu_service.set_stock_status(
            item_id="item_paneer_tikka",
            status="in_stock",
        )
        self.assertTrue(item["is_available"])
        self.assertFalse(item["is_low_stock"])

    def test_dispatch_endpoints_integration(self):
        # 1. GET /api/v1/waiters
        status_code, body = dispatch_v1_route("GET", "/api/v1/waiters", {}, query_params={"restaurant_id": "rest_demo_annapurna"})
        self.assertEqual(status_code, 200)
        self.assertTrue(body["success"])
        self.assertIsInstance(body["data"], list)

        # 2. POST /api/v1/crm/validate
        status_code, body = dispatch_v1_route("POST", "/api/v1/crm/validate", {
            "restaurant_id": "rest_demo_annapurna",
            "code": "VSWFEAST",
            "order_total_paise": 60000,
        })
        self.assertEqual(status_code, 200)
        self.assertTrue(body["success"])
        self.assertTrue(body["data"]["is_valid"])
        self.assertEqual(body["data"]["discount_paise"], 12000) # 20% of 60000 = 12000 paise (below 15000 cap)

        # 3. GET /api/v1/branches
        status_code, body = dispatch_v1_route("GET", "/api/v1/branches", {}, query_params={"restaurant_id": "rest_demo_annapurna"})
        self.assertEqual(status_code, 200)
        self.assertTrue(body["success"])
        self.assertIsInstance(body["data"], list)

        # 4. PATCH /api/v1/menu/items/{id}/stock
        status_code, body = dispatch_v1_route("PATCH", "/api/v1/menu/items/item_masala_dosa/stock", {
            "restaurant_id": "rest_demo_annapurna",
            "status": "low_stock",
            "stock_count": 5,
        })
        self.assertEqual(status_code, 200)
        self.assertTrue(body["success"])
        self.assertTrue(body["data"]["is_low_stock"])

if __name__ == "__main__":
    unittest.main()
