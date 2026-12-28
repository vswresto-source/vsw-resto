/**
 * VSW Restaurant OS — Unified Frontend API Client
 * Attaches verified Firebase Auth ID tokens to backend /api/v1 requests,
 * handles HTTP 401/403/422/429 responses via structured ApiError, and manages backend sessions.
 */

import { auth } from '../firebase';
import {
  Category,
  MenuItem,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Restaurant,
  Table,
  Waiter,
} from '../types';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: any;

  constructor(status: number, code: string, message: string, details?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
}

export interface UserTenantMembership {
  restaurant_id: string;
  restaurant_name: string;
  role: 'owner' | 'manager' | 'chef' | 'kitchen' | 'waiter' | 'cashier' | 'staff';
  branch_id?: string | null;
  is_active: boolean;
}

export interface BackendUserContext {
  uid: string;
  email: string;
  email_verified: boolean;
  display_name?: string;
  is_super_admin: boolean;
  roles: string[];
  tenant_roles: Record<string, string>;
  branch_scopes?: Record<string, string | null>;
  session_id?: string | null;
}

export interface AuthVerifyResult {
  success: boolean;
  session_id?: string | null;
  user: BackendUserContext;
  accessible_tenants: UserTenantMembership[];
}

// Configurable API base url (empty uses same-origin /api proxy in Vite & Cloud Run)
export const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '');

const ALLOW_DEV_DEMO_AUTH = Boolean(
  import.meta.env?.DEV && import.meta.env?.VITE_ALLOW_DEMO_AUTH === 'true'
);

function readStaffSessionToken(key: string): string | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed?.token === 'string' && parsed.token ? parsed.token : null;
  } catch {
    return null;
  }
}

/**
 * Retrieves the active bearer token:
 * 1. Explicit DEV demo token if enabled
 * 2. Active role-scoped Waiter or Kitchen staff token (from PIN login)
 * 3. Active Firebase Auth ID token
 */
export async function getAuthToken(): Promise<string | null> {
  if (ALLOW_DEV_DEMO_AUTH && localStorage.getItem('vsw_demo_auth_active') === 'true') {
    return 'mock-owner-token';
  }

  const waiterToken = readStaffSessionToken('vsw_waiter_session');
  if (waiterToken) {
    return waiterToken;
  }

  const kitchenToken = readStaffSessionToken('vsw_kitchen_session');
  if (kitchenToken) {
    return kitchenToken;
  }

  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      return await currentUser.getIdToken();
    } catch (err) {
      console.warn('Could not retrieve Firebase ID token:', err);
    }
  }

  return null;
}

function buildFriendlyHttpMessage(status: number, data: any, statusText: string): string {
  const backendMsg = data?.error?.message || data?.detail;
  if (backendMsg && typeof backendMsg === 'string') {
    return backendMsg;
  }
  if (status === 401) {
    return 'Your session has expired or could not be verified. Please sign in again.';
  }
  if (status === 403) {
    return 'Access denied. You do not have permission for this restaurant or action.';
  }
  if (status === 422) {
    return 'Please review the submitted details for validation errors.';
  }
  if (status === 429) {
    return 'Too many requests in a short window. Please wait a moment and try again.';
  }
  return `API error: ${status} ${statusText}`;
}

/**
 * Performs an authenticated fetch against backend /api/v1 endpoints (via API_BASE_URL or Vite /api proxy).
 */
