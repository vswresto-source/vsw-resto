"""
Common response and request schemas for VSW Restaurant OS API.
Supports Pydantic v2 when available, with a standard dataclass fallback.
"""

from datetime import datetime, timezone
from typing import Any, Dict, Generic, List, Optional, TypeVar
import dataclasses

T = TypeVar("T")

try:
    from pydantic import BaseModel, Field

    class HealthResponse(BaseModel):
        status: str = Field(default="healthy", description="Service health state")
        service: str = Field(default="vsw-restaurant-os-backend")
        version: str = Field(default="1.0.0")
        environment: str = Field(default="development")
        timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
        database: Dict[str, Any] = Field(default_factory=dict)
        modules_loaded: List[str] = Field(default_factory=list)

    class APIResponse(BaseModel, Generic[T]):
        success: bool = True
        data: Optional[T] = None
        message: Optional[str] = None
        timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

    class ErrorDetail(BaseModel):
        code: str
        message: str
        details: Optional[Any] = None

    class ErrorResponse(BaseModel):
        success: bool = False
        error: ErrorDetail
        timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

except ImportError:
    # Standard library fallback when pydantic is not installed
    @dataclasses.dataclass
    class HealthResponse:  # type: ignore
        status: str = "healthy"
        service: str = "vsw-restaurant-os-backend"
        version: str = "1.0.0"
        environment: str = "development"
        timestamp: str = dataclasses.field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
        database: Dict[str, Any] = dataclasses.field(default_factory=dict)
        modules_loaded: List[str] = dataclasses.field(default_factory=list)

        def dict(self) -> Dict[str, Any]:
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class APIResponse:  # type: ignore
        success: bool = True
        data: Optional[Any] = None
        message: Optional[str] = None
        timestamp: str = dataclasses.field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

        def dict(self) -> Dict[str, Any]:
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class ErrorDetail:  # type: ignore
        code: str
        message: str
        details: Optional[Any] = None

    @dataclasses.dataclass
    class ErrorResponse:  # type: ignore
        success: bool = False
        error: ErrorDetail = dataclasses.field(default_factory=lambda: ErrorDetail("INTERNAL_ERROR", "Unknown error"))
        timestamp: str = dataclasses.field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

        def dict(self) -> Dict[str, Any]:
            return dataclasses.asdict(self)
