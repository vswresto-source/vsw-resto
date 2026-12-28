"""PhonePe Standard Checkout, server-side payment verification, and counter collection."""

from typing import Dict, Any, Optional
from app.schemas.payment import (
    PhonePeInitiateRequest,
    PhonePeInitiateResponse,
    CounterPaymentCollectRequest,
    PaymentVerificationResponse,
)
from app.services.payment_service import payment_service
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.exceptions import (
    VSWBaseException,
    PaymentVerificationException,
)

try:
    from fastapi import APIRouter, Depends, Header, Path
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/payments", tags=["7. Payment Management & PhonePe Checkout"])

    @router.post("/phonepe/initiate", response_model=PhonePeInitiateResponse)
    async def initiate_phonepe(
        payload: PhonePeInitiateRequest,
    ) -> PhonePeInitiateResponse:
        """Create a PhonePe-hosted Standard Checkout session for a verified customer order."""
        res = payment_service.initiate_phonepe_checkout(
            order_id=payload.order_id,
            restaurant_id=payload.restaurant_id,
            amount_paise=payload.amount_paise,
            idempotency_key=payload.idempotency_key,
            customer_session_token=payload.customer_session_token,
            customer_phone=payload.customer_phone,
        )
        return PhonePeInitiateResponse(**res)

    @router.get("/phonepe/status/{order_id}")
    async def check_phonepe_status(
        order_id: str = Path(...),
        session_token: str = Header(
            ...,
            alias="X-Order-Session",
            min_length=20,
            max_length=64,
        ),
    ) -> Dict[str, Any]:
        """Verify payment by querying PhonePe server-to-server; browser claims are ignored."""
        return payment_service.check_phonepe_payment(order_id, session_token)

    @router.post("/phonepe/verify", response_model=PaymentVerificationResponse)
    async def verify_phonepe() -> PaymentVerificationResponse:
        """Reject client-supplied payment results; they are not proof of payment."""
        raise PaymentVerificationException(
            "Client-submitted payment data cannot verify a PhonePe transaction."
        )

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
            res = payment_service.initiate_phonepe_checkout(
                order_id=body["order_id"],
                restaurant_id=body["restaurant_id"],
                amount_paise=int(body["amount_paise"]),
                idempotency_key=body["idempotency_key"],
                customer_session_token=body.get("customer_session_token", ""),
                customer_phone=body.get("customer_phone"),
            )
            return 200, {"success": True, "data": res}

        # GET /api/v1/payments/phonepe/status/{order_id}
        if clean_path.startswith("/api/v1/payments/phonepe/status/") and method == "GET":
            order_id = clean_path.rsplit("/", 1)[-1]
            res = payment_service.check_phonepe_payment(
                order_id,
                headers.get("X-Order-Session", headers.get("x-order-session", "")),
            )
            return 200, {"success": True, "data": res}

        # POST /api/v1/payments/phonepe/verify
        if clean_path == "/api/v1/payments/phonepe/verify" and method == "POST":
            raise PaymentVerificationException(
                "Client-submitted payment data cannot verify a PhonePe transaction."
            )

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
