"""
Unified exception hierarchy and error formatters for VSW Restaurant OS.
Enforces RFC 7807 structured problem responses across all endpoints.
"""

from typing import Any, Dict, Optional


class VSWBaseException(Exception):
    """Base exception for all domain errors."""
    code: str = "INTERNAL_SERVER_ERROR"
    status_code: int = 500
    message: str = "An unexpected error occurred."

    def __init__(self, message: Optional[str] = None, details: Optional[Any] = None):
        if message:
            self.message = message
        self.details = details
        super().__init__(self.message)

    def to_dict(self) -> Dict[str, Any]:
        res: Dict[str, Any] = {
            "code": self.code,
            "message": self.message,
        }
        if self.details is not None:
            res["details"] = self.details
        return res


class TenantNotFoundException(VSWBaseException):
    code = "TENANT_NOT_FOUND"
    status_code = 404
    message = "Restaurant tenant not found or inactive."


class TenantMismatchException(VSWBaseException):
    code = "TENANT_ACCESS_DENIED"
    status_code = 403
    message = "Cross-tenant access is strictly forbidden."


class UnauthorizedException(VSWBaseException):
    code = "UNAUTHORIZED"
    status_code = 401
    message = "Authentication credentials were not provided or are invalid."


class ForbiddenException(VSWBaseException):
    code = "FORBIDDEN"
    status_code = 403
    message = "You do not have permission to perform this action."


class ResourceNotFoundException(VSWBaseException):
    code = "RESOURCE_NOT_FOUND"
    status_code = 404
    message = "The requested resource could not be found."


class ValidationException(VSWBaseException):
    code = "VALIDATION_ERROR"
    status_code = 422
    message = "Request payload failed semantic validation."


class PaymentVerificationException(VSWBaseException):
    code = "PAYMENT_VERIFICATION_FAILED"
    status_code = 400
    message = "Payment signature or transaction status could not be verified."


class PaymentGatewayUnavailableException(VSWBaseException):
    code = "PAYMENT_GATEWAY_UNAVAILABLE"
    status_code = 502
    message = "PhonePe checkout is temporarily unavailable."


class RewardInvariantException(VSWBaseException):
    code = "REWARD_RULE_VIOLATION"
    status_code = 400
    message = "The requested coin redemption or credit violates rewards integrity rules."
