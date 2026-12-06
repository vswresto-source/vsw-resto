"""
SQLAlchemy 2 models for Multi-Tenant Restaurant, Branches, and Staff Members.
"""

try:
    from sqlalchemy import Column, String, Boolean, Float, Integer, ForeignKey, Text
    from sqlalchemy.orm import relationship
    from app.database.session import Base
    from app.models.base import BaseModelMixin, TenantScopedMixin

    class Restaurant(Base, BaseModelMixin):
        __tablename__ = "restaurants"

        name = Column(String(128), nullable=False)
        tagline = Column(String(256), nullable=True)
        owner_id = Column(String(128), nullable=False, index=True) # Firebase UID
        owner_email = Column(String(128), nullable=False)
        phone = Column(String(20), nullable=False)
        address = Column(Text, nullable=False)
        city = Column(String(64), nullable=False)
        state = Column(String(64), nullable=False)
        pin_code = Column(String(10), nullable=False)
        currency = Column(String(8), default="INR", nullable=False)
        gst_percentage = Column(Float, default=5.0, nullable=False)
        phonepe_upi_vpa = Column(String(128), nullable=True)
        phonepe_merchant_id = Column(String(128), nullable=True)
        is_active = Column(Boolean, default=True, nullable=False)
        is_demo = Column(Boolean, default=False, nullable=False)

        # Relationships
        branches = relationship("Branch", back_populates="restaurant", cascade="all, delete-orphan")
        members = relationship("RestaurantMember", back_populates="restaurant", cascade="all, delete-orphan")

    class Branch(Base, BaseModelMixin):
        __tablename__ = "branches"

        restaurant_id = Column(String(64), ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
        name = Column(String(128), nullable=False)
        branch_code = Column(String(32), nullable=False)
        phone = Column(String(20), nullable=False)
        address = Column(Text, nullable=False)
        is_main_branch = Column(Boolean, default=False, nullable=False)
        is_active = Column(Boolean, default=True, nullable=False)

        restaurant = relationship("Restaurant", back_populates="branches")

    class RestaurantMember(Base, BaseModelMixin):
        __tablename__ = "restaurant_members"

        user_id = Column(String(128), nullable=False, index=True) # Firebase UID
        user_email = Column(String(128), nullable=False)
        restaurant_id = Column(String(64), ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
        branch_id = Column(String(64), nullable=True, index=True)
        role = Column(String(32), default="staff", nullable=False) # owner, manager, cashier, kitchen, waiter
        is_active = Column(Boolean, default=True, nullable=False)

        restaurant = relationship("Restaurant", back_populates="members")

except ImportError:
    class Restaurant:  # type: ignore
        pass

    class Branch:  # type: ignore
        pass

    class RestaurantMember:  # type: ignore
        pass
