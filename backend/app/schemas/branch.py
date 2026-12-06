"""
Multi-Unit Branch Schemas for VSW Restaurant OS.
"""

from typing import Optional
import dataclasses

try:
    from pydantic import BaseModel, Field

    class BranchBase(BaseModel):
        name: str = Field(..., max_length=128)
        branch_code: str = Field(..., max_length=32)
        phone: str = Field(..., max_length=20)
        address: str = Field(..., max_length=256)
        is_main_branch: bool = False
        is_active: bool = True

    class BranchCreate(BranchBase):
        restaurant_id: str

    class BranchUpdate(BaseModel):
        name: Optional[str] = None
        phone: Optional[str] = None
        address: Optional[str] = None
        is_main_branch: Optional[bool] = None
        is_active: Optional[bool] = None

    class BranchResponse(BranchBase):
        id: str
        restaurant_id: str
        created_at: str

except ImportError:
    @dataclasses.dataclass
    class BranchBase:  # type: ignore
        name: str = ""
        branch_code: str = ""
        phone: str = ""
        address: str = ""
        is_main_branch: bool = False
        is_active: bool = True

    @dataclasses.dataclass
    class BranchCreate(BranchBase):  # type: ignore
        restaurant_id: str = ""

    @dataclasses.dataclass
    class BranchUpdate:  # type: ignore
        name: Optional[str] = None
        phone: Optional[str] = None
        address: Optional[str] = None
        is_main_branch: Optional[bool] = None
        is_active: Optional[bool] = None

    @dataclasses.dataclass
    class BranchResponse(BranchBase):  # type: ignore
        id: str = ""
        restaurant_id: str = ""
        created_at: str = ""
