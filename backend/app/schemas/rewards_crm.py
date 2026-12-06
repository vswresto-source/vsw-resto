"""
Rewards double-entry ledger, Customer Wallet, and Inventory schemas for VSW Restaurant OS.
"""

from typing import List, Dict, Any, Optional
from datetime import datetime, timezone
import dataclasses

try:
    from pydantic import BaseModel, Field

    class CustomerWalletResponse(BaseModel):
        restaurant_id: str
        customer_phone: str
        balance: int
        lifetime_earned: int
        lifetime_redeemed: int
        currency_ratio: str = "1 coin = ₹1.00 (100 paise)"

    class RewardLedgerTransactionResponse(BaseModel):
        id: str
        restaurant_id: str
        customer_phone: str
        entry_type: str # CREDIT, DEBIT, REVERSAL, EXPIRY
        amount: int
        balance_after: int
        reference_id: str
        description: str
        created_at: str

    class RewardCreditRequest(BaseModel):
        restaurant_id: str
        customer_phone: str
        amount: int = Field(..., gt=0)
        reference_order_id: str
        description: Optional[str] = "Coins earned on order payment"

    class RewardRedeemRequest(BaseModel):
        restaurant_id: str
        customer_phone: str
        amount: int = Field(..., gt=0)
        reference_order_id: str
        description: Optional[str] = "Coins redeemed on order bill"

    class InventoryItemBase(BaseModel):
        name: str
        sku: str
        unit: str = "kg" # kg, ltr, pcs, packets
        current_stock: float = 0.0
        min_threshold: float = 5.0
        cost_price_paise: int = 0
        supplier_name: Optional[str] = None

    class InventoryItemCreate(InventoryItemBase):
        restaurant_id: str

    class InventoryItemResponse(InventoryItemBase):
        id: str
        restaurant_id: str
        is_low_stock: bool
        created_at: str

    class StockAdjustmentRequest(BaseModel):
        item_id: str
        adjustment_type: str # STOCK_IN, STOCK_OUT, WASTAGE, AUDIT
        quantity: float
        reason: Optional[str] = None

except ImportError:
    @dataclasses.dataclass
    class CustomerWalletResponse:  # type: ignore
        restaurant_id: str
        customer_phone: str
        balance: int
        lifetime_earned: int
        lifetime_redeemed: int
        currency_ratio: str = "1 coin = ₹1.00 (100 paise)"

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class RewardLedgerTransactionResponse:  # type: ignore
        id: str
        restaurant_id: str
        customer_phone: str
        entry_type: str
        amount: int
        balance_after: int
        reference_id: str
        description: str
        created_at: str

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class RewardCreditRequest:  # type: ignore
        restaurant_id: str
        customer_phone: str
        amount: int
        reference_order_id: str
        description: Optional[str] = "Coins earned on order payment"

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class RewardRedeemRequest:  # type: ignore
        restaurant_id: str
        customer_phone: str
        amount: int
        reference_order_id: str
        description: Optional[str] = "Coins redeemed on order bill"

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class InventoryItemCreate:  # type: ignore
        restaurant_id: str
        name: str
        sku: str
        unit: str = "kg"
        current_stock: float = 0.0
        min_threshold: float = 5.0
        cost_price_paise: int = 0
        supplier_name: Optional[str] = None

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class InventoryItemResponse:  # type: ignore
        id: str
        restaurant_id: str
        name: str
        sku: str
        unit: str
        current_stock: float
        min_threshold: float
        cost_price_paise: int
        is_low_stock: bool
        created_at: str
        supplier_name: Optional[str] = None

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class StockAdjustmentRequest:  # type: ignore
        item_id: str
        adjustment_type: str
        quantity: float
        reason: Optional[str] = None

        def dict(self):
            return dataclasses.asdict(self)
