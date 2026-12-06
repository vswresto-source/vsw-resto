"""
SQLAlchemy 2 models for Restaurant Tables and Secure QR Tokens.
"""

try:
    from sqlalchemy import Column, String, Boolean, Integer
    from app.database.session import Base
    from app.models.base import TenantScopedMixin

    class RestaurantTable(Base, TenantScopedMixin):
        __tablename__ = "restaurant_tables"

        table_number = Column(String(32), nullable=False)
        capacity = Column(Integer, default=4, nullable=False)
        qr_token = Column(String(64), nullable=False, unique=True, index=True) # Unguessable token
        section = Column(String(64), default="Main Dining", nullable=False)
        is_active = Column(Boolean, default=True, nullable=False)

except ImportError:
    class RestaurantTable:  # type: ignore
        pass
