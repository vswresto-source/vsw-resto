import {
  RewardConfig,
  CustomerWallet,
  RewardTransaction,
  RewardTransactionType,
  Order,
} from '../types';
import { db } from '../firebase';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  getDocs,
  runTransaction,
} from 'firebase/firestore';

export const DEFAULT_REWARD_CONFIG: RewardConfig = {
  restaurantId: 'annapurna_demo',
  isEnabled: true,
  rewardRatePercent: 5, // 5% of eligible bill back in coins (e.g. ₹500 bill => 25 coins)
  coinValuePaise: 100, // 1 Coin = ₹1.00 (100 paise)
  minBillAmountPaise: 10000, // Minimum ₹100 order to qualify for coin earning
  maxCoinsPerOrder: 250, // Cap of 250 coins earnable on a single order
  maxRedeemPercent: 30, // Max 30% of order payable using coins
  minCoinsToRedeem: 10, // Minimum 10 coins needed in wallet to unlock redemption
  coinExpiryDays: 90, // Coins expire after 90 days
  updatedAt: new Date().toISOString(),
};

// Demo simulated customer wallets for quick out-of-the-box showcase
export const DEMO_WALLETS: Record<string, CustomerWallet> = {
  '9876543210': {
    id: 'annapurna_demo_9876543210',
    restaurantId: 'annapurna_demo',
    customerPhone: '9876543210',
    customerName: 'Rahul Sharma',
    availableCoins: 120, // 120 coins = ₹120.00
    lifetimeCoinsEarned: 240,
    lifetimeCoinsRedeemed: 120,
    lifetimeSavingsPaise: 12000,
    lastActiveAt: new Date().toISOString(),
    createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  '9845012345': {
    id: 'annapurna_demo_9845012345',
    restaurantId: 'annapurna_demo',
    customerPhone: '9845012345',
    customerName: 'Priya Venkatesh',
    availableCoins: 85,
    lifetimeCoinsEarned: 135,
    lifetimeCoinsRedeemed: 50,
    lifetimeSavingsPaise: 5000,
    lastActiveAt: new Date().toISOString(),
    createdAt: new Date(Date.now() - 15 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
};

export const DEMO_TRANSACTIONS: RewardTransaction[] = [
  {
    id: 'tx_demo_01',
    restaurantId: 'annapurna_demo',
    customerPhone: '9876543210',
    orderId: 'ORD-8921',
    type: 'EARN',
    coins: 45,
    coinValuePaise: 100,
    equivalentPaise: 4500,
    balanceBefore: 75,
    balanceAfter: 120,
    note: 'Coins credited on verified payment for Table 2',
    verifiedBy: 'system',
    createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
  },
  {
    id: 'tx_demo_02',
    restaurantId: 'annapurna_demo',
    customerPhone: '9876543210',
    orderId: 'ORD-7812',
    type: 'REDEEM',
    coins: -50,
    coinValuePaise: 100,
    equivalentPaise: 5000,
    balanceBefore: 125,
    balanceAfter: 75,
    note: 'Redeemed ₹50 discount on Order ORD-7812',
    verifiedBy: 'counter_staff',
    createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
  },
  {
    id: 'tx_demo_03',
    restaurantId: 'annapurna_demo',
    customerPhone: '9845012345',
    orderId: 'ORD-6701',
    type: 'EARN',
    coins: 35,
    coinValuePaise: 100,
    equivalentPaise: 3500,
    balanceBefore: 50,
    balanceAfter: 85,
    note: 'Coins credited on PhonePe UPI payment verification',
    verifiedBy: 'phonepe',
    createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
  },
];

// In-memory / local storage helper for demo isolation and universal Node/browser testing
const memoryStore = new Map<string, string>();

function getStorageItem(key: string): string | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      return window.localStorage.getItem(key);
    } catch (e) {}
  }
  return memoryStore.get(key) || null;
}

function setStorageItem(key: string, value: string): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(key, value);
    } catch (e) {}
  }
  memoryStore.set(key, value);
}

function getStorageKey(restaurantId: string, phone: string) {
  return `vsw_wallet_${restaurantId}_${phone.replace(/\D/g, '')}`;
}

function getTxStorageKey(restaurantId: string, phone: string) {
  return `vsw_txs_${restaurantId}_${phone.replace(/\D/g, '')}`;
}

