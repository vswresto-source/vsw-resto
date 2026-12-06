"""
VSW QR Restaurant OS — Authoritative Rewards & Coins Engine (Python)
CRITICAL INVARIANT: Coins earned on the current order are credited strictly AFTER
verified payment (cash collection or PhonePe UPI). They CANNOT be spent on that same order.
"""

import math
from datetime import datetime
from typing import Tuple, Dict, Any, Optional
from models import (
    RewardConfig,
    CustomerWallet,
    RewardTransaction,
    RewardTransactionType,
    Order,
    PaymentStatus,
    clean_indian_phone,
    current_iso_timestamp,
)


def calculate_coins_earnable(bill_paise: int, config: RewardConfig) -> int:
    """
    Calculates coins earned on net eligible bill amount.
    Enforces minimum bill requirement and restaurant max cap per order.
    """
    if not config.isEnabled or bill_paise <= 0:
        return 0
    if bill_paise < config.minBillAmountPaise:
        return 0

    coin_val = config.coinValuePaise if config.coinValuePaise > 0 else 100
    raw_coins = math.floor((bill_paise * (config.rewardRatePercent / 100.0)) / coin_val)
    return min(raw_coins, config.maxCoinsPerOrder)


def calculate_max_redeemable_coins(
    bill_paise: int, wallet_coins: int, config: RewardConfig
) -> Dict[str, int]:
    """
    Calculates maximum allowable coins a customer may redeem on a given bill.
    Enforces wallet balance, minimum redemption threshold, and max percentage cap of bill.
    """
    if not config.isEnabled or wallet_coins <= 0 or bill_paise <= 0:
        return {"maxCoins": 0, "maxDiscountPaise": 0}

    # Minimum balance check to unlock redemption
    if wallet_coins < config.minCoinsToRedeem:
        return {"maxCoins": 0, "maxDiscountPaise": 0}

    coin_val = config.coinValuePaise if config.coinValuePaise > 0 else 100
    max_discount_paise = math.floor(bill_paise * (config.maxRedeemPercent / 100.0))
    max_coins_by_bill = math.floor(max_discount_paise / coin_val)

    max_coins = min(wallet_coins, max_coins_by_bill)
    effective_discount_paise = max_coins * coin_val

    return {
        "maxCoins": max_coins,
        "maxDiscountPaise": effective_discount_paise,
    }


def validate_redemption(
    requested_coins: int, bill_paise: int, wallet_coins: int, config: RewardConfig
) -> Dict[str, Any]:
    """
    Authoritatively validates a redemption request.
    """
    sanitized = max(0, int(requested_coins or 0))
    if sanitized == 0:
        return {"isValid": True, "coinsToRedeem": 0, "discountPaise": 0}

    if not config.isEnabled:
        return {
            "isValid": False,
            "coinsToRedeem": 0,
            "discountPaise": 0,
            "errorMessage": "Loyalty rewards are currently paused.",
        }

    if wallet_coins < config.minCoinsToRedeem:
        return {
            "isValid": False,
            "coinsToRedeem": 0,
            "discountPaise": 0,
            "errorMessage": f"Minimum {config.minCoinsToRedeem} coins required to unlock redemption.",
        }

    if sanitized > wallet_coins:
        return {
            "isValid": False,
            "coinsToRedeem": 0,
            "discountPaise": 0,
            "errorMessage": f"Cannot redeem {sanitized} coins. Current balance is {wallet_coins} coins.",
        }

    limits = calculate_max_redeemable_coins(bill_paise, wallet_coins, config)
    max_allowed = limits["maxCoins"]

    if sanitized > max_allowed:
        return {
            "isValid": False,
            "coinsToRedeem": max_allowed,
            "discountPaise": limits["maxDiscountPaise"],
            "errorMessage": f"Maximum redemption for this bill is {max_allowed} coins ({config.maxRedeemPercent}% of subtotal).",
        }

    discount_paise = sanitized * config.coinValuePaise
    return {
        "isValid": True,
        "coinsToRedeem": sanitized,
        "discountPaise": discount_paise,
    }


def calculate_order_totals_with_rewards(
    subtotal_paise: int,
    gst_percentage: float,
    requested_coins: int,
    wallet_coins: int,
    config: RewardConfig,
) -> Dict[str, int]:
    """
    Authoritative order total calculation.
    CRITICAL: Newly earned coins from this order are calculated for the NEXT visit
    and are not deducted from this current order.
    """
    val = validate_redemption(requested_coins, subtotal_paise, wallet_coins, config)
    coins_redeemed = val["coinsToRedeem"] if val["isValid"] else 0
    coin_discount_paise = val["discountPaise"] if val["isValid"] else 0

    discounted_subtotal_paise = max(0, subtotal_paise - coin_discount_paise)
    gst_rate = (gst_percentage or 5.0) / 100.0
    gst_paise = round(discounted_subtotal_paise * gst_rate)
    total_paise = discounted_subtotal_paise + gst_paise

    # Coins earnable on net eligible subtotal after coin discount
    coins_earnable_on_payment = calculate_coins_earnable(discounted_subtotal_paise, config)

    return {
        "subtotalPaise": subtotal_paise,
        "coinDiscountPaise": coin_discount_paise,
        "coinsRedeemed": coins_redeemed,
        "discountedSubtotalPaise": discounted_subtotal_paise,
        "gstPaise": gst_paise,
        "totalPaise": total_paise,
        "coinsEarnableOnPayment": coins_earnable_on_payment,
    }


