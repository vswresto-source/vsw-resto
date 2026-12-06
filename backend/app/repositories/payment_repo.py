"""
Repository for Payment Records and Idempotent Ledger Transactions.
Guarantees duplicate payments and callbacks are safely deduplicated.
"""

import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any

class PaymentRepository:
    """Manages payment transactions with strict idempotency."""

    def __init__(self):
        self._payments: Dict[str, Dict[str, Any]] = {}
        self._idempotency_map: Dict[str, str] = {} # idempotency_key -> payment_id

    def get_by_idempotency_key(self, idempotency_key: str) -> Optional[Dict[str, Any]]:
        payment_id = self._idempotency_map.get(idempotency_key)
        if payment_id:
            return self._payments.get(payment_id)
        return None

    def get_by_order_id(self, order_id: str) -> Optional[Dict[str, Any]]:
        for p in self._payments.values():
            if p.get("order_id") == order_id:
                return p
        return None

    def record_payment(
        self,
        order_id: str,
        restaurant_id: str,
        amount_paise: int,
        provider: str,
        idempotency_key: str,
        status: str = "SUCCESS",
        provider_transaction_id: Optional[str] = None,
        raw_gateway_payload: Optional[str] = None,
    ) -> Dict[str, Any]:
        # Check idempotency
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
            "provider_transaction_id": provider_transaction_id or f"TXN_{uuid.uuid4().hex[:10].upper()}",
            "status": status,
            "raw_gateway_payload": raw_gateway_payload,
            "created_at": now,
        }

        self._payments[payment_id] = record
        self._idempotency_map[idempotency_key] = payment_id
        return record

payment_repository = PaymentRepository()
