"""Stage 2 Core Operations Schema Parity and Indexes

Revision ID: 003_stage2_operations_and_ordering
Revises: 002_stage1_auth_and_tenancy
Create Date: 2026-12-01 03:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "003_stage2_operations_and_ordering"
down_revision: Union[str, None] = "002_stage1_auth_and_tenancy"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Menu Items stock tracking columns (sync ORM with DB)
    op.add_column(
        "menu_items",
        sa.Column("is_low_stock", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.add_column(
        "menu_items",
        sa.Column("stock_count", sa.Integer(), nullable=True),
    )
    op.create_index(
        "ix_menu_items_rest_avail", "menu_items", ["restaurant_id", "is_available"]
    )

    # 2. Restaurant Tables branch scoping
    op.add_column(
        "restaurant_tables",
        sa.Column("branch_id", sa.String(length=64), nullable=True),
    )
    op.create_index("ix_restaurant_tables_branch_id", "restaurant_tables", ["branch_id"])
    op.create_index(
        "ix_tables_rest_branch", "restaurant_tables", ["restaurant_id", "branch_id"]
    )

    # 3. Orders branch scoping, waiter assignment, and serving timestamps
    op.add_column(
        "orders",
        sa.Column("branch_id", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "orders",
        sa.Column("assigned_waiter_id", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "orders",
        sa.Column("assigned_waiter_name", sa.String(length=128), nullable=True),
    )
    op.add_column(
        "orders",
        sa.Column("picked_up_by_waiter_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "orders",
        sa.Column("served_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_orders_branch_id", "orders", ["branch_id"])
    op.create_index("ix_orders_assigned_waiter_id", "orders", ["assigned_waiter_id"])
    op.create_index(
        "ix_orders_restaurant_created", "orders", ["restaurant_id", "created_at"]
    )


def downgrade() -> None:
    op.drop_index("ix_orders_restaurant_created", table_name="orders")
    op.drop_index("ix_orders_assigned_waiter_id", table_name="orders")
    op.drop_index("ix_orders_branch_id", table_name="orders")
    op.drop_column("orders", "served_at")
    op.drop_column("orders", "picked_up_by_waiter_at")
    op.drop_column("orders", "assigned_waiter_name")
    op.drop_column("orders", "assigned_waiter_id")
    op.drop_column("orders", "branch_id")

    op.drop_index("ix_tables_rest_branch", table_name="restaurant_tables")
    op.drop_index("ix_restaurant_tables_branch_id", table_name="restaurant_tables")
    op.drop_column("restaurant_tables", "branch_id")

    op.drop_index("ix_menu_items_rest_avail", table_name="menu_items")
    op.drop_column("menu_items", "stock_count")
    op.drop_column("menu_items", "is_low_stock")
