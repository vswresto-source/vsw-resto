"""
Business logic service for POS Billing, Waiter Assignment, and Daily Financial Reconciliation.
Calculates audit totals in strict integer paise arithmetic.
"""

from datetime import datetime, timezone
from typing import Dict, Any, Optional
from app.repositories.order_repo import order_repository
from app.core.exceptions import ResourceNotFoundException

class POSService:
    """Manages POS operations, waiter dispatch, and daily settlement reports."""

    def __init__(self, order_repo=order_repository):
        self.order_repo = order_repo

    def assign_waiter_to_order(self, order_id: str, waiter_id: str, waiter_name: str) -> Dict[str, Any]:
        order = self.order_repo.get_by_id(order_id)
        if not order:
            raise ResourceNotFoundException("Order", order_id)

        updated = self.order_repo.update_status(
            order_id=order_id,
            status=order.get("status", "accepted"),
            assigned_waiter_name=waiter_name,
        )
        return updated

    def get_daily_reconciliation(self, restaurant_id: str, target_date: Optional[str] = None) -> Dict[str, Any]:
        """
        Generates daily settlement report with financial reconciliation in integer paise.
        """
        date_str = target_date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
        all_orders = self.order_repo.list_orders(restaurant_id)

        # Filter by date string prefix
        day_orders = [o for o in all_orders if o.get("created_at", "").startswith(date_str)]
        if not day_orders and not target_date:
            day_orders = all_orders # fallback to current orders for demo/testing

        gross_sales = 0
        gst_collected = 0
        net_sales = 0
        cash_collected = 0
        phonepe_collected = 0
        card_collected = 0
        completed_count = 0
        cancelled_count = 0

        for o in day_orders:
            st = o.get("status")
            if st == "cancelled":
                cancelled_count += 1
                continue

            pay_st = o.get("payment_status")
            tot = o.get("total_paise", 0)
            gst = o.get("gst_paise", 0)
            sub = o.get("subtotal_paise", 0)

            gross_sales += tot
            gst_collected += gst
            net_sales += sub

            if pay_st in ("counter_collected", "phonepe_upi_paid"):
                completed_count += 1
                method = o.get("payment_method", "")
                if "phonepe" in method or pay_st == "phonepe_upi_paid":
                    phonepe_collected += tot
                elif "card" in method:
                    card_collected += tot
                else:
                    cash_collected += tot

        return {
            "restaurant_id": restaurant_id,
            "date": date_str,
            "total_orders": len(day_orders),
            "completed_orders": completed_count,
            "cancelled_orders": cancelled_count,
            "gross_sales_paise": gross_sales,
            "gst_collected_paise": gst_collected,
            "net_sales_paise": net_sales,
            "cash_collected_paise": cash_collected,
            "phonepe_upi_collected_paise": phonepe_collected,
            "card_collected_paise": card_collected,
        }

pos_service = POSService()
