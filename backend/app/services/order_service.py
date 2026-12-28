"""
Business logic service for Order Creation, Status Transitions, and Arithmetic Verification.
Enforces integer paise calculations and table validation.
"""

import hmac
from typing import List, Dict, Any, Optional
from app.repositories.order_repo import order_repository
from app.repositories.table_repo import table_repository
from app.repositories.restaurant_repo import restaurant_repository
from app.core.exceptions import (
    ResourceNotFoundException,
    UnauthorizedException,
    ValidationException,
)

class OrderService:
    """Manages order lifecycles with strict integer paise math."""

    def __init__(
        self,
        order_repo=order_repository,
        table_repo=table_repository,
        rest_repo=restaurant_repository,
    ):
        self.order_repo = order_repo
        self.table_repo = table_repo
        self.rest_repo = rest_repo

    def list_orders(
        self,
        restaurant_id: str,
        status: Optional[str] = None,
        payment_status: Optional[str] = None,
        table_number: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        return self.order_repo.list_orders(
            restaurant_id=restaurant_id,
            status=status,
            payment_status=payment_status,
            table_number=table_number,
        )

    def get_order(self, order_id: str) -> Dict[str, Any]:
        order = self.order_repo.get_by_id(order_id)
        if not order:
            raise ResourceNotFoundException("Order", order_id)
        return order

    def track_order(self, order_id: str, session_token: str) -> Dict[str, Any]:
        order = self.get_order(order_id)
        expected_token = order.get("customer_session_token", "")
        if (
            not session_token
            or not expected_token
            or not hmac.compare_digest(expected_token, session_token)
        ):
            raise UnauthorizedException("Valid order tracking token is required.")
        return order

    def create_order(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        restaurant_id = payload["restaurant_id"]
        table_id = payload["table_id"]
        qr_token = payload.get("qr_token", "")
        items = payload.get("items", [])

        if not items:
            raise ValidationException("Order must contain at least one menu item.")

        # 1. Verify restaurant
        restaurant = self.rest_repo.get_by_id(restaurant_id)
        if not restaurant or not restaurant.get("is_active"):
            raise ValidationException(f"Restaurant '{restaurant_id}' is inactive or not found.")

        # 2. Verify table and QR token
        table = self.table_repo.get_by_id(table_id)
        if not table or not table.get("is_active"):
            raise ValidationException(f"Table '{table_id}' is invalid or inactive.")

        if qr_token and table.get("qr_token") != qr_token:
            raise ValidationException("Invalid QR token provided for this table.")

        # 3. Calculate integer paise arithmetic
        subtotal_paise = 0
        validated_items = []

        for item in items:
            price_paise = int(item["price_paise"])
            qty = int(item["quantity"])
            if qty <= 0:
                raise ValidationException("Item quantity must be at least 1.")
            if price_paise < 0:
                raise ValidationException("Item price_paise cannot be negative.")

            subtotal_paise += price_paise * qty
            validated_items.append({
                "menu_item_id": item["menu_item_id"],
                "name": item["name"],
                "price_paise": price_paise,
                "quantity": qty,
                "is_veg": bool(item.get("is_veg", True)),
                "notes": item.get("notes"),
            })

        gst_percentage = float(restaurant.get("gst_percentage", 5.0))
        gst_paise = int(round(subtotal_paise * (gst_percentage / 100.0)))
        
        coins_redeemed = int(payload.get("coins_to_redeem", 0))
        # 1 coin = 1 Rupee = 100 paise
        coin_discount_paise = coins_redeemed * 100
        if coin_discount_paise > (subtotal_paise + gst_paise):
            coin_discount_paise = subtotal_paise + gst_paise

        total_paise = max(0, subtotal_paise + gst_paise - coin_discount_paise)

        # Coins earned: 1 coin per 10000 paise (₹100) spent
        coins_earned = total_paise // 10000

        # Initial payment status based on policy
        payment_policy = restaurant.get("payment_policy", "hybrid")
        payment_method = payload.get("payment_method", "phonepe_upi")
        payment_status = "counter_unpaid"

        order_data = {
            "restaurant_id": restaurant_id,
            "branch_id": payload.get("branch_id") or table.get("branch_id"),
            "table_id": table_id,
            "table_number": table.get("table_number", payload.get("table_number", "1")),
            "qr_token": table["qr_token"],
            "customer_name": payload.get("customer_name"),
            "customer_phone": payload.get("customer_phone"),
            "customer_notes": payload.get("customer_notes"),
            "item_count": sum(it["quantity"] for it in validated_items),
            "subtotal_paise": subtotal_paise,
            "gst_paise": gst_paise,
            "total_paise": total_paise,
            "coins_redeemed": coins_redeemed,
            "coin_discount_paise": coin_discount_paise,
            "coins_earned": coins_earned,
            "currency": restaurant.get("currency", "INR"),
            "status": "pending",
            "payment_status": payment_status,
            "payment_method": payment_method,
        }

        return self.order_repo.create(order_data, validated_items)

    def update_order_status(
        self,
        order_id: str,
        status: str,
        cancellation_reason: Optional[str] = None,
        assigned_waiter_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        valid_statuses = ("pending", "accepted", "preparing", "ready", "served", "cancelled", "completed")
        if status not in valid_statuses:
            raise ValidationException(f"Invalid status '{status}'. Allowed: {', '.join(valid_statuses)}")

        updated = self.order_repo.update_status(
            order_id=order_id,
            status=status,
            cancellation_reason=cancellation_reason,
            assigned_waiter_name=assigned_waiter_name,
        )
        if not updated:
            raise ResourceNotFoundException("Order", order_id)
        return updated

order_service = OrderService()
