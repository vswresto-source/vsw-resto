"""
SQLAlchemy 2 models for Waiter Staff and Floor Service Tracking.
"""

try:
    from sqlalchemy import Column, String, Boolean, Integer, ForeignKey, Text
    from app.database.session import Base
    from app.models.base import TenantScopedMixin

    class WaiterModel(Base, TenantScopedMixin):
        __tablename__ = "waiters"

        name = Column(String(128), nullable=False)
        phone = Column(String(20), nullable=False)
        employee_code = Column(String(32), nullable=False, index=True)
        assigned_sections = Column(String(256), nullable=True) # e.g. "Main Hall, Garden Patio"
        is_active = Column(Boolean, default=True, nullable=False)
        total_orders_served = Column(Integer, default=0, nullable=False)

except ImportError:
    class WaiterModel:  # type: ignore
        pass