// ----------------------------------------------------------------------------
// AUTHORITATIVE PURE CALCULATION FUNCTIONS (ZERO CLIENT DRIFT)
// ----------------------------------------------------------------------------

/**
 * Calculates coins earnable from an eligible bill subtotal.
 * Enforces minimum bill amount and owner maximum cap per order.
 */
export function calculateCoinsEarnable(billPaise: number, config: RewardConfig): number {
  if (!config.isEnabled) return 0;
  if (billPaise <= 0 || billPaise < config.minBillAmountPaise) return 0;

  // Reward rate applied to bill amount
  const coinsEarnedRaw = Math.floor(
    (billPaise * (config.rewardRatePercent / 100)) / (config.coinValuePaise || 100)
  );
  return Math.min(coinsEarnedRaw, config.maxCoinsPerOrder);
}

/**
 * Calculates the maximum allowable coins a customer may redeem on a given bill.
 * Enforces wallet balance, minimum redemption balance, and maximum bill redemption percent cap.
 */
export function calculateMaxRedeemableCoins(
  billPaise: number,
  walletCoins: number,
  config: RewardConfig
): { maxCoins: number; maxDiscountPaise: number } {
  if (!config.isEnabled || walletCoins <= 0 || billPaise <= 0) {
    return { maxCoins: 0, maxDiscountPaise: 0 };
  }

  // Check if wallet meets minimum redemption threshold
  if (walletCoins < config.minCoinsToRedeem) {
    return { maxCoins: 0, maxDiscountPaise: 0 };
  }

  // Max discount allowable based on configured percentage cap of bill
  const maxDiscountPaiseAllowed = Math.floor(billPaise * (config.maxRedeemPercent / 100));
  const maxCoinsAllowedByBill = Math.floor(
    maxDiscountPaiseAllowed / (config.coinValuePaise || 100)
  );

  const maxCoins = Math.min(walletCoins, maxCoinsAllowedByBill);
  const maxDiscountPaise = maxCoins * config.coinValuePaise;

  return {
    maxCoins,
    maxDiscountPaise,
  };
}

/**
 * Validates a requested coin redemption against authoritative rules.
 */
export function validateRedemption(
  requestedCoins: number,
  billPaise: number,
  walletCoins: number,
  config: RewardConfig
): {
  isValid: boolean;
  coinsToRedeem: number;
  discountPaise: number;
  errorMessage?: string;
} {
  const sanitizedCoins = Math.max(0, Math.floor(requestedCoins || 0));
  if (sanitizedCoins === 0) {
    return { isValid: true, coinsToRedeem: 0, discountPaise: 0 };
  }

  if (!config.isEnabled) {
    return {
      isValid: false,
      coinsToRedeem: 0,
      discountPaise: 0,
      errorMessage: 'Rewards are currently paused for this restaurant.',
    };
  }

  if (walletCoins < config.minCoinsToRedeem) {
    return {
      isValid: false,
      coinsToRedeem: 0,
      discountPaise: 0,
      errorMessage: `A minimum balance of ${config.minCoinsToRedeem} coins is required to redeem.`,
    };
  }

  if (sanitizedCoins > walletCoins) {
    return {
      isValid: false,
      coinsToRedeem: 0,
      discountPaise: 0,
      errorMessage: `Cannot redeem ${sanitizedCoins} coins. Current balance is ${walletCoins} coins.`,
    };
  }

  const { maxCoins, maxDiscountPaise } = calculateMaxRedeemableCoins(
    billPaise,
    walletCoins,
    config
  );

  if (sanitizedCoins > maxCoins) {
    return {
      isValid: false,
      coinsToRedeem: maxCoins,
      discountPaise: maxDiscountPaise,
      errorMessage: `Maximum redemption for this bill is ${maxCoins} coins (${config.maxRedeemPercent}% of subtotal).`,
    };
  }

  const discountPaise = sanitizedCoins * config.coinValuePaise;
  return {
    isValid: true,
    coinsToRedeem: sanitizedCoins,
    discountPaise,
  };
}

/**
 * Calculates complete order totals with reward discount and calculates the coins to be
 * awarded *after* payment is verified (Critical Business Rule: cannot spend coins earned from this order).
 */
