"""
Inventory 360 Dashboard & 12 Analytical Reports Service.
Implements Petpooja-grade F&B reports and real-time dashboard valuation metrics.
All monetary amounts are strictly calculated in integer paise.
"""

from typing import Dict, List, Any, Optional
from datetime import datetime, timezone
from app.repositories.inventory_repo import inventory_repository
from app.services.purchase_service import purchase_service
from app.services.recipe_service import recipe_service
from app.services.stock_operation_service import stock_operation_service
from app.core.exceptions import ValidationException

class InventoryReportService:
    """Computes real-time Inventory Dashboard KPIs and generates 12 F&B analytical reports."""

    def __init__(
        self,
        inv_repo=inventory_repository,
        purch_service=purchase_service,
        rec_service=recipe_service,
        op_service=stock_operation_service,
    ):
        self.inv_repo = inv_repo
        self.purch_service = purch_service
        self.rec_service = rec_service
        self.op_service = op_service

    # Module 1: Comprehensive Dashboard Summary
    def get_dashboard_summary(self, restaurant_id: str) -> Dict[str, Any]:
        materials = self.inv_repo.list_items(restaurant_id)
        pos = self.purch_service.list_purchase_orders(restaurant_id)
        grns = self.purch_service.list_goods_receipts(restaurant_id)
        wastages = self.op_service.list_wastage(restaurant_id)
        movements = self.inv_repo.list_adjustments(limit=10)

        total_valuation_paise = sum(m.get("valuation_paise", 0) for m in materials)
        total_materials = len(materials)
        low_stock_items = [m for m in materials if m.get("is_low_stock") and not m.get("is_out_of_stock")]
        out_of_stock_items = [m for m in materials if m.get("is_out_of_stock")]

        pending_pos = [po for po in pos if po.get("status") in ("DRAFT", "PENDING_APPROVAL", "APPROVED", "ORDERED")]
        pending_po_value_paise = sum(po.get("total_amount_paise", 0) for po in pending_pos)

        today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")

        # Today's purchase value from GRNs
        today_grns = [g for g in grns if str(g.get("received_date", "")).startswith(today_str)]
        today_purchase_paise = sum(g.get("total_amount_paise", 0) for g in today_grns)

        # Today's wastage value
        today_wastage = [w for w in wastages if str(w.get("created_at", "")).startswith(today_str)]
        today_wastage_paise = sum(w.get("estimated_cost_paise", 0) for w in today_wastage)

        # Consumption movements today
        today_movements = [m for m in movements if str(m.get("created_at", "")).startswith(today_str)]
        today_consumption_count = sum(1 for m in today_movements if m.get("adjustment_type") == "STOCK_OUT")

        return {
            "restaurant_id": restaurant_id,
            "total_inventory_valuation_paise": total_valuation_paise,
            "total_inventory_valuation_inr": total_valuation_paise / 100.0,
            "total_raw_materials": total_materials,
            "available_stock_count": total_materials - len(out_of_stock_items),
            "low_stock_count": len(low_stock_items),
            "out_of_stock_count": len(out_of_stock_items),
            "pending_purchase_orders_count": len(pending_pos),
            "pending_purchase_orders_value_paise": pending_po_value_paise,
            "pending_purchase_orders_value_inr": pending_po_value_paise / 100.0,
            "today_purchase_value_paise": today_purchase_paise,
            "today_purchase_value_inr": today_purchase_paise / 100.0,
            "today_wastage_value_paise": today_wastage_paise,
            "today_wastage_value_inr": today_wastage_paise / 100.0,
            "today_consumption_events": today_consumption_count,
            "recent_stock_movements": movements,
            "critical_alerts": [
                {
                    "material_id": it["id"],
                    "name": it["name"],
                    "sku": it["sku"],
                    "current_stock": it["current_stock"],
                    "min_stock": it["min_stock"],
                    "unit": it["base_unit"],
                    "status": "OUT_OF_STOCK" if it["is_out_of_stock"] else "LOW_STOCK",
                }
                for it in (out_of_stock_items + low_stock_items)
            ],
        }

    # Module 13: 12 Analytical F&B Reports
    def generate_report(self, restaurant_id: str, report_type: str, filters: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        filters = filters or {}
        rt = report_type.upper()
        materials = self.inv_repo.list_items(restaurant_id)

        # 1. Current Stock Report
        if rt == "CURRENT_STOCK":
            rows = [
                {
                    "sku": m["sku"],
                    "name": m["name"],
                    "category": m.get("category_name", "General"),
                    "current_stock": m["current_stock"],
                    "unit": m["base_unit"],
                    "avg_cost_paise": m["avg_purchase_cost_paise"],
                    "valuation_paise": m["valuation_paise"],
                    "valuation_inr": m["valuation_inr"],
                    "location": m["storage_location"],
                }
                for m in materials
            ]
            return {"report_type": rt, "total_records": len(rows), "rows": rows}

        # 2. Low Stock Report
        if rt == "LOW_STOCK":
            low_items = [m for m in materials if m["is_low_stock"]]
            rows = [
                {
                    "sku": m["sku"],
                    "name": m["name"],
                    "current_stock": m["current_stock"],
                    "min_stock": m["min_stock"],
                    "reorder_level": m["reorder_level"],
                    "unit": m["base_unit"],
                    "suggested_order_qty": max(0.0, m["max_stock"] - m["current_stock"]),
                    "supplier_name": m.get("supplier_name", "Unassigned"),
                }
                for m in low_items
            ]
            return {"report_type": rt, "total_records": len(rows), "rows": rows}

        # 3. Out of Stock Report
        if rt == "OUT_OF_STOCK":
            out_items = [m for m in materials if m["is_out_of_stock"]]
            rows = [
                {
                    "sku": m["sku"],
                    "name": m["name"],
                    "reorder_level": m["reorder_level"],
                    "max_stock": m["max_stock"],
                    "unit": m["base_unit"],
                    "supplier_name": m.get("supplier_name", "Unassigned"),
                }
                for m in out_items
            ]
            return {"report_type": rt, "total_records": len(rows), "rows": rows}

        # 4. Purchase Report
        if rt == "PURCHASE_SUMMARY":
            pos = self.purch_service.list_purchase_orders(restaurant_id)
            total_po_val = sum(p["total_amount_paise"] for p in pos)
            return {
                "report_type": rt,
                "total_purchase_orders": len(pos),
                "total_amount_paise": total_po_val,
                "total_amount_inr": total_po_val / 100.0,
                "rows": pos,
            }

        # 5. Supplier Purchase Report
        if rt == "SUPPLIER_PURCHASE":
            grns = self.purch_service.list_goods_receipts(restaurant_id)
            by_supplier: Dict[str, Dict[str, Any]] = {}
            for g in grns:
                s_id = g["supplier_id"]
                s_name = g["supplier_name"]
                if s_id not in by_supplier:
                    by_supplier[s_id] = {
                        "supplier_id": s_id,
                        "supplier_name": s_name,
                        "receipts_count": 0,
                        "total_purchases_paise": 0,
                    }
                by_supplier[s_id]["receipts_count"] += 1
                by_supplier[s_id]["total_purchases_paise"] += g["total_amount_paise"]

            rows = list(by_supplier.values())
            for r in rows:
                r["total_purchases_inr"] = r["total_purchases_paise"] / 100.0
            return {"report_type": rt, "total_suppliers": len(rows), "rows": rows}

        # 6. Stock Movement Report
        if rt == "STOCK_MOVEMENT":
            movements = self.inv_repo.list_adjustments(limit=100)
            return {"report_type": rt, "total_movements": len(movements), "rows": movements}

        # 7. Consumption Report
        if rt == "CONSUMPTION":
            movements = [m for m in self.inv_repo.list_adjustments(limit=200) if m.get("adjustment_type") == "STOCK_OUT"]
            total_qty_by_mat: Dict[str, float] = {}
            for m in movements:
                m_name = m["item_name"]
                total_qty_by_mat[m_name] = total_qty_by_mat.get(m_name, 0.0) + m["quantity"]
            rows = [{"material_name": k, "total_consumed": round(v, 4)} for k, v in total_qty_by_mat.items()]
            return {"report_type": rt, "total_records": len(rows), "rows": rows}

        # 8. Recipe Cost Report
        if rt == "RECIPE_COST":
            recipes = self.rec_service.list_recipes(restaurant_id)
            rows = [
                {
                    "dish_name": r["name"],
                    "version": r["version"],
                    "yield_portions": r["yield_portions"],
                    "prep_loss_percent": r["prep_loss_percent"],
                    "theoretical_cost_paise": r["theoretical_cost_paise"],
                    "theoretical_cost_inr": r["theoretical_cost_paise"] / 100.0,
                    "ingredients_count": len(r.get("ingredients", [])),
                }
                for r in recipes
            ]
            return {"report_type": rt, "total_recipes": len(rows), "rows": rows}

        # 9. Wastage Report
        if rt == "WASTAGE":
            wastages = self.op_service.list_wastage(restaurant_id)
            total_w_paise = sum(w["estimated_cost_paise"] for w in wastages)
            return {
                "report_type": rt,
                "total_records": len(wastages),
                "total_wastage_paise": total_w_paise,
                "total_wastage_inr": total_w_paise / 100.0,
                "rows": wastages,
            }

        # 10. Stock Variance Report
        if rt == "STOCK_VARIANCE":
            counts = self.op_service.list_stock_counts(restaurant_id)
            return {"report_type": rt, "total_audit_sessions": len(counts), "rows": counts}

        # 11. Closing Stock Report
        if rt == "CLOSING_STOCK":
            total_val = sum(m["valuation_paise"] for m in materials)
            rows = [
                {
                    "sku": m["sku"],
                    "name": m["name"],
                    "closing_stock": m["current_stock"],
                    "unit": m["base_unit"],
                    "closing_valuation_paise": m["valuation_paise"],
                    "closing_valuation_inr": m["valuation_inr"],
                }
                for m in materials
            ]
            return {
                "report_type": rt,
                "total_closing_valuation_paise": total_val,
                "total_closing_valuation_inr": total_val / 100.0,
                "rows": rows,
            }

        # 12. Inventory Valuation Report
        if rt == "INVENTORY_VALUATION":
            by_category: Dict[str, Dict[str, Any]] = {}
            for m in materials:
                c_name = m.get("category_name", "General")
                if c_name not in by_category:
                    by_category[c_name] = {
                        "category_name": c_name,
                        "item_count": 0,
                        "total_valuation_paise": 0,
                    }
                by_category[c_name]["item_count"] += 1
                by_category[c_name]["total_valuation_paise"] += m["valuation_paise"]

            rows = list(by_category.values())
            for r in rows:
                r["total_valuation_inr"] = r["total_valuation_paise"] / 100.0

            total_val = sum(m["valuation_paise"] for m in materials)
            return {
                "report_type": rt,
                "total_valuation_paise": total_val,
                "total_valuation_inr": total_val / 100.0,
                "category_breakdown": rows,
            }

        raise ValidationException(f"Unknown report_type '{report_type}'.")

inventory_report_service = InventoryReportService()
