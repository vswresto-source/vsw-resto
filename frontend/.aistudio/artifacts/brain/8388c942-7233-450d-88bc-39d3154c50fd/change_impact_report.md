# VSW Restaurant OS — Rewards & Coins: Change-Impact Report & Architectural Specification

**Product**: VSW QR Restaurant OS  
**Module**: Rewards & Coins Engine  
**Tenant**: Multi-Tenant Indian Restaurant Architecture (Default Demo: Annapurna Family Restaurant)  
**Specification Date**: October 2026

---

## 1. Executive Summary

This report evaluates the existing VSW QR Restaurant OS codebase to introduce a production-grade **Rewards & Coins** system without disrupting active restaurant operations, menu management, KDS workflows, or table QR ordering.

The module enables restaurants to incentivize repeat visits by issuing loyalty coins based on bill amount. In accordance with the **Critical Business Rule**, newly earned coins are credited strictly after verified payment and cannot be redeemed on the current bill. Customers can, however, redeem previously accumulated coins at checkout to receive instant discounts up to owner-configured thresholds.

---

## 2. Codebase Inspection & Reusable Component Inventory

| Module / Component | File Location | Existing Capability | Reusability & Integration Point |
| :--- | :--- | :--- | :--- |
| **Order Model & Types** | `src/types/index.ts` | Defines `Order`, `OrderItem`, integer paise arithmetic (`subtotalPaise`, `gstPaise`, `totalPaise`), `OrderStatus`, `PaymentStatus`. | **Extend**: Add `coinsRedeemed`, `coinDiscountPaise`, `coinsEarned`, `coinsCredited` to `Order` without breaking existing fields. |
| **Currency & Integer Paise** | `src/lib/currency.ts` | `formatPaise`, `rupeesToPaise`, `paiseToRupees`, `isValidIndianPhone`. | **Reuse**: Leverage integer paise everywhere to avoid IEEE 754 floating point errors. Coin values and discount totals will be represented in integer paise. |
| **Customer Menu & Cart** | `src/pages/customer/CustomerMenu.tsx` | Mobile-app style layout, table context, cart management, customer phone capture, subtotal & GST calculation, order creation. | **Extend**: Integrate customer phone-based wallet lookup, available coins card, and redemption slider prior to order dispatch. |
| **Payment Modal (PhonePe UPI)**| `src/components/payment/PhonePeCheckoutModal.tsx` | Dynamic NPCI-compliant UPI QR and deep links, payment status callback `onPaymentSuccess(txnId)`. | **Hook**: Trigger wallet crediting upon verified PhonePe settlement event. |
| **Order Tracking** | `src/pages/customer/OrderStatusPage.tsx` | Real-time order progress via Firestore `onSnapshot`, settlement card, pay-later button. | **Extend**: Display breakdown of coin discounts applied and celebratory "Coins Credited" badge once payment is marked verified. |
| **Restaurant POS & KDS** | `src/pages/app/RestaurantApp.tsx` | Live orders table, KDS, counter cash collection (`handleMarkPaymentCollected`), settings, reports. | **Hook & Extend**: Hook cash collection to trigger coin crediting. Add dedicated **Rewards & Coins** navigation tab for owner configuration and analytics. |
| **Database & Security** | `firebase-blueprint.json`, `firestore.rules` | Firestore schema definitions and role-based security rules. | **Extend**: Add `rewardConfigs`, `customerWallets`, and `rewardTransactions` ledger rules. |

---

## 3. Critical Business Rules & Invariants

1. **Post-Payment Earning Only**:
   - Coins from Order $N$ are calculated when the order is initiated, but are in a `pending` state.
   - Coins are **authoritatively credited** to the customer wallet only when `order.paymentStatus` changes to `'counter_collected'` or `'phonepe_upi_paid'`.
   - Under no circumstances can coins earned from Order $N$ be deducted from Order $N$.
2. **Prior Balance Redemption**:
   - Only coins previously earned and credited to `customerWallets/{restaurantId}_{phone}` before the current order checkout can be redeemed.
3. **Double-Credit & Idempotency Safeguards**:
   - Every coin issuance and redemption must reference a unique `orderId` and write an immutable row to `rewardTransactions`.
   - Repeated clicks or reconnects on payment verification check if `order.coinsCredited == true` to prevent duplicate ledger credits.
4. **Authoritative Calculation Engine**:
   - Frontend inputs (coins to redeem) are re-validated against current wallet balance, eligible bill subtotal, and owner caps (max % of bill, minimum bill).
