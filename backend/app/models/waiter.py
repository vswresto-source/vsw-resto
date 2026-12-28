
"""
SQLAlchemy 2 models for Waiter Staff, Floor Service Tracking, and Table Service Calls.
"""

from sqlalchemy import Column, String, Boolean, Integer, ForeignKey, DateTime, Index
from app.database.session import Base
from app.models.base import TenantScopedMixin


class WaiterModel(Base, TenantScopedMixin):
    __tablename__ = "waiters"

    # Branch and waiter authentication fields (Migration 004)
    branch_id = Column(String(64), nullable=True, index=True)
    pin_hash = Column(String(256), nullable=True)

    # Waiter profile
    name = Column(String(128), nullable=False)
    phone = Column(String(20), nullable=False)
    employee_code = Column(String(32), nullable=False, index=True)
    assigned_sections = Column(String(256), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    total_orders_served = Column(Integer, default=0, nullable=False)

    __table_args__ = (
        Index("ix_waiters_rest_code", "restaurant_id", "employee_code"),
    )


class ServiceCallModel(Base, TenantScopedMixin):
    """Persistent customer table buzzer requests (waiter, water, cutlery, bill)."""

    __tablename__ = "service_calls"

    branch_id = Column(String(64), ForeignKey("branches.id", ondelete="SET NULL"), nullable=True, index=True)
    table_id = Column(String(36), ForeignKey("restaurant_tables.id", ondelete="SET NULL"), nullable=True, index=True)
    table_number = Column(String(32), nullable=False)
    service_type = Column(String(32), default="waiter", nullable=False)
    notes = Column(String(256), nullable=True)
    status = Column(String(32), default="pending", nullable=False, index=True)
    resolved_by_waiter_id = Column(String(64), nullable=True)
    resolved_by_waiter_name = Column(String(128), nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("ix_service_calls_rest_status", "restaurant_id", "status"),
    )
