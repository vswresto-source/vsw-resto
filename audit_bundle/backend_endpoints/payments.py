"""
Payment Management API endpoints.
Provides /api/v1/payments for PhonePe UPI initiation, webhook verification, and counter collection.
"""

from typing import Dict, Any, Optional
from app.schemas.payment import (
    PhonePeInitiateRequest,
    PhonePeInitiateResponse,
    CounterPaymentCollectRequest,
    PaymentVerificationResponse,
)
from app.services.payment_service import payment_service
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.exceptions import VSWBaseException, UnauthorizedException

try:
    from fastapi import APIRouter, Depends, Header, Path, Query
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/payments", tags=["7. Payment Management & PhonePe UPI"])

    @router.post("/phonepe/initiate", response_model=PhonePeInitiateResponse)
    async def initiate_phonepe(
        payload: PhonePeInitiateRequest,
    ) -> PhonePeInitiateResponse:
        """Initiates a PhonePe UPI payment session and generates standard UPI intent string."""
        res = payment_service.initiate_phonepe_payment(
            order_id=payload.order_id,
            restaurant_id=payload.restaurant_id,
            amount_paise=payload.amount_paise,
            idempotency_key=payload.idempotency_key,
            customer_phone=payload.customer_phone,
        )
        return PhonePeInitiateResponse(**res)

    @router.post("/phonepe/verify", response_model=PaymentVerificationResponse)
    async def verify_phonepe(
        payload: Dict[str, Any],
    ) -> PaymentVerificationResponse:
        """
        Idempotent payment verification hook called after PhonePe webhook / callback.
        Verifies transaction and marks order paid.
        """
        res = payment_service.verify_phonepe_callback(
            order_id=payload["order_id"],
            idempotency_key=payload["idempotency_key"],
            amount_paise=int(payload["amount_paise"]),
            provider_transaction_id=payload.get("provider_transaction_id", "PHONEPE_UPI_VERIFIED"),
            status=payload.get("status", "SUCCESS"),
        )
        return PaymentVerificationResponse(**res)

    @router.post("/counter-collect", response_model=PaymentVerificationResponse)
    async def collect_counter_payment(
        payload: CounterPaymentCollectRequest,
        user: UserContext = Depends(get_current_user),
    ) -> PaymentVerificationResponse:
        """Waiters or cashiers collect cash / counter UPI and mark order paid."""
        require_tenant_access(
            payload.restaurant_id,
            user,
            allowed_roles=["owner", "admin", "manager", "cashier", "waiter", "staff"],
        )
        res = payment_service.collect_counter_payment(
            order_id=payload.order_id,
            restaurant_id=payload.restaurant_id,
            amount_paise=payload.amount_paise,
            payment_method=payload.payment_method,
            collected_by_staff_id=user.user_id,
        )
        return PaymentVerificationResponse(**res)

except ImportError:
    router = None  # type: ignore


def handle_payments_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/payments routes."""
    clean_path = path.rstrip("/")

    try:
        # POST /api/v1/payments/phonepe/initiate
        if clean_path == "/api/v1/payments/phonepe/initiate" and method == "POST":
            res = payment_service.initiate_phonepe_payment(
                order_id=body["order_id"],
                restaurant_id=body["restaurant_id"],
                amount_paise=int(body["amount_paise"]),
                idempotency_key=body["idempotency_key"],
                customer_phone=body.get("customer_phone"),
            )
            return 200, {"success": True, "data": res}

        # POST /api/v1/payments/phonepe/verify
        if clean_path == "/api/v1/payments/phonepe/verify" and method == "POST":
            res = payment_service.verify_phonepe_callback(
                order_id=body["order_id"],
                idempotency_key=body["idempotency_key"],
                amount_paise=int(body["amount_paise"]),
                provider_transaction_id=body.get("provider_transaction_id", "PHONEPE_UPI_VERIFIED"),
                status=body.get("status", "SUCCESS"),
            )
            return 200, {"success": True, "data": res}

        # POST /api/v1/payments/counter-collect
        if clean_path == "/api/v1/payments/counter-collect" and method == "POST":
            auth_header = headers.get("Authorization", headers.get("authorization", "mock-staff-token"))
            user = verify_firebase_id_token(auth_header)
            res = payment_service.collect_counter_payment(
                order_id=body["order_id"],
                restaurant_id=body["restaurant_id"],
                amount_paise=int(body["amount_paise"]),
                payment_method=body.get("payment_method", "counter_cash"),
                collected_by_staff_id=user.user_id,
            )
            return 200, {"success": True, "data": res}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
