"""
Business logic service for Payments and PhonePe UPI Verification.
Guarantees idempotent payment verification and prevents double ledger credit.
"""

import uuid
import json
import base64
import urllib.parse
from typing import Dict, Any, Optional
from app.repositories.payment_repo import payment_repository
from app.repositories.order_repo import order_repository
from app.repositories.restaurant_repo import restaurant_repository
from app.core.exceptions import ResourceNotFoundException, ValidationException

class PaymentService:
    """Manages PhonePe UPI workflows and counter collection."""

    def __init__(
        self,
        payment_repo=payment_repository,
        order_repo=order_repository,
        rest_repo=restaurant_repository,
    ):
        self.payment_repo = payment_repo
        self.order_repo = order_repo
        self.rest_repo = rest_repo

    def initiate_phonepe_payment(
        self,
        order_id: str,
        restaurant_id: str,
        amount_paise: int,
        idempotency_key: str,
        customer_phone: Optional[str] = None,
    ) -> Dict[str, Any]:
        order = self.order_repo.get_by_id(order_id)
        if not order:
            raise ResourceNotFoundException("Order", order_id)

        restaurant = self.rest_repo.get_by_id(restaurant_id)
        if not restaurant:
            raise ResourceNotFoundException("Restaurant", restaurant_id)

        upi_vpa = restaurant.get("phonepe_upi_vpa") or "annapurna.resto@ybl"
        amount_inr = amount_paise / 100.0

        # Construct standard Indian UPI intent string
        params = {
            "pa": upi_vpa,
            "pn": restaurant["name"],
            "am": f"{amount_inr:.2f}",
            "cu": "INR",
            "tn": f"Bill {order['order_number']}",
            "tr": idempotency_key,
        }
        upi_intent = f"upi://pay?{urllib.parse.urlencode(params)}"
        transaction_id = f"TXN_{uuid.uuid4().hex[:12].upper()}"

        return {
            "success": True,
            "order_id": order_id,
            "transaction_id": transaction_id,
            "payment_url": f"https://merchants.phonepe.com/pay/{transaction_id}",
            "upi_intent_string": upi_intent,
            "amount_paise": amount_paise,
            "currency": "INR",
        }

    def verify_phonepe_callback(
        self,
        order_id: str,
        idempotency_key: str,
        amount_paise: int,
        provider_transaction_id: str,
        status: str = "SUCCESS",
    ) -> Dict[str, Any]:
        """
        Idempotent payment confirmation hook called after PhonePe webhook / callback.
        """
        order = self.order_repo.get_by_id(order_id)
        if not order:
            raise ResourceNotFoundException("Order", order_id)

        # Check existing payment to prevent duplicate records
        existing_pay = self.payment_repo.get_by_idempotency_key(idempotency_key)
        if existing_pay:
            return {
                "success": True,
                "order_id": order_id,
                "payment_status": order["payment_status"],
                "amount_paise": existing_pay["amount_paise"],
                "provider": "phonepe",
                "provider_transaction_id": existing_pay["provider_transaction_id"],
                "message": "Payment was already verified (idempotent).",
            }

        # Record payment transaction
        pay_record = self.payment_repo.record_payment(
            order_id=order_id,
            restaurant_id=order["restaurant_id"],
            amount_paise=amount_paise,
            provider="phonepe",
            idempotency_key=idempotency_key,
            status=status,
            provider_transaction_id=provider_transaction_id,
        )

        if status == "SUCCESS":
            self.order_repo.update_payment(
                order_id=order_id,
                payment_status="phonepe_upi_paid",
                payment_method="phonepe_upi",
            )

        return {
            "success": status == "SUCCESS",
            "order_id": order_id,
            "payment_status": "phonepe_upi_paid" if status == "SUCCESS" else "failed",
            "amount_paise": amount_paise,
            "provider": "phonepe",
            "provider_transaction_id": provider_transaction_id,
            "message": "PhonePe UPI payment verified and order updated.",
        }

    def collect_counter_payment(
        self,
        order_id: str,
        restaurant_id: str,
        amount_paise: int,
        payment_method: str = "counter_cash",
        collected_by_staff_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        order = self.order_repo.get_by_id(order_id)
        if not order:
            raise ResourceNotFoundException("Order", order_id)

        idempotency_key = f"counter_{order_id}_{uuid.uuid4().hex[:8]}"

        self.payment_repo.record_payment(
            order_id=order_id,
            restaurant_id=restaurant_id,
            amount_paise=amount_paise,
            provider=payment_method,
            idempotency_key=idempotency_key,
            status="SUCCESS",
        )

        self.order_repo.update_payment(
            order_id=order_id,
            payment_status="counter_collected",
            payment_method=payment_method,
        )

        return {
            "success": True,
            "order_id": order_id,
            "payment_status": "counter_collected",
            "amount_paise": amount_paise,
            "provider": payment_method,
            "message": f"Payment successfully collected via {payment_method}.",
        }

payment_service = PaymentService()
