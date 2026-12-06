# VSW QR Restaurant OS — Rewards & Coins: API Documentation & Migration Guide

**Product**: VSW QR Restaurant OS  
**Module**: Rewards & Coins Engine  
**Release**: India-Ready MVP Finalization  
**Specification**: 100% Authoritative Integer Paise Arithmetic, Strict Post-Payment Earning Invariant, Auditable Double-Entry Ledger.

---

## 1. Architectural Overview & Critical Invariants

The VSW Rewards & Coins module is designed specifically for Indian dine-in restaurants, cafés, and QSRs. It is architected to eliminate frontend calculation trust and enforce strict business integrity:

1. **Strict Post-Payment Crediting**:  
   Coins calculated for Order $N$ are **never** credited nor usable during the placement of Order $N$. They enter a `pending` state and are committed to `customerWallets/{restaurantId}_{phone}` only upon verified payment confirmation (`counter_collected` or `phonepe_upi_paid`).
2. **Prior Balance Redemption**:  
   Only coins accumulated and confirmed in previous visits are redeemable at checkout, subject to restaurant-configured caps (e.g., maximum 30% of subtotal, minimum 10 coins balance).
3. **Idempotency & Double-Credit Safeguards**:  
   Payment events inspect `order.coinsCredited`. If an order has already been credited, repeated cashier clicks or reconnects return immediately without duplicate issuance.
4. **Refund & Cancellation Reversals**:  
   Orders rejected or cancelled trigger automatic reversals in the immutable transaction ledger (`REFUND_REVERSAL`), returning redeemed coins to the diner's balance and rolling back unearned rewards.
5. **Exact Integer Paise Math**:  
   All monetary amounts ($₹1.00 = 100\text{ paise}$) use integer math. Floating-point arithmetic is strictly prohibited.

---

## 2. Firestore Database Schemas

### 2.1. `rewardConfigs/{restaurantId}`
| Field | Type | Description |
| :--- | :--- | :--- |
| `restaurantId` | `string` | Unique identifier of restaurant tenant |
| `isEnabled` | `boolean` | Master toggle to enable/pause loyalty rewards |
| `rewardRatePercent` | `number` | Earn rate percentage (e.g., 5 = 5% of eligible bill) |
| `coinValuePaise` | `number` | Integer paise value of 1 coin (e.g., 100 = ₹1.00) |
| `minBillAmountPaise` | `number` | Minimum bill subtotal required to qualify for earning |
| `maxCoinsPerOrder` | `number` | Cap on coins earnable per single ticket |
| `maxRedeemPercent` | `number` | Maximum percentage of bill payable via coins (e.g. 30%) |
| `minCoinsToRedeem` | `number` | Minimum customer wallet balance required to unlock redemption |
| `coinExpiryDays` | `number` | Days before earned coins expire (0 = never expire) |
| `updatedAt` | `string (ISO)` | Last configuration update timestamp |

### 2.2. `customerWallets/{restaurantId}_{phone}`
| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | Composite key: `${restaurantId}_${clean10DigitPhone}` |
| `restaurantId` | `string` | Tenant ID |
| `customerPhone` | `string` | Clean 10-digit Indian mobile number |
| `customerName` | `string?` | Optional diner name captured at table checkout |
| `availableCoins` | `number` | Current spendable coin balance |
| `lifetimeCoinsEarned`| `number` | Cumulative total of coins awarded since account inception |
| `lifetimeCoinsRedeemed` | `number` | Cumulative total of coins redeemed |
| `lifetimeSavingsPaise`| `number` | Cumulative rupee savings granted (in integer paise) |
| `lastActiveAt` | `string (ISO)` | Timestamp of most recent earn/redeem action |

