"""
SQLAlchemy 2 models for Rewards & Coins Module:
Reward Configuration, Customer Wallet, and Double-Entry Transaction Ledger.
"""

try:
    from sqlalchemy import Column, String, Boolean, Integer, UniqueConstraint, Text
    from app.database.session import Base
    from app.models.base import TenantScopedMixin, BaseModelMixin

    class RewardConfigModel(Base, TenantScopedMixin):
        __tablename__ = "reward_configs"

        is_enabled = Column(Boolean, default=True, nullable=False)
        reward_rate_percent = Column(Integer, default=5, nullable=False)
        coin_value_paise = Column(Integer, default=100, nullable=False) # e.g. 100 paise = ₹1.00
        min_bill_amount_paise = Column(Integer, default=10000, nullable=False) # e.g. ₹100 min
        max_coins_per_order = Column(Integer, default=250, nullable=False)
        max_redeem_percent = Column(Integer, default=30, nullable=False)
        min_coins_to_redeem = Column(Integer, default=10, nullable=False)
        coin_expiry_days = Column(Integer, default=90, nullable=False)

    class CustomerWalletModel(Base, TenantScopedMixin):
        __tablename__ = "customer_wallets"

        customer_phone = Column(String(20), nullable=False, index=True)
        customer_name = Column(String(128), nullable=True)
        available_coins = Column(Integer, default=0, nullable=False)
        lifetime_coins_earned = Column(Integer, default=0, nullable=False)
        lifetime_coins_redeemed = Column(Integer, default=0, nullable=False)
        lifetime_savings_paise = Column(Integer, default=0, nullable=False)

        __table_args__ = (
            UniqueConstraint("restaurant_id", "customer_phone", name="uq_tenant_customer_wallet"),
        )

    class RewardLedgerTransactionModel(Base, TenantScopedMixin):
        __tablename__ = "reward_ledger_transactions"

        customer_phone = Column(String(20), nullable=False, index=True)
        order_id = Column(String(36), nullable=True, index=True)
        idempotency_key = Column(String(128), nullable=False, unique=True, index=True)
        transaction_type = Column(String(32), nullable=False, index=True) # EARN, REDEEM, REFUND_REVERSAL, EXPIRY_ADJUSTMENT
        coins = Column(Integer, nullable=False) # Positive for credit, negative for debit
        coin_value_paise = Column(Integer, nullable=False)
        equivalent_paise = Column(Integer, nullable=False)
        balance_before = Column(Integer, nullable=False)
        balance_after = Column(Integer, nullable=False)
        note = Column(Text, nullable=True)
        verified_by = Column(String(64), default="system", nullable=False)

except ImportError:
    class RewardConfigModel:  # type: ignore
        pass

    class CustomerWalletModel:  # type: ignore
        pass

    class RewardLedgerTransactionModel:  # type: ignore
        pass
