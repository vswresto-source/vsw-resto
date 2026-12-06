/**
 * Automated Test Suite for VSW Restaurant OS Rewards & Coins Engine
 * Run with: npx tsx src/lib/rewards.test.ts
 */

import {
  DEFAULT_REWARD_CONFIG,
  calculateCoinsEarnable,
  calculateMaxRedeemableCoins,
  validateRedemption,
  calculateOrderTotalsWithRewards,
  executePostPaymentCoinCredit,
  executeCoinRedemption,
  executeOrderRefundReversal,
  getCustomerWallet,
} from './rewards';
import { Order, RewardConfig } from '../types';

let testsPassed = 0;
let testsFailed = 0;

function assert(condition: boolean, testName: string, details?: any) {
  if (condition) {
    console.log(`✅ PASS: ${testName}`);
    testsPassed++;
  } else {
    console.error(`❌ FAIL: ${testName}`, details || '');
    testsFailed++;
  }
}

async function runTestSuite() {
  console.log('\n======================================================');
  console.log('🧪 RUNNING VSW RESTAURANT OS REWARDS & COINS TEST SUITE');
  console.log('======================================================\n');

  const testConfig: RewardConfig = {
    ...DEFAULT_REWARD_CONFIG,
    isEnabled: true,
    rewardRatePercent: 5, // 5% of eligible bill in coins
    coinValuePaise: 100, // 1 coin = ₹1.00 (100 paise)
    minBillAmountPaise: 10000, // Min ₹100 order to earn coins
    maxCoinsPerOrder: 150, // Max 150 coins per order
    maxRedeemPercent: 30, // Max 30% of order payable with coins
    minCoinsToRedeem: 10, // Min 10 coins needed to redeem
  };

  // --------------------------------------------------------------------------
  // Scenario 1: Reward Coin Calculation based on Eligible Bill Amount
  // --------------------------------------------------------------------------
  console.log('--- Test Group 1: Authoritative Coin Earning Calculation ---');
  
  // Under minimum bill (₹80 < ₹100 min)
  const coinsUnderMin = calculateCoinsEarnable(8000, testConfig);
  assert(coinsUnderMin === 0, 'Bill under min amount (₹80 < ₹100) earns 0 coins');

  // Standard qualifying bill (₹500 @ 5% => 25 coins)
  const coinsNormal = calculateCoinsEarnable(50000, testConfig);
  assert(coinsNormal === 25, '₹500 bill at 5% earn rate awards exactly 25 coins');

  // Large bill exceeding max cap (₹5000 @ 5% = 250 coins, capped at 150)
  const coinsCapped = calculateCoinsEarnable(500000, testConfig);
  assert(coinsCapped === 150, 'Max cap per order is strictly enforced (150 coins max)');

  // Disabled rewards
  const coinsDisabled = calculateCoinsEarnable(50000, { ...testConfig, isEnabled: false });
  assert(coinsDisabled === 0, 'When rewards are disabled, 0 coins are awarded');

  // --------------------------------------------------------------------------
  // Scenario 2: Maximum Coin Redemption Limits
  // --------------------------------------------------------------------------
  console.log('\n--- Test Group 2: Redemption Limits and Caps ---');

  // Insufficient wallet balance for minimum threshold (has 8, needs 10)
  const underThreshold = calculateMaxRedeemableCoins(50000, 8, testConfig);
  assert(underThreshold.maxCoins === 0, 'Wallet below min redemption threshold (8 < 10) cannot redeem');

  // User has 100 coins, Bill is ₹200 (20000 paise). Max 30% = ₹60 => max 60 coins
  const cappedByBill = calculateMaxRedeemableCoins(20000, 100, testConfig);
  assert(cappedByBill.maxCoins === 60, 'Redemption is capped at 30% of bill (60 coins / ₹60.00)');
  assert(cappedByBill.maxDiscountPaise === 6000, 'Max discount paise is exactly 6000 paise');

  // User has 20 coins, Bill is ₹500 (Max 30% = ₹150 / 150 coins). User only has 20 coins
  const cappedByWallet = calculateMaxRedeemableCoins(50000, 20, testConfig);
  assert(cappedByWallet.maxCoins === 20, 'Redemption is bounded by available wallet balance (20 coins)');

  // --------------------------------------------------------------------------
  // Scenario 3: Critical Business Rule - Current Order Coins Cannot Pay Current Bill
  // --------------------------------------------------------------------------
  console.log('\n--- Test Group 3: Critical Business Rule (Post-Payment Crediting) ---');

  const customerWalletCoinsBefore = 50; // Previous balance
  const subtotalPaise = 50000; // ₹500
  const totals = calculateOrderTotalsWithRewards(
    subtotalPaise,
    5, // 5% GST
    30, // Request to redeem 30 previous coins
    customerWalletCoinsBefore,
    testConfig
  );

  assert(totals.coinsRedeemed === 30, 'Customer redeems 30 PREVIOUSLY EARNED coins');
  assert(totals.coinDiscountPaise === 3000, 'Coin discount is ₹30.00 (3000 paise)');
  assert(totals.discountedSubtotalPaise === 47000, 'Discounted subtotal is ₹470.00');
  assert(totals.gstPaise === 2350, 'GST is 5% of discounted subtotal (₹23.50)');
  assert(totals.totalPaise === 49350, 'Total bill to pay is ₹493.50 (49350 paise)');
  assert(
    totals.coinsEarnableOnPayment === 23,
    'Newly earned coins (23 coins on ₹470) are calculated for NEXT visit and NOT deducted from this bill'
  );

  // --------------------------------------------------------------------------
  // Scenario 4: Payment Verification & Idempotency
  // --------------------------------------------------------------------------
  console.log('\n--- Test Group 4: Payment Verification & Idempotent Credit ---');

  const mockOrder: Order = {
    id: 'test_ord_101',
    orderNumber: 'ORD-9901',
    restaurantId: 'test_rest_01',
    tableId: 'table_1',
    tableNumber: 'Table 1',
    qrToken: 'tok_123',
    customerSessionToken: 'sess_123',
    customerPhone: '9988776655',
    customerName: 'Suresh Kumar',
    items: [],
    itemCount: 2,
    subtotalPaise: 40000,
    gstPaise: 2000,
    totalPaise: 42000,
    currency: 'INR',
    status: 'pending',
    paymentStatus: 'counter_unpaid', // UNPAID
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // Attempting credit on unpaid order must be rejected
  const unpaidResult = await executePostPaymentCoinCredit(mockOrder, 'counter_staff');
  assert(!unpaidResult.credited, 'Cannot credit coins when paymentStatus is counter_unpaid');

  // Simulate payment verified via Counter Cash
  mockOrder.paymentStatus = 'counter_collected';
  mockOrder.coinsEarned = 20;

  const paidResult1 = await executePostPaymentCoinCredit(mockOrder, 'counter_staff');
  assert(paidResult1.credited && paidResult1.coinsAwarded === 20, 'Coins successfully credited after counter cash verified');

  // Verify wallet balance
  const walletAfterCredit = await getCustomerWallet(mockOrder.restaurantId, mockOrder.customerPhone!);
  assert(walletAfterCredit !== null && walletAfterCredit.availableCoins >= 20, 'Customer wallet balance increased by 20 coins');

  // Test idempotency: Calling credit again on same order must NOT double credit
  mockOrder.coinsCredited = true;
  const duplicateResult = await executePostPaymentCoinCredit(mockOrder, 'counter_staff');
  assert(!duplicateResult.credited, 'Duplicate payment verification correctly rejected by idempotency check');

  // --------------------------------------------------------------------------
  // Scenario 5: Refund Reversal on Cancellation
  // --------------------------------------------------------------------------
  console.log('\n--- Test Group 5: Refund Reversal upon Order Cancellation ---');

  const orderWithRedemption: Order = {
    id: 'test_ord_102',
    orderNumber: 'ORD-9902',
    restaurantId: 'test_rest_01',
    tableId: 'table_2',
    tableNumber: 'Table 2',
    qrToken: 'tok_456',
    customerSessionToken: 'sess_456',
    customerPhone: '9988776655',
    items: [],
    itemCount: 1,
    subtotalPaise: 30000,
    gstPaise: 1500,
    totalPaise: 29500,
    currency: 'INR',
    status: 'rejected',
    paymentStatus: 'counter_unpaid',
    coinsRedeemed: 20,
    coinDiscountPaise: 2000,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const reversalResult = await executeOrderRefundReversal(orderWithRedemption, 'Kitchen out of stock');
  assert(reversalResult.reversed && reversalResult.coinsReversed === 20, 'Customer restored 20 redeemed coins upon order rejection');

  console.log('\n======================================================');
  console.log(`📊 TEST RESULTS: ${testsPassed} PASSED, ${testsFailed} FAILED`);
  console.log('======================================================\n');

  if (testsFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTestSuite().catch((e) => {
  console.error('Fatal test error:', e);
  process.exit(1);
});
