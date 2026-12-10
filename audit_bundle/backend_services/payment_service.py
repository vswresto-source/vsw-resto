
"""
Payment service for VSW QR Restaurant OS.

Supports:
- Restaurant-owned UPI payment intents.
- Verified payment-provider callbacks.
- Counter collections.

A UPI intent is not proof of payment.
"""

import uuid
import urllib.parse
from typing import Dict, Any, Optional

from app.repositories.payment_repo import payment_repository
from app.repositories.order_repo import order_repository
from app.repositories.restaurant_repo import restaurant_repository

from app.core.exceptions import (
    ResourceNotFoundException,
    ValidationException,
)


class PaymentService:

    def __init__(
        self,
        payment_repo=payment_repository,
        order_repo=order_repository,
        rest_repo=restaurant_repository,
    ):
        self.payment_repo = payment_repo
        self.order_repo = order_repo
        self.rest_repo = rest_repo

    def _get_order(self, order_id: str):
        order = self.order_repo.get_by_id(order_id)

        if not order:
            raise ResourceNotFoundException("Order", order_id)

        return order

    def _get_restaurant(self, restaurant_id: str):
        restaurant = self.rest_repo.get_by_id(restaurant_id)

        if not restaurant:
            raise ResourceNotFoundException(
                "Restaurant", restaurant_id
            )

        return restaurant

    def _validate_order(self, order, restaurant_id):
        if order.get("restaurant_id") != restaurant_id:
            raise ValidationException(
                "Order does not belong to this restaurant."
            )

    def _validate_amount(self, order, amount_paise):
        expected = int(order["total_paise"])

        if int(amount_paise) != expected:
            raise ValidationException(
                "Payment amount does not match the order total."
            )

        if expected <= 0:
            raise ValidationException("Invalid order amount.")

        return expected

    # -----------------------------------------------------
    # RESTAURANT UPI PAYMENT INITIATION
    # -----------------------------------------------------

    def initiate_upi_payment(
        self,
        order_id: str,
        restaurant_id: str,
        amount_paise: int,
        idempotency_key: str,
        customer_phone: Optional[str] = None,
    ) -> Dict[str, Any]:

        if not idempotency_key:
            raise ValidationException("Idempotency key is required.")

        order = self._get_order(order_id)
        self._validate_order(order, restaurant_id)

        restaurant = self._get_restaurant(restaurant_id)

        self._validate_amount(order, amount_paise)

        if order.get("payment_status") in (
            "phonepe_upi_paid",
            "paid",
            "counter_collected",
        ):
            raise ValidationException("Order is already paid.")

        existing = self.payment_repo.get_by_idempotency_key(
            idempotency_key
        )

        if existing:
            if existing["order_id"] != order_id:
                raise ValidationException(
                    "Idempotency key belongs to another order."
                )

            return {
                "success": True,
                "order_id": order_id,
                "payment_id": existing["id"],
                "payment_status": existing["status"],
                "amount_paise": existing["amount_paise"],
                "message": "Existing payment request returned.",
            }

        # Restaurant-specific UPI ID. Never use a global default.
        upi_vpa = (
            restaurant.get("upi_vpa")
            or restaurant.get("merchant_upi_id")
            or restaurant.get("phonepe_upi_vpa")
        )

        if not upi_vpa:
            raise ValidationException(
                "Please configure this restaurant's UPI ID."
            )

        restaurant_name = restaurant.get("name")

        if not restaurant_name:
            raise ValidationException("Restaurant name is missing.")

        transaction_id = f"VSW_{uuid.uuid4().hex[:16].upper()}"

        params = {
            "pa": upi_vpa,
            "pn": restaurant_name,
            "am": f"{amount_paise / 100:.2f}",
            "cu": "INR",
            "tn": f"Order {order.get('order_number', order_id)}",
            "tr": transaction_id,
        }

        upi_intent = (
            "upi://pay?" + urllib.parse.urlencode(params)
        )

        payment = self.payment_repo.record_payment(
            order_id=order_id,
            restaurant_id=restaurant_id,
            amount_paise=amount_paise,
            provider="upi_intent",
            idempotency_key=idempotency_key,
            status="PENDING",
            provider_transaction_id=None,
        )

        return {
            "success": True,
            "order_id": order_id,
            "payment_id": payment["id"],
            "transaction_id": transaction_id,
            "payment_status": "PENDING",
            "payment_method": "upi",
            "recipient_name": restaurant_name,
            "recipient_upi_id": upi_vpa,
            "upi_intent_string": upi_intent,
            "payment_url": upi_intent,
            "amount_paise": amount_paise,
            "currency": "INR",
            "message": "UPI request generated. Awaiting payment verification.",
        }

    # -----------------------------------------------------
    # VERIFIED PAYMENT CALLBACK
    # -----------------------------------------------------

    def verify_provider_payment(
        self,
        order_id: str,
        restaurant_id: str,
        idempotency_key: str,
        amount_paise: int,
        provider_transaction_id: str,
        provider: str,
        verified: bool,
        raw_gateway_payload: Optional[str] = None,
    ) -> Dict[str, Any]:

        """
        Internal method called only after a trusted provider
        webhook has passed signature and transaction verification.

        Do not expose 'verified' as a client-controlled API field.
        """

        if not verified:
            raise ValidationException(
                "Payment verification failed."
            )

        if not provider_transaction_id:
            raise ValidationException(
                "Provider transaction ID is required."
            )

        order = self._get_order(order_id)
        self._validate_order(order, restaurant_id)
        self._validate_amount(order, amount_paise)

        existing = self.payment_repo.get_by_idempotency_key(
            idempotency_key
        )

        if not existing:
            raise ValidationException(
                "No pending payment request found."
            )

        if existing["order_id"] != order_id:
            raise ValidationException(
                "Payment does not belong to this order."
            )

        if int(existing["amount_paise"]) != int(amount_paise):
            raise ValidationException(
                "Verified amount does not match payment request."
            )

        if existing["status"] == "SUCCESS":
            return {
                "success": True,
                "order_id": order_id,
                "payment_status": "paid",
                "message": "Payment was already verified.",
            }

        payment = self.payment_repo.update_payment_status(
            idempotency_key=idempotency_key,
            status="SUCCESS",
            provider_transaction_id=provider_transaction_id,
            raw_gateway_payload=raw_gateway_payload,
        )

        if not payment:
            raise ValidationException(
                "Could not update payment record."
            )

        self.order_repo.update_payment(
            order_id=order_id,
            payment_status="phonepe_upi_paid",
            payment_method=provider,
        )

        return {
            "success": True,
            "order_id": order_id,
            "payment_status": "phonepe_upi_paid",
            "amount_paise": amount_paise,
            "provider": provider,
            "provider_transaction_id": provider_transaction_id,
            "message": "Verified payment recorded.",
        }

    # -----------------------------------------------------
    # COUNTER COLLECTION
    # -----------------------------------------------------

    def collect_counter_payment(
        self,
        order_id: str,
        restaurant_id: str,
        amount_paise: int,
        payment_method: str = "counter_cash",
        collected_by_staff_id: Optional[str] = None,
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:

        if payment_method not in (
            "counter_cash",
            "counter_card",
            "counter_upi",
        ):
            raise ValidationException(
                "Unsupported counter payment method."
            )

        if not idempotency_key:
            raise ValidationException(
                "Counter payment idempotency key is required."
            )

        order = self._get_order(order_id)
        self._validate_order(order, restaurant_id)
        self._validate_amount(order, amount_paise)

        existing = self.payment_repo.get_by_idempotency_key(
            idempotency_key
        )

        if existing:
            if existing["order_id"] != order_id:
                raise ValidationException(
                    "Idempotency key belongs to another order."
                )

            return {
                "success": True,
                "order_id": order_id,
                "payment_status": existing["status"],
                "message": "Counter payment already recorded.",
            }

        if order.get("payment_status") in (
            "phonepe_upi_paid",
            "paid",
            "counter_collected",
        ):
            raise ValidationException("Order is already paid.")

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
            "collected_by_staff_id": collected_by_staff_id,
            "message": "Counter payment recorded.",
        }


payment_service = PaymentService()