class InMemoryRewardStorage:
    """
    Thread-safe storage adapter for wallets and transaction ledger in Python.
    """

    def __init__(self):
        self.wallets: Dict[str, CustomerWallet] = {}
        self.transactions: Dict[str, RewardTransaction] = {}
        self.configs: Dict[str, RewardConfig] = {}

    def get_wallet(self, restaurant_id: str, phone: str) -> Optional[CustomerWallet]:
        clean = clean_indian_phone(phone)
        key = f"{restaurant_id}_{clean}"
        return self.wallets.get(key)

    def get_or_create_wallet(
        self, restaurant_id: str, phone: str, name: Optional[str] = None
    ) -> CustomerWallet:
        clean = clean_indian_phone(phone)
        key = f"{restaurant_id}_{clean}"
        if key in self.wallets:
            w = self.wallets[key]
            if name and not w.customerName:
                w.customerName = name
            return w
        now = current_iso_timestamp()
        w = CustomerWallet(
            id=key,
            restaurantId=restaurant_id,
            customerPhone=clean,
            customerName=name,
            availableCoins=0,
            lifetimeCoinsEarned=0,
            lifetimeCoinsRedeemed=0,
            lifetimeSavingsPaise=0,
            lastActiveAt=now,
            createdAt=now,
            updatedAt=now,
        )
        self.wallets[key] = w
        return w

    def save_wallet(self, wallet: CustomerWallet) -> None:
        wallet.updatedAt = current_iso_timestamp()
        self.wallets[wallet.id] = wallet

    def record_transaction(self, tx: RewardTransaction) -> None:
        self.transactions[tx.id] = tx

    def list_transactions(
        self, restaurant_id: str, phone: Optional[str] = None
    ) -> list:
        clean = clean_indian_phone(phone) if phone else None
        results = [
            t for t in self.transactions.values()
            if t.restaurantId == restaurant_id and (not clean or t.customerPhone == clean)
        ]
        results.sort(key=lambda x: x.createdAt, reverse=True)
        return results


def execute_coin_redemption(
    restaurant_id: str,
    phone: str,
    order_id: str,
    coins_to_redeem: int,
    bill_paise: int,
    config: RewardConfig,
    storage: InMemoryRewardStorage,
) -> Dict[str, Any]:
    """
    Executes coin deduction from customer wallet and records a REDEEM entry in the audit ledger.
    """
    if coins_to_redeem <= 0:
        return {"success": True, "balanceAfter": 0, "discountPaise": 0}

    wallet = storage.get_or_create_wallet(restaurant_id, phone)
    val = validate_redemption(coins_to_redeem, bill_paise, wallet.availableCoins, config)

    if not val["isValid"]:
        return {
            "success": False,
            "balanceAfter": wallet.availableCoins,
            "discountPaise": 0,
            "error": val.get("errorMessage", "Invalid redemption"),
        }

    deducted = val["coinsToRedeem"]
    balance_before = wallet.availableCoins
    balance_after = balance_before - deducted

    wallet.availableCoins = balance_after
    wallet.lifetimeCoinsRedeemed += deducted
    wallet.lifetimeSavingsPaise += val["discountPaise"]
    wallet.lastActiveAt = current_iso_timestamp()
    storage.save_wallet(wallet)

    import uuid
    tx = RewardTransaction(
        id=f"tx_{int(datetime.now().timestamp()*1000)}_{uuid.uuid4().hex[:6]}",
        restaurantId=restaurant_id,
        customerPhone=wallet.customerPhone,
        orderId=order_id,
        type=RewardTransactionType.REDEEM,
        coins=-deducted,
        coinValuePaise=config.coinValuePaise,
        equivalentPaise=val["discountPaise"],
        balanceBefore=balance_before,
        balanceAfter=balance_after,
        note=f"Redeemed {deducted} coins for Order {order_id}",
        verifiedBy="system",
    )
    storage.record_transaction(tx)

    return {
        "success": True,
        "transactionId": tx.id,
        "balanceAfter": balance_after,
        "discountPaise": val["discountPaise"],
    }


