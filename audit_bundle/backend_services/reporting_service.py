"""
Business logic service for Restaurant Reporting and Sales Analytics.
Computes order totals, average spend, and top-selling dishes in integer paise.
"""

from typing import List, Dict, Any, Optional
from collections import defaultdict
from app.repositories.order_repo import order_repository

class ReportingService:
    """Computes restaurant performance KPIs and dish velocity."""

    def __init__(self, order_repo=order_repository):
        self.order_repo = order_repo

    def get_sales_analytics(self, restaurant_id: str, period: str = "last_30_days") -> Dict[str, Any]:
        orders = self.order_repo.list_orders(restaurant_id)
        
        gross_rev = 0
        net_rev = 0
        gst_tot = 0
        paid_orders_count = 0
        
        # menu_item_id -> {"item_name", "quantity", "revenue_paise", "is_veg"}
        dish_sales: Dict[str, Dict[str, Any]] = {}

        for o in orders:
            if o.get("status") == "cancelled":
                continue

            pay_st = o.get("payment_status")
            tot = o.get("total_paise", 0)
            sub = o.get("subtotal_paise", 0)
            gst = o.get("gst_paise", 0)

            gross_rev += tot
            net_rev += sub
            gst_tot += gst

            if pay_st in ("phonepe_upi_paid", "counter_collected"):
                paid_orders_count += 1

            for it in o.get("items", []):
                mid = it["menu_item_id"]
                if mid not in dish_sales:
                    dish_sales[mid] = {
                        "menu_item_id": mid,
                        "item_name": it["name"],
                        "quantity_sold": 0,
                        "revenue_paise": 0,
                        "is_veg": it.get("is_veg", True),
                    }
                dish_sales[mid]["quantity_sold"] += it["quantity"]
                dish_sales[mid]["revenue_paise"] += it.get("subtotal_paise", it["price_paise"] * it["quantity"])

        aov = (gross_rev // len(orders)) if orders else 0
        top_items = sorted(dish_sales.values(), key=lambda x: x["quantity_sold"], reverse=True)[:10]

        return {
            "restaurant_id": restaurant_id,
            "period": period,
            "total_orders": len(orders),
            "gross_revenue_paise": gross_rev,
            "net_revenue_paise": net_rev,
            "gst_collected_paise": gst_tot,
            "average_order_value_paise": aov,
            "top_selling_items": top_items,
        }

reporting_service = ReportingService()
