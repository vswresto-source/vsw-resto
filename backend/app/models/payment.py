"""
SQLAlchemy 2 models for Payment Records, Gateways, and Idempotent Ledger Hooks.
"""

try:
    from sqlalchemy import Column, String, Integer, ForeignKey, Text
    from app.database.session import Base
    from app.models.base import TenantScopedMixin

    class PaymentRecord(Base, TenantScopedMixin):
        __tablename__ = "payment_records"

        order_id = Column(String(36), ForeignKey("orders.id", ondelete="RESTRICT"), nullable=False, unique=True, index=True)
        idempotency_key = Column(String(128), nullable=False, unique=True, index=True)
        amount_paise = Column(Integer, nullable=False)
        currency = Column(String(8), default="INR", nullable=False)
        provider = Column(String(32), default="phonepe", nullable=False) # phonepe, cash, card, counter_upi
        provider_transaction_id = Column(String(128), nullable=True, index=True)
        provider_response_code = Column(String(64), nullable=True)
        status = Column(String(32), default="PENDING", nullable=False, index=True) # PENDING, SUCCESS, FAILED, REFUNDED
        raw_gateway_payload = Column(Text, nullable=True)

except ImportError:
    class PaymentRecord:  # type: ignore
        pass
