"""
SQLAlchemy 2 models for Customer Dine-In Orders and Order Line Items.
"""

try:
    from sqlalchemy import Column, String, Boolean, Integer, ForeignKey, Text
    from sqlalchemy.orm import relationship
    from app.database.session import Base
    from app.models.base import TenantScopedMixin, BaseModelMixin

    class Order(Base, TenantScopedMixin):
        __tablename__ = "orders"

        order_number = Column(String(32), nullable=False, index=True)
        table_id = Column(String(36), ForeignKey("restaurant_tables.id", ondelete="RESTRICT"), nullable=False, index=True)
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
        status = Column(String(32), default="pending", nullable=False, index=True) # pending, accepted, preparing, ready, served, rejected, cancelled
        payment_status = Column(String(32), default="counter_unpaid", nullable=False, index=True) # counter_unpaid, counter_collected, phonepe_upi_paid
        payment_method = Column(String(32), nullable=True) # phonepe_upi, counter_cash, counter_card, counter_upi
        upi_transaction_id = Column(String(128), nullable=True)
        customer_notes = Column(Text, nullable=True)
        cancellation_reason = Column(String(256), nullable=True)

        # Rewards & Coins Module integration
        coins_redeemed = Column(Integer, default=0, nullable=False)
        coin_discount_paise = Column(Integer, default=0, nullable=False)
        coins_earned = Column(Integer, default=0, nullable=False)
        coins_credited = Column(Boolean, default=False, nullable=False)

        items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")

    class OrderItem(Base, BaseModelMixin):
        __tablename__ = "order_items"

        order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
        menu_item_id = Column(String(36), ForeignKey("menu_items.id", ondelete="RESTRICT"), nullable=False, index=True)
        name = Column(String(128), nullable=False)
        price_paise = Column(Integer, nullable=False)
        quantity = Column(Integer, default=1, nullable=False)
        subtotal_paise = Column(Integer, nullable=False)
        is_veg = Column(Boolean, default=True, nullable=False)
        notes = Column(String(256), nullable=True)

        order = relationship("Order", back_populates="items")

except ImportError:
    class Order:  # type: ignore
        pass

    class OrderItem:  # type: ignore
        pass