export function calculateOrderTotalsWithRewards(
  subtotalPaise: number,
  gstRatePercent: number,
  requestedCoins: number,
  walletCoins: number,
  config: RewardConfig
): {
  subtotalPaise: number;
  coinDiscountPaise: number;
  coinsRedeemed: number;
  discountedSubtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
  coinsEarnableOnPayment: number;
} {
  const validation = validateRedemption(requestedCoins, subtotalPaise, walletCoins, config);
  const coinsRedeemed = validation.isValid ? validation.coinsToRedeem : 0;
  const coinDiscountPaise = validation.isValid ? validation.discountPaise : 0;

  const discountedSubtotalPaise = Math.max(0, subtotalPaise - coinDiscountPaise);
  const gstRate = (gstRatePercent || 5) / 100;
  const gstPaise = Math.round(discountedSubtotalPaise * gstRate);
  const totalPaise = discountedSubtotalPaise + gstPaise;

  // New coins are calculated on the net eligible subtotal after coin redemption
  const coinsEarnableOnPayment = calculateCoinsEarnable(discountedSubtotalPaise, config);

  return {
    subtotalPaise,
    coinDiscountPaise,
    coinsRedeemed,
    discountedSubtotalPaise,
    gstPaise,
    totalPaise,
    coinsEarnableOnPayment,
  };
}

// ----------------------------------------------------------------------------
// WALLET AND LEDGER PERSISTENCE SERVICES (FIRESTORE + DEMO FALLBACK)
// ----------------------------------------------------------------------------

/**
 * Retrieves reward configuration for a restaurant, falling back to defaults if not yet created.
 */
export async function getRewardConfig(restaurantId: string): Promise<RewardConfig> {
  try {
    const configDoc = await getDoc(doc(db, 'rewardConfigs', restaurantId));
    if (configDoc.exists()) {
      return { ...DEFAULT_REWARD_CONFIG, ...configDoc.data(), restaurantId } as RewardConfig;
    }
  } catch (err) {
    console.warn('RewardConfig fetch fallback:', err);
  }

  // Check localStorage for offline / demo mode
  try {
    const local = getStorageItem(`vsw_reward_config_${restaurantId}`);
    if (local) {
      return JSON.parse(local);
    }
  } catch (e) {}

  return { ...DEFAULT_REWARD_CONFIG, restaurantId };
}

/**
 * Saves updated reward configuration.
 */
export async function saveRewardConfig(
  restaurantId: string,
  config: Partial<RewardConfig>
): Promise<RewardConfig> {
  const merged: RewardConfig = {
    ...DEFAULT_REWARD_CONFIG,
    ...config,
    restaurantId,
    updatedAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'rewardConfigs', restaurantId), merged, { merge: true });
  } catch (err) {
    console.warn('Could not persist reward config to Firestore, saving to local store:', err);
  }

  try {
    setStorageItem(`vsw_reward_config_${restaurantId}`, JSON.stringify(merged));
  } catch (e) {}

  return merged;
}

/**
 * Retrieves a customer's wallet for a specific restaurant.
 */
export async function getCustomerWallet(
  restaurantId: string,
  phone: string
): Promise<CustomerWallet | null> {
  const cleanPhone = phone.replace(/\D/g, '').slice(-10);
  if (!cleanPhone || cleanPhone.length !== 10) return null;

  const walletDocId = `${restaurantId}_${cleanPhone}`;

  try {
    const snap = await getDoc(doc(db, 'customerWallets', walletDocId));
    if (snap.exists()) {
      return snap.data() as CustomerWallet;
    }
  } catch (err) {
    console.warn('Firestore customerWallet fetch notice:', err);
  }

  // Check local demo store
  try {
    const local = getStorageItem(getStorageKey(restaurantId, cleanPhone));
    if (local) {
      return JSON.parse(local);
    }
  } catch (e) {}

  // Check built-in demo wallets if matching demo restaurant
  if (DEMO_WALLETS[cleanPhone] && restaurantId === 'annapurna_demo') {
    return DEMO_WALLETS[cleanPhone];
  }

  return null;
}

/**
 * Retrieves or initializes a customer wallet.
 */
