"""
Business logic service for Customer Rewards & Coins.
Enforces double-entry ledger bookkeeping and credit after payment verification.
"""

from typing import List, Dict, Any, Optional
from app.repositories.reward_repo import reward_repository
from app.repositories.order_repo import order_repository
from app.core.exceptions import RewardInvariantException, ValidationException

class RewardService:
    """Manages customer loyalty coins with strict double-entry ledger rules."""

    def __init__(self, reward_repo=reward_repository, order_repo=order_repository):
        self.reward_repo = reward_repo
        self.order_repo = order_repo

    def get_customer_wallet(self, restaurant_id: str, customer_phone: str) -> Dict[str, Any]:
        return self.reward_repo.get_wallet(restaurant_id, customer_phone)

    def credit_coins_for_order(
        self,
        restaurant_id: str,
        order_id: str,
        customer_phone: str,
        amount: int,
    ) -> Dict[str, Any]:
        """
        Credits loyalty coins only after verified order payment.
        """
        # Verify payment was completed
        order = self.order_repo.get_by_id(order_id)
        if not order:
            raise ValidationException(f"Order '{order_id}' does not exist.")

        if order.get("payment_status") not in ("phonepe_upi_paid", "counter_collected"):
            raise RewardInvariantException("Coins can only be credited after order payment is verified.")

        return self.reward_repo.credit_coins(
            restaurant_id=restaurant_id,
            customer_phone=customer_phone,
            amount=amount,
            reference_id=order_id,
            description=f"Reward coins on Bill {order.get('order_number')}",
        )

    def redeem_coins_on_order(
        self,
        restaurant_id: str,
        order_id: str,
        customer_phone: str,
        amount: int,
    ) -> Dict[str, Any]:
        """
        Redeems existing coins to provide discount on order bill.
        """
        return self.reward_repo.redeem_coins(
            restaurant_id=restaurant_id,
            customer_phone=customer_phone,
            amount=amount,
            reference_id=order_id,
            description=f"Redeemed on Order {order_id}",
        )

    def list_ledger_history(self, restaurant_id: str, customer_phone: Optional[str] = None) -> List[Dict[str, Any]]:
        return self.reward_repo.list_transactions(restaurant_id, customer_phone)

reward_service = RewardService()