### 2.3. `rewardTransactions/{transactionId}` (Auditable Ledger)
| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | Unique transaction ID (e.g. `tx_1730000000000_abcde`) |
| `restaurantId` | `string` | Tenant ID |
| `customerPhone` | `string` | Clean 10-digit Indian phone |
| `orderId` | `string?` | Order ticket number (e.g., `ORD-8921`) |
| `type` | `string` | `'EARN' \| 'REDEEM' \| 'REFUND_REVERSAL' \| 'EXPIRY_ADJUSTMENT'` |
| `coins` | `number` | Signed integer: positive for credits, negative for debits |
| `coinValuePaise` | `number` | Snapshot value of 1 coin at transaction time |
| `equivalentPaise` | `number` | Absolute INR value in integer paise |
| `balanceBefore` | `number` | Balance immediately before transaction |
| `balanceAfter` | `number` | Balance immediately after transaction |
| `note` | `string` | Human-readable audit note |
| `verifiedBy` | `string` | Origin: `'counter_staff' \| 'phonepe' \| 'system'` |
| `createdAt` | `string (ISO)` | Immutable creation timestamp |

---

## 3. Core Engine Service API Reference (`src/lib/rewards.ts`)

### `calculateCoinsEarnable(billPaise, config)`
Computes coins earnable on net eligible subtotal.
- **Parameters**: `billPaise: number`, `config: RewardConfig`
- **Returns**: `number` (clamped between 0 and `config.maxCoinsPerOrder`)

### `calculateMaxRedeemableCoins(billPaise, walletCoins, config)`
Computes maximum allowed coin redemption for a given bill.
- **Parameters**: `billPaise: number`, `walletCoins: number`, `config: RewardConfig`
- **Returns**: `{ maxCoins: number, maxDiscountPaise: number }`

### `calculateOrderTotalsWithRewards(subtotalPaise, gstRate, requestedCoins, walletCoins, config)`
Authoritatively computes net subtotal, coin discount, taxes, and prospective post-payment coin award.
- **Returns**:
  ```typescript
  {
    subtotalPaise: number;
    coinDiscountPaise: number;
    coinsRedeemed: number;
    discountedSubtotalPaise: number;
    gstPaise: number;
    totalPaise: number;
    coinsEarnableOnPayment: number;
  }
  ```

### `executePostPaymentCoinCredit(order, verifiedBy)`
Applies coins earned to customer wallet upon verified payment event.
- **Invariants**: Idempotent. Validates `order.paymentStatus in ['counter_collected', 'phonepe_upi_paid']` and `order.coinsCredited !== true`.
- **Returns**: `Promise<{ credited: boolean; coinsAwarded: number; newBalance?: number }>`

### `executeCoinRedemption(restaurantId, phone, orderId, coinsToRedeem, billPaise, config)`
Deducts redeemed coins from customer wallet and writes a `REDEEM` ledger entry during checkout.
- **Returns**: `Promise<{ success: boolean; transactionId?: string; balanceAfter: number; discountPaise: number }>`

### `executeOrderRefundReversal(order, reason)`
Restores redeemed coins to customer wallet if kitchen cancels or rejects an order.
- **Returns**: `Promise<{ reversed: boolean; coinsReversed: number }>`

---

## 4. Automated Test Verification

The module includes an automated test harness covering all critical edge cases:
```bash
npx tsx src/lib/rewards.test.ts
```
**Test Coverage Results**:
- Group 1: Authoritative coin calculation based on eligible bill amount (100% pass)
- Group 2: Redemption limits, minimum wallet thresholds, and bill % caps (100% pass)
- Group 3: Critical Business Rule: post-payment earning invariant (100% pass)
- Group 4: Payment verification (Counter Cash + PhonePe UPI) and idempotency check (100% pass)
- Group 5: Reversal on order cancellation / rejection (100% pass)

---

## 5. Deployment and Migration Instructions

### Step 1: Deploy Firestore Security Rules
Rules have been updated in `firestore.rules` and deployed via `deploy_firebase`.
Verification: Check that `/rewardConfigs/{id}`, `/customerWallets/{id}`, and `/rewardTransactions/{id}` pass validation.

### Step 2: Tenant Initial Seeding (Optional)
If provisioning a new restaurant tenant, initialize their default reward rules:
```typescript
import { saveRewardConfig, DEFAULT_REWARD_CONFIG } from './src/lib/rewards';
await saveRewardConfig('new_restaurant_id', DEFAULT_REWARD_CONFIG);
```

### Step 3: Backward Compatibility Guarantee
- Existing orders lacking `coinsRedeemed` or `coinsEarned` remain valid; the engine defaults them to 0.
- Guests checking out without entering phone numbers continue through the standard anonymous table order workflow without error.
