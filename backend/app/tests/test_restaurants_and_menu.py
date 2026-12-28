import sys
import os
import unittest
from unittest.mock import Mock, patch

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

    @patch("app.services.table_service.get_firestore_client")
    def test_firestore_qr_resolves_and_caches_active_restaurant_table(
        self,
        firestore_client,
    ):
        from app.repositories.restaurant_repo import RestaurantRepository
        from app.repositories.order_repo import OrderRepository
        from app.repositories.table_repo import TableRepository
        from app.services.order_service import OrderService
        from app.services.table_service import TableService

        table_snapshot = Mock()
        table_snapshot.id = "tbl_firestore_04"
        table_snapshot.to_dict.return_value = {
            "restaurantId": "rest_firestore",
            "tableNumber": "Table 4",
            "qrToken": "qr_firestore_valid",
            "isActive": True,
        }
        restaurant_snapshot = Mock()
        restaurant_snapshot.exists = True
        restaurant_snapshot.to_dict.return_value = {
            "name": "Firestore Restaurant",
            "isActive": True,
            "currency": "INR",
            "gstPercentage": 5,
            "paymentPolicy": "hybrid",
        }
        tables = Mock()
        tables.where.return_value.limit.return_value.stream.return_value = [table_snapshot]
        restaurants = Mock()
        restaurants.document.return_value.get.return_value = restaurant_snapshot
        db = Mock()
        db.collection.side_effect = lambda name: (
            tables if name == "tables" else restaurants
        )
        firestore_client.return_value = db

        service = TableService(TableRepository(), RestaurantRepository())
        with patch("app.services.table_service.settings.FIREBASE_FIRESTORE_DATABASE_ID", "test-db"):
            result = service.resolve_qr_token("qr_firestore_valid")

        self.assertTrue(result["valid"])
        self.assertEqual(result["table_id"], "tbl_firestore_04")
        self.assertEqual(result["table_number"], "Table 4")
        self.assertEqual(result["restaurant_id"], "rest_firestore")
        self.assertEqual(service.table_repo.get_by_id("tbl_firestore_04")["qr_token"], "qr_firestore_valid")
        self.assertEqual(service.rest_repo.get_by_id("rest_firestore")["name"], "Firestore Restaurant")
        firestore_client.assert_called_once_with("test-db")

        order_service = OrderService(
            OrderRepository(),
            service.table_repo,
            service.rest_repo,
        )
        order = order_service.create_order({
            "restaurant_id": "rest_firestore",
            "table_id": "tbl_firestore_04",
            "qr_token": "qr_firestore_valid",
            "items": [{
                "menu_item_id": "item_chutney",
                "name": "Lal Chatni",
                "price_paise": 100,
                "quantity": 1,
            }],
        })
        self.assertEqual(order["table_id"], "tbl_firestore_04")
        self.assertEqual(order["payment_status"], "counter_unpaid")
        self.assertEqual(order["total_paise"], 105)

    @patch("app.services.table_service.get_firestore_client")
    def test_unknown_firestore_qr_is_rejected(self, firestore_client):
        from app.repositories.restaurant_repo import RestaurantRepository
        from app.repositories.table_repo import TableRepository
        from app.services.table_service import TableService

        tables = Mock()
        tables.where.return_value.limit.return_value.stream.return_value = []
        db = Mock()
        db.collection.return_value = tables
        firestore_client.return_value = db
        service = TableService(TableRepository(), RestaurantRepository())

        with patch("app.services.table_service.settings.FIREBASE_FIRESTORE_DATABASE_ID", "test-db"):
            with self.assertRaises(ResourceNotFoundException):
                service.resolve_qr_token("qr_firestore_unknown")
        firestore_client.assert_called_once_with("test-db")

    @patch("app.services.menu_service.get_firestore_client")
    def test_firestore_menu_is_served_when_backend_repository_is_empty(self, firestore_client):
        from app.repositories.menu_repo import MenuRepository
        from app.repositories.restaurant_repo import RestaurantRepository
        from app.services.menu_service import MenuService

        category_snapshot = Mock()
        category_snapshot.id = "cat_firestore"
        category_snapshot.to_dict.return_value = {
            "restaurantId": "rest_firestore",
            "name": "Breakfast",
            "description": "Morning dishes",
            "sortOrder": 1,
            "isActive": True,
            "createdAt": "2026-12-13T09:01:43.808785+00:00",
        }
        item_snapshot = Mock()
        item_snapshot.id = "item_firestore"
        item_snapshot.to_dict.return_value = {
            "restaurantId": "rest_firestore",
            "categoryId": "cat_firestore",
            "name": "Rava Dosa",
            "pricePaise": 7000,
            "isVeg": True,
            "isAvailable": True,
        }
        categories = Mock()
        categories.where.return_value.stream.return_value = [category_snapshot]
        items = Mock()
        items.where.return_value.stream.return_value = [item_snapshot]
        db = Mock()
        db.collection.side_effect = lambda name: (
            categories if name == "categories" else items
        )
        firestore_client.return_value = db

        service = MenuService(MenuRepository(), RestaurantRepository())
        category_rows = service.list_categories("rest_firestore")
        item_rows = service.list_items("rest_firestore", available_only=True)

        self.assertEqual(category_rows[0]["id"], "cat_firestore")
        self.assertEqual(item_rows[0]["id"], "item_firestore")
        self.assertEqual(item_rows[0]["price_paise"], 7000)
        self.assertEqual(item_rows[0]["category_id"], "cat_firestore")
        self.assertEqual(firestore_client.call_count, 2)

    @patch("app.services.restaurant_service.get_firestore_client")
    def test_public_restaurant_is_loaded_from_firestore(self, firestore_client):
        from app.repositories.restaurant_repo import RestaurantRepository
        from app.services.restaurant_service import RestaurantService

        restaurant_snapshot = Mock()
        restaurant_snapshot.id = "rest_firestore"
        restaurant_snapshot.exists = True
        restaurant_snapshot.to_dict.return_value = {
            "name": "Firestore Restaurant",
            "isActive": True,
            "currency": "INR",
            "gstPercentage": 5,
            "paymentPolicy": "hybrid",
        }
        restaurants = Mock()
        restaurants.document.return_value.get.return_value = restaurant_snapshot
        db = Mock()
        db.collection.return_value = restaurants
        firestore_client.return_value = db

        service = RestaurantService(RestaurantRepository())
        restaurant = service.get_public_restaurant("rest_firestore")

        self.assertEqual(restaurant["id"], "rest_firestore")
        self.assertEqual(restaurant["name"], "Firestore Restaurant")
        self.assertTrue(restaurant["is_active"])
        firestore_client.assert_called_once_with()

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
        public_restaurant_code, public_restaurant = dispatch_v1_route(
            "GET",
            "/api/v1/restaurants/public/rest_demo_annapurna",
            {},
        )
        self.assertEqual(public_restaurant_code, 200)
        self.assertEqual(public_restaurant["data"]["id"], "rest_demo_annapurna")

        invalid_restaurant_code, _ = dispatch_v1_route(
            "GET",
            "/api/v1/restaurants/public/demo_annapurna_restaurant",
            {},
        )
        self.assertEqual(invalid_restaurant_code, 404)

        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/tables/qr/qr_anna_tbl_02_secure77k",
            {},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertEqual(res["data"]["restaurant_id"], "rest_demo_annapurna")
        self.assertEqual(res["data"]["branch_id"], "branch_annapurna_main")
        self.assertEqual(res["data"]["table_id"], "tbl_anna_02")
        self.assertEqual(res["data"]["table_number"], "2")
        self.assertEqual(
            table_service.table_repo.get_by_id(res["data"]["table_id"])["branch_id"],
            "branch_annapurna_main",
        )

        invalid_qr_code, _ = dispatch_v1_route(
            "GET",
            "/api/v1/tables/qr/vsw_t_anna_02_3m8x1",
            {},
        )
        self.assertEqual(invalid_qr_code, 404)

        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/restaurants/public/rest_demo_annapurna",
            {},
        )
        self.assertEqual(code, 200)
        self.assertEqual(res["data"]["name"], "Annapurna Pure Veg")
        self.assertNotIn("owner_email", res["data"])
        self.assertNotIn("owner_id", res["data"])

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
        self.assertTrue(all(item["restaurant_id"] == "rest_demo_annapurna" for item in res["data"]))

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
