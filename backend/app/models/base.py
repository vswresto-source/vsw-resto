"""
Base ORM model and mixins for SQLAlchemy 2.
Enforces UUID primary keys, UTC audit timestamps, soft deletes, and multi-tenant scoping.
"""

import uuid
from datetime import datetime, timezone
from typing import Any

try:
    from sqlalchemy import Column, String, DateTime, Boolean, ForeignKey
    from sqlalchemy.orm import declared_attr
    from app.database.session import Base

    def generate_uuid() -> str:
        return str(uuid.uuid4())

    def utc_now() -> datetime:
        return datetime.now(timezone.utc)

    class BaseModelMixin:
        """Common attributes for all models: UUID primary key and audit timestamps."""
        id = Column(String(36), primary_key=True, default=generate_uuid, index=True)
        created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
        updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)
        is_deleted = Column(Boolean, default=False, nullable=False, index=True)

    class TenantScopedMixin(BaseModelMixin):
        """Enforces tenant isolation with a non-nullable indexed restaurant_id."""
        @declared_attr
        def restaurant_id(cls):
            return Column(String(64), ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)

except ImportError:
    class BaseModelMixin:  # type: ignore
        pass

    class TenantScopedMixin:  # type: ignore
        pass
