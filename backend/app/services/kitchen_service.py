"""
Business logic service for Kitchen Display System (KDS).
Aggregates live incoming orders into chef's bulk preparation queue.
"""

from typing import List, Dict, Any, Optional
from collections import defaultdict
from app.repositories.order_repo import order_repository

class KitchenService:
    """Manages kitchen orders and bulk preparation lists for chefs."""

    def __init__(self, order_repo=order_repository):
        self.order_repo = order_repo

    def get_kitchen_tickets(self, restaurant_id: str) -> List[Dict[str, Any]]:
        """Returns all live tickets currently requiring preparation."""
        all_orders = self.order_repo.list_orders(restaurant_id)
        # Active in kitchen: pending, accepted, preparing
        return [o for o in all_orders if o.get("status") in ("pending", "accepted", "preparing")]

    def get_bulk_prep_queue(self, restaurant_id: str) -> Dict[str, Any]:
        """
        Aggregates identical dishes across all active kitchen orders.
        Allows line cooks / tandoor chefs to see total quantities to cook in bulk
        (e.g., '12x Butter Garlic Naan', '6x Paneer Butter Masala').
        """
        active_orders = self.get_kitchen_tickets(restaurant_id)
        
        # item_id -> {"menu_item_id", "item_name", "is_veg", "total_quantity", "orders", "tables"}
        prep_map: Dict[str, Dict[str, Any]] = {}

        for order in active_orders:
            table_str = f"T-{order.get('table_number', '?')}"
            ord_num = order.get("order_number", "")
            for item in order.get("items", []):
                item_id = item["menu_item_id"]
                if item_id not in prep_map:
                    prep_map[item_id] = {
                        "menu_item_id": item_id,
                        "item_name": item["name"],
                        "is_veg": item.get("is_veg", True),
                        "total_quantity": 0,
                        "active_order_numbers": [],
                        "table_numbers": [],
                    }
                prep_map[item_id]["total_quantity"] += item["quantity"]
                if ord_num not in prep_map[item_id]["active_order_numbers"]:
                    prep_map[item_id]["active_order_numbers"].append(ord_num)
                if table_str not in prep_map[item_id]["table_numbers"]:
                    prep_map[item_id]["table_numbers"].append(table_str)

        sorted_items = sorted(prep_map.values(), key=lambda x: x["total_quantity"], reverse=True)

        return {
            "active_ticket_count": len(active_orders),
            "bulk_items": sorted_items,
        }

kitchen_service = KitchenService()
