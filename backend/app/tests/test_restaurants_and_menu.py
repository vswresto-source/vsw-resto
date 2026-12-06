import sys
import os
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.services.restaurant_service import restaurant_service
from app.services.table_service import table_service
from app.services.menu_service import menu_service
from app.api.v1.router import dispatch_v1_route
from app.core.exceptions import ValidationException, ResourceNotFoundException

class TestRestaurantsTablesAndMenu(unittest.TestCase):
    """Test suite for Phase 5 domain services and endpoints."""

    def test_list_and_get_demo_restaurant(self):
        restaurants = restaurant_service.list_restaurants_for_user("usr_demo_owner")
        self.assertGreaterEqual(len(restaurants), 1)
        demo = restaurant_service.get_restaurant("rest_demo_annapurna")
        self.assertEqual(demo["name"], "Annapurna Pure Veg")
        self.assertEqual(demo["currency"], "INR")
        self.assertIn("branches", demo)

    def test_create_and_update_restaurant(self):
        new_data = {
            "name": "Dakshin Udupi Cafe",
            "phone": "+91 99887 76655",
            "address": "45 Temple Road, Malleshwaram",
            "city": "Bengaluru",
            "state": "Karnataka",
            "pin_code": "560003",
            "payment_policy": "prepaid",
        }
        created = restaurant_service.create_restaurant(new_data, "usr_new_owner", "new_owner@test.com")
        self.assertTrue(created["id"].startswith("rest_"))
        self.assertEqual(created["payment_policy"], "prepaid")

        # Update UPI VPA
        updated = restaurant_service.update_restaurant(created["id"], {
            "phonepe_upi_vpa": "dakshin.udupi@okaxis",
            "payment_policy": "postpaid"
        })
        self.assertEqual(updated["phonepe_upi_vpa"], "dakshin.udupi@okaxis")
        self.assertEqual(updated["payment_policy"], "postpaid")

    def test_table_creation_and_qr_token_generation(self):
        table_data = {
            "table_number": "T-101",
            "capacity": 6,
            "section": "Rooftop Lounge",
        }
        table = table_service.create_table("rest_demo_annapurna", table_data)
        self.assertTrue(table["qr_token"].startswith("qr_"))
        self.assertGreater(len(table["qr_token"]), 16)
        self.assertIn("restId=rest_demo_annapurna", table["qr_scan_url"])
        self.assertIn("table=T-101", table["qr_scan_url"])

    def test_public_qr_code_resolution(self):
        # Resolve existing demo table 1 QR
        resolved = table_service.resolve_qr_token("qr_anna_tbl_01_secure98x")
        self.assertTrue(resolved["valid"])
        self.assertEqual(resolved["restaurant_id"], "rest_demo_annapurna")
        self.assertEqual(resolved["restaurant_name"], "Annapurna Pure Veg")
        self.assertEqual(resolved["table_number"], "1")
        self.assertEqual(resolved["currency"], "INR")

    def test_invalid_qr_code_resolution_fails(self):
        with self.assertRaises(ResourceNotFoundException):
            table_service.resolve_qr_token("qr_non_existent_fake_code_12345")

    def test_menu_item_integer_paise_enforcement(self):
        # Create item with explicit integer paise: ₹140 = 14000 paise
        item_data = {
            "category_id": "cat_south_indian",
            "name": "Benne Dosa Davanagere",
            "description": "Crispy butter dosa served with coconut chutney",
            "price_paise": 14000,
            "is_veg": True,
        }
        item = menu_service.create_item("rest_demo_annapurna", item_data)
        self.assertEqual(item["price_paise"], 14000)

        # Negative price must fail
        with self.assertRaises(ValidationException):
            menu_service.create_item("rest_demo_annapurna", {
                "category_id": "cat_south_indian",
                "name": "Bad Item",
                "price_paise": -500,
            })

    def test_menu_item_availability_toggle(self):
        # Toggle Paneer Tikka availability to False (86 / out of stock)
        updated = menu_service.set_availability("item_paneer_tikka", False)
        self.assertFalse(updated["is_available"])

        # Toggle back to True
        updated2 = menu_service.set_availability("item_paneer_tikka", True)
        self.assertTrue(updated2["is_available"])

    def test_dispatch_api_endpoints(self):
        # Test dispatcher for GET /api/v1/tables/qr/qr_anna_tbl_01_secure98x
        code, res = dispatch_v1_route("GET", "/api/v1/tables/qr/qr_anna_tbl_01_secure98x", {})
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertEqual(res["data"]["table_number"], "1")

        # Test dispatcher for GET /api/v1/menu/items
        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/menu/items",
            {},
            headers={"Authorization": "mock-owner-token"},
            query_params={"restaurant_id": "rest_demo_annapurna"}
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertGreaterEqual(len(res["data"]), 10)

    def test_full_restaurant_registration_endpoint(self):
        payload = {
            "id": "rest_malgudi_test_01",
            "name": "Malgudi Tiffins & Coffee",
            "tagline": "Filter Coffee & Crisp Dosas",
            "owner_name": "Anand Rao",
            "owner_email": "anand@malguditiffins.in",
            "phone": "9845011223",
            "address": "42 Church Street",
            "city": "Bengaluru",
            "state": "Karnataka",
            "pin_code": "560001",
            "gst_percentage": 5.0,
            "gstin": "29ABCDE1234F1Z5",
            "outlet_type": "cafe",
            "cuisine_type": "South Indian",
            "payment_policy": "hybrid",
            "plan_id": "growth",
            "table_count": 5,
            "seed_starter_menu": True,
        }
        code, res = dispatch_v1_route(
            "POST",
            "/api/v1/restaurants/register",
            payload,
            headers={"Authorization": "mock-owner-token"},
        )
        self.assertEqual(code, 201)
        self.assertTrue(res["success"])
        data = res["data"]
        self.assertEqual(data["restaurant"]["id"], "rest_malgudi_test_01")
        self.assertEqual(data["restaurant"]["name"], "Malgudi Tiffins & Coffee")
        self.assertEqual(data["restaurant"]["currency"], "INR")
        self.assertEqual(data["main_branch"]["branch_code"], "HQ-01")
        self.assertEqual(data["seeded_tables_count"], 5)
        self.assertEqual(data["seeded_categories_count"], 4)
        self.assertEqual(data["subscription"]["plan_code"], "growth")
        self.assertEqual(data["member"]["role"], "owner")

        # Verify tenant appears in /api/v1/auth/tenants with real name
        auth_code, auth_res = dispatch_v1_route(
            "GET",
            "/api/v1/auth/tenants",
            {},
            headers={"Authorization": "mock-owner-token"},
        )
        self.assertEqual(auth_code, 200)
        tenant_ids = [t["restaurant_id"] for t in auth_res["data"]]
        self.assertIn("rest_malgudi_test_01", tenant_ids)

    def test_restaurant_registration_validation_errors(self):
        # Invalid PIN code must return 400 / ValidationException
        bad_payload = {
            "name": "Invalid Pin Kitchen",
            "phone": "9845011223",
            "address": "12 MG Road",
            "city": "Bengaluru",
            "state": "Karnataka",
            "pin_code": "00012",  # Invalid Indian PIN
        }
        code, res = dispatch_v1_route(
            "POST",
            "/api/v1/restaurants/register",
            bad_payload,
            headers={"Authorization": "mock-owner-token"},
        )
        self.assertEqual(code, 422)
        self.assertFalse(res["success"])


if __name__ == "__main__":
    unittest.main()