export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getAuthToken();
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const response = await fetch(`${API_BASE_URL}${cleanEndpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const errorCode = data?.error?.code || `HTTP_${response.status}`;
    const errorMsg = buildFriendlyHttpMessage(response.status, data, response.statusText);
    throw new ApiError(response.status, errorCode, errorMsg, data?.error?.details);
  }

  return (data?.data !== undefined ? data.data : data) as T;
}

export interface RestaurantRegistrationPayload {
  id?: string;
  name: string;
  tagline?: string;
  owner_name?: string;
  owner_email?: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pin_code: string;
  currency?: 'INR';
  gst_percentage?: number;
  gstin?: string;
  fssai_license?: string;
  cuisine_type?: string;
  outlet_type?: string;
  phonepe_upi_vpa?: string;
  payment_policy?: 'prepaid' | 'postpaid' | 'hybrid';
  plan_id?: 'starter' | 'growth' | 'pro';
  table_count?: number;
  seed_starter_menu?: boolean;
}

/**
 * Calls POST /api/v1/restaurants/register to provision restaurant in PostgreSQL.
 */
export async function registerRestaurantBackend(
  payload: RestaurantRegistrationPayload
): Promise<any | null> {
  return apiRequest('/api/v1/restaurants/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Calls GET /api/v1/restaurants to load backend-authorized tenant list.
 */
export async function fetchMyRestaurantsBackend(): Promise<any[]> {
  return apiRequest<any[]>('/api/v1/restaurants', { method: 'GET' });
}

/**
 * Verifies the user's Firebase ID token against POST /api/v1/auth/verify.
 * Propagates 401/403/422/429 ApiErrors cleanly; never fabricates mock owner claims on rejection.
 */
export async function verifyAuthToken(
  idToken: string,
  restaurantId?: string
): Promise<AuthVerifyResult> {
  if (!idToken) {
    throw new ApiError(401, 'MISSING_TOKEN', 'Authentication token is required.');
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/v1/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id_token: idToken,
        restaurant_id: restaurantId || undefined,
      }),
    });
  } catch {
    throw new ApiError(503, 'BACKEND_UNREACHABLE', 'Backend API server is currently unreachable.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const errorCode = data?.error?.code || `HTTP_${response.status}`;
    const errorMsg = buildFriendlyHttpMessage(response.status, data, response.statusText);
    throw new ApiError(response.status, errorCode, errorMsg, data?.error?.details);
  }

  return data as AuthVerifyResult;
}

/**
 * Revokes the active backend session record in PostgreSQL via POST /api/v1/auth/logout.
 */
export async function logoutBackendSession(
  sessionId?: string | null,
  explicitToken?: string | null
): Promise<void> {
  try {
    const token = explicitToken || (await getAuthToken());
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    await fetch(`${API_BASE_URL}/api/v1/auth/logout`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ session_id: sessionId || undefined }),
    });
  } catch {
    // Best-effort revocation when backend is unreachable
  }
}

// =========================================================================
// STAGE 2: Core Restaurant Operations — Types, Mappers & Backend APIs
// =========================================================================

export interface BranchRecord {
  id: string;
  restaurantId: string;
  name: string;
  branchCode: string;
  phone: string;
  address: string;
  isMainBranch: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface PublicRestaurantInfo {
  id: string;
  name: string;
  tagline?: string;
  city?: string;
  state?: string;
  currency: 'INR';
  gstPercentage: number;
  cuisineType?: string;
  outletType?: string;
  phonePeUpiVpa?: string;
  paymentPolicy: 'prepaid' | 'postpaid' | 'hybrid';
  enableWaiterCalling: boolean;
  isActive: boolean;
}

export interface QRResolveResult {
  valid: boolean;
  restaurantId: string;
  restaurantName: string;
  tagline?: string;
  city?: string;
  branchId?: string | null;
  tableId: string;
  tableNumber: string;
  capacity: number;
  section: string;
  currency: 'INR';
  gstPercentage: number;
  phonePeUpiVpa?: string;
  paymentPolicy: 'prepaid' | 'postpaid' | 'hybrid';
  enableWaiterCalling: boolean;
  message: string;
}

export function mapBackendRestaurant(raw: any): Restaurant {
  return {
    id: raw.id,
    name: raw.name,
    tagline: raw.tagline ?? undefined,
    ownerId: raw.owner_id ?? raw.ownerId ?? '',
    ownerEmail: raw.owner_email ?? raw.ownerEmail ?? '',
    ownerName: raw.owner_name ?? raw.ownerName ?? undefined,
    phone: raw.phone ?? '',
    address: raw.address ?? '',
    city: raw.city ?? '',
    state: raw.state ?? 'Karnataka',
    pinCode: raw.pin_code ?? raw.pinCode ?? '',
    currency: 'INR',
    gstPercentage: Number(raw.gst_percentage ?? raw.gstPercentage ?? 5),
    gstin: raw.gstin ?? undefined,
    fssaiLicense: raw.fssai_license ?? raw.fssaiLicense ?? undefined,
    cuisineType: raw.cuisine_type ?? raw.cuisineType ?? undefined,
    outletType: raw.outlet_type ?? raw.outletType ?? undefined,
    phonePeUpiVpa: raw.phonepe_upi_vpa ?? raw.phonePeUpiVpa ?? undefined,
    phonePeMerchantId: raw.phonepe_merchant_id ?? raw.phonePeMerchantId ?? undefined,
    paymentPolicy: (raw.payment_policy ?? raw.paymentPolicy ?? 'hybrid') as
      | 'prepaid'
      | 'postpaid'
      | 'hybrid',
    enableWaiterCalling: raw.enable_waiter_calling ?? raw.enableWaiterCalling ?? true,
    isActive: raw.is_active ?? raw.isActive ?? true,
    isDemo: raw.is_demo ?? raw.isDemo ?? false,
    createdAt: raw.created_at ?? raw.createdAt ?? new Date().toISOString(),
    updatedAt: raw.updated_at ?? raw.updatedAt ?? new Date().toISOString(),
  };
}

export function mapBackendBranch(raw: any): BranchRecord {
  return {
    id: raw.id,
    restaurantId: raw.restaurant_id ?? raw.restaurantId,
    name: raw.name,
    branchCode: raw.branch_code ?? raw.branchCode,
    phone: raw.phone ?? '',
    address: raw.address ?? '',
    isMainBranch: Boolean(raw.is_main_branch ?? raw.isMainBranch),
    isActive: raw.is_active ?? raw.isActive ?? true,
    createdAt: raw.created_at ?? raw.createdAt ?? new Date().toISOString(),
  };
}

export function mapBackendCategory(raw: any): Category {
  return {
    id: raw.id,
    restaurantId: raw.restaurant_id ?? raw.restaurantId,
    name: raw.name,
    description: raw.description ?? undefined,
    sortOrder: Number(raw.sort_order ?? raw.sortOrder ?? 0),
    isActive: raw.is_active ?? raw.isActive ?? true,
    createdAt: raw.created_at ?? raw.createdAt ?? new Date().toISOString(),
  };
}

export function mapBackendMenuItem(raw: any): MenuItem {
  return {
    id: raw.id,
    restaurantId: raw.restaurant_id ?? raw.restaurantId,
    categoryId: raw.category_id ?? raw.categoryId,
    categoryName: raw.category_name ?? raw.categoryName ?? undefined,
    name: raw.name,
    description: raw.description ?? '',
    pricePaise: Number(raw.price_paise ?? raw.pricePaise ?? 0),
    isVeg: Boolean(raw.is_veg ?? raw.isVeg ?? true),
    isSpicy: Boolean(raw.is_spicy ?? raw.isSpicy ?? false),
    isAvailable: raw.is_available ?? raw.isAvailable ?? true,
    isLowStock: Boolean(raw.is_low_stock ?? raw.isLowStock ?? false),
    stockCount: raw.stock_count ?? raw.stockCount ?? undefined,
    imageUrl: raw.image_url ?? raw.imageUrl ?? undefined,
    createdAt: raw.created_at ?? raw.createdAt ?? new Date().toISOString(),
    updatedAt: raw.updated_at ?? raw.updatedAt ?? new Date().toISOString(),
  };
}

export function mapBackendTable(raw: any): Table {
  return {
    id: raw.id,
    restaurantId: raw.restaurant_id ?? raw.restaurantId,
    branchId: raw.branch_id ?? raw.branchId ?? null,
    tableNumber: String(raw.table_number ?? raw.tableNumber),
    capacity: Number(raw.capacity ?? 4),
    qrToken: raw.qr_token ?? raw.qrToken,
    section: raw.section ?? 'Main Dining Hall',
    isActive: raw.is_active ?? raw.isActive ?? true,
    createdAt: raw.created_at ?? raw.createdAt ?? new Date().toISOString(),
  };
}

export function mapBackendOrder(raw: any): Order {
  const mappedItems: OrderItem[] = Array.isArray(raw.items)
    ? raw.items.map((it: any) => ({
        menuItemId: it.menu_item_id ?? it.menuItemId,
        name: it.name,
        pricePaise: Number(it.price_paise ?? it.pricePaise ?? 0),
        quantity: Number(it.quantity ?? 1),
        isVeg: Boolean(it.is_veg ?? it.isVeg ?? true),
        notes: it.notes ?? undefined,
        subtotalPaise: Number(it.subtotal_paise ?? it.subtotalPaise ?? 0),
      }))
    : [];

  return {
    id: raw.id,
    orderNumber: raw.order_number ?? raw.orderNumber,
    restaurantId: raw.restaurant_id ?? raw.restaurantId,
    tableId: raw.table_id ?? raw.tableId,
    tableNumber: String(raw.table_number ?? raw.tableNumber),
    qrToken: raw.qr_token ?? raw.qrToken,
    customerSessionToken: raw.customer_session_token ?? raw.customerSessionToken ?? '',
    customerName: raw.customer_name ?? raw.customerName ?? undefined,
    customerPhone: raw.customer_phone ?? raw.customerPhone ?? undefined,
    items: mappedItems,
    itemCount: Number(raw.item_count ?? raw.itemCount ?? mappedItems.length),
    subtotalPaise: Number(raw.subtotal_paise ?? raw.subtotalPaise ?? 0),
    gstPaise: Number(raw.gst_paise ?? raw.gstPaise ?? 0),
    totalPaise: Number(raw.total_paise ?? raw.totalPaise ?? 0),
    currency: 'INR',
    status: (raw.status ?? 'pending') as OrderStatus,
    paymentStatus: (raw.payment_status ?? raw.paymentStatus ?? 'counter_unpaid') as PaymentStatus,
    paymentMethod: (raw.payment_method ?? raw.paymentMethod ?? undefined) as
      | PaymentMethod
      | undefined,
    upiTransactionId: raw.upi_transaction_id ?? raw.upiTransactionId ?? undefined,
    customerNotes: raw.customer_notes ?? raw.customerNotes ?? undefined,
    cancellationReason: raw.cancellation_reason ?? raw.cancellationReason ?? undefined,
    coinsRedeemed: Number(raw.coins_redeemed ?? raw.coinsRedeemed ?? 0),
    coinDiscountPaise: Number(raw.coin_discount_paise ?? raw.coinDiscountPaise ?? 0),
    coinsEarned: Number(raw.coins_earned ?? raw.coinsEarned ?? 0),
    coinsCredited: Boolean(raw.coins_credited ?? raw.coinsCredited ?? false),
    assignedWaiterId: raw.assigned_waiter_id ?? raw.assignedWaiterId ?? undefined,
    assignedWaiterName: raw.assigned_waiter_name ?? raw.assignedWaiterName ?? undefined,
    servedAt: raw.served_at ?? raw.servedAt ?? undefined,
    pickedUpByWaiterAt: raw.picked_up_by_waiter_at ?? raw.pickedUpByWaiterAt ?? undefined,
    createdAt: raw.created_at ?? raw.createdAt ?? new Date().toISOString(),
    updatedAt: raw.updated_at ?? raw.updatedAt ?? new Date().toISOString(),
  };
}

// --- Restaurant & Branch APIs ---

export async function fetchPublicRestaurant(restaurantId: string): Promise<PublicRestaurantInfo> {
  const raw = await apiRequest<any>(
    `/api/v1/restaurants/public/${encodeURIComponent(restaurantId)}`,
    { method: 'GET' }
  );
  return {
    id: raw.id,
    name: raw.name,
    tagline: raw.tagline ?? undefined,
    city: raw.city ?? undefined,
    state: raw.state ?? undefined,
    currency: 'INR',
    gstPercentage: Number(raw.gst_percentage ?? 5),
    cuisineType: raw.cuisine_type ?? undefined,
    outletType: raw.outlet_type ?? undefined,
    phonePeUpiVpa: raw.phonepe_upi_vpa ?? undefined,
    paymentPolicy: (raw.payment_policy ?? 'hybrid') as 'prepaid' | 'postpaid' | 'hybrid',
    enableWaiterCalling: raw.enable_waiter_calling ?? true,
    isActive: raw.is_active ?? true,
  };
}

export async function fetchRestaurantDetailsBackend(restaurantId: string): Promise<Restaurant> {
  const raw = await apiRequest<any>(`/api/v1/restaurants/${encodeURIComponent(restaurantId)}`, {
    method: 'GET',
  });
  return mapBackendRestaurant(raw);
}

export async function updateRestaurantBackend(
  restaurantId: string,
  updates: Partial<{
    name: string;
    tagline: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    pin_code: string;
    gst_percentage: number;
    gstin: string;
    fssai_license: string;
    cuisine_type: string;
    outlet_type: string;
    phonepe_upi_vpa: string;
    phonepe_merchant_id: string;
    payment_policy: 'prepaid' | 'postpaid' | 'hybrid';
    enable_waiter_calling: boolean;
    is_active: boolean;
  }>
): Promise<Restaurant> {
  const raw = await apiRequest<any>(`/api/v1/restaurants/${encodeURIComponent(restaurantId)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
  return mapBackendRestaurant(raw);
}

export async function deleteRestaurantBackend(restaurantId: string): Promise<void> {
  await apiRequest(`/api/v1/restaurants/${encodeURIComponent(restaurantId)}`, {
    method: 'DELETE',
  });
}

export async function fetchBranchesBackend(restaurantId: string): Promise<BranchRecord[]> {
  const rows = await apiRequest<any[]>(
    `/api/v1/restaurants/${encodeURIComponent(restaurantId)}/branches`,
    { method: 'GET' }
  );
  return rows.map(mapBackendBranch);
}

export async function createBranchBackend(
  restaurantId: string,
  payload: {
    name: string;
    branch_code: string;
    phone: string;
    address: string;
    is_main_branch?: boolean;
  }
): Promise<BranchRecord> {
  const raw = await apiRequest<any>(
    `/api/v1/restaurants/${encodeURIComponent(restaurantId)}/branches`,
    {
      method: 'POST',
      body: JSON.stringify({ ...payload, restaurant_id: restaurantId }),
    }
  );
  return mapBackendBranch(raw);
}

// --- Menu & Category APIs ---

export async function fetchCategoriesBackend(restaurantId: string): Promise<Category[]> {
  const rows = await apiRequest<any[]>(
    `/api/v1/menu/categories?restaurant_id=${encodeURIComponent(restaurantId)}`,
    { method: 'GET' }
  );
  return rows.map(mapBackendCategory);
}

export async function createCategoryBackend(payload: {
  id?: string;
  restaurant_id: string;
  name: string;
  description?: string;
  sort_order?: number;
}): Promise<Category> {
  const raw = await apiRequest<any>('/api/v1/menu/categories', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return mapBackendCategory(raw);
}

export async function deleteCategoryBackend(categoryId: string): Promise<void> {
  await apiRequest(`/api/v1/menu/categories/${encodeURIComponent(categoryId)}`, {
    method: 'DELETE',
  });
}

export async function fetchMenuItemsBackend(
  restaurantId: string,
  categoryId?: string,
  availableOnly = false
): Promise<MenuItem[]> {
  const params = new URLSearchParams({ restaurant_id: restaurantId });
  if (categoryId) params.set('category_id', categoryId);
  if (availableOnly) params.set('available_only', 'true');
  const rows = await apiRequest<any[]>(`/api/v1/menu/items?${params.toString()}`, {
    method: 'GET',
  });
  return rows.map(mapBackendMenuItem);
}

export async function createMenuItemBackend(payload: {
  id?: string;
  restaurant_id: string;
  category_id: string;
  name: string;
  description?: string;
  price_paise: number;
  is_veg: boolean;
  is_spicy?: boolean;
  is_available?: boolean;
  is_low_stock?: boolean;
  stock_count?: number | null;
  image_url?: string;
}): Promise<MenuItem> {
  const raw = await apiRequest<any>('/api/v1/menu/items', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return mapBackendMenuItem(raw);
}

export async function updateMenuItemBackend(
  itemId: string,
  updates: Partial<{
    category_id: string;
    name: string;
    description: string;
    price_paise: number;
    is_veg: boolean;
    is_spicy: boolean;
    is_available: boolean;
    is_low_stock: boolean;
    stock_count: number | null;
    image_url: string;
  }>
): Promise<MenuItem> {
  const raw = await apiRequest<any>(`/api/v1/menu/items/${encodeURIComponent(itemId)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
  return mapBackendMenuItem(raw);
}

export async function deleteMenuItemBackend(itemId: string): Promise<void> {
  await apiRequest(`/api/v1/menu/items/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  });
}

export async function setMenuItemStockBackend(
  itemId: string,
  status: 'in_stock' | 'low_stock' | 'out_of_stock',
  stockCount?: number
): Promise<MenuItem> {
  const raw = await apiRequest<any>(`/api/v1/menu/items/${encodeURIComponent(itemId)}/stock`, {
    method: 'PATCH',
    body: JSON.stringify({ status, stock_count: stockCount }),
  });
  return mapBackendMenuItem(raw);
}

// --- Tables & QR APIs ---

export async function resolveQrTokenBackend(qrToken: string): Promise<QRResolveResult> {
  const raw = await apiRequest<any>(`/api/v1/tables/qr/${encodeURIComponent(qrToken)}`, {
    method: 'GET',
  });
  return {
    valid: Boolean(raw.valid),
    restaurantId: raw.restaurant_id,
    restaurantName: raw.restaurant_name,
    tagline: raw.tagline ?? undefined,
    city: raw.city ?? undefined,
    branchId: raw.branch_id ?? null,
    tableId: raw.table_id,
    tableNumber: String(raw.table_number),
    capacity: Number(raw.capacity ?? 4),
    section: raw.section ?? 'Main Dining Hall',
    currency: 'INR',
    gstPercentage: Number(raw.gst_percentage ?? 5),
    phonePeUpiVpa: raw.phonepe_upi_vpa ?? undefined,
    paymentPolicy: (raw.payment_policy ?? 'hybrid') as 'prepaid' | 'postpaid' | 'hybrid',
    enableWaiterCalling: raw.enable_waiter_calling ?? true,
    message: raw.message ?? 'Table QR validated.',
  };
}

export async function fetchTablesBackend(
  restaurantId: string,
  branchId?: string
): Promise<Table[]> {
  const params = new URLSearchParams({ restaurant_id: restaurantId });
  if (branchId) params.set('branch_id', branchId);
  const rows = await apiRequest<any[]>(`/api/v1/tables?${params.toString()}`, { method: 'GET' });
  return rows.map(mapBackendTable);
}

export async function createTableBackend(payload: {
  id?: string;
  restaurant_id: string;
  branch_id?: string;
  table_number: string;
  capacity: number;
  section?: string;
}): Promise<Table> {
  const raw = await apiRequest<any>('/api/v1/tables', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return mapBackendTable(raw);
}

export async function deleteTableBackend(tableId: string): Promise<void> {
  await apiRequest(`/api/v1/tables/${encodeURIComponent(tableId)}`, {
    method: 'DELETE',
  });
}

export async function regenerateTableQrBackend(tableId: string): Promise<Table> {
  const raw = await apiRequest<any>(
    `/api/v1/tables/${encodeURIComponent(tableId)}/regenerate-qr`,
    { method: 'POST' }
  );
  return mapBackendTable(raw);
}

// --- Customer & Staff Order APIs ---

export async function createCustomerOrderBackend(payload: {
  restaurant_id: string;
  branch_id?: string;
  table_id?: string;
  table_number?: string;
  qr_token: string;
  customer_name?: string;
  customer_phone?: string;
  customer_notes?: string;
  items: Array<{
    menu_item_id: string;
    name: string;
    price_paise: number;
    quantity: number;
    is_veg?: boolean;
    notes?: string;
  }>;
  payment_method?: 'phonepe_upi' | 'counter_cash' | 'counter_card' | 'counter_upi';
  coins_to_redeem?: number;
}): Promise<Order> {
  const raw = await apiRequest<any>('/api/v1/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return mapBackendOrder(raw);
}

export interface PhonePeCheckoutResponse {
  success: boolean;
  order_id: string;
  payment_id: string;
  merchant_order_id: string;
  payment_status: string;
  payment_url: string;
  amount_paise: number;
  currency: 'INR';
  message: string;
}

export async function createPhonePeCheckoutBackend(payload: {
  order_id: string;
  restaurant_id: string;
  amount_paise: number;
  customer_session_token: string;
  idempotency_key: string;
  customer_phone?: string;
}): Promise<PhonePeCheckoutResponse> {
  return apiRequest<PhonePeCheckoutResponse>('/api/v1/payments/phonepe/initiate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function collectCounterPaymentBackend(payload: {
  order_id: string;
  restaurant_id: string;
  amount_paise: number;
  payment_method: 'counter_cash' | 'counter_card' | 'counter_upi';
}): Promise<any> {
  return apiRequest<any>('/api/v1/payments/counter-collect', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function trackCustomerOrderBackend(
  orderId: string,
  sessionToken: string
): Promise<Order> {
  const raw = await apiRequest<any>(
    `/api/v1/orders/track/${encodeURIComponent(orderId)}?token=${encodeURIComponent(sessionToken)}`,
    { method: 'GET' }
  );
  return mapBackendOrder(raw);
}

export async function checkPhonePePaymentStatusBackend(
  orderId: string,
  sessionToken: string
): Promise<{
  success: boolean;
  order_id: string;
  payment_status: string;
  provider_state: 'PENDING' | 'FAILED' | 'COMPLETED';
  amount_paise: number;
  message?: string;
}> {
  return apiRequest(
    `/api/v1/payments/phonepe/status/${encodeURIComponent(orderId)}`,
    {
      method: 'GET',
      headers: { 'X-Order-Session': sessionToken },
    }
  );
}

export async function fetchOrdersBackend(
  restaurantId: string,
  filters?: { status?: string; payment_status?: string; table_number?: string }
): Promise<Order[]> {
  const params = new URLSearchParams({ restaurant_id: restaurantId });
  if (filters?.status) params.set('status', filters.status);
  if (filters?.payment_status) params.set('payment_status', filters.payment_status);
  if (filters?.table_number) params.set('table_number', filters.table_number);
  const rows = await apiRequest<any[]>(`/api/v1/orders?${params.toString()}`, { method: 'GET' });
  return rows.map(mapBackendOrder);
}

export async function updateOrderStatusBackend(
  orderId: string,
  status: OrderStatus,
  options?: { cancellation_reason?: string; assigned_waiter_name?: string }
): Promise<Order> {
  const raw = await apiRequest<any>(
    `/api/v1/orders/${encodeURIComponent(orderId)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        cancellation_reason: options?.cancellation_reason,
        assigned_waiter_name: options?.assigned_waiter_name,
      }),
    }
  );
  return mapBackendOrder(raw);
}

// =========================================================================
// STAGE 3: Kitchen Display System (KDS), Waiter Auth, Service Calls & Audit
// =========================================================================

export interface WaiterStaffProfile extends Waiter {
  branchId?: string | null;
  hasPin?: boolean;
}

export interface ServiceCallRecord {
  id: string;
  callId: string;
  restaurantId: string;
  branchId?: string | null;
  tableId?: string | null;
  tableNumber: string;
  serviceType: 'waiter' | 'water' | 'bill' | 'cutlery' | string;
  notes?: string;
  status: 'pending' | 'resolved' | string;
  resolvedByWaiterId?: string;
  resolvedByWaiterName?: string;
  resolvedAt?: string;
  createdAt: string;
}

export interface KitchenBulkPrepBreakdown {
  table_number: string;
  order_number: string;
  order_id: string;
  quantity: number;
  status: string;
  notes?: string;
  elapsed_minutes: number;
}

export interface KitchenBulkPrepItem {
  menu_item_id: string;
  name: string;
  is_veg: boolean;
  total_quantity: number;
  table_breakdown: KitchenBulkPrepBreakdown[];
}

export interface KitchenBulkPrepResponse {
  active_ticket_count: number;
  bulk_items: KitchenBulkPrepItem[];
}

export interface OrderStatusHistoryEntry {
  id: string;
  order_id: string;
  from_status?: string | null;
  to_status: string;
  actor_uid?: string | null;
  actor_role?: string | null;
  actor_name?: string | null;
  note?: string | null;
  created_at: string;
}

export interface WaiterLoginResult {
  success: boolean;
  role: 'waiter';
  access_token: string;
  session_id: string | null;
  restaurant_name: string;
  waiter: WaiterStaffProfile;
}

export interface KitchenLoginResult {
  success: boolean;
  role: 'kitchen';
  access_token: string;
  session_id: string | null;
  restaurant_id: string;
  restaurant_name: string;
  station_name: string;
}

export function mapBackendWaiter(raw: any): WaiterStaffProfile {
  return {
    id: raw.id,
    restaurantId: raw.restaurant_id ?? raw.restaurantId,
    branchId: raw.branch_id ?? raw.branchId ?? null,
    name: raw.name,
    phone: raw.phone ?? '',
    employeeCode: raw.employee_code ?? raw.employeeCode ?? '',
    assignedSections: Array.isArray(raw.assigned_sections)
      ? raw.assigned_sections
      : Array.isArray(raw.assignedSections)
      ? raw.assignedSections
      : [],
    isActive: raw.is_active ?? raw.isActive ?? true,
    hasPin: raw.has_pin ?? raw.hasPin ?? true,
    totalOrdersServed: Number(raw.total_orders_served ?? raw.totalOrdersServed ?? 0),
    createdAt: raw.created_at ?? raw.createdAt ?? new Date().toISOString(),
  };
}

export function mapBackendServiceCall(raw: any): ServiceCallRecord {
  return {
    id: raw.id || raw.call_id,
    callId: raw.call_id || raw.id,
    restaurantId: raw.restaurant_id ?? raw.restaurantId,
    branchId: raw.branch_id ?? raw.branchId ?? null,
    tableId: raw.table_id ?? raw.tableId ?? null,
    tableNumber: String(raw.table_number ?? raw.tableNumber ?? ''),
    serviceType: raw.service_type ?? raw.serviceType ?? 'waiter',
    notes: raw.notes ?? undefined,
    status: raw.status ?? 'pending',
    resolvedByWaiterId: raw.resolved_by_waiter_id ?? raw.resolvedByWaiterId ?? undefined,
    resolvedByWaiterName: raw.resolved_by_waiter_name ?? raw.resolvedByWaiterName ?? undefined,
    resolvedAt: raw.resolved_at ?? raw.resolvedAt ?? undefined,
    createdAt: raw.created_at ?? raw.createdAt ?? new Date().toISOString(),
  };
}

export async function waiterPinLoginBackend(payload: {
  restaurant_id: string;
  employee_code: string;
  pin_code: string;
}): Promise<WaiterLoginResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/v1/auth/waiter-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new ApiError(503, 'BACKEND_UNREACHABLE', 'Backend server is currently unreachable.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.error?.code || `HTTP_${response.status}`,
      buildFriendlyHttpMessage(response.status, data, response.statusText),
      data?.error?.details
    );
  }
  return {
    success: true,
    role: 'waiter',
    access_token: data.access_token,
    session_id: data.session_id || null,
    restaurant_name: data.restaurant_name || '',
    waiter: mapBackendWaiter(data.waiter),
  };
}

export async function kitchenPinLoginBackend(payload: {
  restaurant_id: string;
  pin_code: string;
  station_name?: string;
}): Promise<KitchenLoginResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/v1/auth/kitchen-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new ApiError(503, 'BACKEND_UNREACHABLE', 'Backend server is currently unreachable.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.error?.code || `HTTP_${response.status}`,
      buildFriendlyHttpMessage(response.status, data, response.statusText),
      data?.error?.details
    );
  }
  return {
    success: true,
    role: 'kitchen',
    access_token: data.access_token,
    session_id: data.session_id || null,
    restaurant_id: data.restaurant_id || payload.restaurant_id,
    restaurant_name: data.restaurant_name || '',
    station_name: data.station_name || payload.station_name || 'Main Kitchen Display',
  };
}

export async function fetchKitchenConfigBackend(restaurantId: string): Promise<{
  restaurant_id: string;
  has_kds_pin: boolean;
  kot_print_enabled: boolean;
}> {
  return apiRequest(`/api/v1/restaurants/${encodeURIComponent(restaurantId)}/kitchen-config`, {
    method: 'GET',
  });
}

export async function setKitchenPinBackend(
  restaurantId: string,
  pinCode: string
): Promise<{ success: boolean; has_kds_pin: boolean }> {
  return apiRequest(`/api/v1/restaurants/${encodeURIComponent(restaurantId)}/kitchen-pin`, {
    method: 'PUT',
    body: JSON.stringify({ pin_code: pinCode }),
  });
}

export async function fetchKitchenTicketsBackend(restaurantId: string): Promise<Order[]> {
  const rows = await apiRequest<any[]>(
    `/api/v1/kitchen/tickets?restaurant_id=${encodeURIComponent(restaurantId)}`,
    { method: 'GET' }
  );
  return rows.map(mapBackendOrder);
}

export async function fetchKitchenBulkPrepBackend(
  restaurantId: string
): Promise<KitchenBulkPrepResponse> {
  return apiRequest<KitchenBulkPrepResponse>(
    `/api/v1/kitchen/bulk-prep?restaurant_id=${encodeURIComponent(restaurantId)}`,
    { method: 'GET' }
  );
}

export async function fetchWaitersBackend(
  restaurantId: string,
  activeOnly = false
): Promise<WaiterStaffProfile[]> {
  const params = new URLSearchParams({
    restaurant_id: restaurantId,
    active_only: activeOnly ? 'true' : 'false',
  });
  const rows = await apiRequest<any[]>(`/api/v1/waiters?${params.toString()}`, {
    method: 'GET',
  });
  return rows.map(mapBackendWaiter);
}

export async function createWaiterBackend(payload: {
  restaurant_id: string;
  branch_id?: string;
  name: string;
  phone: string;
  employee_code: string;
  pin_code?: string;
  assigned_sections?: string[];
  is_active?: boolean;
}): Promise<WaiterStaffProfile> {
  const raw = await apiRequest<any>('/api/v1/waiters', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return mapBackendWaiter(raw);
}

export async function updateWaiterBackend(
  waiterId: string,
  updates: Partial<{
    name: string;
    phone: string;
    employee_code: string;
    branch_id: string;
    pin_code: string;
    assigned_sections: string[];
    is_active: boolean;
  }>
): Promise<WaiterStaffProfile> {
  const raw = await apiRequest<any>(`/api/v1/waiters/${encodeURIComponent(waiterId)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
  return mapBackendWaiter(raw);
}

export async function deleteWaiterBackend(waiterId: string): Promise<void> {
  await apiRequest(`/api/v1/waiters/${encodeURIComponent(waiterId)}`, {
    method: 'DELETE',
  });
}

export async function assignWaiterToOrderBackend(
  orderId: string,
  waiterId: string
): Promise<any> {
  return apiRequest<any>('/api/v1/waiters/assign-order', {
    method: 'POST',
    body: JSON.stringify({ order_id: orderId, waiter_id: waiterId }),
  });
}

export async function markOrderServedBackend(
  orderId: string,
  waiterId?: string
): Promise<any> {
  return apiRequest<any>('/api/v1/waiters/mark-served', {
    method: 'POST',
    body: JSON.stringify({
      order_id: orderId,
      waiter_id: waiterId || undefined,
    }),
  });
}

export async function createServiceCallBackend(payload: {
  restaurant_id: string;
  table_id?: string;
  branch_id?: string;
  table_number: string;
  service_type: 'waiter' | 'water' | 'bill' | 'cutlery';
  notes?: string;
}): Promise<ServiceCallRecord> {
  const raw = await apiRequest<any>('/api/v1/waiters/service-call', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return mapBackendServiceCall(raw);
}

export async function fetchServiceCallsBackend(
  restaurantId: string,
  pendingOnly = true
): Promise<ServiceCallRecord[]> {
  const params = new URLSearchParams({
    restaurant_id: restaurantId,
    pending_only: pendingOnly ? 'true' : 'false',
  });
  const rows = await apiRequest<any[]>(`/api/v1/waiters/service-calls?${params.toString()}`, {
    method: 'GET',
  });
  return Array.isArray(rows) ? rows.map(mapBackendServiceCall) : [];
}

export async function resolveServiceCallBackend(callId: string): Promise<ServiceCallRecord> {
  const raw = await apiRequest<any>(
    `/api/v1/waiters/service-calls/${encodeURIComponent(callId)}/resolve`,
    { method: 'PATCH' }
  );
  return mapBackendServiceCall(raw);
}

export async function fetchOrderHistoryBackend(
  orderId: string
): Promise<OrderStatusHistoryEntry[]> {
  const rows = await apiRequest<OrderStatusHistoryEntry[]>(
    `/api/v1/orders/${encodeURIComponent(orderId)}/history`,
    { method: 'GET' }
  );
  return Array.isArray(rows) ? rows : [];
}

// =========================================================================
// INVENTORY 360 & KOT AUTO-CALCULATION ENGINE APIs
// =========================================================================

export interface InventoryMaterialRecord {
  id: string;
  restaurant_id: string;
  name: string;
  sku: string;
  category_id: string;
  base_unit: string;
  purchase_unit: string;
  consumption_unit: string;
  current_stock: number;
  min_stock: number;
  reorder_level: number;
  avg_purchase_cost_paise: number;
  last_purchase_cost_paise: number;
  total_stock_value_paise: number;
  is_low_stock: boolean;
  is_out_of_stock: boolean;
  is_active: boolean;
}

export interface InventoryCategoryRecord {
  id: string;
  restaurant_id: string;
  name: string;
  description?: string;
  is_active: boolean;
}

export interface DishRecipeIngredientRecord {
  material_id: string;
  material_name: string;
  quantity: number;
  quantity_in_base: number;
  quantity_per_portion_base: number;
  unit: string;
  base_unit: string;
  cost_paise: number;
  current_stock: number;
  possible_portions: number;
  is_low_stock: boolean;
  is_out_of_stock: boolean;
}

export interface DishRecipeRecord {
  id: string;
  restaurant_id: string;
  menu_item_id: string;
  dish_name: string;
  name: string;
  version: number;
  yield_portions: number;
  prep_loss_percent: number;
  selling_price_paise: number;
  theoretical_cost_paise: number;
  gross_profit_paise: number;
  food_cost_percent: number;
  margin_percent: number;
  max_portions_possible: number;
  limiting_material_id?: string | null;
  limiting_material_name?: string | null;
  stock_status: 'in_stock' | 'low_stock' | 'out_of_stock' | string;
  is_active: boolean;
  ingredients: DishRecipeIngredientRecord[];
  updated_at?: string;
}

export interface KotInventoryConfig {
  restaurant_id: string;
  kot_auto_deduct_inventory: boolean;
  kot_deduction_stage: 'on_accept' | 'on_create' | string;
  auto_86_on_stockout: boolean;
  auto_accept_orders?: boolean;
}

export interface KotIngredientRequirement {
  material_id: string;
  material_name: string;
  sku: string;
  unit: string;
  required_qty: number;
  current_stock: number;
  min_stock: number;
  projected_remaining: number;
  shortfall_qty: number;
  status: 'SHORTAGE' | 'LOW' | 'SUFFICIENT' | string;
  dishes: string[];
}

export interface KotLedgerEntry {
  order_id: string;
  order_number: string;
  restaurant_id: string;
  table_number?: string | null;
  status: 'CONSUMED' | 'REVERSED' | 'PENDING' | string;
  total_cogs_paise: number;
  deductions: Array<{
    material_id: string;
    material_name: string;
    quantity_deducted: number;
    unit: string;
    cost_paise: number;
    stock_before: number;
    stock_remaining: number;
    dish_name?: string;
    dish_quantity?: number;
    deducted_at?: string;
  }>;
  created_at: string;
  reversed_at?: string | null;
  reversal_reason?: string | null;
}

export interface KotInventorySummary {
  restaurant_id: string;
  config: KotInventoryConfig;
  active_kot_count: number;
  active_kot_cogs_paise: number;
  shortage_count: number;
  active_kot_requirements: KotIngredientRequirement[];
  recipe_analytics: DishRecipeRecord[];
  kot_ledger: KotLedgerEntry[];
  consumed_order_ids: string[];
  total_kot_cogs_paise: number;
}

export async function fetchInventoryCategoriesBackend(
  restaurantId: string
): Promise<InventoryCategoryRecord[]> {
  return apiRequest<InventoryCategoryRecord[]>(
    `/api/v1/inventory/categories?restaurant_id=${encodeURIComponent(restaurantId)}`,
    { method: 'GET' }
  );
}

export async function createInventoryCategoryBackend(payload: {
  restaurant_id: string;
  name: string;
  description?: string;
}): Promise<InventoryCategoryRecord> {
  return apiRequest<InventoryCategoryRecord>('/api/v1/inventory/categories', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchInventoryItemsBackend(
  restaurantId: string,
  lowStockOnly = false
): Promise<InventoryMaterialRecord[]> {
  const params = new URLSearchParams({ restaurant_id: restaurantId });
  if (lowStockOnly) params.set('low_stock_only', 'true');
  return apiRequest<InventoryMaterialRecord[]>(`/api/v1/inventory/items?${params.toString()}`, {
    method: 'GET',
  });
}

export async function createInventoryItemBackend(payload: {
  restaurant_id: string;
  name: string;
  sku: string;
  category_id: string;
  base_unit: string;
  purchase_unit?: string;
  consumption_unit?: string;
  opening_stock?: number;
  current_stock?: number;
  min_stock_level?: number;
  reorder_level?: number;
  avg_purchase_cost_paise?: number;
}): Promise<InventoryMaterialRecord> {
  return apiRequest<InventoryMaterialRecord>('/api/v1/inventory/items', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adjustInventoryStockBackend(payload: {
  item_id: string;
  adjustment_type: 'STOCK_IN' | 'STOCK_OUT' | 'WASTAGE' | 'AUDIT';
  quantity: number;
  reason?: string;
}): Promise<InventoryMaterialRecord> {
  return apiRequest<InventoryMaterialRecord>('/api/v1/inventory/adjust', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchRecipesBackend(restaurantId: string): Promise<DishRecipeRecord[]> {
  return apiRequest<DishRecipeRecord[]>(
    `/api/v1/inventory/recipes?restaurant_id=${encodeURIComponent(restaurantId)}`,
    { method: 'GET' }
  );
}

export async function saveRecipeBackend(
  menuItemId: string,
  payload: {
    restaurant_id: string;
    name: string;
    yield_portions: number;
    prep_loss_percent: number;
    is_active?: boolean;
    ingredients: Array<{
      material_id: string;
      quantity: number;
      unit: string;
    }>;
  }
): Promise<DishRecipeRecord> {
  return apiRequest<DishRecipeRecord>(
    `/api/v1/inventory/recipes/${encodeURIComponent(menuItemId)}`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteRecipeBackend(
  menuItemId: string,
  restaurantId: string
): Promise<{ success: boolean; menu_item_id: string }> {
  return apiRequest<{ success: boolean; menu_item_id: string }>(
    `/api/v1/inventory/recipes/${encodeURIComponent(menuItemId)}?restaurant_id=${encodeURIComponent(
      restaurantId
    )}`,
    { method: 'DELETE' }
  );
}

export async function fetchKotInventorySummaryBackend(
  restaurantId: string
): Promise<KotInventorySummary> {
  return apiRequest<KotInventorySummary>(
    `/api/v1/inventory/kot-summary?restaurant_id=${encodeURIComponent(restaurantId)}`,
    { method: 'GET' }
  );
}

export async function updateKotInventoryConfigBackend(payload: {
  restaurant_id: string;
  kot_auto_deduct_inventory?: boolean;
  kot_deduction_stage?: 'on_accept' | 'on_create';
  auto_86_on_stockout?: boolean;
}): Promise<KotInventoryConfig> {
  return apiRequest<KotInventoryConfig>('/api/v1/inventory/kot-config', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function consumeOrderInventoryBackend(payload: {
  restaurant_id: string;
  order_id: string;
  order_number?: string;
  table_number?: string;
  order_items: Array<{ menu_item_id: string; name?: string; quantity: number }>;
}): Promise<any> {
  return apiRequest<any>('/api/v1/inventory/consumption/consume-order', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function reverseOrderInventoryBackend(payload: {
  restaurant_id: string;
  order_id: string;
  reason?: string;
}): Promise<any> {
  return apiRequest<any>('/api/v1/inventory/consumption/reverse-order', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}



