"""
Customer Directory Schemas with Integer Paise Lifetime Spend.
"""

from typing import Optional, List
import dataclasses

try:
    from pydantic import BaseModel, Field

    class CustomerBase(BaseModel):
        phone: str = Field(..., max_length=20)
        name: Optional[str] = None
        email: Optional[str] = None

    class CustomerCreate(CustomerBase):
        restaurant_id: str

    class CustomerUpdate(BaseModel):
        name: Optional[str] = None
        email: Optional[str] = None
        favorite_dishes: Optional[str] = None

    class CustomerResponse(CustomerBase):
        id: str
        restaurant_id: str
        total_visits: int = 1
        lifetime_spend_paise: int = 0
        lifetime_spend_inr: float = 0.0
        favorite_dishes: Optional[str] = None
        last_visit_at: Optional[str] = None
        created_at: str

except ImportError:
    @dataclasses.dataclass
    class CustomerBase:  # type: ignore
        phone: str = ""
        name: Optional[str] = None
        email: Optional[str] = None

    @dataclasses.dataclass
    class CustomerCreate(CustomerBase):  # type: ignore
        restaurant_id: str = ""

    @dataclasses.dataclass
    class CustomerUpdate:  # type: ignore
        name: Optional[str] = None
        email: Optional[str] = None
        favorite_dishes: Optional[str] = None

    @dataclasses.dataclass
    class CustomerResponse(CustomerBase):  # type: ignore
        id: str = ""
        restaurant_id: str = ""
        total_visits: int = 1
        lifetime_spend_paise: int = 0
        lifetime_spend_inr: float = 0.0
        favorite_dishes: Optional[str] = None
        last_visit_at: Optional[str] = None
        created_at: str = ""
