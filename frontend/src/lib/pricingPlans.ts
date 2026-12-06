import { PricingPlan } from '../types';

export const PROPOSED_PRICING_PLANS: PricingPlan[] = [
  {
    id: 'starter',
    name: 'STARTER',
    monthlyPricePaise: 99900, // ₹999.00
    displayPrice: '₹999',
    description: 'Designed for single-outlet cafés and small independent eateries starting with QR ordering.',
    badge: 'Single Outlet',
    planLevel: 1,
    features: [
      '1 Restaurant Outlet',
      'Digital dynamic QR menu',
      'Table-linked QR codes with unique tokens',
      'Customer cart & order submission',
      'Live Order Dashboard & Counter settlement',
      'PhonePe UPI QR payment collection',
      'Menu & category manager',
      'Standard email & portal support',
    ],
    limitations: [
      'Excludes Kitchen Display System (KDS)',
      'Excludes Waiters & Floor Delivery tracking',
      'Excludes Inventory 360 & Recipe BOM',
      'Excludes Rewards Coin Loyalty engine',
    ],
  },
  {
    id: 'growth',
    name: 'GROWTH',
    monthlyPricePaise: 199900, // ₹1,999.00
    displayPrice: '₹1,999',
    isPopular: true,
    badge: 'Most Popular for Dine-in',
    planLevel: 2,
    description: 'Complete front-of-house to kitchen workflow for busy family restaurants, bistros, and QSRs.',
    features: [
      'Everything in Starter plan',
      'Kitchen Display System (KDS) for chefs',
      'Full kitchen order workflow (Prep -> Ready -> Serve)',
      'Waiters & Floor Service management',
      'Order History & Audits (filter by date & payment)',
      'End-of-day sales reports (Asia/Kolkata)',
      'Multi-device staff and kitchen access',
      'Printable branded table QR standees',
    ],
    limitations: [
      'Excludes Inventory 360 & Recipe BOM',
      'Excludes Rewards Coin Loyalty engine',
    ],
  },
  {
    id: 'pro',
    name: 'PRO & INVENTORY 360',
    monthlyPricePaise: 299900, // ₹2,999.00
    displayPrice: '₹2,999',
    badge: 'Full Suite • All Features Unlocked',
    planLevel: 3,
    description: 'For high-volume multi-station restaurants needing complete inventory control, food costing, and customer loyalty.',
    features: [
      'Everything in Growth plan',
      'VSW Inventory 360 Full Suite (All 13 Modules)',
      'Raw material recipe BOM & automated consumption',
      'Purchase Orders & Goods Receipts (GRN 3-Way Match)',
      'Wastage vouchers & physical stock counting audits',
      'Rewards & Coin Loyalty program (auditable ledger)',
      'Multi-station KDS routing (Food / Beverage)',
      'Advanced operational metrics & item velocity reports',
      'Direct account manager contact & Priority SLA',
    ],
  },
];

export const PRICING_DISCLAIMER =
  'Note: Listed rates are proposed introductory monthly SaaS subscription prices subject to formal agreement. Applicable GST (18% on IT services in India), optional hardware standee printing, and custom onboarding terms will be confirmed in your written quotation before activation.';
