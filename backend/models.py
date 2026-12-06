"""
VSW QR Restaurant OS — Data Models & Schemas
Enforces exact integer paise arithmetic, Indian phone formatting, and strict status enums.
"""

from dataclasses import dataclass, field, asdict
from typing import List, Optional, Dict, Any
from enum import Enum
import re
from datetime import datetime, timezone


class OrderStatus(str, Enum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    PREPARING = "preparing"
    READY = "ready"
    SERVED = "served"
    REJECTED = "rejected"
    CANCELLED = "cancelled"


class PaymentStatus(str, Enum):
    COUNTER_UNPAID = "counter_unpaid"
    COUNTER_COLLECTED = "counter_collected"
    PHONEPE_UPI_PAID = "phonepe_upi_paid"


class PaymentMethod(str, Enum):
    PHONEPE_UPI = "phonepe_upi"
    COUNTER_CASH = "counter_cash"
    COUNTER_CARD = "counter_card"
    COUNTER_UPI = "counter_upi"


class RewardTransactionType(str, Enum):
    EARN = "EARN"
    REDEEM = "REDEEM"
    REFUND_REVERSAL = "REFUND_REVERSAL"
    EXPIRY_ADJUSTMENT = "EXPIRY_ADJUSTMENT"


def current_iso_timestamp() -> str:
    return datetime.now(timezone.utc).isoformat()


def validate_indian_phone(phone: Optional[str]) -> bool:
    if not phone:
        return True
    cleaned = re.sub(r"\D", "", phone)
    return len(cleaned) == 10 and cleaned[0] in "6789"


def clean_indian_phone(phone: Optional[str]) -> str:
    if not phone:
        return ""
    cleaned = re.sub(r"\D", "", phone)
    return cleaned[-10:] if len(cleaned) >= 10 else cleaned


@dataclass
class OrderItem:
    menuItemId: str
    name: str
    pricePaise: int  # Exact integer paise (e.g. 15000 = ₹150.00)
    quantity: int
    isVeg: bool
    subtotalPaise: int
    notes: Optional[str] = None


@dataclass
class Order:
    id: str
    orderNumber: str
    restaurantId: str
    tableId: str
    tableNumber: str
    qrToken: str
    customerSessionToken: str
    items: List[OrderItem]
    itemCount: int
    subtotalPaise: int
    gstPaise: int
    totalPaise: int
    currency: str = "INR"
    status: OrderStatus = OrderStatus.PENDING
    paymentStatus: PaymentStatus = PaymentStatus.COUNTER_UNPAID
    paymentMethod: Optional[PaymentMethod] = None
    upiTransactionId: Optional[str] = None
    customerName: Optional[str] = None
    customerPhone: Optional[str] = None
    customerNotes: Optional[str] = None
    cancellationReason: Optional[str] = None
    coinsRedeemed: int = 0
    coinDiscountPaise: int = 0
    coinsEarned: int = 0
    coinsCredited: bool = False
    createdAt: str = field(default_factory=current_iso_timestamp)
    updatedAt: str = field(default_factory=current_iso_timestamp)

    def to_dict(self) -> Dict[str, Any]:
        d = asdict(self)
        # Ensure enums serialize to their string values
        d["status"] = self.status.value if isinstance(self.status, OrderStatus) else self.status
        d["paymentStatus"] = self.paymentStatus.value if isinstance(self.paymentStatus, PaymentStatus) else self.paymentStatus
        if self.paymentMethod:
            d["paymentMethod"] = self.paymentMethod.value if isinstance(self.paymentMethod, PaymentMethod) else self.paymentMethod
        return d


@dataclass
class RewardConfig:
    restaurantId: str
    isEnabled: bool = True
    rewardRatePercent: int = 5  # 5% of eligible bill in coins
    coinValuePaise: int = 100   # 1 coin = ₹1.00 (100 paise)
    minBillAmountPaise: int = 10000  # ₹100 minimum bill
    maxCoinsPerOrder: int = 250
    maxRedeemPercent: int = 30  # Max 30% of bill payable via coins
    minCoinsToRedeem: int = 10  # Minimum wallet balance needed to redeem
    coinExpiryDays: int = 90
    updatedAt: str = field(default_factory=current_iso_timestamp)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class CustomerWallet:
    id: str
    restaurantId: str
    customerPhone: str
    availableCoins: int = 0
    lifetimeCoinsEarned: int = 0
    lifetimeCoinsRedeemed: int = 0
    lifetimeSavingsPaise: int = 0
    customerName: Optional[str] = None
    lastActiveAt: str = field(default_factory=current_iso_timestamp)
    createdAt: str = field(default_factory=current_iso_timestamp)
    updatedAt: str = field(default_factory=current_iso_timestamp)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class RewardTransaction:
    id: str
    restaurantId: str
    customerPhone: str
    type: RewardTransactionType
    coins: int
    coinValuePaise: int
    equivalentPaise: int
    balanceBefore: int
    balanceAfter: int
    note: str
    orderId: Optional[str] = None
    verifiedBy: str = "system"
    createdAt: str = field(default_factory=current_iso_timestamp)

    def to_dict(self) -> Dict[str, Any]:
        d = asdict(self)
        d["type"] = self.type.value if isinstance(self.type, RewardTransactionType) else self.type
        return d
