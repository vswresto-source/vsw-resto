import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { Category, Restaurant, SubscriptionInfo, Table } from '../types';
import { generateSecureTableToken } from './currency';
import { PROPOSED_PRICING_PLANS } from './pricingPlans';
import {
  ApiError,
  deleteRestaurantBackend,
  mapBackendCategory,
  mapBackendRestaurant,
  mapBackendTable,
  registerRestaurantBackend,
  updateRestaurantBackend,
} from './api';

export const DELETED_RESTAURANTS_KEY = 'vsw_deleted_restaurants';
export const KNOWN_DUMMY_IDS = new Set([
  'demo_annapurna_restaurant',
  'rest_demo_annapurna',
  'annapurna_demo',
]);

export function getDeletedRestaurantIds(): string[] {
  try {
    const raw = localStorage.getItem(DELETED_RESTAURANTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function isRestaurantDeleted(restaurantId: string): boolean {
  return getDeletedRestaurantIds().includes(restaurantId);
}

export function markRestaurantDeleted(restaurantId: string): void {
  const current = new Set(getDeletedRestaurantIds());
  current.add(restaurantId);
  localStorage.setItem(DELETED_RESTAURANTS_KEY, JSON.stringify(Array.from(current)));
}

export function clearDeletedRestaurantFlag(restaurantId: string): void {
  const filtered = getDeletedRestaurantIds().filter((id) => id !== restaurantId);
  localStorage.setItem(DELETED_RESTAURANTS_KEY, JSON.stringify(filtered));
}

export function getCachedLocalRestaurants(includeDemo = false): Restaurant[] {
  const deleted = new Set(getDeletedRestaurantIds());
  const list: Restaurant[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('vsw_restaurant_')) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Restaurant;
      if (!parsed?.id || deleted.has(parsed.id)) continue;
      if (!includeDemo && (parsed.isDemo || KNOWN_DUMMY_IDS.has(parsed.id))) continue;
      if (!list.some((r) => r.id === parsed.id)) {
        list.push(parsed);
      }
    }
  } catch {}
  return list;
}

export function buildEnterpriseId(name: string): string {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24) || 'enterprise';
  const rand = Math.random().toString(36).slice(2, 7);
  return `ent_${slug}_${rand}`;
}

export function stripUndefinedFields<T extends Record<string, any>>(obj: T): Partial<T> {
  const clean: Record<string, any> = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) {
      clean[k] = v;
    }
  });
  return clean as Partial<T>;
}

/**
 * Deletes a restaurant / dummy tenant from FastAPI/PostgreSQL, localStorage caches, and Cloud Firestore.
 */
export async function deleteRestaurantTenant(restaurantId: string): Promise<void> {
  try {
    await deleteRestaurantBackend(restaurantId);
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) {
      throw err;
    }
    if (!(err instanceof ApiError && err.status === 404)) {
      console.warn('Backend delete restaurant notice:', err);
    }
  }

  markRestaurantDeleted(restaurantId);

  // 1. Purge all localStorage entries tied to this restaurant
  const keysToRemove = [
    `vsw_restaurant_${restaurantId}`,
    `vsw_subscription_${restaurantId}`,
    `vsw_categories_${restaurantId}`,
    `vsw_menu_items_${restaurantId}`,
    `vsw_tables_${restaurantId}`,
    `vsw_waiters_${restaurantId}`,
    `vsw_active_waiter_${restaurantId}`,
  ];
  keysToRemove.forEach((k) => {
    try {
      localStorage.removeItem(k);
    } catch {}
  });

  if (localStorage.getItem('vsw_active_restaurant_id') === restaurantId) {
    const remaining = getCachedLocalRestaurants(false);
    if (remaining.length > 0) {
      localStorage.setItem('vsw_active_restaurant_id', remaining[0].id);
    } else {
      localStorage.removeItem('vsw_active_restaurant_id');
    }
  }

  // Filter out from any cached user_restaurants_* lists
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('vsw_user_restaurants_')) continue;
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter((r: any) => r?.id !== restaurantId);
        localStorage.setItem(k, JSON.stringify(filtered));
      }
    }
  } catch {}

  // 2. Delete Cloud Firestore tenant documents where permitted
  const collectionsWithRestId = [
    'categories',
    'menuItems',
    'tables',
    'waiters',
    'branches',
    'restaurantMembers',
  ];

  await Promise.allSettled([
    deleteDoc(doc(db, 'restaurants', restaurantId)),
    deleteDoc(doc(db, 'subscriptions', restaurantId)),
    deleteDoc(doc(db, 'rewardConfigs', restaurantId)),
    ...collectionsWithRestId.map(async (colName) => {
      const snap = await getDocs(
        query(collection(db, colName), where('restaurantId', '==', restaurantId))
      );
      await Promise.allSettled(snap.docs.map((d) => deleteDoc(d.ref)));
    }),
  ]);
}

