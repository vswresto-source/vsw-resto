
"""
Authentication and authorization schemas for VSW Restaurant OS.
Defines user context, token verification payloads, and tenant memberships.
"""

from typing import List, Optional, Dict, Any
import dataclasses

try:
    from pydantic import BaseModel, Field

    class UserContext(BaseModel):
        """Authenticated user context extracted from verified identity."""
        uid: str = Field(..., description="Firebase User ID")
        email: str = Field(..., description="User email address")
        email_verified: bool = False
        display_name: Optional[str] = None
        is_super_admin: bool = False
        roles: List[str] = Field(default_factory=lambda: ["user"])
        tenant_roles: Dict[str, str] = Field(default_factory=dict)
        branch_scopes: Dict[str, Optional[str]] = Field(default_factory=dict)

        @property
        def user_id(self) -> str:
            return self.uid

    class TokenVerifyRequest(BaseModel):
        id_token: str
        restaurant_id: Optional[str] = None

    class TenantMembership(BaseModel):
        restaurant_id: str
        restaurant_name: str
        role: str = "staff"
        branch_id: Optional[str] = None
        is_active: bool = True

    class TokenVerifyResponse(BaseModel):
        success: bool = True
        user: UserContext
        accessible_tenants: List[TenantMembership] = Field(default_factory=list)
        needs_onboarding: bool = Field(default=False, description="True if user must onboard")
        session_id: Optional[str] = None
        expires_at: Optional[str] = None

except ImportError:
    @dataclasses.dataclass
    class UserContext:
        uid: str
        email: str
        email_verified: bool = False
        display_name: Optional[str] = None
        is_super_admin: bool = False
        roles: List[str] = dataclasses.field(
            default_factory=lambda: ["user"]
        )
        tenant_roles: Dict[str, str] = dataclasses.field(
            default_factory=dict
        )

        @property
        def user_id(self) -> str:
            return self.uid

        def dict(self) -> Dict[str, Any]:
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class TokenVerifyRequest:
        id_token: str
        restaurant_id: Optional[str] = None

        def dict(self) -> Dict[str, Any]:
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class TenantMembership:
        restaurant_id: str
        restaurant_name: str
        role: str = "staff"
        branch_id: Optional[str] = None
        is_active: bool = True

        def dict(self) -> Dict[str, Any]:
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class TokenVerifyResponse:
        user: UserContext
        success: bool = True
        accessible_tenants: List[TenantMembership] = dataclasses.field(
            default_factory=list
        )
        session_id: Optional[str] = None
        expires_at: Optional[str] = None

        def dict(self) -> Dict[str, Any]:
            return dataclasses.asdict(self)
