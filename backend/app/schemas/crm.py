"""
CRM and Promo Discount Schemas for VSW Restaurant OS.
"""

from typing import Optional
import dataclasses

try:
    from pydantic import BaseModel, Field

    class PromoBase(BaseModel):
        code: str = Field(..., min_length=3, max_length=32)
        description: Optional[str] = None
        discount_type: str = Field("percentage", description="'percentage' or 'flat_paise'")
        discount_value: int = Field(..., ge=1, description="Percentage (e.g. 20) or flat paise (e.g. 5000 = ₹50)")
        min_order_paise: int = Field(0, ge=0, description="Minimum order subtotal required in paise")
        max_discount_paise: Optional[int] = Field(None, ge=0, description="Maximum discount cap in paise")
        usage_limit: Optional[int] = None
        is_active: bool = True

    class PromoCreate(PromoBase):
        restaurant_id: str

    class PromoResponse(PromoBase):
        id: str
        restaurant_id: str
        times_used: int = 0
        created_at: str

    class ValidatePromoRequest(BaseModel):
        restaurant_id: str
        code: str
        subtotal_paise: int = Field(..., ge=0)

    class ValidatePromoResponse(BaseModel):
        is_valid: bool
        code: str
        discount_paise: int = 0
        discount_inr: float = 0.0
        new_subtotal_paise: int = 0
        message: str

except ImportError:
    @dataclasses.dataclass
    class PromoBase:  # type: ignore
        code: str = ""
        description: Optional[str] = None
        discount_type: str = "percentage"
        discount_value: int = 0
        min_order_paise: int = 0
        max_discount_paise: Optional[int] = None
        usage_limit: Optional[int] = None
        is_active: bool = True

    @dataclasses.dataclass
    class PromoCreate(PromoBase):  # type: ignore
        restaurant_id: str = ""

    @dataclasses.dataclass
    class PromoResponse(PromoBase):  # type: ignore
        id: str = ""
        restaurant_id: str = ""
        times_used: int = 0
        created_at: str = ""

    @dataclasses.dataclass
    class ValidatePromoRequest:  # type: ignore
        restaurant_id: str = ""
        code: str = ""
        subtotal_paise: int = 0

    @dataclasses.dataclass
    class ValidatePromoResponse:  # type: ignore
        is_valid: bool = False
        code: str = ""
        discount_paise: int = 0
        discount_inr: float = 0.0
        new_subtotal_paise: int = 0
        message: str = ""
