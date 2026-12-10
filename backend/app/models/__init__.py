"""
Model exports for SQLAlchemy 2. Ensures all tables are registered with Base.metadata.
"""

from app.models.base import BaseModelMixin, TenantScopedMixin

from app.models.auth import (
    User,
    UserSession,
    Role,
    Permission,
    RolePermission,
    AuditLog,
    PlatformSetting,
)

from app.models.restaurant import Restaurant, Branch, RestaurantMember
from app.models.menu import MenuCategory, MenuItem
from app.models.table import RestaurantTable
from app.models.order import Order, OrderItem
from app.models.payment import PaymentRecord
from app.models.reward import (
    RewardConfigModel,
    CustomerWalletModel,
    RewardLedgerTransactionModel,
)
from app.models.waiter import WaiterModel
from app.models.customer import CustomerModel
from app.models.crm import PromoCodeModel
from app.models.inventory import (
    InventoryUnit,
    UnitConversion,
    InventoryCategory,
    RawMaterial,
    Supplier,
    SupplierItem,
    StockBalance,
    PurchaseOrder,
    PurchaseOrderItem,
    GoodsReceipt,
    GoodsReceiptItem,
    Recipe,
    RecipeIngredient,
    StockMovement,
    WastageEntry,
    StockCount,
    StockCountItem,
    StockTransfer,
    StockTransferItem,
)

__all__ = [
    "BaseModelMixin",
    "TenantScopedMixin",
    "PlatformSetting",
    "AuditLog",
    "RolePermission",
    "Permission",
    "Role",
    "UserSession",
    "User",
    "Restaurant",
    "Branch",
    "RestaurantMember",
    "MenuCategory",
    "MenuItem",
    "RestaurantTable",
    "Order",
    "OrderItem",
    "PaymentRecord",
    "RewardConfigModel",
    "CustomerWalletModel",
    "RewardLedgerTransactionModel",
    "WaiterModel",
    "CustomerModel",
    "PromoCodeModel",
    "InventoryUnit",
    "UnitConversion",
    "InventoryCategory",
    "RawMaterial",
    "Supplier",
    "SupplierItem",
    "StockBalance",
    "PurchaseOrder",
    "PurchaseOrderItem",
    "GoodsReceipt",
    "GoodsReceiptItem",
    "Recipe",
    "RecipeIngredient",
    "StockMovement",
    "WastageEntry",
    "StockCount",
    "StockCountItem",
    "StockTransfer",
    "StockTransferItem",
]