export interface EnterpriseBusinessInput {
  id?: string;
  name: string;
  tagline?: string;
  outletType: string;
  cuisineType: string;
  ownerName: string;
  ownerEmail: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pinCode: string;
  gstPercentage: number;
  gstin?: string;
  fssaiLicense?: string;
  phonePeUpiVpa?: string;
  phonePeMerchantId?: string;
  paymentPolicy: 'prepaid' | 'postpaid' | 'hybrid';
  planId: 'starter' | 'growth' | 'pro';
  tableCount?: number;
  isActive?: boolean;
}

/**
 * Creates or updates a hired Enterprise / Local Business in FastAPI/PostgreSQL first,
 * then mirrors to Firestore + localStorage.
 */
export async function saveEnterpriseBusiness(
  firebaseUser: User | null,
  input: EnterpriseBusinessInput
): Promise<{
  restaurant: Restaurant;
  subscription: SubscriptionInfo;
  firestoreSynced: boolean;
}> {
  const isUpdate = Boolean(input.id);
  const now = new Date().toISOString();
  const restaurantId = input.id || buildEnterpriseId(input.name);
  clearDeletedRestaurantFlag(restaurantId);

  const cleanPhone = input.phone.replace(/\D/g, '').slice(-10) || input.phone.trim();
  const safeTables = Math.max(1, Math.min(Number(input.tableCount) || 4, 25));

  let backendRest: Restaurant | null = null;
  let backendCategories: Category[] | null = null;
  let backendTables: Table[] | null = null;

  if (isUpdate) {
    backendRest = await updateRestaurantBackend(restaurantId, {
      name: input.name.trim(),
      tagline: input.tagline?.trim() || `${input.cuisineType || 'Local Enterprise'} & Dining`,
      phone: cleanPhone,
      address: input.address.trim(),
      city: input.city.trim(),
      state: input.state.trim(),
      pin_code: input.pinCode.trim(),
      gst_percentage: Number.isFinite(input.gstPercentage) ? input.gstPercentage : 5,
      gstin: input.gstin?.trim() || undefined,
      fssai_license: input.fssaiLicense?.trim() || undefined,
      cuisine_type: input.cuisineType.trim() || 'Local Business / Multi-Cuisine',
      outlet_type: input.outletType || 'local_enterprise',
      phonepe_upi_vpa: input.phonePeUpiVpa?.trim() || undefined,
      phonepe_merchant_id: input.phonePeMerchantId?.trim() || undefined,
      payment_policy: input.paymentPolicy || 'hybrid',
      is_active: input.isActive !== false,
    });
  } else {
    const regRes = await registerRestaurantBackend({
      id: restaurantId,
      name: input.name.trim(),
      tagline: input.tagline?.trim() || `${input.cuisineType || 'Local Enterprise'} & Dining`,
      owner_name: input.ownerName.trim() || firebaseUser?.displayName || 'Enterprise Owner',
      owner_email: input.ownerEmail.trim() || firebaseUser?.email || '',
      phone: cleanPhone,
      address: input.address.trim(),
      city: input.city.trim(),
      state: input.state.trim(),
      pin_code: input.pinCode.trim(),
      currency: 'INR',
      gst_percentage: Number.isFinite(input.gstPercentage) ? input.gstPercentage : 5,
      gstin: input.gstin?.trim() || undefined,
      fssai_license: input.fssaiLicense?.trim() || undefined,
      cuisine_type: input.cuisineType.trim() || 'Local Business / Multi-Cuisine',
      outlet_type: input.outletType || 'local_enterprise',
      phonepe_upi_vpa: input.phonePeUpiVpa?.trim() || undefined,
      payment_policy: input.paymentPolicy || 'hybrid',
      plan_id: input.planId,
      table_count: safeTables,
      seed_starter_menu: true,
    });
    if (regRes?.restaurant) backendRest = mapBackendRestaurant(regRes.restaurant);
    if (Array.isArray(regRes?.categories)) backendCategories = regRes.categories.map(mapBackendCategory);
    if (Array.isArray(regRes?.tables)) backendTables = regRes.tables.map(mapBackendTable);
  }

  const restaurant: Restaurant = backendRest || {
    id: restaurantId,
    name: input.name.trim(),
    tagline: input.tagline?.trim() || `${input.cuisineType || 'Local Enterprise'} & Dining`,
    ownerId: firebaseUser?.uid || 'local_enterprise_owner',
    ownerEmail: input.ownerEmail.trim() || firebaseUser?.email || '',
    ownerName: input.ownerName.trim() || firebaseUser?.displayName || 'Enterprise Owner',
    phone: cleanPhone,
    address: input.address.trim(),
    city: input.city.trim(),
    state: input.state.trim(),
    pinCode: input.pinCode.trim(),
    currency: 'INR',
    gstPercentage: Number.isFinite(input.gstPercentage) ? input.gstPercentage : 5,
    gstin: input.gstin?.trim() || undefined,
    fssaiLicense: input.fssaiLicense?.trim() || undefined,
    cuisineType: input.cuisineType.trim() || 'Local Business / Multi-Cuisine',
    outletType: input.outletType || 'local_enterprise',
    phonePeUpiVpa: input.phonePeUpiVpa?.trim() || undefined,
    phonePeMerchantId: input.phonePeMerchantId?.trim() || undefined,
    paymentPolicy: input.paymentPolicy || 'hybrid',
    enableWaiterCalling: true,
    isActive: input.isActive !== false,
    isDemo: false,
    createdAt: now,
    updatedAt: now,
  };

  const selectedPlan =
    PROPOSED_PRICING_PLANS.find((p) => p.id === input.planId) || PROPOSED_PRICING_PLANS[2];
  const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const subscription: SubscriptionInfo = {
    restaurantId: restaurant.id,
    planId: input.planId,
    planName: selectedPlan.name,
    status: 'ACTIVE',
    pricePaise: selectedPlan.monthlyPricePaise,
    billingCycle: 'monthly',
    expiresAt,
    enrolledAt: now,
    paymentMethod: 'phonepe_upi',
    upiTransactionId: `ENT_${restaurant.id.slice(-6).toUpperCase()}`,
    features: selectedPlan.features,
  };

  // Persist locally
  localStorage.setItem(`vsw_restaurant_${restaurant.id}`, JSON.stringify(restaurant));
  localStorage.setItem(`vsw_subscription_${restaurant.id}`, JSON.stringify(subscription));

  if (!isUpdate) {
    const starterCats: Category[] = backendCategories || [
      {
        id: `cat_${restaurant.id}_1`,
        restaurantId: restaurant.id,
        name: 'Signature Specials',
        description: 'House favorites and popular items',
        sortOrder: 1,
        isActive: true,
        createdAt: now,
      },
      {
        id: `cat_${restaurant.id}_2`,
        restaurantId: restaurant.id,
        name: 'Main Menu & Combos',
        description: 'Core offerings and meals',
        sortOrder: 2,
        isActive: true,
        createdAt: now,
      },
    ];
    localStorage.setItem(`vsw_categories_${restaurant.id}`, JSON.stringify(starterCats));

    const starterTables: Table[] =
      backendTables ||
      Array.from({ length: safeTables }, (_, idx) => ({
        id: `tbl_${restaurant.id}_${String(idx + 1).padStart(2, '0')}`,
        restaurantId: restaurant.id,
        tableNumber: `Table ${idx + 1}`,
        capacity: 4,
        qrToken: generateSecureTableToken(),
        section: 'Main Floor',
        isActive: true,
        createdAt: now,
      }));
    localStorage.setItem(`vsw_tables_${restaurant.id}`, JSON.stringify(starterTables));
    localStorage.setItem(`vsw_waiters_${restaurant.id}`, JSON.stringify([]));
  }

  let firestoreSynced = false;
  try {
    const cleanRestDoc = stripUndefinedFields(restaurant);
    await setDoc(doc(db, 'restaurants', restaurant.id), cleanRestDoc, { merge: true });
    await setDoc(doc(db, 'subscriptions', restaurant.id), subscription, { merge: true });

    if (!isUpdate && firebaseUser) {
      const memberId = `${restaurant.id}_${firebaseUser.uid}`;
      await setDoc(
        doc(db, 'restaurantMembers', memberId),
        {
          id: memberId,
          userId: firebaseUser.uid,
          userEmail: (restaurant.ownerEmail || firebaseUser.email || '').toLowerCase(),
          displayName: restaurant.ownerName || 'Owner',
          restaurantId: restaurant.id,
          role: 'owner',
          isActive: true,
          createdAt: now,
        },
        { merge: true }
      );
    }
    firestoreSynced = true;
  } catch (err) {
    console.warn('Firestore enterprise save notice (saved in backend/local):', err);
  }

  return { restaurant, subscription, firestoreSynced };
}