export async function getOrCreateCustomerWallet(
  restaurantId: string,
  phone: string,
  customerName?: string
): Promise<CustomerWallet> {
  const existing = await getCustomerWallet(restaurantId, phone);
  if (existing) {
    if (customerName && !existing.customerName) {
      existing.customerName = customerName;
      await saveCustomerWallet(existing);
    }
    return existing;
  }

  const cleanPhone = phone.replace(/\D/g, '').slice(-10);
  const now = new Date().toISOString();
  const newWallet: CustomerWallet = {
    id: `${restaurantId}_${cleanPhone}`,
    restaurantId,
    customerPhone: cleanPhone,
    customerName: customerName?.trim() || undefined,
    availableCoins: 0,
    lifetimeCoinsEarned: 0,
    lifetimeCoinsRedeemed: 0,
    lifetimeSavingsPaise: 0,
    lastActiveAt: now,
    createdAt: now,
    updatedAt: now,
  };

  await saveCustomerWallet(newWallet);
  return newWallet;
}

/**
 * Internal helper to save wallet state across Firestore and local storage.
 */
async function saveCustomerWallet(wallet: CustomerWallet): Promise<void> {
  try {
    await setDoc(doc(db, 'customerWallets', wallet.id), wallet, { merge: true });
  } catch (err) {
    console.warn('Customer wallet save Firestore fallback:', err);
  }

  try {
    setStorageItem(
      getStorageKey(wallet.restaurantId, wallet.customerPhone),
      JSON.stringify(wallet)
    );
  } catch (e) {}
}

/**
 * Retrieves transaction history ledger for a customer.
 */
export async function getCustomerTransactions(
  restaurantId: string,
  phone: string
): Promise<RewardTransaction[]> {
  const cleanPhone = phone.replace(/\D/g, '').slice(-10);
  if (!cleanPhone) return [];

  const results: RewardTransaction[] = [];

  try {
    const q = query(
      collection(db, 'rewardTransactions'),
      where('restaurantId', '==', restaurantId),
      where('customerPhone', '==', cleanPhone)
    );
    const snap = await getDocs(q);
    snap.forEach((d) => results.push({ id: d.id, ...d.data() } as RewardTransaction));
  } catch (err) {
    console.warn('Firestore transaction query notice:', err);
  }

  // Merge with local transactions
  try {
    const local = getStorageItem(getTxStorageKey(restaurantId, cleanPhone));
    if (local) {
      const parsed: RewardTransaction[] = JSON.parse(local);
      parsed.forEach((tx) => {
        if (!results.some((r) => r.id === tx.id)) {
          results.push(tx);
        }
      });
    }
  } catch (e) {}

  // Include demo seed transactions if demo
  if (restaurantId === 'annapurna_demo') {
    DEMO_TRANSACTIONS.filter((t) => t.customerPhone === cleanPhone).forEach((tx) => {
      if (!results.some((r) => r.id === tx.id)) {
        results.push(tx);
      }
    });
  }

  // Sort descending by creation date
  results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return results;
}

/**
 * Appends an auditable transaction to the ledger.
 */
