"""
Waiter and Floor Service Schemas for VSW Restaurant OS.
"""

from typing import Optional, List
import dataclasses

try:
    from pydantic import BaseModel, Field

    class WaiterBase(BaseModel):
        name: str = Field(..., min_length=2, max_length=128)
        phone: str = Field(..., max_length=20)
        employee_code: str = Field(..., max_length=32)
        assigned_sections: Optional[List[str]] = Field(default_factory=list)
        is_active: bool = True

    class WaiterCreate(WaiterBase):
        restaurant_id: str

    class WaiterUpdate(BaseModel):
        name: Optional[str] = None
        phone: Optional[str] = None
        employee_code: Optional[str] = None
        assigned_sections: Optional[List[str]] = None
        is_active: Optional[bool] = None

    class WaiterResponse(WaiterBase):
        id: str
        restaurant_id: str
        total_orders_served: int = 0
        created_at: str

    class WaiterAssignOrderRequest(BaseModel):
        order_id: str
        waiter_id: str

    class ServiceCallRequest(BaseModel):
        restaurant_id: str
        table_number: str
        service_type: str = Field("waiter", description="'waiter', 'water', or 'bill'")
        notes: Optional[str] = None

    class ServiceCallResponse(BaseModel):
        call_id: str
        restaurant_id: str
        table_number: str
        service_type: str
        status: str = "pending"
        created_at: str

except ImportError:
    @dataclasses.dataclass
    class WaiterBase:  # type: ignore
        name: str = ""
        phone: str = ""
        employee_code: str = ""
        assigned_sections: Optional[List[str]] = None
        is_active: bool = True

    @dataclasses.dataclass
    class WaiterCreate(WaiterBase):  # type: ignore
        restaurant_id: str = ""

    @dataclasses.dataclass
    class WaiterUpdate:  # type: ignore
        name: Optional[str] = None
        phone: Optional[str] = None
        employee_code: Optional[str] = None
        assigned_sections: Optional[List[str]] = None
        is_active: Optional[bool] = None

    @dataclasses.dataclass
    class WaiterResponse(WaiterBase):  # type: ignore
        id: str = ""
        restaurant_id: str = ""
        total_orders_served: int = 0
        created_at: str = ""

    @dataclasses.dataclass
    class WaiterAssignOrderRequest:  # type: ignore
        order_id: str = ""
        waiter_id: str = ""

    @dataclasses.dataclass
    class ServiceCallRequest:  # type: ignore
        restaurant_id: str = ""
        table_number: str = ""
        service_type: str = "waiter"
        notes: Optional[str] = None

    @dataclasses.dataclass
    class ServiceCallResponse:  # type: ignore
        call_id: str = ""
        restaurant_id: str = ""
        table_number: str = ""
        service_type: str = "waiter"
        status: str = "pending"
        created_at: str = ""
