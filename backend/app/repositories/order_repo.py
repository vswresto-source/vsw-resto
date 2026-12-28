"""
Repository for Customer Dine-In Orders and Order Items.
Enforces multi-tenant isolation, unique order sequence generation, and integer paise storage.
"""

import uuid
import secrets
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any

class OrderRepository:
    """Manages order records, sequential numbers, and line items."""

    def __init__(self):
        self._orders: Dict[str, Dict[str, Any]] = {}
        self._order_items: Dict[str, List[Dict[str, Any]]] = {}
        self._order_counter: int = 100
        self._seed_demo_orders()

    def _seed_demo_orders(self):
        demo_rest_id = "rest_demo_annapurna"
        demo_table_id = "tbl_anna_02"
        demo_branch_id = "branch_annapurna_main"
        now = datetime.now(timezone.utc).isoformat()

        order_id = "ord_demo_live_01"
        self._orders[order_id] = {
            "id": order_id,
            "order_number": "VSW-ORD-20261105-101",
            "restaurant_id": demo_rest_id,
            "branch_id": demo_branch_id,
            "table_id": demo_table_id,
            "table_number": "2",
            "qr_token": "qr_anna_tbl_02_secure77k",
            "customer_session_token": secrets.token_urlsafe(32),
            "customer_name": "Arjun Sharma",
            "customer_phone": "+91 98450 12345",
            "customer_notes": "Mild spicy please, less oil",
            "item_count": 3,
            "subtotal_paise": 55000,
            "gst_paise": 2750,
            "total_paise": 57750,
            "coins_redeemed": 0,
            "coin_discount_paise": 0,
            "coins_earned": 57,
            "currency": "INR",
            "status": "preparing",
            "payment_status": "counter_unpaid",
            "payment_method": "phonepe_upi",
            "assigned_waiter_name": "Ramesh Kumar (W-01)",
            "created_at": now,
        }

        self._order_items[order_id] = [
            {
                "id": "item_ord_01",
                "order_id": order_id,
                "menu_item_id": "item_paneer_butter",
                "name": "Paneer Butter Masala",
                "price_paise": 26000,
                "quantity": 1,
                "subtotal_paise": 26000,
                "is_veg": True,
                "notes": "Extra butter on side",
            },
            {
                "id": "item_ord_02",
                "order_id": order_id,
                "menu_item_id": "item_butter_naan",
                "name": "Butter Garlic Naan",
                "price_paise": 6500,
                "quantity": 2,
                "subtotal_paise": 13000,
                "is_veg": True,
                "notes": None,
            },
            {
                "id": "item_ord_03",
                "order_id": order_id,
                "menu_item_id": "item_dal_makhani",
                "name": "Dal Makhani 24hr Slow-Cooked",
                "price_paise": 23000,
                "quantity": 1,
                "subtotal_paise": 23000,
                "is_veg": True,
                "notes": None,
            },
        ]

    def generate_order_number(self) -> str:
        self._order_counter += 1
        today_str = datetime.now(timezone.utc).strftime("%Y%m%d")
        return f"VSW-ORD-{today_str}-{self._order_counter}"

    def list_orders(
        self,
        restaurant_id: str,
        status: Optional[str] = None,
        payment_status: Optional[str] = None,
        table_number: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        results = []
        for o in self._orders.values():
            if o.get("restaurant_id") != restaurant_id:
                continue
            if status and o.get("status") != status:
                continue
            if payment_status and o.get("payment_status") != payment_status:
                continue
            if table_number and str(o.get("table_number")) != str(table_number):
                continue

            order_copy = dict(o)
            order_copy["items"] = self._order_items.get(o["id"], [])
            results.append(order_copy)

        # Sort newest first
        return sorted(results, key=lambda x: x.get("created_at", ""), reverse=True)

    def get_by_id(self, order_id: str) -> Optional[Dict[str, Any]]:
        order = self._orders.get(order_id)
        if not order:
            return None
        order_copy = dict(order)
        order_copy["items"] = self._order_items.get(order_id, [])
        return order_copy

    def create(self, order_data: Dict[str, Any], items: List[Dict[str, Any]]) -> Dict[str, Any]:
        order_id = order_data.get("id") or f"ord_{uuid.uuid4().hex[:12]}"
        now = datetime.now(timezone.utc).isoformat()
        order_number = order_data.get("order_number") or self.generate_order_number()

        record = {
            "id": order_id,
            "order_number": order_number,
            "restaurant_id": order_data["restaurant_id"],
            "branch_id": order_data.get("branch_id"),
            "table_id": order_data["table_id"],
            "table_number": str(order_data["table_number"]),
            "qr_token": order_data["qr_token"],
            "customer_session_token": secrets.token_urlsafe(32),
            "customer_name": order_data.get("customer_name"),
            "customer_phone": order_data.get("customer_phone"),
            "customer_notes": order_data.get("customer_notes"),
            "item_count": int(order_data.get("item_count", len(items))),
            "subtotal_paise": int(order_data["subtotal_paise"]),
            "gst_paise": int(order_data["gst_paise"]),
            "total_paise": int(order_data["total_paise"]),
            "coins_redeemed": int(order_data.get("coins_redeemed", 0)),
            "coin_discount_paise": int(order_data.get("coin_discount_paise", 0)),
            "coins_earned": int(order_data.get("coins_earned", 0)),
            "currency": order_data.get("currency", "INR"),
            "status": order_data.get("status", "pending"),
            "payment_status": order_data.get("payment_status", "counter_unpaid"),
            "payment_method": order_data.get("payment_method"),
            "assigned_waiter_name": order_data.get("assigned_waiter_name"),
            "created_at": now,
        }

        self._orders[order_id] = record

        # Save order items
        saved_items = []
        for it in items:
            it_id = it.get("id") or f"ord_item_{uuid.uuid4().hex[:10]}"
            item_record = {
                "id": it_id,
                "order_id": order_id,
                "menu_item_id": it["menu_item_id"],
                "name": it["name"],
                "price_paise": int(it["price_paise"]),
                "quantity": int(it["quantity"]),
                "subtotal_paise": int(it["price_paise"]) * int(it["quantity"]),
                "is_veg": bool(it.get("is_veg", True)),
                "notes": it.get("notes"),
            }
            saved_items.append(item_record)

        self._order_items[order_id] = saved_items
        record["items"] = saved_items
        return record

    def update_status(
        self,
        order_id: str,
        status: str,
        cancellation_reason: Optional[str] = None,
        assigned_waiter_name: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        order = self._orders.get(order_id)
        if not order:
            return None
        order["status"] = status
        if cancellation_reason:
            order["cancellation_reason"] = cancellation_reason
        if assigned_waiter_name:
            order["assigned_waiter_name"] = assigned_waiter_name
        return self.get_by_id(order_id)

    def update(self, order_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        order = self._orders.get(order_id)
        if not order:
            return None
        for key, value in updates.items():
            if key not in ("id", "restaurant_id", "created_at", "items"):
                order[key] = value
        return self.get_by_id(order_id)

    def update_payment(
        self,
        order_id: str,
        payment_status: str,
        payment_method: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        order = self._orders.get(order_id)
        if not order:
            return None
        order["payment_status"] = payment_status
        if payment_method:
            order["payment_method"] = payment_method
        return self.get_by_id(order_id)

# Global singleton repository
order_repository = OrderRepository()
