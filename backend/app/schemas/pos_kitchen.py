"""
POS and Kitchen Display System (KDS) schemas for VSW Restaurant OS.
Includes bulk cooking aggregation, waiter assignments, and POS reconciliation.
"""

from typing import List, Dict, Any, Optional
from datetime import datetime, timezone
import dataclasses

try:
    from pydantic import BaseModel, Field

    class BulkPrepItem(BaseModel):
        menu_item_id: str
        item_name: str
        is_veg: bool
        total_quantity: int
        active_order_numbers: List[str]
        table_numbers: List[str]

    class KDSQueueResponse(BaseModel):
        active_ticket_count: int
        bulk_items: List[BulkPrepItem]
        oldest_pending_minutes: Optional[int] = None

    class WaiterAssignmentRequest(BaseModel):
        order_id: str
        waiter_id: str
        waiter_name: str

    class POSReconciliationResponse(BaseModel):
        restaurant_id: str
        date: str
        total_orders: int
        completed_orders: int
        cancelled_orders: int
        gross_sales_paise: int
        gst_collected_paise: int
        net_sales_paise: int
        cash_collected_paise: int
        phonepe_upi_collected_paise: int
        card_collected_paise: int

except ImportError:
    @dataclasses.dataclass
    class BulkPrepItem:  # type: ignore
        menu_item_id: str
        item_name: str
        is_veg: bool
        total_quantity: int
        active_order_numbers: List[str]
        table_numbers: List[str]

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class KDSQueueResponse:  # type: ignore
        active_ticket_count: int
        bulk_items: List[BulkPrepItem]
        oldest_pending_minutes: Optional[int] = None

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class WaiterAssignmentRequest:  # type: ignore
        order_id: str
        waiter_id: str
        waiter_name: str

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class POSReconciliationResponse:  # type: ignore
        restaurant_id: str
        date: str
        total_orders: int
        completed_orders: int
        cancelled_orders: int
        gross_sales_paise: int
        gst_collected_paise: int
        net_sales_paise: int
        cash_collected_paise: int
        phonepe_upi_collected_paise: int
        card_collected_paise: int

        def dict(self):
            return dataclasses.asdict(self)
