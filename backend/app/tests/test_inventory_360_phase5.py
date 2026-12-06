import unittest
import os
import sys

# Ensure backend root is on sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.services.inventory_service import inventory_service
from app.services.unit_conversion_service import unit_conversion_service
from app.services.supplier_service import supplier_service
from app.services.purchase_service import purchase_service
from app.services.recipe_service import recipe_service
from app.services.stock_operation_service import stock_operation_service
from app.services.inventory_report_service import inventory_report_service
from app.api.v1.endpoints.inventory import handle_inventory_dispatch
from app.core.exceptions import ValidationException

class TestInventory360Phase5(unittest.TestCase):
    """
    Test suite for VSW Inventory 360 Phase 5:
    - Purchase Management & GRN with 3-Way Matching and Stock Credit Protection
    - Recipe Bill of Materials (BOM) Builder & Food Costing
    - Automatic Stock Consumption on Order with Idempotency
    - Order Cancellation Stock Reversal
    - Wastage Voucher Recording with Reason Attribution
    - Physical Stock Audits with Variance Calculation (Physical - Theoretical)
    - Inter-Branch Stock Transfers (Request, Dispatch, Receive)
    - Real-time Dashboard KPIs & All 12 Analytical Reports
    - API Dispatcher Routing Integration
    """

    def setUp(self):
        self.restaurant_id = "rest_demo_annapurna"
        self.branch_id = "br_anna_01"

        # 1. Ensure supplier exists
        self.supplier = supplier_service.create_supplier(self.restaurant_id, {
            "name": "Phase 5 Premium Dairy Wholesalers",
            "contact_person": "Sunil Verma",
            "phone": "+91 98765 43210",
            "email": "sunil@p5dairy.com",
            "gstin": "27AABCS1429B1Z5",
            "payment_terms": "NET_15",
            "credit_period_days": 15,
        })

        # 2. Create raw material
        cats = inventory_service.list_categories(self.restaurant_id)
        cat_id = cats[0]["id"] if cats else "cat_dairy"

        self.paneer = inventory_service.create_inventory_item(self.restaurant_id, {
            "name": f"P5 Malai Paneer Block {self.supplier['id'][-4:]}",
            "sku": f"P5-PAN-{self.supplier['id'][-6:]}",
            "category_id": cat_id,
            "base_unit": "kg",
            "purchase_unit": "kg",
            "consumption_unit": "kg",
            "opening_stock": 10.0,
            "current_stock": 10.0,
            "min_stock_level": 2.0,
            "reorder_level": 5.0,
            "avg_purchase_cost_paise": 34000, # ₹340.00 / kg
        })

    def test_purchase_order_and_grn_stock_credit_timing(self):
        """
        Stock rule: Creating a PO does NOT increase stock.
        Stock is ONLY credited when Goods Receipt Note (GRN) is confirmed.
        """
        m_id = self.paneer["id"]
        start_stock = inventory_service.get_inventory_item(m_id)["current_stock"]

        # Step 1: Create Purchase Order for 20 kg
        po_data = {
            "supplier_id": self.supplier["id"],
            "branch_id": self.branch_id,
            "items": [
                {
                    "material_id": m_id,
                    "ordered_quantity": 20.0,
                    "unit": "kg",
                    "unit_price_paise": 34000,
                }
            ],
            "notes": "Urgent restocking for weekend festival banquet",
        }
        po = purchase_service.create_purchase_order(self.restaurant_id, po_data)
        self.assertEqual(po["status"], "DRAFT")
        self.assertEqual(po["total_amount_paise"], 714000) # 20 * 340 + 5% tax

        # Verify stock has NOT changed
        current_after_po = inventory_service.get_inventory_item(m_id)["current_stock"]
        self.assertEqual(current_after_po, start_stock)

        # Advance PO status
        po_approved = purchase_service.update_po_status(po["id"], "APPROVED", approved_by="Executive Chef")
        self.assertEqual(po_approved["status"], "APPROVED")

        # Step 2: Receive Goods via GRN (18 kg accepted, 2 kg damaged)
        grn_data = {
            "po_id": po["id"],
            "supplier_id": self.supplier["id"],
            "branch_id": self.branch_id,
            "invoice_number": "INV-P5-8833",
            "items": [
                {
                    "material_id": m_id,
                    "ordered_quantity": 20.0,
                    "received_quantity": 20.0,
                    "damaged_quantity": 2.0, # 2 kg damaged/returned
                    "unit": "kg",
                    "unit_price_paise": 34000,
                    "batch_number": "BATCH-P5-99",
                }
            ],
            "notes": "Inspected at loading bay, 2kg rejected due to torn vacuum pack",
        }
        grn = purchase_service.create_goods_receipt(self.restaurant_id, grn_data)
        self.assertEqual(grn["status"], "CONFIRMED")
        self.assertEqual(len(grn["items"]), 1)
        self.assertEqual(grn["items"][0]["accepted_quantity"], 18.0)

        # Step 3: Stock MUST now be increased by accepted quantity (18.0 kg)
        post_grn_stock = inventory_service.get_inventory_item(m_id)["current_stock"]
        self.assertAlmostEqual(post_grn_stock, start_stock + 18.0, places=2)

        # Verify PO updated status reflects partial/full receipt
        updated_po = purchase_service.get_purchase_order(po["id"])
        self.assertEqual(updated_po["status"], "PARTIALLY_RECEIVED")

    def test_recipe_bom_and_automatic_consumption_idempotency(self):
        """
        Tests dish BOM calculation, food costing, automatic stock deduction on order,
        and idempotency protection against duplicate deductions.
        """
        m_id = self.paneer["id"]
        dish_id = f"dish_p5_{self.supplier['id'][-4:]}"
        start_stock = inventory_service.get_inventory_item(m_id)["current_stock"]

        # 1. Define Recipe BOM: 0.200 kg paneer per portion with 5% prep loss
        recipe_data = {
            "name": "P5 Special Shahi Paneer",
            "version": 1,
            "yield_portions": 1.0,
            "prep_loss_percent": 5.0,
            "ingredients": [
                {
                    "material_id": m_id,
                    "quantity": 0.200,
                    "unit": "kg",
                }
            ],
        }
        recipe = recipe_service.create_or_update_recipe(self.restaurant_id, dish_id, recipe_data)
        self.assertEqual(recipe["menu_item_id"], dish_id)
        self.assertGreater(recipe["theoretical_cost_paise"], 0)

        # 2. Simulate Order Fulfilment: 3 portions ordered
        order_id = f"ord_p5_{self.supplier['id'][-6:]}"
        consume_res = recipe_service.consume_stock_for_order(
            order_id=order_id,
            restaurant_id=self.restaurant_id,
            order_items=[{"menu_item_id": dish_id, "name": "P5 Special Shahi Paneer", "quantity": 3}],
            order_number="ORD-1099",
        )
        self.assertTrue(consume_res["success"])
        self.assertFalse(consume_res["already_consumed"])
        self.assertEqual(len(consume_res["deductions"]), 1)

        # Deducted 3 * 0.200 kg = 0.600 kg
        expected_deduction = 0.600
        stock_after_order = inventory_service.get_inventory_item(m_id)["current_stock"]
        self.assertAlmostEqual(stock_after_order, start_stock - expected_deduction, places=2)

        # 3. IDEMPOTENCY: Re-running consumption for the same order_id MUST NOT deduct twice!
        retry_res = recipe_service.consume_stock_for_order(
            order_id=order_id,
            restaurant_id=self.restaurant_id,
            order_items=[{"menu_item_id": dish_id, "name": "P5 Special Shahi Paneer", "quantity": 3}],
            order_number="ORD-1099",
        )
        self.assertTrue(retry_res["success"])
        self.assertTrue(retry_res["already_consumed"])

        stock_after_retry = inventory_service.get_inventory_item(m_id)["current_stock"]
        self.assertEqual(stock_after_retry, stock_after_order)

        # 4. Order Cancellation Reversal: Restore stock if order is cancelled
        reversal_res = recipe_service.reverse_stock_consumption(
            order_id=order_id,
            reason="Customer changed order to biryani",
        )
        self.assertTrue(reversal_res["success"])
        self.assertEqual(len(reversal_res["reversals"]), 1)

        stock_after_reversal = inventory_service.get_inventory_item(m_id)["current_stock"]
        self.assertAlmostEqual(stock_after_reversal, start_stock, places=2)

    def test_wastage_voucher_management(self):
        """Test recording wasted ingredients with reason codes and cost attribution."""
        m_id = self.paneer["id"]
        start_stock = inventory_service.get_inventory_item(m_id)["current_stock"]

        waste_record = stock_operation_service.record_wastage(self.restaurant_id, {
            "branch_id": self.branch_id,
            "material_id": m_id,
            "quantity": 1.5, # 1.5 kg spoiled
            "unit": "kg",
            "reason": "SPOILED",
            "reported_by": "Sous Chef Ramesh",
            "notes": "Chiller walk-in tripped breaker during storm",
        })
        self.assertEqual(waste_record["reason"], "SPOILED")
        self.assertEqual(waste_record["quantity"], 1.5)
        self.assertGreater(waste_record["estimated_cost_paise"], 0)

        # Verify stock decreased by 1.5 kg
        post_waste_stock = inventory_service.get_inventory_item(m_id)["current_stock"]
        self.assertAlmostEqual(post_waste_stock, start_stock - 1.5, places=2)

        # List wastages
        w_list = stock_operation_service.list_wastage(self.restaurant_id)
        self.assertGreaterEqual(len(w_list), 1)

    def test_physical_stock_counting_audit_session(self):
        """Test physical stock audit: session start, counted entry, variance calculation, and approval posting."""
        m_id = self.paneer["id"]
        theo_stock = inventory_service.get_inventory_item(m_id)["current_stock"]

        # 1. Start audit session
        session = stock_operation_service.start_stock_count_session(
            restaurant_id=self.restaurant_id,
            branch_id=self.branch_id,
            counted_by="Auditor Vikram",
        )
        self.assertEqual(session["status"], "IN_PROGRESS")
        self.assertGreaterEqual(len(session["items"]), 1)

        # 2. Record physical count: physical is 1.0 kg less than theoretical
        physical_counted = max(0.0, theo_stock - 1.0)
        submitted_session = stock_operation_service.record_physical_counts(
            session_id=session["id"],
            counts=[{"material_id": m_id, "physical_stock": physical_counted}],
        )
        self.assertEqual(submitted_session["status"], "SUBMITTED")

        # Verify variance = Physical - Theoretical = (theo - 1.0) - theo = -1.0
        target_item = next(it for it in submitted_session["items"] if it["material_id"] == m_id)
        self.assertAlmostEqual(target_item["variance_quantity"], -1.0, places=2)

        # 3. Manager Approval: posts adjustment to align current stock to counted stock
        approved_session = stock_operation_service.approve_stock_count_session(
            session_id=session["id"],
            approved_by="General Manager Patel",
        )
        self.assertEqual(approved_session["status"], "APPROVED")

        post_audit_stock = inventory_service.get_inventory_item(m_id)["current_stock"]
        self.assertAlmostEqual(post_audit_stock, physical_counted, places=2)

    def test_inter_branch_stock_transfers(self):
        """Test branch-to-branch stock transfers: request, dispatch deduction, and destination receipt."""
        m_id = self.paneer["id"]
        start_stock = inventory_service.get_inventory_item(m_id)["current_stock"]

        # 1. Create transfer request for 2.0 kg
        transfer = stock_operation_service.create_transfer_request(self.restaurant_id, {
            "from_branch_id": self.branch_id,
            "to_branch_id": "br_anna_express_02",
            "requested_by": "Branch Manager Express",
            "notes": "Emergency stock dispatch for dinner service",
            "items": [
                {
                    "material_id": m_id,
                    "requested_quantity": 2.0,
                    "unit": "kg",
                }
            ],
        })
        self.assertEqual(transfer["status"], "REQUESTED")

        # 2. Dispatch transfer: stock at source branch is deducted
        dispatched = stock_operation_service.dispatch_transfer(
            transfer_id=transfer["id"],
            dispatched_by="Storekeeper Karan",
        )
        self.assertEqual(dispatched["status"], "DISPATCHED")

        post_dispatch_stock = inventory_service.get_inventory_item(m_id)["current_stock"]
        self.assertAlmostEqual(post_dispatch_stock, start_stock - 2.0, places=2)

        # 3. Receive transfer at destination branch
        received = stock_operation_service.receive_transfer(
            transfer_id=transfer["id"],
            received_data=[{"material_id": m_id, "received_quantity": 2.0, "damaged_quantity": 0.0}],
            received_by="Express Receiver Amit",
        )
        self.assertEqual(received["status"], "RECEIVED")

    def test_dashboard_kpis_and_12_fnb_reports(self):
        """Test real-time dashboard KPIs and generation of all 12 F&B analytical reports."""
        dashboard = inventory_report_service.get_dashboard_summary(self.restaurant_id)
        self.assertIn("total_inventory_valuation_paise", dashboard)
        self.assertIn("total_inventory_valuation_inr", dashboard)
        self.assertIn("total_raw_materials", dashboard)
        self.assertIn("low_stock_count", dashboard)
        self.assertIn("out_of_stock_count", dashboard)
        self.assertIn("critical_alerts", dashboard)

        report_types = [
            "CURRENT_STOCK",
            "LOW_STOCK",
            "OUT_OF_STOCK",
            "PURCHASE_SUMMARY",
            "SUPPLIER_PURCHASE",
            "STOCK_MOVEMENT",
            "CONSUMPTION",
            "RECIPE_COST",
            "WASTAGE",
            "STOCK_VARIANCE",
            "CLOSING_STOCK",
            "INVENTORY_VALUATION",
        ]

        for rt in report_types:
            report = inventory_report_service.generate_report(self.restaurant_id, rt)
            self.assertEqual(report["report_type"], rt)

    def test_api_dispatcher_phase5_endpoints(self):
        """Test routing through the standard-library handle_inventory_dispatch."""
        headers = {"Authorization": "mock-owner-token"}

        # 1. GET /api/v1/inventory/dashboard
        status, res = handle_inventory_dispatch(
            method="GET",
            path="/api/v1/inventory/dashboard",
            body={},
            headers=headers,
            query_params={"restaurant_id": self.restaurant_id},
        )
        self.assertEqual(status, 200)
        self.assertTrue(res["success"])
        self.assertIn("total_inventory_valuation_paise", res["data"])

        # 2. GET /api/v1/inventory/reports/CURRENT_STOCK
        status, res = handle_inventory_dispatch(
            method="GET",
            path="/api/v1/inventory/reports/CURRENT_STOCK",
            body={},
            headers=headers,
            query_params={"restaurant_id": self.restaurant_id},
        )
        self.assertEqual(status, 200)
        self.assertTrue(res["success"])
        self.assertEqual(res["data"]["report_type"], "CURRENT_STOCK")

        # 3. GET /api/v1/inventory/purchases
        status, res = handle_inventory_dispatch(
            method="GET",
            path="/api/v1/inventory/purchases",
            body={},
            headers=headers,
            query_params={"restaurant_id": self.restaurant_id},
        )
        self.assertEqual(status, 200)
        self.assertTrue(res["success"])
        self.assertIsInstance(res["data"], list)

        # 4. GET /api/v1/inventory/recipes
        status, res = handle_inventory_dispatch(
            method="GET",
            path="/api/v1/inventory/recipes",
            body={},
            headers=headers,
            query_params={"restaurant_id": self.restaurant_id},
        )
        self.assertEqual(status, 200)
        self.assertTrue(res["success"])
        self.assertIsInstance(res["data"], list)

        # 5. GET /api/v1/inventory/transfers
        status, res = handle_inventory_dispatch(
            method="GET",
            path="/api/v1/inventory/transfers",
            body={},
            headers=headers,
            query_params={"restaurant_id": self.restaurant_id},
        )
        self.assertEqual(status, 200)
        self.assertTrue(res["success"])
        self.assertIsInstance(res["data"], list)

if __name__ == "__main__":
    unittest.main()
