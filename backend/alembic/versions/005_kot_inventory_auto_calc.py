"""Stage 4 KOT & Inventory Auto-Calculation Settings

Revision ID: 005_kot_inventory_auto_calc
Revises: 004_stage3_kds_waiter_and_realtime
Create Date: 2026-12-02 06:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "005_kot_inventory_auto_calc"
down_revision: Union[str, None] = "004_stage3_kds_waiter_and_realtime"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("restaurant_settings") as batch_op:
        batch_op.add_column(
            sa.Column(
                "kot_auto_deduct_inventory",
                sa.Boolean(),
                server_default=sa.true(),
                nullable=False,
            )
        )
        batch_op.add_column(
            sa.Column(
                "kot_deduction_stage",
                sa.String(length=32),
                server_default="on_accept",
                nullable=False,
            )
        )
        batch_op.add_column(
            sa.Column(
                "auto_86_on_stockout",
                sa.Boolean(),
                server_default=sa.true(),
                nullable=False,
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("restaurant_settings") as batch_op:
        batch_op.drop_column("auto_86_on_stockout")
        batch_op.drop_column("kot_deduction_stage")
        batch_op.drop_column("kot_auto_deduct_inventory")
