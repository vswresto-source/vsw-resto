"""
Order management schemas for VSW Restaurant OS.
Enforces integer paise arithmetic (1 INR = 100 paise) across subtotal, GST, and totals.
"""

from typing import List, Optional
from datetime import datetime, timezone
import dataclasses

try:
    from pydantic import BaseModel, Field

    class OrderItemInput(BaseModel):
        menu_item_id: str
        name: str
        price_paise: int = Field(..., ge=0)
        quantity: int = Field(..., ge=1)
        is_veg: bool = True
        notes: Optional[str] = None

    class OrderCreate(BaseModel):
        restaurant_id: str
        branch_id: Optional[str] = None
        table_id: str
        table_number: str
        qr_token: str
        customer_name: Optional[str] = None
        customer_phone: Optional[str] = None
        customer_notes: Optional[str] = None
        items: List[OrderItemInput]
        payment_method: Optional[str] = "phonepe_upi" # phonepe_upi, counter_cash, counter_card
        coins_to_redeem: int = Field(default=0, ge=0)

    class OrderItemResponse(BaseModel):
        id: str
        order_id: str
        menu_item_id: str
        name: str
        price_paise: int
        quantity: int
        subtotal_paise: int
        is_veg: bool
        notes: Optional[str] = None

    class OrderResponse(BaseModel):
        id: str
        order_number: str
        restaurant_id: str
        branch_id: Optional[str] = None
        table_id: str
        table_number: str
        qr_token: str
        customer_name: Optional[str] = None
        customer_phone: Optional[str] = None
        customer_notes: Optional[str] = None
        item_count: int
        subtotal_paise: int
        gst_paise: int
        total_paise: int
        coins_redeemed: int = 0
        coin_discount_paise: int = 0
        coins_earned: int = 0
        currency: str = "INR"
        status: str # pending, accepted, preparing, ready, served, cancelled
        payment_status: str # counter_unpaid, counter_collected, phonepe_upi_paid
        payment_method: Optional[str] = None
        assigned_waiter_name: Optional[str] = None
        created_at: str
        items: List[OrderItemResponse]

    class CustomerOrderCreatedResponse(OrderResponse):
        customer_session_token: str

    class OrderStatusUpdate(BaseModel):
        status: str
        cancellation_reason: Optional[str] = None
        assigned_waiter_name: Optional[str] = None

except ImportError:
    @dataclasses.dataclass
    class OrderItemInput:  # type: ignore
        menu_item_id: str = ""
        name: str = ""
        price_paise: int = 0
        quantity: int = 1
        is_veg: bool = True
        notes: Optional[str] = None

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class OrderCreate:  # type: ignore
        restaurant_id: str = ""
        table_id: str = ""
        table_number: str = ""
        qr_token: str = ""
        items: List[OrderItemInput] = dataclasses.field(default_factory=list)
        branch_id: Optional[str] = None
        customer_name: Optional[str] = None
        customer_phone: Optional[str] = None
        customer_notes: Optional[str] = None
        payment_method: Optional[str] = "phonepe_upi"
        coins_to_redeem: int = 0

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class OrderItemResponse:  # type: ignore
        id: str = ""
        order_id: str = ""
        menu_item_id: str = ""
        name: str = ""
        price_paise: int = 0
        quantity: int = 1
        subtotal_paise: int = 0
        is_veg: bool = True
        notes: Optional[str] = None

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class OrderResponse:  # type: ignore
        id: str = ""
        order_number: str = ""
        restaurant_id: str = ""
        table_id: str = ""
        table_number: str = ""
        qr_token: str = ""
        item_count: int = 0
        subtotal_paise: int = 0
        gst_paise: int = 0
        total_paise: int = 0
        currency: str = "INR"
        status: str = "pending"
        payment_status: str = "counter_unpaid"
        created_at: str = ""
        items: List[OrderItemResponse] = dataclasses.field(default_factory=list)
        branch_id: Optional[str] = None
        customer_name: Optional[str] = None
        customer_phone: Optional[str] = None
        customer_notes: Optional[str] = None
        coins_redeemed: int = 0
        coin_discount_paise: int = 0
        coins_earned: int = 0
        payment_method: Optional[str] = None
        assigned_waiter_name: Optional[str] = None

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class CustomerOrderCreatedResponse(OrderResponse):  # type: ignore
        customer_session_token: str = ""

    @dataclasses.dataclass
    class OrderStatusUpdate:  # type: ignore
        status: str = "accepted"
        cancellation_reason: Optional[str] = None
        assigned_waiter_name: Optional[str] = None

        def dict(self):
            return dataclasses.asdict(self)
