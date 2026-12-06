"""
Rewards and Double-Entry Coin Ledger API endpoints.
Provides /api/v1/rewards/wallet, /credit, and /redeem.
"""

from typing import Dict, Any, List, Optional
from app.schemas.rewards_crm import (
    CustomerWalletResponse,
    RewardLedgerTransactionResponse,
    RewardCreditRequest,
    RewardRedeemRequest,
)
from app.services.reward_service import reward_service
from app.integrations.firebase_auth import verify_firebase_id_token
from app.core.exceptions import VSWBaseException, UnauthorizedException

try:
    from fastapi import APIRouter, Depends, Header, Path, Query
    from app.middleware.auth import get_current_user, require_tenant_access
    from app.schemas.auth import UserContext

    router = APIRouter(prefix="/rewards", tags=["12. Rewards & Coin Engine"])

    @router.get("/wallet/{customer_phone}", response_model=CustomerWalletResponse)
    async def get_wallet(
        customer_phone: str = Path(...),
        restaurant_id: str = Query(...),
    ) -> CustomerWalletResponse:
        """Gets current coin balance and lifetime statistics for a customer."""
        wallet = reward_service.get_customer_wallet(restaurant_id, customer_phone)
        return CustomerWalletResponse(**wallet)

    @router.post("/credit", response_model=CustomerWalletResponse)
    async def credit_coins(
        payload: RewardCreditRequest,
        user: UserContext = Depends(get_current_user),
    ) -> CustomerWalletResponse:
        """Idempotently credits reward coins after order payment verification."""
        require_tenant_access(payload.restaurant_id, user)
        res = reward_service.credit_coins_for_order(
            restaurant_id=payload.restaurant_id,
            order_id=payload.reference_order_id,
            customer_phone=payload.customer_phone,
            amount=payload.amount,
        )
        return CustomerWalletResponse(**res["wallet"])

    @router.post("/redeem", response_model=CustomerWalletResponse)
    async def redeem_coins(
        payload: RewardRedeemRequest,
    ) -> CustomerWalletResponse:
        """Redeems customer coins to discount an active bill."""
        res = reward_service.redeem_coins_on_order(
            restaurant_id=payload.restaurant_id,
            order_id=payload.reference_order_id,
            customer_phone=payload.customer_phone,
            amount=payload.amount,
        )
        return CustomerWalletResponse(**res["wallet"])

    @router.get("/history", response_model=List[RewardLedgerTransactionResponse])
    async def get_history(
        restaurant_id: str = Query(...),
        customer_phone: Optional[str] = Query(None),
        user: UserContext = Depends(get_current_user),
    ) -> List[RewardLedgerTransactionResponse]:
        """Returns immutable append-only coin ledger transaction log."""
        require_tenant_access(restaurant_id, user)
        txs = reward_service.list_ledger_history(restaurant_id, customer_phone)
        return [RewardLedgerTransactionResponse(**t) for t in txs]

except ImportError:
    router = None  # type: ignore


def handle_rewards_dispatch(
    method: str,
    path: str,
    body: Dict[str, Any],
    headers: Dict[str, str],
    query_params: Optional[Dict[str, str]] = None,
) -> tuple[int, Dict[str, Any]]:
    """Standard library dispatcher for /api/v1/rewards routes."""
    clean_path = path.rstrip("/")
    query_params = query_params or {}
    rest_id = query_params.get("restaurant_id", "rest_demo_annapurna")

    try:
        # GET /api/v1/rewards/wallet/{phone}
        if clean_path.startswith("/api/v1/rewards/wallet/") and method == "GET":
            phone = clean_path.split("/api/v1/rewards/wallet/")[1]
            wallet = reward_service.get_customer_wallet(rest_id, phone)
            return 200, {"success": True, "data": wallet}

        # POST /api/v1/rewards/credit
        if clean_path == "/api/v1/rewards/credit" and method == "POST":
            res = reward_service.credit_coins_for_order(
                restaurant_id=body.get("restaurant_id", rest_id),
                order_id=body["reference_order_id"],
                customer_phone=body["customer_phone"],
                amount=int(body["amount"]),
            )
            return 200, {"success": True, "data": res["wallet"]}

        # POST /api/v1/rewards/redeem
        if clean_path == "/api/v1/rewards/redeem" and method == "POST":
            res = reward_service.redeem_coins_on_order(
                restaurant_id=body.get("restaurant_id", rest_id),
                order_id=body["reference_order_id"],
                customer_phone=body["customer_phone"],
                amount=int(body["amount"]),
            )
            return 200, {"success": True, "data": res["wallet"]}

        # GET /api/v1/rewards/history
        if clean_path == "/api/v1/rewards/history" and method == "GET":
            phone = query_params.get("customer_phone")
            txs = reward_service.list_ledger_history(rest_id, phone)
            return 200, {"success": True, "data": txs}

    except VSWBaseException as e:
        return e.status_code, {"success": False, "error": e.to_dict()}

    return 404, {"success": False, "error": {"code": "ENDPOINT_NOT_FOUND", "message": f"Route {method} {path} not found."}}
