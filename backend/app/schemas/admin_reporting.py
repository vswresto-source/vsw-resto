"""
SaaS Super-Admin, Subscription Management, and Reporting schemas for VSW Restaurant OS.
"""

from typing import List, Dict, Any, Optional
from datetime import datetime, timezone
import dataclasses

try:
    from pydantic import BaseModel, Field

    class SaaSPlatformStatsResponse(BaseModel):
        total_tenants: int
        active_tenants: int
        total_orders: int
        gross_gmv_paise: int
        gross_gmv_inr: float
        active_subscriptions: int
        system_status: str = "operational"

    class SubscriptionPlan(BaseModel):
        plan_id: str
        plan_name: str
        price_paise_monthly: int
        max_tables: int
        max_branches: int
        features: List[str]

    class SubscribeRequest(BaseModel):
        restaurant_id: str
        plan_id: str
        billing_cycle: str = "monthly"
        payment_method: str = "phonepe_upi"
        upi_transaction_id: Optional[str] = None
        amount_paid_paise: Optional[int] = None

    class SubscriptionEnrollResponse(BaseModel):
        success: bool
        message: str
        subscription: Dict[str, Any]

    class SubscriptionResponse(BaseModel):
        restaurant_id: str
        plan_id: str
        plan_name: str
        status: str = "ACTIVE"
        auto_renew: bool = True
        billing_cycle: str = "monthly"
        price_paise: int
        max_tables: int
        max_branches: int
        expires_at: str
        features: List[str] = []
        payment_method: Optional[str] = None
        upi_transaction_id: Optional[str] = None

    class TopDishItem(BaseModel):
        menu_item_id: str
        item_name: str
        quantity_sold: int
        revenue_paise: int
        is_veg: bool

    class SalesAnalyticsResponse(BaseModel):
        restaurant_id: str
        period: str
        total_orders: int
        gross_revenue_paise: int
        net_revenue_paise: int
        gst_collected_paise: int
        average_order_value_paise: int
        top_selling_items: List[TopDishItem]

except ImportError:
    @dataclasses.dataclass
    class SaaSPlatformStatsResponse:  # type: ignore
        total_tenants: int
        active_tenants: int
        total_orders: int
        gross_gmv_paise: int
        gross_gmv_inr: float
        active_subscriptions: int
        system_status: str = "operational"

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class SubscriptionPlan:  # type: ignore
        plan_id: str
        plan_name: str
        price_paise_monthly: int
        max_tables: int
        max_branches: int
        features: List[str] = dataclasses.field(default_factory=list)

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class SubscribeRequest:  # type: ignore
        restaurant_id: str
        plan_id: str
        billing_cycle: str = "monthly"
        payment_method: str = "phonepe_upi"
        upi_transaction_id: Optional[str] = None
        amount_paid_paise: Optional[int] = None

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class SubscriptionEnrollResponse:  # type: ignore
        success: bool
        message: str
        subscription: Dict[str, Any]

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class SubscriptionResponse:  # type: ignore
        restaurant_id: str
        plan_id: str
        plan_name: str
        price_paise: int
        max_tables: int
        max_branches: int
        expires_at: str
        status: str = "ACTIVE"
        auto_renew: bool = True
        billing_cycle: str = "monthly"
        features: List[str] = dataclasses.field(default_factory=list)
        payment_method: Optional[str] = None
        upi_transaction_id: Optional[str] = None

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class TopDishItem:  # type: ignore
        menu_item_id: str
        item_name: str
        quantity_sold: int
        revenue_paise: int
        is_veg: bool

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class SalesAnalyticsResponse:  # type: ignore
        restaurant_id: str
        period: str
        total_orders: int
        gross_revenue_paise: int
        net_revenue_paise: int
        gst_collected_paise: int
        average_order_value_paise: int
        top_selling_items: List[TopDishItem] = dataclasses.field(default_factory=list)

        def dict(self):
            return dataclasses.asdict(self)
