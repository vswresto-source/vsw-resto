"""add auth_otps table

Revision ID: d778ce9ad23d
Revises: 005_kot_inventory_auto_calc
Create Date: 2026-12-20 11:27:44.515032+00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "d778ce9ad23d"
down_revision: Union[str, None] = "005_kot_inventory_auto_calc"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "auth_otps",
        sa.Column("email", sa.String(length=160), nullable=False),
        sa.Column("code_hash", sa.String(length=128), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("max_attempts", sa.Integer(), server_default="5", nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("is_deleted", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_auth_otps_email", "auth_otps", ["email"], unique=False)
    op.create_index("ix_auth_otps_email_created", "auth_otps", ["email", "created_at"], unique=False)
    op.create_index("ix_auth_otps_id", "auth_otps", ["id"], unique=False)
    op.create_index("ix_auth_otps_is_deleted", "auth_otps", ["is_deleted"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_auth_otps_is_deleted", table_name="auth_otps")
    op.drop_index("ix_auth_otps_id", table_name="auth_otps")
    op.drop_index("ix_auth_otps_email_created", table_name="auth_otps")
    op.drop_index("ix_auth_otps_email", table_name="auth_otps")
    op.drop_table("auth_otps")
