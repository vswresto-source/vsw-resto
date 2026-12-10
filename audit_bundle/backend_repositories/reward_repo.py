"""
Double-Entry Coin Ledger and Customer Wallet Repository.
Enforces non-negative balances, transaction history, and idempotent credits.
"""

import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any
from app.core.exceptions import RewardInvariantException

class RewardRepository:
    """Manages customer coin wallets and append-only ledger transaction journal."""

    def __init__(self):
        # (restaurant_id, phone) -> wallet record
        self._wallets: Dict[str, Dict[str, Any]] = {}
        # list of immutable ledger entries
        self._ledger: List[Dict[str, Any]] = []
        # (restaurant_id, order_id, entry_type) -> processed boolean (for duplicate credit prevention)
        self._idempotent_credits: set[str] = set()
        self._seed_demo_wallets()

    def _seed_demo_wallets(self):
        demo_rest = "rest_demo_annapurna"
        demo_phone = "+91 98450 12345"
        key = f"{demo_rest}:{demo_phone}"

        self._wallets[key] = {
            "restaurant_id": demo_rest,
            "customer_phone": demo_phone,
            "balance": 150,
            "lifetime_earned": 250,
            "lifetime_redeemed": 100,
        }

        self._ledger.append({
            "id": "tx_seed_01",
            "restaurant_id": demo_rest,
            "customer_phone": demo_phone,
            "entry_type": "CREDIT",
            "amount": 250,
            "balance_after": 250,
            "reference_id": "seed_welcome_bonus",
            "description": "Welcome bonus & previous dine-in rewards",
            "created_at": datetime.now(timezone.utc).isoformat(),
        })

    def get_wallet(self, restaurant_id: str, customer_phone: str) -> Dict[str, Any]:
        key = f"{restaurant_id}:{customer_phone}"
        wallet = self._wallets.get(key)
        if not wallet:
            wallet = {
                "restaurant_id": restaurant_id,
                "customer_phone": customer_phone,
                "balance": 0,
                "lifetime_earned": 0,
                "lifetime_redeemed": 0,
            }
            self._wallets[key] = wallet
        return dict(wallet)

    def credit_coins(
        self,
        restaurant_id: str,
        customer_phone: str,
        amount: int,
        reference_id: str,
        description: str = "Coins credited",
    ) -> Dict[str, Any]:
        """Idempotently credits coins after verified order payment."""
        if amount <= 0:
            raise RewardInvariantException("Credit amount must be greater than zero.")

        dedup_key = f"{restaurant_id}:{reference_id}:CREDIT"
        if dedup_key in self._idempotent_credits:
            # Already credited
            wallet = self.get_wallet(restaurant_id, customer_phone)
            return {"wallet": wallet, "already_processed": True}

        key = f"{restaurant_id}:{customer_phone}"
        wallet = self.get_wallet(restaurant_id, customer_phone)
        new_balance = wallet["balance"] + amount

        wallet["balance"] = new_balance
        wallet["lifetime_earned"] += amount
        self._wallets[key] = wallet

        tx_id = f"tx_{uuid.uuid4().hex[:12]}"
        tx_record = {
            "id": tx_id,
            "restaurant_id": restaurant_id,
            "customer_phone": customer_phone,
            "entry_type": "CREDIT",
            "amount": amount,
            "balance_after": new_balance,
            "reference_id": reference_id,
            "description": description,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._ledger.append(tx_record)
        self._idempotent_credits.add(dedup_key)

        return {"wallet": wallet, "transaction": tx_record, "already_processed": False}

    def redeem_coins(
        self,
        restaurant_id: str,
        customer_phone: str,
        amount: int,
        reference_id: str,
        description: str = "Coins redeemed on bill",
    ) -> Dict[str, Any]:
        """Redeems previously earned coins, ensuring balance never drops below zero."""
        if amount <= 0:
            raise RewardInvariantException("Redeem amount must be greater than zero.")

        key = f"{restaurant_id}:{customer_phone}"
        wallet = self.get_wallet(restaurant_id, customer_phone)
        if wallet["balance"] < amount:
            raise RewardInvariantException(
                f"Insufficient coin balance. Current balance is {wallet['balance']} coins; requested {amount} coins."
            )

        new_balance = wallet["balance"] - amount
        wallet["balance"] = new_balance
        wallet["lifetime_redeemed"] += amount
        self._wallets[key] = wallet

        tx_id = f"tx_{uuid.uuid4().hex[:12]}"
        tx_record = {
            "id": tx_id,
            "restaurant_id": restaurant_id,
            "customer_phone": customer_phone,
            "entry_type": "DEBIT",
            "amount": amount,
            "balance_after": new_balance,
            "reference_id": reference_id,
            "description": description,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._ledger.append(tx_record)

        return {"wallet": wallet, "transaction": tx_record}

    def list_transactions(self, restaurant_id: str, customer_phone: Optional[str] = None) -> List[Dict[str, Any]]:
        results = []
        for tx in self._ledger:
            if tx["restaurant_id"] != restaurant_id:
                continue
            if customer_phone and tx["customer_phone"] != customer_phone:
                continue
            results.append(tx)
        return sorted(results, key=lambda x: x["created_at"], reverse=True)

reward_repository = RewardRepository()
