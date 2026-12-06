"""
Authentication and authorization schemas for VSW Restaurant OS.
Defines user context, token verification payloads, and tenant memberships.
Supports Pydantic when available, with standard library dataclass fallback.
"""

from typing import List, Optional, Dict, Any
import dataclasses

try:
    from pydantic import BaseModel, Field

    class UserContext(BaseModel):
        """Authenticated user context extracted from verified Firebase ID token."""
        uid: str = Field(..., description="Firebase User ID")
        email: str = Field(..., description="User Email address")
        email_verified: bool = Field(default=False, description="Whether email is verified")
        display_name: Optional[str] = Field(default=None, description="User full name")
        is_super_admin: bool = Field(default=False, description="Whether user has SaaS super-admin privileges")
        roles: List[str] = Field(default_factory=lambda: ["user"], description="Assigned roles across system")
        tenant_roles: Dict[str, str] = Field(default_factory=dict, description="Map of restaurant_id -> role")

        @property
        def user_id(self) -> str:
            return self.uid

    class TokenVerifyRequest(BaseModel):
        """Request payload to verify a Firebase ID token."""
        id_token: str = Field(..., description="Raw Firebase Authentication ID token")
        restaurant_id: Optional[str] = Field(default=None, description="Optional restaurant ID to evaluate tenant access")

    class TenantMembership(BaseModel):
        """Membership information linking a user to a specific restaurant tenant."""
        restaurant_id: str
        restaurant_name: str
        role: str = Field(default="staff", description="Role: owner, manager, chef, waiter, cashier")
        branch_id: Optional[str] = None
        is_active: bool = True

    class TokenVerifyResponse(BaseModel):
        """Response payload returned after successful token verification."""
        success: bool = True
        user: UserContext
        accessible_tenants: List[TenantMembership] = Field(default_factory=list)

except ImportError:
    @dataclasses.dataclass
    class UserContext:  # type: ignore
        uid: str
        email: str
        email_verified: bool = False
        display_name: Optional[str] = None
        is_super_admin: bool = False
        roles: List[str] = dataclasses.field(default_factory=lambda: ["user"])
        tenant_roles: Dict[str, str] = dataclasses.field(default_factory=dict)

        @property
        def user_id(self) -> str:
            return self.uid

        def dict(self) -> Dict[str, Any]:
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class TokenVerifyRequest:  # type: ignore
        id_token: str
        restaurant_id: Optional[str] = None

        def dict(self) -> Dict[str, Any]:
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class TenantMembership:  # type: ignore
        restaurant_id: str
        restaurant_name: str
        role: str = "staff"
        branch_id: Optional[str] = None
        is_active: bool = True

        def dict(self) -> Dict[str, Any]:
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class TokenVerifyResponse:  # type: ignore
        user: UserContext
        success: bool = True
        accessible_tenants: List[TenantMembership] = dataclasses.field(default_factory=list)

        def dict(self) -> Dict[str, Any]:
            return dataclasses.asdict(self)
