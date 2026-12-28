"""
SQLAlchemy 2 models for Stage 1 Authentication, Sessions, RBAC, Audit Logs,
Platform Settings, and Email OTP verification.
"""

from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database.session import Base
from app.models.base import BaseModelMixin


class User(Base, BaseModelMixin):
    """Canonical user identity synchronized with Firebase Authentication UID."""

    __tablename__ = "users"

    firebase_uid = Column(String(128), unique=True, nullable=False, index=True)
    email = Column(String(160), unique=True, nullable=False, index=True)
    email_verified = Column(Boolean, default=False, nullable=False)
    display_name = Column(String(128), nullable=True)
    phone = Column(String(24), nullable=True)
    is_super_admin = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    last_login_at = Column(DateTime(timezone=True), nullable=True)

    sessions = relationship(
        "UserSession", back_populates="user", cascade="all, delete-orphan"
    )


class UserSession(Base, BaseModelMixin):
    """Persistent backend user session bound to a verified token digest."""

    __tablename__ = "user_sessions"

    user_id = Column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    firebase_uid = Column(String(128), nullable=False, index=True)
    token_hash = Column(String(128), nullable=False, index=True)
    active_restaurant_id = Column(String(64), nullable=True, index=True)
    ip_address = Column(String(64), nullable=True)
    user_agent = Column(String(256), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False, index=True)

    user = relationship("User", back_populates="sessions")


class Role(Base, BaseModelMixin):
    """RBAC system role catalog (super_admin, owner, manager, waiter, kitchen, cashier)."""

    __tablename__ = "roles"

    code = Column(String(32), unique=True, nullable=False, index=True)
    name = Column(String(64), nullable=False)
    description = Column(String(256), nullable=True)
    is_system = Column(Boolean, default=True, nullable=False)


class Permission(Base, BaseModelMixin):
    """Granular permission catalog."""

    __tablename__ = "permissions"

    code = Column(String(64), unique=True, nullable=False, index=True)
    module = Column(String(32), nullable=False, index=True)
    description = Column(String(256), nullable=True)


class RolePermission(Base, BaseModelMixin):
    """Mapping between roles and permissions."""

    __tablename__ = "role_permissions"

    role_id = Column(
        String(36), ForeignKey("roles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    permission_id = Column(
        String(36),
        ForeignKey("permissions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    __table_args__ = (
        UniqueConstraint("role_id", "permission_id", name="uq_role_permission"),
    )


class AuditLog(Base, BaseModelMixin):
    """Immutable security, RBAC, and tenant admin audit trail."""

    __tablename__ = "audit_logs"

    actor_uid = Column(String(128), nullable=True, index=True)
    actor_email = Column(String(160), nullable=True)
    restaurant_id = Column(String(64), nullable=True, index=True)
    action = Column(String(64), nullable=False, index=True)
    target_type = Column(String(64), nullable=True)
    target_id = Column(String(128), nullable=True)
    ip_address = Column(String(64), nullable=True)
    metadata_json = Column(Text, nullable=True)

    __table_args__ = (
        Index("ix_audit_logs_restaurant_action", "restaurant_id", "action"),
    )


class PlatformSetting(Base, BaseModelMixin):
    """Global SaaS configuration parameters managed by Super Admin."""

    __tablename__ = "platform_settings"

    setting_key = Column(String(64), unique=True, nullable=False, index=True)
    setting_value_json = Column(Text, nullable=False)
    description = Column(String(256), nullable=True)
    updated_by = Column(String(128), nullable=True)


class AuthOtp(Base, BaseModelMixin):
    """
    Short-lived email verification code.

    The raw code is never stored; only its digest (via app.core.security.digest_token)
    is persisted. Inherits id (UUID string), created_at, updated_at, and is_deleted
    from BaseModelMixin, consistent with every other model in this module.
    """

    __tablename__ = "auth_otps"

    email = Column(String(160), nullable=False, index=True)
    code_hash = Column(String(128), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    attempts = Column(Integer, nullable=False, default=0, server_default="0")
    max_attempts = Column(Integer, nullable=False, default=5, server_default="5")
    consumed_at = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("ix_auth_otps_email_created", "email", "created_at"),
    )