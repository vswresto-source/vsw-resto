"""
SQLAlchemy 2 models for Customer Profiles and Dining History.
"""

try:
    from sqlalchemy import Column, String, Integer, DateTime
    from app.database.session import Base
    from app.models.base import TenantScopedMixin

    class CustomerModel(Base, TenantScopedMixin):
        __tablename__ = "customers"

        phone = Column(String(20), nullable=False, index=True)
        name = Column(String(128), nullable=True)
        email = Column(String(128), nullable=True)
        total_visits = Column(Integer, default=1, nullable=False)
        lifetime_spend_paise = Column(Integer, default=0, nullable=False)
        favorite_dishes = Column(String(512), nullable=True)
        last_visit_at = Column(String(64), nullable=True)

except ImportError:
    class CustomerModel:  # type: ignore
        pass
