
"""PhonePe Standard Checkout verification and counter payment collection."""

import uuid
import urllib.parse
from typing import Dict, Any, Optional

from app.repositories.payment_repo import payment_repository
from app.repositories.order_repo import order_repository
from app.services.order_service import order_service
from app.integrations.phonepe_gateway import phonepe_gateway

from app.core.exceptions import (
    ResourceNotFoundException,
    ValidationException,
    PaymentVerificationException,
)


class PaymentService:

    def __init__(
        self,
        payment_repo=payment_repository,
        order_repo=order_repository,
        order_svc=order_service,
        phonepe_client=phonepe_gateway,
    ):
        self.payment_repo = payment_repo
        self.order_repo = order_repo
        self.order_service = order_svc
        self.phonepe_client = phonepe_client

    def _get_order(self, order_id: str):
        order = self.order_repo.get_by_id(order_id)

        if not order:
            raise ResourceNotFoundException("Order", order_id)

        return order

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
    # PHONEPE STANDARD CHECKOUT
    # -----------------------------------------------------

    def initiate_phonepe_checkout(
        self,
        order_id: str,
        restaurant_id: str,
        amount_paise: int,
        idempotency_key: str,
        customer_session_token: str,
        customer_phone: Optional[str] = None,
    ) -> Dict[str, Any]:

        if not idempotency_key or len(idempotency_key) > 128:
            raise ValidationException("Idempotency key is required.")

        order = self.order_service.track_order(order_id, customer_session_token)
        self._validate_order(order, restaurant_id)
        expected_amount = self._validate_amount(order, amount_paise)
        if expected_amount < 100:
            raise ValidationException(
                "PhonePe Standard Checkout requires a minimum payment of 100 paise."
            )

        if order.get("payment_status") in (
            "phonepe_upi_paid",
            "paid",
            "counter_collected",
        ):
            raise ValidationException("Order is already paid.")

        existing = self.payment_repo.get_by_idempotency_key(idempotency_key)
        if existing:
            if existing["order_id"] != order_id:
                raise ValidationException(
                    "Idempotency key belongs to another order."
                )
            if existing.get("checkout_url"):
                return self._checkout_response(existing, order_id)
            raise ValidationException(
                "This checkout attempt could not be resumed. Start a new checkout attempt."
            )

        latest_payment = self.payment_repo.get_by_order_id(order_id)
        if (
            latest_payment
            and latest_payment.get("provider") == "phonepe_standard_checkout"
            and latest_payment.get("status") == "PENDING"
            and latest_payment.get("checkout_url")
        ):
            return self._checkout_response(latest_payment, order_id)

        merchant_order_id = f"VSW_{order_id}_{uuid.uuid4().hex[:12]}"
        payment = self.payment_repo.record_payment(
            order_id=order_id,
            restaurant_id=restaurant_id,
            amount_paise=expected_amount,
            provider="phonepe_standard_checkout",
            idempotency_key=idempotency_key,
            status="PENDING",
        )
        self.payment_repo.update_checkout_details(
            idempotency_key=idempotency_key,
            provider_order_id=merchant_order_id,
            checkout_url="",
        )

        redirect_url = self.phonepe_client.config.PHONEPE_REDIRECT_URL.format(
            restaurant_id=urllib.parse.quote(restaurant_id, safe=""),
            order_id=urllib.parse.quote(order_id, safe=""),
        )
        checkout = self.phonepe_client.create_checkout(
            merchant_order_id=merchant_order_id,
            amount_paise=expected_amount,
            redirect_url=redirect_url,
            customer_phone=customer_phone or order.get("customer_phone"),
        )
        self.payment_repo.update_checkout_details(
            idempotency_key=idempotency_key,
            provider_order_id=merchant_order_id,
            checkout_url=checkout["redirectUrl"],
        )
        payment = self.payment_repo.get_by_idempotency_key(idempotency_key)
        return self._checkout_response(payment, order_id)

    @staticmethod
    def _checkout_response(payment: Dict[str, Any], order_id: str) -> Dict[str, Any]:
        return {
            "success": True,
            "order_id": order_id,
            "payment_id": payment["id"],
            "merchant_order_id": payment["provider_order_id"],
            "payment_status": payment["status"],
            "payment_url": payment["checkout_url"],
            "amount_paise": payment["amount_paise"],
            "currency": "INR",
            "message": "PhonePe checkout created. Payment remains pending until provider verification.",
        }

    def check_phonepe_payment(
        self,
        order_id: str,
        customer_session_token: str,
    ) -> Dict[str, Any]:
        order = self.order_service.track_order(order_id, customer_session_token)
        if order.get("payment_status") in ("phonepe_upi_paid", "paid"):
            return {
                "success": True,
                "order_id": order_id,
                "payment_status": order["payment_status"],
                "provider_state": "COMPLETED",
                "amount_paise": int(order["total_paise"]),
            }
        if order.get("payment_status") == "counter_collected":
            raise ValidationException(
                "This order has already been paid at the counter."
            )

        attempts = [
            payment
            for payment in self.payment_repo.get_payments_by_order_id(order_id)
            if payment.get("provider") == "phonepe_standard_checkout"
        ]
        if not attempts:
            raise ValidationException("No PhonePe checkout exists for this order.")

        latest_state = "PENDING"
        for payment in reversed(attempts):
            if payment.get("status") == "SUCCESS":
                latest_state = "COMPLETED"
                continue
            if (
                payment.get("status") != "PENDING"
                or not payment.get("provider_order_id")
                or not payment.get("checkout_url")
            ):
                continue

            provider_result = self.phonepe_client.get_order_status(
                payment["provider_order_id"]
            )
            returned_merchant_id = provider_result.get("merchantOrderId")
            if returned_merchant_id and returned_merchant_id != payment["provider_order_id"]:
                raise PaymentVerificationException(
                    "PhonePe returned a different merchant order reference."
                )

            state = provider_result.get("state")
            if state not in ("PENDING", "FAILED", "COMPLETED"):
                raise PaymentVerificationException(
                    "PhonePe returned an unsupported order state."
                )
            latest_state = state

            if state == "FAILED":
                self.payment_repo.update_payment_status(
                    idempotency_key=payment["idempotency_key"],
                    status="FAILED",
                )
                continue
            if state != "COMPLETED":
                continue

            try:
                verified_amount = int(provider_result["amount"])
            except (KeyError, TypeError, ValueError) as exc:
                raise PaymentVerificationException(
                    "PhonePe response did not contain a valid amount."
                ) from exc

            try:
                expected_amount = self._validate_amount(order, verified_amount)
            except ValidationException as exc:
                raise PaymentVerificationException(
                    "PhonePe amount does not match the order total."
                ) from exc
            if expected_amount != int(payment["amount_paise"]):
                raise PaymentVerificationException(
                    "PhonePe amount does not match the initiated payment."
                )

            payment_details = provider_result.get("paymentDetails")
            completed_detail = next(
                (
                    detail
                    for detail in payment_details or []
                    if isinstance(detail, dict)
                    and detail.get("state") == "COMPLETED"
                    and isinstance(detail.get("transactionId"), str)
                    and detail.get("transactionId")
                ),
                None,
            )
            if not completed_detail:
                raise PaymentVerificationException(
                    "PhonePe completed response did not include a verified transaction."
                )
            try:
                transaction_amount = int(completed_detail["amount"])
            except (KeyError, TypeError, ValueError) as exc:
                raise PaymentVerificationException(
                    "PhonePe transaction did not include a valid amount."
                ) from exc
            if transaction_amount != verified_amount:
                raise PaymentVerificationException(
                    "PhonePe transaction amount does not match the order amount."
                )

            result = self.verify_provider_payment(
                order_id=order_id,
                restaurant_id=order["restaurant_id"],
                idempotency_key=payment["idempotency_key"],
                amount_paise=verified_amount,
                provider_transaction_id=completed_detail["transactionId"],
                provider="phonepe_upi",
                verified=True,
            )
            return {
                **result,
                "provider_state": "COMPLETED",
            }

        return {
            "success": True,
            "order_id": order_id,
            "payment_status": order.get("payment_status", "counter_unpaid"),
            "provider_state": latest_state,
            "amount_paise": int(order["total_paise"]),
            "message": "PhonePe payment has not been confirmed.",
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

        if order.get("payment_status") == "counter_collected":
            raise ValidationException(
                "A payment already collected at the counter cannot be replaced."
            )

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

        try:
            payment = self.payment_repo.update_payment_status(
                idempotency_key=idempotency_key,
                status="SUCCESS",
                provider_transaction_id=provider_transaction_id,
                raw_gateway_payload=raw_gateway_payload,
            )
        except ValueError as exc:
            raise PaymentVerificationException(
                "PhonePe transaction ID is already associated with another payment."
            ) from exc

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
            idempotency_key = f"counter_{order_id}_{payment_method}"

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