5. **Multi-Tenant & Outlet Isolation**:
   - Wallets and ledgers are partitioned by `restaurantId` and normalized Indian customer phone (`+91` / 10-digit).

---

## 4. Proposed Database Schema Extensions

### 4.1. `rewardConfigs/{restaurantId}`
```typescript
export interface RewardConfig {
  restaurantId: string;
  isEnabled: boolean;
  rewardRatePercent: number; // e.g., 5 => 5 coins per ₹100 eligible bill (or 5%)
  coinValuePaise: number;    // e.g., 100 => 1 coin = ₹1.00 (100 paise)
  minBillAmountPaise: number;// e.g., 20000 => Min ₹200 order to earn coins
  maxCoinsPerOrder: number;  // e.g., 250 coins max per order
  maxRedeemPercent: number;  // e.g., 30 => Max 30% of bill payable via coins
  minCoinsToRedeem: number;  // e.g., 10 => Min balance needed to unlock redemption
  coinExpiryDays: number;    // e.g., 90 => Coins expire in 90 days (0 = no expiry)
  updatedAt: string;
}
```

### 4.2. `customerWallets/{restaurantId}_{phone}`
```typescript
export interface CustomerWallet {
  id: string; // `${restaurantId}_${phone}`
  restaurantId: string;
  customerPhone: string;
  customerName?: string;
  availableCoins: number;
  lifetimeCoinsEarned: number;
  lifetimeCoinsRedeemed: number;
  lifetimeSavingsPaise: number;
  lastActiveAt: string;
  createdAt: string;
  updatedAt: string;
}
```

### 4.3. `rewardTransactions/{transactionId}` (Auditable Ledger)
```typescript
export type RewardTransactionType = 'EARN' | 'REDEEM' | 'REFUND_REVERSAL' | 'EXPIRY_ADJUSTMENT';

export interface RewardTransaction {
  id: string;
  restaurantId: string;
  customerPhone: string;
  orderId?: string;
  type: RewardTransactionType;
  coins: number;              // Positive for earn, negative for redeem/reversal
  coinValuePaise: number;     // Value of 1 coin at time of transaction
  equivalentPaise: number;    // Total INR value in paise
  balanceBefore: number;
  balanceAfter: number;
  note: string;
  verifiedBy?: string;        // 'system' | 'cashier' | 'phonepe_webhook'
  createdAt: string;
}
```

---

## 5. Change-Impact Assessment & Risk Mitigation

| Component | Risk | Mitigation |
| :--- | :--- | :--- |
| **Existing Orders** | Orders placed prior to this update lack coin fields. | Optional fields with fallback defaults (`coinsRedeemed: 0`, `coinDiscountPaise: 0`). Full backward compatibility. |
| **Guest Checkout** | Customers who do not enter phone numbers. | Reward UI gracefully informs customer to provide phone number to earn/redeem coins. Orders still process normally without phone. |
| **Cash Collection at Counter** | Staff clicks "Mark Paid" multiple times. | The ledger verification function verifies `order.coinsCredited !== true` before executing wallet update. |
| **Cancellation / Rejection** | Order rejected by kitchen after coins redeemed. | Order cancellation triggers a wallet reversal transaction (`REFUND_REVERSAL`), returning redeemed coins to customer balance. |
| **Demo Mode** | Testing when Firestore is offline or in simulated demo mode. | Robust local state fallback for `annapurna_demo` preserves mock wallet balances across sessions using `localStorage` simulation. |

---

## 6. Implementation Deliverables Plan

1. **Data Types & Schema**: Add Reward contracts to `src/types/index.ts`, `firebase-blueprint.json`, and `firestore.rules`.
2. **Rewards Service Engine (`src/lib/rewards.ts`)**: Pure, battle-tested functions for calculation, ledger recording, balance updates, and reversal.
3. **Automated Unit Testing (`src/lib/rewards.test.ts`)**: Automated test suite executing through `npx tsx` verifying all 7 core scenarios.
4. **Customer Menu Checkout UI**: Wallet lookup chip, Available Coins badge, and Instant Redemption slider in cart drawer.
5. **Customer Wallet Modal (`src/components/rewards/CustomerWalletModal.tsx`)**: Balance card and transaction history ledger.
6. **Order Status Confirmation**: Display coin savings applied and live post-payment credit animation.
7. **Owner Admin Dashboard**:
   - Configuration tab (earn rate, coin value, min bill, max % redemption).
   - Analytics metrics (coins issued, coins redeemed, repeat customer rate, loyalty ROI).
   - Cash collection payment event hook to credit coins.
