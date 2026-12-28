# """
# Repository for Payment Records and Idempotent Ledger Transactions.
# Guarantees duplicate payments and callbacks are safely deduplicated.
# """

# import uuid
# from datetime import datetime, timezone
# from typing import Dict, List, Optional, Any

# class PaymentRepository:
#     """Manages payment transactions with strict idempotency."""

#     def __init__(self):
#         self._payments: Dict[str, Dict[str, Any]] = {}
#         self._idempotency_map: Dict[str, str] = {} # idempotency_key -> payment_id

#     def get_by_idempotency_key(self, idempotency_key: str) -> Optional[Dict[str, Any]]:
#         payment_id = self._idempotency_map.get(idempotency_key)
#         if payment_id:
#             return self._payments.get(payment_id)
#         return None

#     def get_by_order_id(self, order_id: str) -> Optional[Dict[str, Any]]:
#         for p in self._payments.values():
#             if p.get("order_id") == order_id:
#                 return p
#         return None

#     def record_payment(
#         self,
#         order_id: str,
#         restaurant_id: str,
#         amount_paise: int,
#         provider: str,
#         idempotency_key: str,
#         status: str = "SUCCESS",
#         provider_transaction_id: Optional[str] = None,
#         raw_gateway_payload: Optional[str] = None,
#     ) -> Dict[str, Any]:
#         # Check idempotency
#         existing = self.get_by_idempotency_key(idempotency_key)
#         if existing:
#             return existing

#         payment_id = f"pay_{uuid.uuid4().hex[:12]}"
#         now = datetime.now(timezone.utc).isoformat()

#         record = {
#             "id": payment_id,
#             "order_id": order_id,
#             "restaurant_id": restaurant_id,
#             "idempotency_key": idempotency_key,
#             "amount_paise": int(amount_paise),
#             "currency": "INR",
#             "provider": provider,
#             "provider_transaction_id": provider_transaction_id or f"TXN_{uuid.uuid4().hex[:10].upper()}",
#             "status": status,
#             "raw_gateway_payload": raw_gateway_payload,
#             "created_at": now,
#         }

#         self._payments[payment_id] = record
#         self._idempotency_map[idempotency_key] = payment_id
#         return record

# payment_repository = PaymentRepository()



"""
Repository for payment records.

IMPORTANT:
This is still an in-memory development repository.
It is not production-ready PostgreSQL persistence.
"""

import uuid
from datetime import datetime, timezone
from typing import Dict, Optional, Any


class PaymentRepository:

    def __init__(self):
        self._payments: Dict[str, Dict[str, Any]] = {}
        self._idempotency_map: Dict[str, str] = {}

    def get_by_idempotency_key(
        self, idempotency_key: str
    ) -> Optional[Dict[str, Any]]:

        payment_id = self._idempotency_map.get(idempotency_key)
        return self._payments.get(payment_id) if payment_id else None

    def get_by_order_id(self, order_id: str):
        payments = self.get_payments_by_order_id(order_id)
        return payments[-1] if payments else None

    def get_payments_by_order_id(self, order_id: str):
        return sorted(
            (
                payment
                for payment in self._payments.values()
                if payment.get("order_id") == order_id
            ),
            key=lambda payment: payment.get("created_at", ""),
        )

    def get_by_provider_transaction_id(
        self, provider_transaction_id: str
    ):
        for payment in self._payments.values():
            if payment.get("provider_transaction_id") == provider_transaction_id:
                return payment
        return None

    def record_payment(
        self,
        order_id: str,
        restaurant_id: str,
        amount_paise: int,
        provider: str,
        idempotency_key: str,
        status: str = "PENDING",
        provider_transaction_id: Optional[str] = None,
        raw_gateway_payload: Optional[str] = None,
    ) -> Dict[str, Any]:

        existing = self.get_by_idempotency_key(idempotency_key)
        if existing:
            return existing

        payment_id = f"pay_{uuid.uuid4().hex[:12]}"
        now = datetime.now(timezone.utc).isoformat()

        record = {
            "id": payment_id,
            "order_id": order_id,
            "restaurant_id": restaurant_id,
            "idempotency_key": idempotency_key,
            "amount_paise": int(amount_paise),
            "currency": "INR",
            "provider": provider,
            "provider_transaction_id": provider_transaction_id,
            "status": status,
            "raw_gateway_payload": raw_gateway_payload,
            "provider_order_id": None,
            "checkout_url": None,
            "created_at": now,
            "updated_at": now,
        }

        self._payments[payment_id] = record
        self._idempotency_map[idempotency_key] = payment_id

        return record

    def update_checkout_details(
        self,
        idempotency_key: str,
        provider_order_id: str,
        checkout_url: str,
    ) -> Optional[Dict[str, Any]]:
        payment = self.get_by_idempotency_key(idempotency_key)
        if not payment:
            return None
        payment["provider_order_id"] = provider_order_id
        payment["checkout_url"] = checkout_url
        payment["updated_at"] = datetime.now(timezone.utc).isoformat()
        return payment

    def update_payment_status(
        self,
        idempotency_key: str,
        status: str,
        provider_transaction_id: Optional[str] = None,
        raw_gateway_payload: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:

        payment = self.get_by_idempotency_key(idempotency_key)

        if not payment:
            return None

        # Never downgrade an already successful payment.
        if payment["status"] == "SUCCESS" and status != "SUCCESS":
            return payment

        if provider_transaction_id:
            existing = self.get_by_provider_transaction_id(
                provider_transaction_id
            )

            if existing and existing["id"] != payment["id"]:
                raise ValueError(
                    "Provider transaction ID already belongs to another payment."
                )

            payment["provider_transaction_id"] = provider_transaction_id

        payment["status"] = status
        payment["updated_at"] = datetime.now(timezone.utc).isoformat()

        if raw_gateway_payload is not None:
            payment["raw_gateway_payload"] = raw_gateway_payload

        return payment


payment_repository = PaymentRepository()