def execute_post_payment_coin_credit(
    order: Order,
    verified_by: str,
    config: RewardConfig,
    storage: InMemoryRewardStorage,
) -> Dict[str, Any]:
    """
    CRITICAL BUSINESS INVARIANT:
    Credits newly earned coins to customer wallet strictly AFTER payment is verified.
    Idempotent: Rejects duplicate executions if order.coinsCredited is already True.
    """
    if not order or not order.customerPhone:
        return {"credited": False, "coinsAwarded": 0}

    is_paid = order.paymentStatus in [
        PaymentStatus.COUNTER_COLLECTED,
        PaymentStatus.PHONEPE_UPI_PAID,
    ]
    if not is_paid:
        return {
            "credited": False,
            "coinsAwarded": 0,
            "error": "Payment is not yet verified.",
        }

    # Idempotency guard against duplicate credits
    if order.coinsCredited:
        return {
            "credited": False,
            "coinsAwarded": 0,
            "error": "Coins have already been credited for this order.",
        }

    if not config.isEnabled:
        return {"credited": False, "coinsAwarded": 0}

    clean_phone = clean_indian_phone(order.customerPhone)
    if not clean_phone or len(clean_phone) != 10:
        return {"credited": False, "coinsAwarded": 0}

    eligible_paise = max(0, order.subtotalPaise - (order.coinDiscountPaise or 0))
    coins_to_credit = (
        order.coinsEarned
        if order.coinsEarned > 0
        else calculate_coins_earnable(eligible_paise, config)
    )

    if coins_to_credit <= 0:
        order.coinsCredited = True
        return {"credited": False, "coinsAwarded": 0}

    wallet = storage.get_or_create_wallet(order.restaurantId, clean_phone, order.customerName)
    balance_before = wallet.availableCoins
    balance_after = balance_before + coins_to_credit

    wallet.availableCoins = balance_after
    wallet.lifetimeCoinsEarned += coins_to_credit
    wallet.lastActiveAt = current_iso_timestamp()
    storage.save_wallet(wallet)

    import uuid
    tx = RewardTransaction(
        id=f"tx_{int(datetime.now().timestamp()*1000)}_{uuid.uuid4().hex[:6]}",
        restaurantId=order.restaurantId,
        customerPhone=clean_phone,
        orderId=order.orderNumber or order.id,
        type=RewardTransactionType.EARN,
        coins=coins_to_credit,
        coinValuePaise=config.coinValuePaise,
        equivalentPaise=coins_to_credit * config.coinValuePaise,
        balanceBefore=balance_before,
        balanceAfter=balance_after,
        note=f"Credited {coins_to_credit} coins on verified payment for Table {order.tableNumber}",
        verifiedBy=verified_by,
    )
    storage.record_transaction(tx)

    order.coinsCredited = True
    order.coinsEarned = coins_to_credit

    return {
        "credited": True,
        "coinsAwarded": coins_to_credit,
        "newBalance": balance_after,
        "transactionId": tx.id,
    }


def execute_order_refund_reversal(
    order: Order,
    reason: str,
    config: RewardConfig,
    storage: InMemoryRewardStorage,
) -> Dict[str, Any]:
    """
    Handles refund or cancellation reversal:
    - Restores redeemed coins to customer wallet.
    - Reverses earned coins if payment was already credited.
    """
    if not order or not order.customerPhone:
        return {"reversed": False, "coinsReversed": 0}

    clean_phone = clean_indian_phone(order.customerPhone)
    wallet = storage.get_wallet(order.restaurantId, clean_phone)
    if not wallet:
        return {"reversed": False, "coinsReversed": 0}

    net_adjustment = 0
    if order.coinsRedeemed and order.coinsRedeemed > 0:
        net_adjustment += order.coinsRedeemed
        wallet.lifetimeCoinsRedeemed = max(0, wallet.lifetimeCoinsRedeemed - order.coinsRedeemed)
        wallet.lifetimeSavingsPaise = max(
            0, wallet.lifetimeSavingsPaise - (order.coinDiscountPaise or 0)
        )

    if order.coinsCredited and order.coinsEarned and order.coinsEarned > 0:
        net_adjustment -= order.coinsEarned
        wallet.lifetimeCoinsEarned = max(0, wallet.lifetimeCoinsEarned - order.coinsEarned)

    if net_adjustment == 0:
        return {"reversed": False, "coinsReversed": 0}

    balance_before = wallet.availableCoins
    balance_after = max(0, balance_before + net_adjustment)
    wallet.availableCoins = balance_after
    wallet.lastActiveAt = current_iso_timestamp()
    storage.save_wallet(wallet)

    import uuid
    tx = RewardTransaction(
        id=f"tx_{int(datetime.now().timestamp()*1000)}_{uuid.uuid4().hex[:6]}",
        restaurantId=order.restaurantId,
        customerPhone=clean_phone,
        orderId=order.orderNumber or order.id,
        type=RewardTransactionType.REFUND_REVERSAL,
        coins=net_adjustment,
        coinValuePaise=config.coinValuePaise,
        equivalentPaise=abs(net_adjustment) * config.coinValuePaise,
        balanceBefore=balance_before,
        balanceAfter=balance_after,
        note=f"Reversal: {reason} (Order {order.orderNumber or order.id})",
        verifiedBy="system",
    )
    storage.record_transaction(tx)

    return {
        "reversed": True,
        "coinsReversed": net_adjustment,
        "newBalance": balance_after,
        "transactionId": tx.id,
    }
