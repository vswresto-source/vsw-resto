"""
SQLAlchemy 2 models for Menu Categories and Menu Items with strict integer paise.
"""

try:
    from sqlalchemy import Column, String, Boolean, Integer, ForeignKey, Text
    from sqlalchemy.orm import relationship
    from app.database.session import Base
    from app.models.base import TenantScopedMixin

    class MenuCategory(Base, TenantScopedMixin):
        __tablename__ = "menu_categories"

        name = Column(String(128), nullable=False)
        description = Column(String(256), nullable=True)
        sort_order = Column(Integer, default=0, nullable=False)
        is_active = Column(Boolean, default=True, nullable=False)

        items = relationship("MenuItem", back_populates="category", cascade="all, delete-orphan")

    class MenuItem(Base, TenantScopedMixin):
        __tablename__ = "menu_items"

        category_id = Column(String(36), ForeignKey("menu_categories.id", ondelete="CASCADE"), nullable=False, index=True)
        name = Column(String(128), nullable=False)
        description = Column(Text, nullable=True)
        price_paise = Column(Integer, nullable=False) # Strict integer paise (e.g. 15000 = ₹150)
        is_veg = Column(Boolean, default=True, nullable=False)
        is_spicy = Column(Boolean, default=False, nullable=False)
        is_available = Column(Boolean, default=True, nullable=False)
        is_low_stock = Column(Boolean, default=False, nullable=False)
        stock_count = Column(Integer, nullable=True)
        image_url = Column(String(512), nullable=True)

        category = relationship("MenuCategory", back_populates="items")

except ImportError:
    class MenuCategory:  # type: ignore
        pass

    class MenuItem:  # type: ignore
        pass
