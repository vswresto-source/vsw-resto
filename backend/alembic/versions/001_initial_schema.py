"""Initial database schema for VSW Restaurant OS

Revision ID: 001_initial_schema
Revises: 
Create Date: 2026-11-03 01:50:00.000000

"""
from typing import Sequence, Union
try:
    from alembic import op
    import sqlalchemy as sa
except ImportError:
    op = None  # type: ignore
    sa = None  # type: ignore

revision: str = '001_initial_schema'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Restaurants table
    op.create_table(
        'restaurants',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('name', sa.String(length=128), nullable=False),
        sa.Column('tagline', sa.String(length=256), nullable=True),
        sa.Column('owner_id', sa.String(length=128), nullable=False),
        sa.Column('owner_email', sa.String(length=128), nullable=False),
        sa.Column('phone', sa.String(length=20), nullable=False),
        sa.Column('address', sa.Text(), nullable=False),
        sa.Column('city', sa.String(length=64), nullable=False),
        sa.Column('state', sa.String(length=64), nullable=False),
        sa.Column('pin_code', sa.String(length=10), nullable=False),
        sa.Column('currency', sa.String(length=8), server_default='INR', nullable=False),
        sa.Column('gst_percentage', sa.Float(), server_default='5.0', nullable=False),
        sa.Column('phonepe_upi_vpa', sa.String(length=128), nullable=True),
        sa.Column('phonepe_merchant_id', sa.String(length=128), nullable=True),
        sa.Column('is_active', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('is_demo', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_deleted', sa.Boolean(), server_default='false', nullable=False),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_restaurants_owner_id', 'restaurants', ['owner_id'])

    # 2. Branches table
    op.create_table(
        'branches',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('restaurant_id', sa.String(length=64), nullable=False),
        sa.Column('name', sa.String(length=128), nullable=False),
        sa.Column('branch_code', sa.String(length=32), nullable=False),
        sa.Column('phone', sa.String(length=20), nullable=False),
        sa.Column('address', sa.Text(), nullable=False),
        sa.Column('is_main_branch', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('is_active', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_deleted', sa.Boolean(), server_default='false', nullable=False),
        sa.ForeignKeyConstraint(['restaurant_id'], ['restaurants.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_branches_restaurant_id', 'branches', ['restaurant_id'])

    # 3. Restaurant Members (Staff RBAC)
    op.create_table(
        'restaurant_members',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('user_id', sa.String(length=128), nullable=False),
        sa.Column('user_email', sa.String(length=128), nullable=False),
        sa.Column('restaurant_id', sa.String(length=64), nullable=False),
        sa.Column('branch_id', sa.String(length=64), nullable=True),
        sa.Column('role', sa.String(length=32), server_default='staff', nullable=False),
        sa.Column('is_active', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_deleted', sa.Boolean(), server_default='false', nullable=False),
        sa.ForeignKeyConstraint(['restaurant_id'], ['restaurants.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_members_user_id', 'restaurant_members', ['user_id'])
    op.create_index('ix_members_restaurant_id', 'restaurant_members', ['restaurant_id'])

    # 4. Menu Categories
    op.create_table(
        'menu_categories',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('restaurant_id', sa.String(length=64), nullable=False),
        sa.Column('name', sa.String(length=128), nullable=False),
        sa.Column('description', sa.String(length=256), nullable=True),
        sa.Column('sort_order', sa.Integer(), server_default='0', nullable=False),
        sa.Column('is_active', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_deleted', sa.Boolean(), server_default='false', nullable=False),
        sa.ForeignKeyConstraint(['restaurant_id'], ['restaurants.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_categories_restaurant_id', 'menu_categories', ['restaurant_id'])

    # 5. Menu Items (Integer Paise)
    op.create_table(
        'menu_items',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('restaurant_id', sa.String(length=64), nullable=False),
        sa.Column('category_id', sa.String(length=36), nullable=False),
        sa.Column('name', sa.String(length=128), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('price_paise', sa.Integer(), nullable=False),
        sa.Column('is_veg', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('is_spicy', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('is_available', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('image_url', sa.String(length=512), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_deleted', sa.Boolean(), server_default='false', nullable=False),
        sa.ForeignKeyConstraint(['restaurant_id'], ['restaurants.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['category_id'], ['menu_categories.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_menu_items_restaurant_id', 'menu_items', ['restaurant_id'])
    op.create_index('ix_menu_items_category_id', 'menu_items', ['category_id'])

    # 6. Restaurant Tables (QR Token)
    op.create_table(
        'restaurant_tables',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('restaurant_id', sa.String(length=64), nullable=False),
        sa.Column('table_number', sa.String(length=32), nullable=False),
        sa.Column('capacity', sa.Integer(), server_default='4', nullable=False),
        sa.Column('qr_token', sa.String(length=64), nullable=False),
        sa.Column('section', sa.String(length=64), server_default='Main Dining', nullable=False),
        sa.Column('is_active', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_deleted', sa.Boolean(), server_default='false', nullable=False),
        sa.ForeignKeyConstraint(['restaurant_id'], ['restaurants.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('qr_token')
    )
    op.create_index('ix_tables_restaurant_id', 'restaurant_tables', ['restaurant_id'])

    # 7. Orders
    op.create_table(
        'orders',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('restaurant_id', sa.String(length=64), nullable=False),
        sa.Column('order_number', sa.String(length=32), nullable=False),
        sa.Column('table_id', sa.String(length=36), nullable=False),
        sa.Column('table_number', sa.String(length=32), nullable=False),
        sa.Column('qr_token', sa.String(length=64), nullable=False),
        sa.Column('customer_session_token', sa.String(length=64), nullable=False),
        sa.Column('customer_name', sa.String(length=128), nullable=True),
        sa.Column('customer_phone', sa.String(length=20), nullable=True),
        sa.Column('item_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('subtotal_paise', sa.Integer(), server_default='0', nullable=False),
        sa.Column('gst_paise', sa.Integer(), server_default='0', nullable=False),
        sa.Column('total_paise', sa.Integer(), server_default='0', nullable=False),
        sa.Column('currency', sa.String(length=8), server_default='INR', nullable=False),
        sa.Column('status', sa.String(length=32), server_default='pending', nullable=False),
        sa.Column('payment_status', sa.String(length=32), server_default='counter_unpaid', nullable=False),
        sa.Column('payment_method', sa.String(length=32), nullable=True),
        sa.Column('upi_transaction_id', sa.String(length=128), nullable=True),
        sa.Column('customer_notes', sa.Text(), nullable=True),
        sa.Column('cancellation_reason', sa.String(length=256), nullable=True),
        sa.Column('coins_redeemed', sa.Integer(), server_default='0', nullable=False),
        sa.Column('coin_discount_paise', sa.Integer(), server_default='0', nullable=False),
        sa.Column('coins_earned', sa.Integer(), server_default='0', nullable=False),
        sa.Column('coins_credited', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_deleted', sa.Boolean(), server_default='false', nullable=False),
        sa.ForeignKeyConstraint(['restaurant_id'], ['restaurants.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['table_id'], ['restaurant_tables.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_orders_restaurant_id', 'orders', ['restaurant_id'])
    op.create_index('ix_orders_status', 'orders', ['status'])

    # 8. Order Items
    op.create_table(
        'order_items',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('order_id', sa.String(length=36), nullable=False),
        sa.Column('menu_item_id', sa.String(length=36), nullable=False),
        sa.Column('name', sa.String(length=128), nullable=False),
        sa.Column('price_paise', sa.Integer(), nullable=False),
        sa.Column('quantity', sa.Integer(), server_default='1', nullable=False),
        sa.Column('subtotal_paise', sa.Integer(), nullable=False),
        sa.Column('is_veg', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('notes', sa.String(length=256), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_deleted', sa.Boolean(), server_default='false', nullable=False),
        sa.ForeignKeyConstraint(['order_id'], ['orders.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['menu_item_id'], ['menu_items.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id')
    )

    # 9. Payment Records (Idempotent)
    op.create_table(
        'payment_records',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('restaurant_id', sa.String(length=64), nullable=False),
        sa.Column('order_id', sa.String(length=36), nullable=False),
        sa.Column('idempotency_key', sa.String(length=128), nullable=False),
        sa.Column('amount_paise', sa.Integer(), nullable=False),
        sa.Column('currency', sa.String(length=8), server_default='INR', nullable=False),
        sa.Column('provider', sa.String(length=32), server_default='phonepe', nullable=False),
        sa.Column('provider_transaction_id', sa.String(length=128), nullable=True),
        sa.Column('provider_response_code', sa.String(length=64), nullable=True),
        sa.Column('status', sa.String(length=32), server_default='PENDING', nullable=False),
        sa.Column('raw_gateway_payload', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_deleted', sa.Boolean(), server_default='false', nullable=False),
        sa.ForeignKeyConstraint(['restaurant_id'], ['restaurants.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['order_id'], ['orders.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('order_id'),
        sa.UniqueConstraint('idempotency_key')
    )

    # 10. Reward Configurations
    op.create_table(
        'reward_configs',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('restaurant_id', sa.String(length=64), nullable=False),
        sa.Column('is_enabled', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('reward_rate_percent', sa.Integer(), server_default='5', nullable=False),
        sa.Column('coin_value_paise', sa.Integer(), server_default='100', nullable=False),
        sa.Column('min_bill_amount_paise', sa.Integer(), server_default='10000', nullable=False),
        sa.Column('max_coins_per_order', sa.Integer(), server_default='250', nullable=False),
        sa.Column('max_redeem_percent', sa.Integer(), server_default='30', nullable=False),
        sa.Column('min_coins_to_redeem', sa.Integer(), server_default='10', nullable=False),
        sa.Column('coin_expiry_days', sa.Integer(), server_default='90', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_deleted', sa.Boolean(), server_default='false', nullable=False),
        sa.ForeignKeyConstraint(['restaurant_id'], ['restaurants.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('restaurant_id')
    )

    # 11. Customer Wallets
    op.create_table(
        'customer_wallets',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('restaurant_id', sa.String(length=64), nullable=False),
        sa.Column('customer_phone', sa.String(length=20), nullable=False),
        sa.Column('customer_name', sa.String(length=128), nullable=True),
        sa.Column('available_coins', sa.Integer(), server_default='0', nullable=False),
        sa.Column('lifetime_coins_earned', sa.Integer(), server_default='0', nullable=False),
        sa.Column('lifetime_coins_redeemed', sa.Integer(), server_default='0', nullable=False),
        sa.Column('lifetime_savings_paise', sa.Integer(), server_default='0', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_deleted', sa.Boolean(), server_default='false', nullable=False),
        sa.ForeignKeyConstraint(['restaurant_id'], ['restaurants.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('restaurant_id', 'customer_phone', name='uq_tenant_customer_wallet')
    )

    # 12. Reward Ledger Transactions (Double-Entry)
    op.create_table(
        'reward_ledger_transactions',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('restaurant_id', sa.String(length=64), nullable=False),
        sa.Column('customer_phone', sa.String(length=20), nullable=False),
        sa.Column('order_id', sa.String(length=36), nullable=True),
        sa.Column('idempotency_key', sa.String(length=128), nullable=False),
        sa.Column('transaction_type', sa.String(length=32), nullable=False),
        sa.Column('coins', sa.Integer(), nullable=False),
        sa.Column('coin_value_paise', sa.Integer(), nullable=False),
        sa.Column('equivalent_paise', sa.Integer(), nullable=False),
        sa.Column('balance_before', sa.Integer(), nullable=False),
        sa.Column('balance_after', sa.Integer(), nullable=False),
        sa.Column('note', sa.Text(), nullable=True),
        sa.Column('verified_by', sa.String(length=64), server_default='system', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_deleted', sa.Boolean(), server_default='false', nullable=False),
        sa.ForeignKeyConstraint(['restaurant_id'], ['restaurants.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('idempotency_key')
    )


def downgrade() -> None:
    op.drop_table('reward_ledger_transactions')
    op.drop_table('customer_wallets')
    op.drop_table('reward_configs')
    op.drop_table('payment_records')
    op.drop_table('order_items')
    op.drop_table('orders')
    op.drop_table('restaurant_tables')
    op.drop_table('menu_items')
    op.drop_table('menu_categories')
    op.drop_table('restaurant_members')
    op.drop_table('branches')
    op.drop_table('restaurants')
