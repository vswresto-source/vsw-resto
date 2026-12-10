"""
SQLAlchemy 2 models for multi-tenant restaurants, branches,
restaurant members, and restaurant-specific settings.
"""

from sqlalchemy import (
    Column,
    String,
    Boolean,
    Float,
    ForeignKey,
    Text,
    Integer,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database.session import Base
from app.models.base import BaseModelMixin


class Restaurant(Base, BaseModelMixin):
    __tablename__ = "restaurants"

    name = Column(String(128), nullable=False)
    tagline = Column(String(256), nullable=True)

    owner_id = Column(String(128), nullable=False, index=True)
    owner_email = Column(String(128), nullable=False)
    owner_name = Column(String(128), nullable=True)

    phone = Column(String(20), nullable=False)
    address = Column(Text, nullable=False)
    city = Column(String(64), nullable=False)
    state = Column(String(64), nullable=False)
    pin_code = Column(String(10), nullable=False)

    gstin = Column(String(20), nullable=True)
    fssai_license = Column(String(32), nullable=True)
    cuisine_type = Column(String(64), nullable=True)
    outlet_type = Column(String(32), nullable=True)
    payment_policy = Column(String(32), default="hybrid", nullable=False)

    currency = Column(String(8), default="INR", nullable=False)
    gst_percentage = Column(Float, default=5.0, nullable=False)

    phonepe_upi_vpa = Column(String(128), nullable=True)
    phonepe_merchant_id = Column(String(128), nullable=True)

    is_active = Column(Boolean, default=True, nullable=False)
    is_demo = Column(Boolean, default=False, nullable=False)

    branches = relationship(
        "Branch",
        back_populates="restaurant",
        cascade="all, delete-orphan",
    )
    members = relationship(
        "RestaurantMember",
        back_populates="restaurant",
        cascade="all, delete-orphan",
    )






class Branch(Base, BaseModelMixin):
    __tablename__ = "branches"

    restaurant_id = Column(
        String(64),
        ForeignKey("restaurants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name = Column(String(128), nullable=False)
    branch_code = Column(String(32), nullable=False)
    phone = Column(String(20), nullable=False)
    address = Column(Text, nullable=False)
    is_main_branch = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)

    restaurant = relationship("Restaurant", back_populates="branches")


class RestaurantMember(Base, BaseModelMixin):
    __tablename__ = "restaurant_members"

    user_id = Column(String(128), nullable=False, index=True)
    user_email = Column(String(128), nullable=False)
    display_name = Column(String(128), nullable=True)

    restaurant_id = Column(
        String(64),
        ForeignKey("restaurants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    branch_id = Column(String(64), nullable=True, index=True)
    role = Column(String(32), default="staff", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)

    restaurant = relationship("Restaurant", back_populates="members")


class RestaurantSetting(Base, BaseModelMixin):
    __tablename__ = "restaurant_settings"

    restaurant_id = Column(
        String(64),
        ForeignKey("restaurants.id", ondelete="CASCADE"),
        nullable=False,
    )

    timezone = Column(
        String(64),
        default="Asia/Kolkata",
        nullable=False,
    )
    auto_accept_orders = Column(Boolean, default=False, nullable=False)
    allow_customer_order_cancel = Column(Boolean, default=False, nullable=False)
    service_charge_percent = Column(Float, default=0.0, nullable=False)
    packaging_charge_paise = Column(Integer, default=0, nullable=False)
    kot_print_enabled = Column(Boolean, default=True, nullable=False)
    receipt_footer_note = Column(String(256), nullable=True)

    kds_pin_hash = Column(String(256), nullable=True)

    kot_auto_deduct_inventory = Column(Boolean, default=True, nullable=False)
    kot_deduction_stage = Column(
        String(32),
        default="on_accept",
        nullable=False,
    )
    auto_86_on_stockout = Column(Boolean, default=True, nullable=False)

    __table_args__ = (
        UniqueConstraint("restaurant_id"),
    )
