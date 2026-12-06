"""
Restaurant and Branch schemas for VSW Restaurant OS.
Enforces multi-tenant isolation and configuration settings.
"""

from typing import Optional, List, Dict, Any
from datetime import datetime, timezone
import dataclasses

try:
    from pydantic import BaseModel, Field

    class BranchBase(BaseModel):
        name: str
        branch_code: str
        phone: str
        address: str
        is_main_branch: bool = False
        is_active: bool = True

    class BranchCreate(BranchBase):
        pass

    class BranchResponse(BranchBase):
        id: str
        restaurant_id: str
        created_at: str

    class RestaurantBase(BaseModel):
        name: str
        tagline: Optional[str] = None
        phone: str
        address: str
        city: str
        state: str
        pin_code: str
        currency: str = "INR"
        gst_percentage: float = 5.0
        phonepe_upi_vpa: Optional[str] = None
        phonepe_merchant_id: Optional[str] = None
        payment_policy: str = "hybrid" # prepaid, postpaid, hybrid

    class RestaurantCreate(RestaurantBase):
        id: Optional[str] = None
        owner_name: Optional[str] = None
        gstin: Optional[str] = None
        fssai_license: Optional[str] = None
        cuisine_type: Optional[str] = None
        outlet_type: Optional[str] = None
        plan_id: Optional[str] = "starter"
        table_count: int = 4
        seed_starter_menu: bool = True

    class RestaurantUpdate(BaseModel):
        name: Optional[str] = None
        tagline: Optional[str] = None
        owner_name: Optional[str] = None
        phone: Optional[str] = None
        address: Optional[str] = None
        city: Optional[str] = None
        state: Optional[str] = None
        pin_code: Optional[str] = None
        gst_percentage: Optional[float] = None
        gstin: Optional[str] = None
        fssai_license: Optional[str] = None
        cuisine_type: Optional[str] = None
        outlet_type: Optional[str] = None
        phonepe_upi_vpa: Optional[str] = None
        phonepe_merchant_id: Optional[str] = None
        payment_policy: Optional[str] = None
        is_active: Optional[bool] = None

    class RestaurantResponse(RestaurantBase):
        id: str
        owner_id: str
        owner_email: str
        owner_name: Optional[str] = None
        gstin: Optional[str] = None
        fssai_license: Optional[str] = None
        cuisine_type: Optional[str] = None
        outlet_type: Optional[str] = None
        is_active: bool
        is_demo: bool
        created_at: str
        branches: Optional[List[BranchResponse]] = None

    class RestaurantMemberListResponse(BaseModel):
        id: str
        user_id: str
        user_email: str
        restaurant_id: str
        role: str
        is_active: bool

    class RestaurantRegistrationResponse(BaseModel):
        restaurant: RestaurantResponse
        main_branch: BranchResponse
        subscription: dict
        seeded_tables_count: int
        seeded_categories_count: int
        member: RestaurantMemberListResponse

except ImportError:
    @dataclasses.dataclass
    class BranchBase:  # type: ignore
        name: str
        branch_code: str
        phone: str
        address: str
        is_main_branch: bool = False
        is_active: bool = True

    @dataclasses.dataclass
    class BranchCreate(BranchBase):  # type: ignore
        pass

    @dataclasses.dataclass
    class BranchResponse(BranchBase):  # type: ignore
        id: str = ""
        restaurant_id: str = ""
        created_at: str = ""

    @dataclasses.dataclass
    class RestaurantBase:  # type: ignore
        name: str = ""
        phone: str = ""
        address: str = ""
        city: str = ""
        state: str = ""
        pin_code: str = ""
        tagline: Optional[str] = None
        currency: str = "INR"
        gst_percentage: float = 5.0
        phonepe_upi_vpa: Optional[str] = None
        phonepe_merchant_id: Optional[str] = None
        payment_policy: str = "hybrid"

    @dataclasses.dataclass
    class RestaurantCreate(RestaurantBase):  # type: ignore
        id: Optional[str] = None
        owner_name: Optional[str] = None
        gstin: Optional[str] = None
        fssai_license: Optional[str] = None
        cuisine_type: Optional[str] = None
        outlet_type: Optional[str] = None
        plan_id: Optional[str] = "starter"
        table_count: int = 4
        seed_starter_menu: bool = True

    @dataclasses.dataclass
    class RestaurantUpdate:  # type: ignore
        name: Optional[str] = None
        tagline: Optional[str] = None
        owner_name: Optional[str] = None
        phone: Optional[str] = None
        address: Optional[str] = None
        city: Optional[str] = None
        state: Optional[str] = None
        pin_code: Optional[str] = None
        gst_percentage: Optional[float] = None
        gstin: Optional[str] = None
        fssai_license: Optional[str] = None
        cuisine_type: Optional[str] = None
        outlet_type: Optional[str] = None
        phonepe_upi_vpa: Optional[str] = None
        phonepe_merchant_id: Optional[str] = None
        payment_policy: Optional[str] = None
        is_active: Optional[bool] = None

    @dataclasses.dataclass
    class RestaurantResponse(RestaurantBase):  # type: ignore
        id: str = ""
        owner_id: str = ""
        owner_email: str = ""
        owner_name: Optional[str] = None
        gstin: Optional[str] = None
        fssai_license: Optional[str] = None
        cuisine_type: Optional[str] = None
        outlet_type: Optional[str] = None
        is_active: bool = True
        is_demo: bool = False
        created_at: str = ""
        branches: Optional[List[BranchResponse]] = None

    @dataclasses.dataclass
    class RestaurantMemberListResponse:  # type: ignore
        id: str = ""
        user_id: str = ""
        user_email: str = ""
        restaurant_id: str = ""
        role: str = "staff"
        is_active: bool = True

    @dataclasses.dataclass
    class RestaurantRegistrationResponse:  # type: ignore
        restaurant: Optional[RestaurantResponse] = None
        main_branch: Optional[BranchResponse] = None
        subscription: Dict[str, Any] = dataclasses.field(default_factory=dict)
        seeded_tables_count: int = 0
        seeded_categories_count: int = 0
        member: Optional[RestaurantMemberListResponse] = None
