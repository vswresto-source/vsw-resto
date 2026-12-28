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
    AuthOtp,
)

from app.models.restaurant import Restaurant, Branch, RestaurantMember, RestaurantSetting
from app.models.menu import MenuCategory, MenuItem
from app.models.table import RestaurantTable
from app.models.order import Order, OrderItem, OrderStatusHistoryModel
from app.models.payment import PaymentRecord
from app.models.reward import (
    RewardConfigModel,
    CustomerWalletModel,
    RewardLedgerTransactionModel,
)
from app.models.waiter import WaiterModel, ServiceCallModel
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
    "AuthOtp",
    "RolePermission",
    "Permission",
    "Role",
    "UserSession",
    "User",
    "Restaurant",
    "Branch",
    "RestaurantMember",
    "RestaurantSetting",
    "MenuCategory",
    "MenuItem",
    "RestaurantTable",
    "Order",
    "OrderItem",
    "OrderStatusHistoryModel",
    "PaymentRecord",
    "RewardConfigModel",
    "CustomerWalletModel",
    "RewardLedgerTransactionModel",
    "WaiterModel",
    "ServiceCallModel",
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



