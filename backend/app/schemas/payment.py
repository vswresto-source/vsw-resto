"""Request and response schemas for PhonePe Standard Checkout and counter payments."""

from typing import Optional, Dict, Any
from datetime import datetime, timezone
import dataclasses

try:
    from pydantic import BaseModel, Field

    class PhonePeInitiateRequest(BaseModel):
        order_id: str
        restaurant_id: str
        amount_paise: int = Field(..., gt=0)
        customer_phone: Optional[str] = None
        customer_session_token: str = Field(..., min_length=20, max_length=64)
        idempotency_key: str = Field(..., min_length=1, max_length=128)

    class PhonePeInitiateResponse(BaseModel):
        success: bool = True
        order_id: str
        payment_id: str
        merchant_order_id: str
        payment_status: str
        payment_url: str
        amount_paise: int
        currency: str = "INR"

    class PhonePeCallbackPayload(BaseModel):
        response: str # Base64 encoded payload from PhonePe gateway
        checksum: str

    class CounterPaymentCollectRequest(BaseModel):
        order_id: str
        restaurant_id: str
        amount_paise: int = Field(..., gt=0)
        payment_method: str = "counter_cash" # counter_cash, counter_upi, counter_card
        collected_by_staff_id: Optional[str] = None
        notes: Optional[str] = None

    class PaymentVerificationResponse(BaseModel):
        success: bool
        order_id: str
        payment_status: str
        amount_paise: int
        provider: str
        provider_transaction_id: Optional[str] = None
        message: str

except ImportError:
    @dataclasses.dataclass
    class PhonePeInitiateRequest:  # type: ignore
        order_id: str
        restaurant_id: str
        amount_paise: int
        idempotency_key: str
        customer_session_token: str
        customer_phone: Optional[str] = None

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class PhonePeInitiateResponse:  # type: ignore
        order_id: str
        payment_id: str
        merchant_order_id: str
        payment_status: str
        payment_url: str
        amount_paise: int
        success: bool = True
        currency: str = "INR"

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class PhonePeCallbackPayload:  # type: ignore
        response: str
        checksum: str

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class CounterPaymentCollectRequest:  # type: ignore
        order_id: str
        restaurant_id: str
        amount_paise: int
        payment_method: str = "counter_cash"
        collected_by_staff_id: Optional[str] = None
        notes: Optional[str] = None

        def dict(self):
            return dataclasses.asdict(self)

    @dataclasses.dataclass
    class PaymentVerificationResponse:  # type: ignore
        success: bool
        order_id: str
        payment_status: str
        amount_paise: int
        provider: str
        message: str
        provider_transaction_id: Optional[str] = None

        def dict(self):
            return dataclasses.asdict(self)