export async function recordRewardTransaction(
  tx: Omit<RewardTransaction, 'id' | 'createdAt'>
): Promise<RewardTransaction> {
  const newTx: RewardTransaction = {
    ...tx,
    id: `tx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'rewardTransactions', newTx.id), newTx);
  } catch (err) {
    console.warn('Firestore recordRewardTransaction fallback:', err);
  }

  // Append to local store
  try {
    const key = getTxStorageKey(newTx.restaurantId, newTx.customerPhone);
    const existing: RewardTransaction[] = JSON.parse(getStorageItem(key) || '[]');
    existing.unshift(newTx);
    setStorageItem(key, JSON.stringify(existing.slice(0, 100)));
  } catch (e) {}

  return newTx;
}

// ----------------------------------------------------------------------------
// WORKFLOW HOOKS: CHECKOUT REDEMPTION, PAYMENT CREDIT, AND REFUND REVERSAL
// ----------------------------------------------------------------------------

/**
 * Executes coin redemption during checkout.
 * Deducts redeemed coins from customer wallet and records a REDEEM transaction.
 */
export async function executeCoinRedemption(
  restaurantId: string,
  phone: string,
  orderId: string,
  coinsToRedeem: number,
  billPaise: number,
  config: RewardConfig
): Promise<{
  success: boolean;
  transactionId?: string;
  balanceAfter: number;
  discountPaise: number;
  error?: string;
}> {
  if (coinsToRedeem <= 0) {
    return { success: true, balanceAfter: 0, discountPaise: 0 };
  }

  const wallet = await getOrCreateCustomerWallet(restaurantId, phone);
  const validation = validateRedemption(
    coinsToRedeem,
    billPaise,
    wallet.availableCoins,
    config
  );

  if (!validation.isValid) {
    return {
      success: false,
      balanceAfter: wallet.availableCoins,
      discountPaise: 0,
      error: validation.errorMessage || 'Invalid redemption request',
    };
  }

  const coinsDeducted = validation.coinsToRedeem;
  const balanceBefore = wallet.availableCoins;
  const balanceAfter = balanceBefore - coinsDeducted;

  // Update wallet
  wallet.availableCoins = balanceAfter;
  wallet.lifetimeCoinsRedeemed += coinsDeducted;
  wallet.lifetimeSavingsPaise += validation.discountPaise;
  wallet.lastActiveAt = new Date().toISOString();
  wallet.updatedAt = new Date().toISOString();

  await saveCustomerWallet(wallet);

  // Write immutable ledger entry
  const tx = await recordRewardTransaction({
    restaurantId,
    customerPhone: wallet.customerPhone,
    orderId,
    type: 'REDEEM',
    coins: -coinsDeducted,
    coinValuePaise: config.coinValuePaise,
    equivalentPaise: validation.discountPaise,
    balanceBefore,
    balanceAfter,
    note: `Redeemed ${coinsDeducted} coins for Order ${orderId}`,
    verifiedBy: 'system',
  });

  return {
    success: true,
    transactionId: tx.id,
    balanceAfter,
    discountPaise: validation.discountPaise,
  };
}

/**
 * CRITICAL BUSINESS RULE IMPLEMENTATION:
 * Coins earned from the current order are credited strictly AFTER verified payment.
 * Idempotent: checks order.coinsCredited to prevent double-crediting.
 */
export async function executePostPaymentCoinCredit(
  order: Order,
  verifiedBy: 'counter_staff' | 'phonepe' | 'system' = 'counter_staff'
): Promise<{
  credited: boolean;
  coinsAwarded: number;
  newBalance?: number;
  error?: string;
}> {
  if (!order || !order.customerPhone) {
    return { credited: false, coinsAwarded: 0 };
  }

  // Guard: Payment must be verified
  const isPaid =
    order.paymentStatus === 'counter_collected' || order.paymentStatus === 'phonepe_upi_paid';
  if (!isPaid) {
    return {
      credited: false,
      coinsAwarded: 0,
      error: 'Order payment is not yet verified.',
    };
  }

  // Guard: Idempotency check to prevent duplicate credits
  if (order.coinsCredited) {
    return {
      credited: false,
      coinsAwarded: 0,
      error: 'Coins have already been credited for this order.',
    };
  }

  const cleanPhone = order.customerPhone.replace(/\D/g, '').slice(-10);
  if (!cleanPhone || cleanPhone.length !== 10) {
    return { credited: false, coinsAwarded: 0 };
  }

  const config = await getRewardConfig(order.restaurantId);
  if (!config.isEnabled) {
    return { credited: false, coinsAwarded: 0 };
  }

  // Calculate earnable coins on eligible subtotal (after previous coin discount)
  const eligiblePaise = Math.max(0, order.subtotalPaise - (order.coinDiscountPaise || 0));
  const coinsToCredit =
    order.coinsEarned !== undefined
      ? order.coinsEarned
      : calculateCoinsEarnable(eligiblePaise, config);

  if (coinsToCredit <= 0) {
    // Mark order as processed for rewards even if 0 coins awarded (below minimum bill)
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        coinsCredited: true,
        coinsEarned: 0,
        updatedAt: new Date().toISOString(),
      });
    } catch (e) {}
    return { credited: false, coinsAwarded: 0 };
  }

  const wallet = await getOrCreateCustomerWallet(
    order.restaurantId,
    cleanPhone,
    order.customerName
  );

  const balanceBefore = wallet.availableCoins;
  const balanceAfter = balanceBefore + coinsToCredit;

  // Update wallet
  wallet.availableCoins = balanceAfter;
  wallet.lifetimeCoinsEarned += coinsToCredit;
  wallet.lastActiveAt = new Date().toISOString();
  wallet.updatedAt = new Date().toISOString();

  await saveCustomerWallet(wallet);

  // Write immutable ledger entry
  await recordRewardTransaction({
    restaurantId: order.restaurantId,
    customerPhone: cleanPhone,
    orderId: order.orderNumber || order.id,
    type: 'EARN',
    coins: coinsToCredit,
    coinValuePaise: config.coinValuePaise,
    equivalentPaise: coinsToCredit * config.coinValuePaise,
    balanceBefore,
    balanceAfter,
    note: `Credited ${coinsToCredit} coins on verified payment for Table ${order.tableNumber}`,
    verifiedBy,
  });

  // Authoritatively stamp order as credited in Firestore
  try {
    await updateDoc(doc(db, 'orders', order.id), {
      coinsCredited: true,
      coinsEarned: coinsToCredit,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Could not update order coinsCredited in Firestore:', err);
  }

  return {
    credited: true,
    coinsAwarded: coinsToCredit,
    newBalance: balanceAfter,
  };
}

/**
 * Handles refund or cancellation reversal:
 * - If order is cancelled/rejected after coins were redeemed, return redeemed coins to customer.
 * - If order was already paid and coins were credited, reverse those earned coins.
 */
export async function executeOrderRefundReversal(
  order: Order,
  reason: string = 'Order cancelled / rejected'
): Promise<{
  reversed: boolean;
  coinsReversed: number;
  newBalance?: number;
}> {
  if (!order || !order.customerPhone) {
    return { reversed: false, coinsReversed: 0 };
  }

  const cleanPhone = order.customerPhone.replace(/\D/g, '').slice(-10);
  if (!cleanPhone || cleanPhone.length !== 10) {
    return { reversed: false, coinsReversed: 0 };
  }

  const wallet = await getCustomerWallet(order.restaurantId, cleanPhone);
  if (!wallet) {
    return { reversed: false, coinsReversed: 0 };
  }

  let netCoinAdjustment = 0;
  const config = await getRewardConfig(order.restaurantId);

  // 1. If customer had redeemed coins on this order, restore them
  if (order.coinsRedeemed && order.coinsRedeemed > 0) {
    netCoinAdjustment += order.coinsRedeemed;
    wallet.lifetimeCoinsRedeemed = Math.max(0, wallet.lifetimeCoinsRedeemed - order.coinsRedeemed);
    wallet.lifetimeSavingsPaise = Math.max(
      0,
      wallet.lifetimeSavingsPaise - (order.coinDiscountPaise || 0)
    );
  }

  // 2. If coins were already credited to wallet from this order, reverse them
  if (order.coinsCredited && order.coinsEarned && order.coinsEarned > 0) {
    netCoinAdjustment -= order.coinsEarned;
    wallet.lifetimeCoinsEarned = Math.max(0, wallet.lifetimeCoinsEarned - order.coinsEarned);
  }

  if (netCoinAdjustment === 0) {
    return { reversed: false, coinsReversed: 0 };
  }

  const balanceBefore = wallet.availableCoins;
  const balanceAfter = Math.max(0, balanceBefore + netCoinAdjustment);
  wallet.availableCoins = balanceAfter;
  wallet.lastActiveAt = new Date().toISOString();
  wallet.updatedAt = new Date().toISOString();

  await saveCustomerWallet(wallet);

  await recordRewardTransaction({
    restaurantId: order.restaurantId,
    customerPhone: cleanPhone,
    orderId: order.orderNumber || order.id,
    type: 'REFUND_REVERSAL',
    coins: netCoinAdjustment,
    coinValuePaise: config.coinValuePaise,
    equivalentPaise: Math.abs(netCoinAdjustment) * config.coinValuePaise,
    balanceBefore,
    balanceAfter,
    note: `Reversal: ${reason} (Order ${order.orderNumber || order.id})`,
    verifiedBy: 'system',
  });

  return {
    reversed: true,
    coinsReversed: netCoinAdjustment,
    newBalance: balanceAfter,
  };
}
