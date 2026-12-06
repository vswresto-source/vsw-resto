"""
Table and QR management schemas for VSW Restaurant OS.
Includes unguessable QR validation schemas for customer table ordering.
"""

from typing import Optional
from datetime import datetime, timezone
import dataclasses

try:
    from pydantic import BaseModel, Field

    class TableBase(BaseModel):
        table_number: str
        capacity: int = 4
        section: str = "Main Dining"
        is_active: bool = True

    class TableCreate(TableBase):
        restaurant_id: str
        branch_id: Optional[str] = None

    class TableUpdate(BaseModel):
        table_number: Optional[str] = None
        capacity: Optional[int] = None
        section: Optional[str] = None
        is_active: Optional[bool] = None

    class TableResponse(TableBase):
        id: str
        restaurant_id: str
        branch_id: Optional[str] = None
        qr_token: str
        qr_scan_url: str
        created_at: str

    class QRValidationResponse(BaseModel):
        valid: bool
        restaurant_id: str
        restaurant_name: str
        branch_id: Optional[str] = None
        table_id: str
        table_number: str
        section: str
        currency: str = "INR"
        gst_percentage: float = 5.0
        payment_policy: str = "hybrid"
        phonepe_upi_vpa: Optional[str] = None

except ImportError:
    @dataclasses.dataclass
    class TableBase:  # type: ignore
        table_number: str = "1"
        capacity: int = 4
        section: str = "Main Dining"
        is_active: bool = True

    @dataclasses.dataclass
    class TableCreate(TableBase):  # type: ignore
        restaurant_id: str = ""
        branch_id: Optional[str] = None

    @dataclasses.dataclass
    class TableUpdate:  # type: ignore
        table_number: Optional[str] = None
        capacity: Optional[int] = None
        section: Optional[str] = None
        is_active: Optional[bool] = None

    @dataclasses.dataclass
    class TableResponse(TableBase):  # type: ignore
        id: str = ""
        restaurant_id: str = ""
        branch_id: Optional[str] = None
        qr_token: str = ""
        qr_scan_url: str = ""
        created_at: str = ""

    @dataclasses.dataclass
    class QRValidationResponse:  # type: ignore
        valid: bool = True
        restaurant_id: str = ""
        restaurant_name: str = ""
        branch_id: Optional[str] = None
        table_id: str = ""
        table_number: str = ""
        section: str = "Main Dining"
        currency: str = "INR"
        gst_percentage: float = 5.0
        payment_policy: str = "hybrid"
        phonepe_upi_vpa: Optional[str] = None
