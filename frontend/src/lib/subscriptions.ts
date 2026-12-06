import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { SubscriptionInfo } from '../types';

export const DEFAULT_SUBSCRIPTION: SubscriptionInfo = {
  restaurantId: 'rest_demo_annapurna',
  planId: 'pro',
  planName: 'VSW Professional & Inventory 360',
  status: 'ACTIVE',
  pricePaise: 299900,
  billingCycle: 'monthly',
  expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
  enrolledAt: new Date().toISOString(),
  paymentMethod: 'phonepe_upi',
  upiTransactionId: 'TXN_INIT_ANNAPURNA_PRO',
  features: [
    'Everything in Growth plan',
    'VSW Inventory 360 Full Suite (All 13 Modules)',
    'Raw material recipe BOM & automated consumption',
    'Purchase Orders & Goods Receipts (GRN 3-Way Match)',
    'Wastage vouchers & physical stock counting audits',
    'Rewards & Coin Loyalty program (auditable ledger)',
    'Multi-station KDS routing (Food / Beverage)',
    'Advanced operational metrics & item velocity reports',
  ],
};

const STORAGE_KEY = (restaurantId: string) => `vsw_subscription_${restaurantId}`;

/**
 * Fetch current subscription for a restaurant from Firestore or local cache.
 */
export async function getSubscription(restaurantId: string): Promise<SubscriptionInfo> {
  // Check local cache first
  const cached = localStorage.getItem(STORAGE_KEY(restaurantId));
  let fallback = DEFAULT_SUBSCRIPTION;
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      if (parsed?.planId) {
        fallback = { ...DEFAULT_SUBSCRIPTION, ...parsed, restaurantId };
      }
    } catch (e) {
      console.warn('Failed parsing cached subscription:', e);
    }
  }

  try {
    const subDocRef = doc(db, 'subscriptions', restaurantId);
    const snap = await getDoc(subDocRef);
    if (snap.exists()) {
      const data = snap.data() as SubscriptionInfo;
      localStorage.setItem(STORAGE_KEY(restaurantId), JSON.stringify(data));
      return data;
    } else {
      // If none exists, write default active Pro plan to ensure uninterrupted trial
      await setDoc(subDocRef, { ...fallback, restaurantId });
      localStorage.setItem(STORAGE_KEY(restaurantId), JSON.stringify(fallback));
      return fallback;
    }
  } catch (error) {
    console.warn('Firestore subscription fetch failed, using cached/default state:', error);
    return fallback;
  }
}

/**
 * Enroll or upgrade restaurant subscription with immediate plan activation.
 */
export async function enrollSubscription(
  restaurantId: string,
  planId: 'starter' | 'growth' | 'pro',
  planName: string,
  pricePaise: number,
  upiTransactionId: string,
  features: string[]
): Promise<SubscriptionInfo> {
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const enrolledAt = new Date().toISOString();

  const subInfo: SubscriptionInfo = {
    restaurantId,
    planId,
    planName,
    status: 'ACTIVE',
    pricePaise,
    billingCycle: 'monthly',
    expiresAt,
    enrolledAt,
    paymentMethod: 'phonepe_upi',
    upiTransactionId,
    features,
  };

  // 1. Save to local storage for instantaneous reactive update
  localStorage.setItem(STORAGE_KEY(restaurantId), JSON.stringify(subInfo));

  // 2. Persist to Firestore
  try {
    const subDocRef = doc(db, 'subscriptions', restaurantId);
    await setDoc(subDocRef, subInfo);
  } catch (err) {
    console.warn('Could not persist subscription to Firestore; local storage active:', err);
  }

  // 3. Post to backend dispatcher if online
  try {
    await fetch('/api/v1/subscriptions/subscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        restaurant_id: restaurantId,
        plan_id: planId,
        payment_method: 'phonepe_upi',
        upi_transaction_id: upiTransactionId,
        amount_paid_paise: pricePaise,
        billing_cycle: 'monthly',
      }),
    });
  } catch (e) {
    // Backend fetch is optional in client preview
  }

  return subInfo;
}

/**
 * Checks whether the current plan has permission to access a specific feature/tab.
 * Plan Hierarchy:
 * - Starter (Level 1): orders, menu, tables, settings
 * - Growth (Level 2): everything in Starter + kitchen (KDS), waiters, history, reports
 * - Pro (Level 3): everything in Growth + inventory (Inventory 360), rewards (Loyalty)
 */
export function checkPlanAccess(
  currentPlanId: string,
  targetTab: 'orders' | 'kitchen' | 'menu' | 'tables' | 'waiters' | 'history' | 'inventory' | 'reports' | 'rewards' | 'settings' | 'subscription'
): { allowed: boolean; requiredPlan: 'starter' | 'growth' | 'pro'; requiredPlanName: string } {
  const plan = currentPlanId.toLowerCase().includes('pro')
    ? 'pro'
    : currentPlanId.toLowerCase().includes('growth')
    ? 'growth'
    : 'starter';

  switch (targetTab) {
    case 'orders':
    case 'menu':
    case 'tables':
    case 'settings':
    case 'subscription':
      return { allowed: true, requiredPlan: 'starter', requiredPlanName: 'Starter' };

    case 'kitchen':
    case 'waiters':
    case 'history':
    case 'reports':
      return {
        allowed: plan === 'growth' || plan === 'pro',
        requiredPlan: 'growth',
        requiredPlanName: 'Growth',
      };

    case 'inventory':
    case 'rewards':
      return {
        allowed: plan === 'pro',
        requiredPlan: 'pro',
        requiredPlanName: 'Pro & Inventory 360',
      };

    default:
      return { allowed: true, requiredPlan: 'starter', requiredPlanName: 'Starter' };
  }
}
