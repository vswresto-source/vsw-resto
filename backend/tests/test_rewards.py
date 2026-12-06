"""
Automated Unit Tests for VSW QR Restaurant OS Python Rewards & Coins Engine
Run with: python3 -m unittest discover backend/tests
"""

import unittest
import sys
import os

# Add backend directory to sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../services")))

from models import (
    RewardConfig,
    Order,
    OrderItem,
    OrderStatus,
    PaymentStatus,
    PaymentMethod,
    CustomerWallet,
)
from services.rewards_service import (
    calculate_coins_earnable,
    calculate_max_redeemable_coins,
    validate_redemption,
    calculate_order_totals_with_rewards,
    InMemoryRewardStorage,
    execute_coin_redemption,
    execute_post_payment_coin_credit,
    execute_order_refund_reversal,
)


class TestRewardsAndCoinsEngine(unittest.TestCase):

    def setUp(self):
        self.config = RewardConfig(
            restaurantId="annapurna_demo",
            isEnabled=True,
            rewardRatePercent=5,      # 5% of eligible bill back in coins
            coinValuePaise=100,       # 1 coin = ₹1.00 (100 paise)
            minBillAmountPaise=10000, # ₹100 minimum order
            maxCoinsPerOrder=150,     # Cap of 150 coins per ticket
            maxRedeemPercent=30,      # Max 30% of bill payable via coins
            minCoinsToRedeem=10,      # Min 10 coins balance to redeem
        )
        self.storage = InMemoryRewardStorage()

    def test_coin_earning_calculation(self):
        """Test authoritative coin calculation based on eligible bill amount."""
        # Under minimum bill (₹80 < ₹100 min)
        self.assertEqual(calculate_coins_earnable(8000, self.config), 0)

        # Standard qualifying bill (₹500 @ 5% = 25 coins)
        self.assertEqual(calculate_coins_earnable(50000, self.config), 25)

        # High bill capped at maxCoinsPerOrder (₹5000 @ 5% = 250, capped at 150)
        self.assertEqual(calculate_coins_earnable(500000, self.config), 150)

        # Disabled config awards 0
        disabled_config = RewardConfig(restaurantId="annapurna_demo", isEnabled=False)
        self.assertEqual(calculate_coins_earnable(50000, disabled_config), 0)

    def test_redemption_limits_and_caps(self):
        """Test redemption boundary rules and caps."""
        # Below minimum balance (has 8, needs 10)
        limits = calculate_max_redeemable_coins(50000, 8, self.config)
        self.assertEqual(limits["maxCoins"], 0)

        # Capped by 30% bill limit: Bill ₹200 (20000 paise), 30% = ₹60 => max 60 coins
        limits_bill = calculate_max_redeemable_coins(20000, 100, self.config)
        self.assertEqual(limits_bill["maxCoins"], 60)
        self.assertEqual(limits_bill["maxDiscountPaise"], 6000)

        # Bounded by available wallet: Bill ₹500 (max allowed 150), user has only 20
        limits_wallet = calculate_max_redeemable_coins(50000, 20, self.config)
        self.assertEqual(limits_wallet["maxCoins"], 20)

    def test_critical_business_rule_post_payment_invariant(self):
        """
        CRITICAL BUSINESS RULE:
        Coins earned from current order cannot be redeemed on that same order.
        Only prior balance is redeemable at checkout.
        """
        prior_balance = 50  # 50 coins in wallet
        subtotal_paise = 50000  # ₹500 bill

        totals = calculate_order_totals_with_rewards(
            subtotal_paise=subtotal_paise,
            gst_percentage=5.0,
            requested_coins=30,
            wallet_coins=prior_balance,
            config=self.config,
        )

        self.assertEqual(totals["coinsRedeemed"], 30)
        self.assertEqual(totals["coinDiscountPaise"], 3000)  # ₹30.00 off
        self.assertEqual(totals["discountedSubtotalPaise"], 47000)  # ₹470.00
        self.assertEqual(totals["gstPaise"], 2350)  # 5% of ₹470 = ₹23.50
        self.assertEqual(totals["totalPaise"], 49350)  # Total payable = ₹493.50

        # Newly earned coins (23 coins on ₹470) are slated for NEXT visit
        self.assertEqual(totals["coinsEarnableOnPayment"], 23)

    def test_payment_verification_and_idempotency(self):
        """Test that coins are credited only after verified payment, with double-credit protection."""
        order = Order(
            id="ord_py_01",
            orderNumber="ORD-5501",
            restaurantId="annapurna_demo",
            tableId="table_1",
            tableNumber="Table 1",
            qrToken="tok_py_01",
            customerSessionToken="sess_py_01",
            customerPhone="9876543210",
            customerName="Deepak Rao",
            items=[],
            itemCount=2,
            subtotalPaise=40000,
            gstPaise=2000,
            totalPaise=42000,
            status=OrderStatus.PENDING,
            paymentStatus=PaymentStatus.COUNTER_UNPAID,  # Unpaid
            coinsEarned=20,
            coinsCredited=False,
        )

        # 1. Attempt credit on unpaid order: must reject
        unpaid_res = execute_post_payment_coin_credit(
            order, "counter_staff", self.config, self.storage
        )
        self.assertFalse(unpaid_res["credited"])

        # 2. Mark payment verified via Counter Cash
        order.paymentStatus = PaymentStatus.COUNTER_COLLECTED
        paid_res = execute_post_payment_coin_credit(
            order, "counter_staff", self.config, self.storage
        )
        self.assertTrue(paid_res["credited"])
        self.assertEqual(paid_res["coinsAwarded"], 20)

        # Verify wallet balance
        wallet = self.storage.get_wallet("annapurna_demo", "9876543210")
        self.assertIsNotNone(wallet)
        self.assertEqual(wallet.availableCoins, 20)

        # 3. Idempotency test: Call again on same order, must reject duplicate credit
        dup_res = execute_post_payment_coin_credit(
            order, "counter_staff", self.config, self.storage
        )
        self.assertFalse(dup_res["credited"])
        self.assertEqual(wallet.availableCoins, 20)  # Unchanged

    def test_refund_reversal_on_cancellation(self):
        """Test that cancelled/rejected orders restore redeemed coins to diner's wallet."""
        # Setup initial wallet with 40 coins
        wallet = self.storage.get_or_create_wallet("annapurna_demo", "9845011223")
        wallet.availableCoins = 40
        self.storage.save_wallet(wallet)

        # Customer redeems 25 coins on order
        red_res = execute_coin_redemption(
            "annapurna_demo", "9845011223", "ORD-5502", 25, 30000, self.config, self.storage
        )
        self.assertTrue(red_res["success"])
        self.assertEqual(self.storage.get_wallet("annapurna_demo", "9845011223").availableCoins, 15)

        # Kitchen rejects order due to stock out
        rejected_order = Order(
            id="ord_py_02",
            orderNumber="ORD-5502",
            restaurantId="annapurna_demo",
            tableId="table_2",
            tableNumber="Table 2",
            qrToken="tok_py_02",
            customerSessionToken="sess_py_02",
            customerPhone="9845011223",
            items=[],
            itemCount=1,
            subtotalPaise=30000,
            gstPaise=1500,
            totalPaise=28500,
            status=OrderStatus.REJECTED,
            paymentStatus=PaymentStatus.COUNTER_UNPAID,
            coinsRedeemed=25,
            coinDiscountPaise=2500,
        )

        rev_res = execute_order_refund_reversal(
            rejected_order, "Item out of stock", self.config, self.storage
        )
        self.assertTrue(rev_res["reversed"])
        self.assertEqual(rev_res["coinsReversed"], 25)

        # Diner's balance is fully restored to 40 coins
        restored_wallet = self.storage.get_wallet("annapurna_demo", "9845011223")
        self.assertEqual(restored_wallet.availableCoins, 40)


if __name__ == "__main__":
    unittest.main()
