export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'rejected'
  | 'cancelled';

export type PaymentStatus = 'counter_unpaid' | 'counter_collected' | 'phonepe_upi_paid';
export type PaymentMethod = 'phonepe_upi' | 'counter_cash' | 'counter_card' | 'counter_upi';

export interface OrderItem {
  menuItemId: string;
  name: string;
  pricePaise: number;
  quantity: number;
  isVeg: boolean;
  notes?: string;
  subtotalPaise: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  restaurantId: string;
  tableId: string;
  tableNumber: string;
  qrToken: string;
  customerSessionToken: string;
  customerName?: string;
  customerPhone?: string;
  items: OrderItem[];
  itemCount: number;
  subtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
  currency: 'INR';
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod?: PaymentMethod;
  upiTransactionId?: string;
  customerNotes?: string;
  cancellationReason?: string;
  // Rewards & Coins Module Extensions
  coinsRedeemed?: number;
  coinDiscountPaise?: number;
  coinsEarned?: number;
  coinsCredited?: boolean;
  // Waiter & Service Staff Tracking
  assignedWaiterId?: string;
  assignedWaiterName?: string;
  servedAt?: string;
  pickedUpByWaiterAt?: string;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
}

export type RoleType = 'super_admin' | 'owner' | 'manager' | 'kitchen' | 'waiter' | 'cashier';

export interface RestaurantMember {
  id: string;
  restaurantId: string;
  userId: string;
  userEmail: string;
  displayName?: string;
  role: RoleType;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface Waiter {
  id: string;
  restaurantId: string;
  name: string;
  phone: string;
  employeeCode: string;
  pinCode?: string;
  assignedSections?: string[];
  isActive: boolean;
  totalOrdersServed: number;
  createdAt: string;
}

export interface RewardConfig {
  restaurantId: string;
  isEnabled: boolean;
  rewardRatePercent: number; // e.g. 5 = 5% of eligible bill back in coins
  coinValuePaise: number; // e.g. 100 paise (₹1.00) per 1 coin
  minBillAmountPaise: number; // Minimum order subtotal required to earn coins (e.g. 15000 = ₹150)
  maxCoinsPerOrder: number; // Cap on coins earnable per single order
  maxRedeemPercent: number; // Max percentage of order total payable with coins (e.g. 30%)
  minCoinsToRedeem: number; // Minimum balance required to unlock redemption (e.g. 10 coins)
  coinExpiryDays: number; // Days until coins expire (0 = never expire)
  updatedAt: string;
}

export type RewardTransactionType = 'EARN' | 'REDEEM' | 'REFUND_REVERSAL' | 'EXPIRY_ADJUSTMENT';

export interface RewardTransaction {
  id: string;
  restaurantId: string;
  customerPhone: string;
  orderId?: string;
  type: RewardTransactionType;
  coins: number; // Positive for earn/refund, negative for redeem
  coinValuePaise: number; // Snapshot of coin value in paise
  equivalentPaise: number; // Absolute value in paise
  balanceBefore: number;
  balanceAfter: number;
  note: string;
  verifiedBy?: string; // 'system' | 'counter_staff' | 'phonepe'
  createdAt: string;
}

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

export interface Restaurant {
  id: string;
  name: string;
  tagline?: string;
  ownerId: string;
  ownerEmail: string;
  ownerName?: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pinCode: string;
  currency: 'INR';
  gstPercentage: number;
  gstin?: string;
  fssaiLicense?: string;
  cuisineType?: string;
  outletType?: string;
  phonePeUpiVpa?: string;
  phonePeMerchantId?: string;
  paymentPolicy?: 'prepaid' | 'postpaid' | 'hybrid'; // 'prepaid' = QSR/Cafe pay upfront via PhonePe/Counter before cooking; 'postpaid' = Dine-in pay after meal; 'hybrid' = Customer choice
  enableWaiterCalling?: boolean;
  isActive: boolean;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  restaurantId: string;
  name: string;
  description?: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  description: string;
  pricePaise: number; // Stored strictly as integer paise (e.g. 15000 = ₹150)
  isVeg: boolean;
  isSpicy?: boolean;
  isAvailable: boolean; // false = Out of Stock (86)
  isLowStock?: boolean; // true = Low Stock indicator
  stockCount?: number;  // optional estimated remaining portions
  imageUrl?: string;
  categoryName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Table {
  id: string;
  restaurantId: string;
  branchId?: string | null;
  tableNumber: string;
  capacity: number;
  qrToken: string; // Unguessable token (e.g. 16-32 char secure token)
  section: string;
  isActive: boolean;
  createdAt: string;
}

export interface DemoEnquiry {
  id?: string;
  restaurantName: string;
  contactName: string;
  phone: string;
  city: string;
  outletsCount: string;
  currentMethod: string;
  operationalProblem: string;
  preferredDemoTime: string;
  consentGiven: boolean;
  status: 'new' | 'contacted' | 'scheduled' | 'closed';
  createdAt: string;
  planInterest?: string;
}

export interface PricingPlan {
  id: string;
  name: string;
  monthlyPricePaise: number;
  displayPrice: string;
  description: string;
  isPopular?: boolean;
  features: string[];
  limitations?: string[];
  badge?: string;
  planLevel?: number; // 1 = Starter, 2 = Growth, 3 = Pro
}

export interface SubscriptionInfo {
  restaurantId: string;
  planId: 'starter' | 'growth' | 'pro' | string;
  planName: string;
  status: 'ACTIVE' | 'EXPIRED' | 'TRIAL';
  pricePaise: number;
  billingCycle: 'monthly' | 'yearly';
  expiresAt: string;
  enrolledAt: string;
  paymentMethod: 'phonepe_upi' | 'credit_card' | 'counter';
  upiTransactionId?: string;
  features: string[];
}
