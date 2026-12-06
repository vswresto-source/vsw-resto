import { User } from 'firebase/auth';
import {
  collection,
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
  fetchMyRestaurantsBackend,
  mapBackendCategory,
  mapBackendRestaurant,
  mapBackendTable,
  registerRestaurantBackend,
} from './api';

export interface RegisterRestaurantInput {
  restaurantName: string;
  tagline?: string;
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
  cuisineType?: string;
  outletType?: string;
  phonePeUpiVpa?: string;
  paymentPolicy: 'prepaid' | 'postpaid' | 'hybrid';
  planId: 'starter' | 'growth' | 'pro';
  tableCount: number;
  seedStarterMenu?: boolean;
}

export interface RegisterRestaurantResult {
  restaurant: Restaurant;
  categories: Category[];
  tables: Table[];
  subscription: SubscriptionInfo;
  backendSynced: boolean;
}

const USER_RESTAURANTS_CACHE_KEY = (uid: string) => `vsw_user_restaurants_${uid}`;

function buildRestaurantId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24) || 'outlet';
  const rand = Math.random().toString(36).slice(2, 8);
  return `rest_${slug}_${rand}`;
}

export function getCachedUserRestaurants(uid: string): Restaurant[] {
  try {
    const raw = localStorage.getItem(USER_RESTAURANTS_CACHE_KEY(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function cacheUserRestaurant(uid: string, restaurant: Restaurant): void {
  const current = getCachedUserRestaurants(uid);
  const filtered = current.filter((r) => r.id !== restaurant.id);
  filtered.unshift(restaurant);
  localStorage.setItem(USER_RESTAURANTS_CACHE_KEY(uid), JSON.stringify(filtered));
}

/**
 * Fetch all restaurants authorized for the current user from FastAPI/PostgreSQL,
 * falling back to Firestore / local cache only if backend is unreachable.
 */
export async function fetchOwnedRestaurants(uid: string): Promise<Restaurant[]> {
  try {
    const backendRows = await fetchMyRestaurantsBackend();
    const mapped = backendRows.map(mapBackendRestaurant);
    localStorage.setItem(USER_RESTAURANTS_CACHE_KEY(uid), JSON.stringify(mapped));
    return mapped;
  } catch (backendErr) {
    console.warn('Backend owned restaurants lookup notice:', backendErr);
  }

  const cached = getCachedUserRestaurants(uid);
  try {
    const q = query(collection(db, 'restaurants'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    const live: Restaurant[] = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<Restaurant, 'id'>),
    }));
    if (live.length > 0) {
      localStorage.setItem(USER_RESTAURANTS_CACHE_KEY(uid), JSON.stringify(live));
      return live;
    }
  } catch (err) {
    console.warn('Firestore owned restaurants lookup notice:', err);
  }
  return cached;
}

/**
 * Full-stack restaurant registration orchestrator:
 * 1. Provisions Restaurant, Main Branch, Owner Membership, Starter Categories, QR Tables, and Subscription in FastAPI + PostgreSQL
 * 2. Syncs the same canonical IDs & QR tokens to Cloud Firestore (secondary real-time mirror)
 * 3. Caches locally for instant zero-flicker dashboard startup
 */
export async function completeRestaurantRegistration(
  firebaseUser: User,
  input: RegisterRestaurantInput
): Promise<RegisterRestaurantResult> {
  const now = new Date().toISOString();
  const restaurantId = buildRestaurantId(input.restaurantName);
  const cleanPhone = input.phone.replace(/\D/g, '').slice(-10);
  const safeTableCount = Math.max(1, Math.min(Number(input.tableCount) || 4, 25));

  // Step 1: Provision in FastAPI + PostgreSQL FIRST (authoritative source of truth)
  const backendRes = await registerRestaurantBackend({
    id: restaurantId,
    name: input.restaurantName.trim(),
    tagline: input.tagline?.trim() || `${input.cuisineType || 'Indian'} Kitchen & Dining`,
    owner_name: input.ownerName.trim() || firebaseUser.displayName || 'Restaurant Owner',
    owner_email: input.ownerEmail.trim() || firebaseUser.email || '',
    phone: cleanPhone,
    address: input.address.trim(),
    city: input.city.trim(),
    state: input.state.trim(),
    pin_code: input.pinCode.trim(),
    currency: 'INR',
    gst_percentage: Number.isFinite(input.gstPercentage) ? input.gstPercentage : 5,
    gstin: input.gstin?.trim() || undefined,
    fssai_license: input.fssaiLicense?.trim() || undefined,
    cuisine_type: input.cuisineType?.trim() || 'Indian Multi-Cuisine',
    outlet_type: input.outletType?.trim() || 'dine_in',
    phonepe_upi_vpa: input.phonePeUpiVpa?.trim() || undefined,
    payment_policy: input.paymentPolicy || 'hybrid',
    plan_id: input.planId,
    table_count: safeTableCount,
    seed_starter_menu: input.seedStarterMenu !== false,
  });

  const restaurant: Restaurant = backendRes?.restaurant
    ? mapBackendRestaurant(backendRes.restaurant)
    : {
        id: restaurantId,
        name: input.restaurantName.trim(),
        tagline: input.tagline?.trim() || `${input.cuisineType || 'Indian'} Kitchen & Dining`,
        ownerId: firebaseUser.uid,
        ownerEmail: input.ownerEmail.trim() || firebaseUser.email || '',
        ownerName: input.ownerName.trim() || firebaseUser.displayName || 'Restaurant Owner',
        phone: cleanPhone,
        address: input.address.trim(),
        city: input.city.trim(),
        state: input.state.trim(),
        pinCode: input.pinCode.trim(),
        currency: 'INR',
        gstPercentage: Number.isFinite(input.gstPercentage) ? input.gstPercentage : 5,
        gstin: input.gstin?.trim() || undefined,
        fssaiLicense: input.fssaiLicense?.trim() || undefined,
        cuisineType: input.cuisineType?.trim() || 'Indian Multi-Cuisine',
        outletType: input.outletType?.trim() || 'dine_in',
        phonePeUpiVpa: input.phonePeUpiVpa?.trim() || undefined,
        paymentPolicy: input.paymentPolicy || 'hybrid',
        enableWaiterCalling: true,
        isActive: true,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };

  const createdCategories: Category[] = Array.isArray(backendRes?.categories)
    ? backendRes.categories.map(mapBackendCategory)
    : input.seedStarterMenu !== false
    ? [
        { name: 'Starters & Snacks', description: 'Appetizers, chaat, and quick bites', sortOrder: 1 },
        { name: 'Main Course', description: 'Signature curries, meals, and house specials', sortOrder: 2 },
        { name: 'Breads & Rice', description: 'Fresh rotis, naans, biryanis, and bowls', sortOrder: 3 },
        { name: 'Beverages & Desserts', description: 'Drinks, tea/coffee, and traditional sweets', sortOrder: 4 },
      ].map((seed, i) => ({
        id: `cat_${restaurant.id}_${i + 1}`,
        restaurantId: restaurant.id,
        name: seed.name,
        description: seed.description,
        sortOrder: seed.sortOrder,
        isActive: true,
        createdAt: now,
      }))
    : [];

  const createdTables: Table[] = Array.isArray(backendRes?.tables)
    ? backendRes.tables.map(mapBackendTable)
    : Array.from({ length: safeTableCount }, (_, idx) => ({
        id: `tbl_${restaurant.id}_${String(idx + 1).padStart(2, '0')}`,
        restaurantId: restaurant.id,
        tableNumber: `Table ${idx + 1}`,
        capacity: 4,
        qrToken: generateSecureTableToken(),
        section: 'Main Dining Hall',
        isActive: true,
        createdAt: now,
      }));

  const selectedPlan =
    PROPOSED_PRICING_PLANS.find((p) => p.id === input.planId) || PROPOSED_PRICING_PLANS[0];
  const trialExpiresAt =
    backendRes?.subscription?.expires_at ||
    new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const subscription: SubscriptionInfo = {
    restaurantId: restaurant.id,
    planId: (backendRes?.subscription?.plan_code || selectedPlan.id || 'starter') as
      | 'starter'
      | 'growth'
      | 'pro',
    planName: backendRes?.subscription?.plan_name || selectedPlan.name,
    status: (backendRes?.subscription?.status || 'TRIAL') as 'ACTIVE' | 'EXPIRED' | 'TRIAL',
    pricePaise: backendRes?.subscription?.price_paise ?? selectedPlan.monthlyPricePaise,
    billingCycle: 'monthly',
    expiresAt: trialExpiresAt,
    enrolledAt: backendRes?.subscription?.created_at || now,
    paymentMethod: 'phonepe_upi',
    upiTransactionId: `TRIAL_REG_${restaurant.id.slice(-6).toUpperCase()}`,
    features: selectedPlan.features,
  };

  // Step 2: Best-effort sync to Cloud Firestore using exact canonical IDs & QR tokens from PostgreSQL
  const firestoreRestDoc: Record<string, any> = {};
  Object.entries(restaurant).forEach(([k, v]) => {
    if (v !== undefined) firestoreRestDoc[k] = v;
  });

  try {
    await setDoc(doc(db, 'restaurants', restaurant.id), firestoreRestDoc);

    const memberId = `${restaurant.id}_${firebaseUser.uid}`;
    await setDoc(doc(db, 'restaurantMembers', memberId), {
      id: memberId,
      userId: firebaseUser.uid,
      userEmail: restaurant.ownerEmail,
      userName: restaurant.ownerName || 'Owner',
      restaurantId: restaurant.id,
      role: 'owner',
      isActive: true,
      createdAt: now,
    });

    const mainBranchId = backendRes?.main_branch?.id || `br_${restaurant.id}_hq`;
    await setDoc(doc(db, 'branches', mainBranchId), {
      id: mainBranchId,
      restaurantId: restaurant.id,
      name: backendRes?.main_branch?.name || `${restaurant.name} - Main Branch`,
      branchCode: backendRes?.main_branch?.branch_code || 'HQ-01',
      phone: restaurant.phone,
      address: `${restaurant.address}, ${restaurant.city}, ${restaurant.state} ${restaurant.pinCode}`,
      isMainBranch: true,
      isActive: true,
      createdAt: now,
    });

    await Promise.allSettled([
      ...createdCategories.map((cat) => setDoc(doc(db, 'categories', cat.id), cat)),
      ...createdTables.map((tbl) => setDoc(doc(db, 'tables', tbl.id), tbl)),
      setDoc(doc(db, 'subscriptions', restaurant.id), subscription),
      setDoc(doc(db, 'rewardConfigs', restaurant.id), {
        restaurantId: restaurant.id,
        isEnabled: false,
        rewardRatePercent: 5,
        coinValuePaise: 100,
        minBillAmountPaise: 15000,
        maxCoinsPerOrder: 200,
        maxRedeemPercent: 30,
        minCoinsToRedeem: 10,
        coinExpiryDays: 90,
        updatedAt: now,
      }),
    ]);
  } catch (fsErr) {
    console.warn('Firestore secondary mirror notice (PostgreSQL registration succeeded):', fsErr);
  }

  // Step 3: Cache locally for instantaneous RestaurantApp hydration
  localStorage.setItem(`vsw_restaurant_${restaurant.id}`, JSON.stringify(restaurant));
  localStorage.setItem(`vsw_categories_${restaurant.id}`, JSON.stringify(createdCategories));
  localStorage.setItem(`vsw_menu_items_${restaurant.id}`, JSON.stringify([]));
  localStorage.setItem(`vsw_tables_${restaurant.id}`, JSON.stringify(createdTables));
  localStorage.setItem(`vsw_waiters_${restaurant.id}`, JSON.stringify([]));
  localStorage.setItem(`vsw_subscription_${restaurant.id}`, JSON.stringify(subscription));
  cacheUserRestaurant(firebaseUser.uid, restaurant);

  return {
    restaurant,
    categories: createdCategories,
    tables: createdTables,
    subscription,
    backendSynced: Boolean(backendRes),
  };
}
