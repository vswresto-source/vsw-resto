"""
SQLAlchemy 2 models for Restaurant Orders and Order Items.
"""

from sqlalchemy import (
    Column,
    String,
    Integer,
    Boolean,
    Text,
    ForeignKey,
    DateTime,
)
from sqlalchemy.orm import relationship

from app.database.session import Base
from app.models.base import TenantScopedMixin, BaseModelMixin


class Order(Base, TenantScopedMixin):
    __tablename__ = "orders"

    # Branch and waiter assignment (Migration 003)
    branch_id = Column(String(64), nullable=True)
    assigned_waiter_id = Column(String(64), nullable=True)
    assigned_waiter_name = Column(String(128), nullable=True)
    picked_up_by_waiter_at = Column(DateTime(timezone=True), nullable=True)
    served_at = Column(DateTime(timezone=True), nullable=True)

    # Order details
    order_number = Column(String(32), nullable=False, index=True)
    table_id = Column(
        String(36),
        ForeignKey("restaurant_tables.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    table_number = Column(String(32), nullable=False)
    qr_token = Column(String(64), nullable=False)
    customer_session_token = Column(String(64), nullable=False, index=True)
    customer_name = Column(String(128), nullable=True)
    customer_phone = Column(String(20), nullable=True, index=True)
    item_count = Column(Integer, default=0, nullable=False)

    # Strict integer paise arithmetic
    subtotal_paise = Column(Integer, default=0, nullable=False)
    gst_paise = Column(Integer, default=0, nullable=False)
    total_paise = Column(Integer, default=0, nullable=False)
    currency = Column(String(8), default="INR", nullable=False)

    # Status and workflow
    status = Column(
        String(32),
        default="pending",
        nullable=False,
        index=True,
    )
    payment_status = Column(
        String(32),
        default="counter_unpaid",
        nullable=False,
        index=True,
    )
    payment_method = Column(String(32), nullable=True)
    upi_transaction_id = Column(String(128), nullable=True)
    customer_notes = Column(Text, nullable=True)
    cancellation_reason = Column(String(256), nullable=True)

    # Rewards and Coins
    coins_redeemed = Column(Integer, default=0, nullable=False)
    coin_discount_paise = Column(Integer, default=0, nullable=False)
    coins_earned = Column(Integer, default=0, nullable=False)
    coins_credited = Column(Boolean, default=False, nullable=False)

    # Relationships
    items = relationship(
        "OrderItem",
        back_populates="order",
        cascade="all, delete-orphan",
    )


class OrderItem(Base, BaseModelMixin):
    __tablename__ = "order_items"

    order_id = Column(
        String(36),
        ForeignKey("orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    menu_item_id = Column(
        String(36),
        ForeignKey("menu_items.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    name = Column(String(128), nullable=False)
    price_paise = Column(Integer, nullable=False)
    quantity = Column(Integer, default=1, nullable=False)
    subtotal_paise = Column(Integer, nullable=False)
    is_veg = Column(Boolean, default=True, nullable=False)
    notes = Column(String(256), nullable=True)

    order = relationship("Order", back_populates="items")


class OrderStatusHistoryModel(Base, BaseModelMixin):
    """Immutable audit trail for order workflow status transitions."""

    __tablename__ = "order_status_history"

    order_id = Column(
        String(36),
        ForeignKey("orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    restaurant_id = Column(
        String(64),
        ForeignKey("restaurants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    from_status = Column(String(32), nullable=True)
    to_status = Column(String(32), nullable=False)
    actor_uid = Column(String(128), nullable=True)
    actor_role = Column(String(32), nullable=True)
    actor_name = Column(String(128), nullable=True)
    note = Column(String(256), nullable=True)