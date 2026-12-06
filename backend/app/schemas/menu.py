"""
Menu and Category schemas for VSW Restaurant OS.
Enforces integer paise arithmetic for all item pricing (e.g. ₹150 = 15000 paise).
"""

from typing import Optional, List
from datetime import datetime, timezone
import dataclasses

try:
    from pydantic import BaseModel, Field, field_validator

    class CategoryBase(BaseModel):
        name: str
        description: Optional[str] = None
        sort_order: int = 0
        is_active: bool = True

    class CategoryCreate(CategoryBase):
        restaurant_id: str

    class CategoryUpdate(BaseModel):
        name: Optional[str] = None
        description: Optional[str] = None
        sort_order: Optional[int] = None
        is_active: Optional[bool] = None

    class CategoryResponse(CategoryBase):
        id: str
        restaurant_id: str
        created_at: str

    class MenuItemBase(BaseModel):
        name: str
        description: Optional[str] = None
        price_paise: int = Field(..., ge=0, description="Strict integer paise: 15000 = ₹150")
        is_veg: bool = True
        is_spicy: bool = False
        is_available: bool = True
        is_low_stock: bool = False
        stock_count: Optional[int] = None
        image_url: Optional[str] = None

        @property
        def price_inr(self) -> float:
            return self.price_paise / 100.0

    class MenuItemCreate(MenuItemBase):
        restaurant_id: str
        category_id: str

    class MenuItemUpdate(BaseModel):
        name: Optional[str] = None
        category_id: Optional[str] = None
        description: Optional[str] = None
        price_paise: Optional[int] = None
        is_veg: Optional[bool] = None
        is_spicy: Optional[bool] = None
        is_available: Optional[bool] = None
        is_low_stock: Optional[bool] = None
        stock_count: Optional[int] = None
        image_url: Optional[str] = None

    class MenuItemAvailabilityUpdate(BaseModel):
        is_available: bool

    class MenuItemStockUpdate(BaseModel):
        status: str = Field(..., description="'in_stock', 'low_stock', or 'out_of_stock'")
        stock_count: Optional[int] = Field(None, ge=0)

    class MenuItemResponse(MenuItemBase):
        id: str
        restaurant_id: str
        category_id: str
        category_name: Optional[str] = None
        created_at: str

except ImportError:
    @dataclasses.dataclass
    class CategoryBase:  # type: ignore
        name: str = ""
        description: Optional[str] = None
        sort_order: int = 0
        is_active: bool = True

    @dataclasses.dataclass
    class CategoryCreate(CategoryBase):  # type: ignore
        restaurant_id: str = ""

    @dataclasses.dataclass
    class CategoryUpdate:  # type: ignore
        name: Optional[str] = None
        description: Optional[str] = None
        sort_order: Optional[int] = None
        is_active: Optional[bool] = None

    @dataclasses.dataclass
    class CategoryResponse(CategoryBase):  # type: ignore
        id: str = ""
        restaurant_id: str = ""
        created_at: str = ""

    @dataclasses.dataclass
    class MenuItemBase:  # type: ignore
        name: str = ""
        price_paise: int = 0
        description: Optional[str] = None
        is_veg: bool = True
        is_spicy: bool = False
        is_available: bool = True
        is_low_stock: bool = False
        stock_count: Optional[int] = None
        image_url: Optional[str] = None

        @property
        def price_inr(self) -> float:
            return self.price_paise / 100.0

    @dataclasses.dataclass
    class MenuItemCreate(MenuItemBase):  # type: ignore
        restaurant_id: str = ""
        category_id: str = ""

    @dataclasses.dataclass
    class MenuItemUpdate:  # type: ignore
        name: Optional[str] = None
        category_id: Optional[str] = None
        description: Optional[str] = None
        price_paise: Optional[int] = None
        is_veg: Optional[bool] = None
        is_spicy: Optional[bool] = None
        is_available: Optional[bool] = None
        is_low_stock: Optional[bool] = None
        stock_count: Optional[int] = None
        image_url: Optional[str] = None

    @dataclasses.dataclass
    class MenuItemAvailabilityUpdate:  # type: ignore
        is_available: bool = True

    @dataclasses.dataclass
    class MenuItemStockUpdate:  # type: ignore
        status: str = "in_stock"
        stock_count: Optional[int] = None

    @dataclasses.dataclass
    class MenuItemResponse(MenuItemBase):  # type: ignore
        id: str = ""
        restaurant_id: str = ""
        category_id: str = ""
        category_name: Optional[str] = None
        created_at: str = ""
