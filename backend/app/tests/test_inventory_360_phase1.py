import sys
import os
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.services.unit_conversion_service import unit_conversion_service
from app.services.supplier_service import supplier_service
from app.services.inventory_service import inventory_service
from app.api.v1.router import dispatch_v1_route
from app.core.exceptions import ValidationException, ResourceNotFoundException

class TestInventory360Phase1(unittest.TestCase):
    """Test suite for VSW Inventory 360 Phase 1: Units, Conversions, Categories, Raw Materials, Suppliers, Valuation."""

    def test_unit_catalog_and_dimensions(self):
        units = unit_conversion_service.list_units()
        codes = [u["code"] for u in units]
        self.assertIn("kg", codes)
        self.assertIn("g", codes)
        self.assertIn("ltr", codes)
        self.assertIn("ml", codes)
        self.assertIn("pcs", codes)
        self.assertIn("box", codes)

        kg_unit = unit_conversion_service.get_unit("kg")
        self.assertEqual(kg_unit["dimension"], "MASS")
        ltr_unit = unit_conversion_service.get_unit("ltr")
        self.assertEqual(ltr_unit["dimension"], "VOLUME")
        pcs_unit = unit_conversion_service.get_unit("pcs")
        self.assertEqual(pcs_unit["dimension"], "COUNT")

    def test_dimensional_unit_conversion_calculations(self):
        # 1. kg to g
        g_val = unit_conversion_service.convert_quantity(2.5, "kg", "g")
        self.assertEqual(g_val, 2500.0)

        # 2. g to kg
        kg_val = unit_conversion_service.convert_quantity(750.0, "g", "kg")
        self.assertEqual(kg_val, 0.75)

        # 3. ltr to ml
        ml_val = unit_conversion_service.convert_quantity(1.75, "ltr", "ml")
        self.assertEqual(ml_val, 1750.0)

        # 4. Same unit identity
        same_val = unit_conversion_service.convert_quantity(10.0, "kg", "kg")
        self.assertEqual(same_val, 10.0)

        # 5. Incompatible dimension conversion (MASS to VOLUME) MUST raise ValidationException
        with self.assertRaises(ValidationException):
            unit_conversion_service.convert_quantity(5.0, "kg", "ltr")

        # 6. Incompatible dimension conversion (COUNT to MASS) MUST raise ValidationException
        with self.assertRaises(ValidationException):
            unit_conversion_service.convert_quantity(12.0, "pcs", "kg")

    def test_inventory_categories(self):
        cats = inventory_service.list_categories("rest_demo_annapurna")
        self.assertGreaterEqual(len(cats), 5)
        names = [c["name"] for c in cats]
        self.assertIn("Dairy & Cheese", names)
        self.assertIn("Grains & Pulses", names)

        # Create new category
        new_cat = inventory_service.create_category("rest_demo_annapurna", {
            "name": "Bakery & Dough",
            "description": "Yeast, breadcrumbs, baking powder",
            "sort_order": 10,
        })
        self.assertEqual(new_cat["name"], "Bakery & Dough")
        self.assertIsNotNone(new_cat["id"])

    def test_raw_materials_crud_and_sku_uniqueness(self):
        # Create a raw material
        mat = inventory_service.create_inventory_item("rest_demo_annapurna", {
            "name": "Kashmiri Red Chilli Powder",
            "sku": "RAW-CHL-01",
            "base_unit": "kg",
            "purchase_unit": "pkt",
            "consumption_unit": "g",
            "opening_stock": 5.0,
            "min_stock": 2.0,
            "reorder_level": 4.0,
            "max_stock": 25.0,
            "avg_purchase_cost_paise": 45000, # ₹450/kg
            "storage_location": "Spice Rack",
        })
        self.assertEqual(mat["sku"], "RAW-CHL-01")
        self.assertEqual(mat["current_stock"], 5.0)
        self.assertEqual(mat["valuation_paise"], 225000) # 5 * 45000 = 225000 paise (₹2,250)

        # Duplicate SKU for same restaurant must raise ValidationException
        with self.assertRaises(ValidationException):
            inventory_service.create_inventory_item("rest_demo_annapurna", {
                "name": "Another Chilli",
                "sku": "RAW-CHL-01",
            })

    def test_supplier_registration_and_contract_pricing(self):
        sups = supplier_service.list_suppliers("rest_demo_annapurna")
        self.assertGreaterEqual(len(sups), 3)

        # Create new supplier
        new_sup = supplier_service.create_supplier("rest_demo_annapurna", {
            "name": "Metro Cash & Carry Wholesale",
            "contact_person": "Vikas Agarwal",
            "phone": "+91 98450 99881",
            "email": "horeca@metro.in",
            "gstin": "29ZZZZZ9999Z1Z1",
            "payment_terms": "Net 30",
            "credit_period_days": 30,
        })
        self.assertEqual(new_sup["name"], "Metro Cash & Carry Wholesale")

        # Map contracted item price
        mapped = supplier_service.map_supplier_item(
            supplier_id=new_sup["id"],
            material_id="inv_paneer",
            unit_price_paise=31500, # ₹315/kg
            moq=10.0,
            lead_time_days=2,
            is_preferred=True,
        )
        self.assertEqual(mapped["unit_price_paise"], 31500)
        self.assertTrue(mapped["is_preferred"])

    def test_weighted_average_cost_adjustment(self):
        # Initial: inv_butter (12.0 kg @ 46000 paise)
        # Add 8.0 kg @ 50000 paise
        # New Stock: 20.0 kg
        # Value: (12 * 46000) + (8 * 50000) = 552000 + 400000 = 952000 paise
        # New WAC: 952000 / 20 = 47600 paise (₹476.00/kg)
        updated = inventory_service.adjust_stock(
            item_id="inv_butter",
            adjustment_type="STOCK_IN",
            quantity=8.0,
            reason="Bulk replenishment delivery",
            cost_price_paise=50000,
        )
        self.assertEqual(updated["current_stock"], 20.0)
        self.assertEqual(updated["avg_purchase_cost_paise"], 47600)
        self.assertEqual(updated["valuation_paise"], 952000)

    def test_inventory_valuation_and_threshold_alerts(self):
        summary = inventory_service.get_valuation("rest_demo_annapurna")
        self.assertGreater(summary["total_raw_materials"], 5)
        self.assertGreater(summary["total_valuation_paise"], 0)
        self.assertGreaterEqual(summary["low_stock_count"], 1)

    def test_dispatch_inventory_routes(self):
        # 1. GET /api/v1/inventory/units
        code, body = dispatch_v1_route("GET", "/api/v1/inventory/units", {})
        self.assertEqual(code, 200)
        self.assertTrue(body["success"])
        self.assertGreaterEqual(len(body["data"]), 6)

        # 2. POST /api/v1/inventory/units/convert
        code, body = dispatch_v1_route("POST", "/api/v1/inventory/units/convert", {
            "quantity": 3.5,
            "from_unit": "kg",
            "to_unit": "g",
        })
        self.assertEqual(code, 200)
        self.assertTrue(body["success"])
        self.assertEqual(body["data"]["to_quantity"], 3500.0)

        # 3. GET /api/v1/inventory/valuation
        code, body = dispatch_v1_route("GET", "/api/v1/inventory/valuation", {}, query_params={"restaurant_id": "rest_demo_annapurna"})
        self.assertEqual(code, 200)
        self.assertTrue(body["success"])
        self.assertIn("total_valuation_paise", body["data"])

        # 4. GET /api/v1/inventory/suppliers
        code, body = dispatch_v1_route("GET", "/api/v1/inventory/suppliers", {}, query_params={"restaurant_id": "rest_demo_annapurna"})
        self.assertEqual(code, 200)
        self.assertTrue(body["success"])
        self.assertGreaterEqual(len(body["data"]), 3)

if __name__ == "__main__":
    unittest.main()
