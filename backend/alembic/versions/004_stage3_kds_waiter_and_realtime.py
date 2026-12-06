"""Stage 3 Kitchen Display System, Waiter Registry, Service Calls & Audit History

Revision ID: 004_stage3_kds_waiter_and_realtime
Revises: 003_stage2_operations_and_ordering
Create Date: 2026-12-01 05:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "004_stage3_kds_waiter_and_realtime"
down_revision: Union[str, None] = "003_stage2_operations_and_ordering"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Waiters: add branch scoping, Argon2id pin_hash, and composite restaurant+code index
    with op.batch_alter_table("waiters") as batch_op:
        batch_op.add_column(sa.Column("branch_id", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("pin_hash", sa.String(length=256), nullable=True))

    op.create_index("ix_waiters_branch_id", "waiters", ["branch_id"])
    op.create_index(
        "ix_waiters_rest_code", "waiters", ["restaurant_id", "employee_code"]
    )

    # 2. Restaurant Settings: Kitchen Display Terminal PIN hash (Argon2id)
    with op.batch_alter_table("restaurant_settings") as batch_op:
        batch_op.add_column(
            sa.Column("kds_pin_hash", sa.String(length=256), nullable=True)
        )

    # 3. Persistent Table Service Buzzer Calls
    op.create_table(
        "service_calls",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("restaurant_id", sa.String(length=64), nullable=False),
        sa.Column("branch_id", sa.String(length=64), nullable=True),
        sa.Column("table_id", sa.String(length=36), nullable=True),
        sa.Column("table_number", sa.String(length=32), nullable=False),
        sa.Column(
            "service_type", sa.String(length=32), server_default="waiter", nullable=False
        ),
        sa.Column("notes", sa.String(length=256), nullable=True),
        sa.Column(
            "status", sa.String(length=32), server_default="pending", nullable=False
        ),
        sa.Column("resolved_by_waiter_id", sa.String(length=64), nullable=True),
        sa.Column("resolved_by_waiter_name", sa.String(length=128), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "is_deleted", sa.Boolean(), server_default=sa.false(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["restaurant_id"], ["restaurants.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(
            ["table_id"], ["restaurant_tables.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_service_calls_restaurant_id", "service_calls", ["restaurant_id"])
    op.create_index("ix_service_calls_branch_id", "service_calls", ["branch_id"])
    op.create_index("ix_service_calls_table_id", "service_calls", ["table_id"])
    op.create_index("ix_service_calls_status", "service_calls", ["status"])
    op.create_index(
        "ix_service_calls_rest_status", "service_calls", ["restaurant_id", "status"]
    )
    op.create_index("ix_service_calls_is_deleted", "service_calls", ["is_deleted"])

    # 4. Order Status Transition Audit History
    op.create_table(
        "order_status_history",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("order_id", sa.String(length=36), nullable=False),
        sa.Column("restaurant_id", sa.String(length=64), nullable=False),
        sa.Column("from_status", sa.String(length=32), nullable=True),
        sa.Column("to_status", sa.String(length=32), nullable=False),
        sa.Column("actor_uid", sa.String(length=128), nullable=True),
        sa.Column("actor_role", sa.String(length=32), nullable=True),
        sa.Column("actor_name", sa.String(length=128), nullable=True),
        sa.Column("note", sa.String(length=256), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "is_deleted", sa.Boolean(), server_default=sa.false(), nullable=False
        ),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["restaurant_id"], ["restaurants.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_order_status_history_order_id", "order_status_history", ["order_id"]
    )
    op.create_index(
        "ix_order_status_history_restaurant_id",
        "order_status_history",
        ["restaurant_id"],
    )
    op.create_index(
        "ix_order_status_history_is_deleted", "order_status_history", ["is_deleted"]
    )


def downgrade() -> None:
    op.drop_index("ix_order_status_history_is_deleted", table_name="order_status_history")
    op.drop_index("ix_order_status_history_restaurant_id", table_name="order_status_history")
    op.drop_index("ix_order_status_history_order_id", table_name="order_status_history")
    op.drop_table("order_status_history")

    op.drop_index("ix_service_calls_is_deleted", table_name="service_calls")
    op.drop_index("ix_service_calls_rest_status", table_name="service_calls")
    op.drop_index("ix_service_calls_status", table_name="service_calls")
    op.drop_index("ix_service_calls_table_id", table_name="service_calls")
    op.drop_index("ix_service_calls_branch_id", table_name="service_calls")
    op.drop_index("ix_service_calls_restaurant_id", table_name="service_calls")
    op.drop_table("service_calls")

    with op.batch_alter_table("restaurant_settings") as batch_op:
        batch_op.drop_column("kds_pin_hash")

    op.drop_index("ix_waiters_rest_code", table_name="waiters")
    op.drop_index("ix_waiters_branch_id", table_name="waiters")
    with op.batch_alter_table("waiters") as batch_op:
        batch_op.drop_column("pin_hash")
        batch_op.drop_column("branch_id")
