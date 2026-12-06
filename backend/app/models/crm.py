"""
SQLAlchemy 2 models for CRM, Promo Codes, and Discount Rules.
"""

try:
    from sqlalchemy import Column, String, Boolean, Integer
    from app.database.session import Base
    from app.models.base import TenantScopedMixin

    class PromoCodeModel(Base, TenantScopedMixin):
        __tablename__ = "promo_codes"

        code = Column(String(32), nullable=False, index=True)
        description = Column(String(256), nullable=True)
        discount_type = Column(String(16), default="percentage", nullable=False) # 'percentage' or 'flat_paise'
        discount_value = Column(Integer, nullable=False) # e.g. 20 (for 20%) or 5000 (for ₹50 flat)
        min_order_paise = Column(Integer, default=0, nullable=False) # e.g. 40000 = ₹400
        max_discount_paise = Column(Integer, nullable=True) # e.g. 15000 = ₹150 cap
        usage_limit = Column(Integer, nullable=True)
        times_used = Column(Integer, default=0, nullable=False)
        is_active = Column(Boolean, default=True, nullable=False)

except ImportError:
    class PromoCodeModel:  # type: ignore
        pass
