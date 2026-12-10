import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Building2,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  Pencil,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../../firebase';
import { SUPER_ADMIN_EMAIL, useAuth } from '../../context/AuthContext';
import { useRouter } from '../../lib/router';
import { DEMO_RESTAURANT_ID } from '../../lib/demoData';
import { PROPOSED_PRICING_PLANS } from '../../lib/pricingPlans';
import { formatISTDateTime, formatPaise } from '../../lib/currency';
import {
  deleteRestaurantTenant,
  getDeletedRestaurantIds,
  KNOWN_DUMMY_IDS,
  saveEnterpriseBusiness,
} from '../../lib/tenantManager';
import {
  DemoEnquiry,
  Order,
  Restaurant,
  RestaurantMember,
  RoleType,
  SubscriptionInfo,
  Waiter,
} from '../../types';

type SuperTab = 'links' | 'restaurants' | 'rbac' | 'enquiries';

export const SuperAdminPage: React.FC = () => {
  const { navigate } = useRouter();
  const {
    user,
    userRole,
    isSuperAdmin,
    setActiveRestaurantId,
    registerTenantMembership,
    unregisterTenantMembership,
    signInWithGoogle,
    signOut,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<SuperTab>('links');
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [subscriptions, setSubscriptions] = useState<Record<string, SubscriptionInfo>>({});
  const [members, setMembers] = useState<RestaurantMember[]>([]);
  const [waiters, setWaiters] = useState<Waiter[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [enquiries, setEnquiries] = useState<DemoEnquiry[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [loading, setLoading] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Add / Update Enterprise Local Business Modal State
  const [isBusinessModalOpen, setIsBusinessModalOpen] = useState(false);
  const [editingRestId, setEditingRestId] = useState<string | null>(null);
  const [bizName, setBizName] = useState('');
  const [bizTagline, setBizTagline] = useState('');
  const [bizOutletType, setBizOutletType] = useState('local_enterprise');
  const [bizCuisine, setBizCuisine] = useState('Local Business / Multi-Cuisine');
  const [bizOwnerName, setBizOwnerName] = useState('');
  const [bizOwnerEmail, setBizOwnerEmail] = useState('');
  const [bizPhone, setBizPhone] = useState('');
  const [bizAddress, setBizAddress] = useState('');
  const [bizCity, setBizCity] = useState('');
  const [bizState, setBizState] = useState('Karnataka');
  const [bizPinCode, setBizPinCode] = useState('');
  const [bizGstPercent, setBizGstPercent] = useState('5');
  const [bizGstin, setBizGstin] = useState('');
  const [bizFssai, setBizFssai] = useState('');
  const [bizUpiVpa, setBizUpiVpa] = useState('');
  const [bizMid, setBizMid] = useState('');
  const [bizPolicy, setBizPolicy] = useState<'hybrid' | 'prepaid' | 'postpaid'>('hybrid');
  const [bizPlanId, setBizPlanId] = useState<'starter' | 'growth' | 'pro'>('pro');
  const [bizTableCount, setBizTableCount] = useState('6');
  const [savingBusiness, setSavingBusiness] = useState(false);
  const [bizError, setBizError] = useState('');

  // Delete confirmation modal state
  const [deletingRest, setDeletingRest] = useState<Restaurant | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // RBAC Assignment Form
  const [rbacRestId, setRbacRestId] = useState('');
  const [rbacEmail, setRbacEmail] = useState('');
  const [rbacName, setRbacName] = useState('');
  const [rbacRole, setRbacRole] = useState<RoleType>('manager');

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const buildPortalUrl = (route: string) => {
    if (typeof window === 'undefined') return route;
    const clean = route.startsWith('/') ? route : `/${route}`;
    return `${window.location.origin}/#${clean}`;
  };

  const handleCopy = (id: string, text: string, label: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    showToast(`Copied ${label} link`);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Load cross-platform data when Super Admin access is active (excluding deleted/dummy entries unless still stored in cloud)
  const loadPlatformData = async () => {
    if (!isSuperAdmin) return;
    setLoading(true);

    const deletedSet = new Set(getDeletedRestaurantIds());
    const localRests: Restaurant[] = [];
    const localSubs: Record<string, SubscriptionInfo> = {};
    const localWaiters: Waiter[] = [];

    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (key.startsWith('vsw_restaurant_')) {
          const parsed = JSON.parse(localStorage.getItem(key) || '{}') as Restaurant;
          if (
            parsed?.id &&
            !deletedSet.has(parsed.id) &&
            !parsed.isDemo &&
            !KNOWN_DUMMY_IDS.has(parsed.id) &&
            !localRests.some((r) => r.id === parsed.id)
          ) {
            localRests.push(parsed);
          }
        } else if (key.startsWith('vsw_subscription_')) {
          const restId = key.replace('vsw_subscription_', '');
          if (deletedSet.has(restId)) continue;
          const parsed = JSON.parse(localStorage.getItem(key) || '{}') as SubscriptionInfo;
          if (parsed?.planId) localSubs[restId] = parsed;
        } else if (key.startsWith('vsw_waiters_')) {
          const restId = key.replace('vsw_waiters_', '');
          if (deletedSet.has(restId) || KNOWN_DUMMY_IDS.has(restId)) continue;
          const parsed = JSON.parse(localStorage.getItem(key) || '[]') as Waiter[];
          if (Array.isArray(parsed)) {
            parsed.forEach((w) => {
              if (w?.id && !localWaiters.some((lw) => lw.id === w.id)) {
                localWaiters.push(w);
              }
            });
          }
        }
      }
    } catch {}

    setRestaurants(localRests);
    setSubscriptions(localSubs);
    setWaiters(localWaiters);
    if (!rbacRestId && localRests[0]?.id) {
      setRbacRestId(localRests[0].id);
    }

    // 2. Fetch live Firestore collections (requires verified Super Admin auth for broad reads)
    try {
      const restSnap = await getDocs(collection(db, 'restaurants'));
      if (!restSnap.empty) {
        const fbRests = restSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Restaurant))
          .filter((r) => !deletedSet.has(r.id));
        const merged = [...fbRests];
        localRests.forEach((lr) => {
          if (!merged.some((r) => r.id === lr.id)) merged.push(lr);
        });
        setRestaurants(merged);
        if (merged[0]?.id) {
          setRbacRestId((prev) => prev || merged[0].id);
        }
      }

      const subSnap = await getDocs(collection(db, 'subscriptions'));
      if (!subSnap.empty) {
        const nextSubs = { ...localSubs };
        subSnap.docs.forEach((d) => {
          if (!deletedSet.has(d.id)) {
            nextSubs[d.id] = { restaurantId: d.id, ...(d.data() as Omit<SubscriptionInfo, 'restaurantId'>) };
          }
        });
        setSubscriptions(nextSubs);
      }

      const memSnap = await getDocs(collection(db, 'restaurantMembers'));
      if (!memSnap.empty) {
        setMembers(
          memSnap.docs
            .map((d) => ({ id: d.id, ...d.data() } as RestaurantMember))
            .filter((m) => !deletedSet.has(m.restaurantId))
        );
      }

      const wtrSnap = await getDocs(collection(db, 'waiters'));
      if (!wtrSnap.empty) {
        const fbWaiters = wtrSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Waiter))
          .filter((w) => !deletedSet.has(w.restaurantId));
        const mergedW = [...fbWaiters];
        localWaiters.forEach((lw) => {
          if (!mergedW.some((w) => w.id === lw.id)) mergedW.push(lw);
        });
        setWaiters(mergedW);
      }

      const ordSnap = await getDocs(collection(db, 'orders'));
      if (!ordSnap.empty) {
        const fbOrders = ordSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Order))
          .filter((o) => !deletedSet.has(o.restaurantId));
        fbOrders.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setOrders(fbOrders);
      }

      const enqSnap = await getDocs(collection(db, 'demoEnquiries'));
      if (!enqSnap.empty) {
        const fbEnq = enqSnap.docs.map((d) => ({ id: d.id, ...d.data() } as DemoEnquiry));
        fbEnq.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setEnquiries(fbEnq);
      }
    } catch {
      // Fallback to localStorage data cleanly if running in offline/preview Super Admin mode
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isSuperAdmin) return;
    loadPlatformData();

    // Also keep demoEnquiries live if Firebase super-admin session is active
    const unsub = onSnapshot(
      collection(db, 'demoEnquiries'),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as DemoEnquiry));
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setEnquiries(list);
      },
      () => {}
    );
    return () => unsub();
  }, [isSuperAdmin]);

  // Platform Metrics
  const settledGmvPaise = useMemo(
    () =>
      orders
        .filter((o) => o.paymentStatus === 'phonepe_upi_paid' || o.paymentStatus === 'counter_collected')
        .reduce((acc, o) => acc + (o.totalPaise || 0), 0),
    [orders]
  );

  const filteredRestaurants = useMemo(() => {
    return restaurants.filter((r) => {
      const q = searchQuery.trim().toLowerCase();
      const matchesQ =
        !q ||
        r.name.toLowerCase().includes(q) ||
        (r.city || '').toLowerCase().includes(q) ||
        (r.ownerEmail || '').toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q);
      const isActive = r.isActive !== false;
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && isActive) ||
        (statusFilter === 'suspended' && !isActive);
      return matchesQ && matchesStatus;
    });
  }, [restaurants, searchQuery, statusFilter]);

  // Actions
  const handleToggleRestaurantStatus = async (rest: Restaurant) => {
    const nextActive = rest.isActive === false;
    const updated = { ...rest, isActive: nextActive, updatedAt: new Date().toISOString() };
    setRestaurants((prev) => prev.map((r) => (r.id === rest.id ? updated : r)));
    localStorage.setItem(`vsw_restaurant_${rest.id}`, JSON.stringify(updated));

    try {
      await updateDoc(doc(db, 'restaurants', rest.id), {
        isActive: nextActive,
        updatedAt: updated.updatedAt,
      });
    } catch {}

    showToast(`${rest.name} marked ${nextActive ? 'Active' : 'Suspended'}`);
  };

  const handleOverridePlan = async (restaurantId: string, planId: 'starter' | 'growth' | 'pro') => {
    const plan = PROPOSED_PRICING_PLANS.find((p) => p.id === planId) || PROPOSED_PRICING_PLANS[2];
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    const nextSub: SubscriptionInfo = {
      restaurantId,
      planId,
      planName: plan.name,
      status: 'ACTIVE',
      pricePaise: plan.monthlyPricePaise,
      billingCycle: 'monthly',
      expiresAt,
      enrolledAt: nowIso,
      paymentMethod: 'phonepe_upi',
      upiTransactionId: `SUPER360_${Date.now()}`,
      features: plan.features,
    };

    setSubscriptions((prev) => ({ ...prev, [restaurantId]: nextSub }));
    localStorage.setItem(`vsw_subscription_${restaurantId}`, JSON.stringify(nextSub));

    try {
      await setDoc(doc(db, 'subscriptions', restaurantId), nextSub);
    } catch {}

    showToast(`Plan updated to ${plan.name} for ${restaurantId}`);
  };

  const handleEnterRestaurantDashboard = (restId: string) => {
    setActiveRestaurantId(restId);
    navigate(`/app?restaurantId=${encodeURIComponent(restId)}`);
  };

  const openCreateBusinessModal = () => {
    setEditingRestId(null);
    setBizName('');
    setBizTagline('');
    setBizOutletType('local_enterprise');
    setBizCuisine('Local Business / Multi-Cuisine');
    setBizOwnerName(user?.displayName || '');
    setBizOwnerEmail(user?.email || '');
    setBizPhone('');
    setBizAddress('');
    setBizCity('');
    setBizState('Karnataka');
    setBizPinCode('');
    setBizGstPercent('5');
    setBizGstin('');
    setBizFssai('');
    setBizUpiVpa('');
    setBizMid('');
    setBizPolicy('hybrid');
    setBizPlanId('pro');
    setBizTableCount('6');
    setBizError('');
    setIsBusinessModalOpen(true);
  };

  const openEditBusinessModal = (rest: Restaurant) => {
    const existingSub = subscriptions[rest.id];
    setEditingRestId(rest.id);
    setBizName(rest.name || '');
    setBizTagline(rest.tagline || '');
    setBizOutletType(rest.outletType || 'local_enterprise');
    setBizCuisine(rest.cuisineType || 'Local Business / Multi-Cuisine');
    setBizOwnerName(rest.ownerName || '');
    setBizOwnerEmail(rest.ownerEmail || '');
    setBizPhone(rest.phone || '');
    setBizAddress(rest.address || '');
    setBizCity(rest.city || '');
    setBizState(rest.state || 'Karnataka');
    setBizPinCode(rest.pinCode || '');
    setBizGstPercent(String(rest.gstPercentage ?? 5));
    setBizGstin(rest.gstin || '');
    setBizFssai(rest.fssaiLicense || '');
    setBizUpiVpa(rest.phonePeUpiVpa || '');
    setBizMid(rest.phonePeMerchantId || '');
    setBizPolicy(rest.paymentPolicy || 'hybrid');
    setBizPlanId((existingSub?.planId as 'starter' | 'growth' | 'pro') || 'pro');
    setBizTableCount('6');
    setBizError('');
    setIsBusinessModalOpen(true);
  };

  const handleSaveEnterpriseBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setBizError('');
    if (!bizName.trim()) {
      setBizError('Business / Enterprise name is required.');
      return;
    }
    if (!bizPhone.trim() || !bizAddress.trim() || !bizCity.trim()) {
      setBizError('Phone number, street address, and city are required.');
      return;
    }

    setSavingBusiness(true);
    try {
      const { restaurant: savedRest, subscription: savedSub } = await saveEnterpriseBusiness(user, {
        id: editingRestId || undefined,
        name: bizName,
        tagline: bizTagline,
        outletType: bizOutletType,
        cuisineType: bizCuisine,
        ownerName: bizOwnerName,
        ownerEmail: bizOwnerEmail,
        phone: bizPhone,
        address: bizAddress,
        city: bizCity,
        state: bizState,
        pinCode: bizPinCode || '560001',
        gstPercentage: parseFloat(bizGstPercent) || 5,
        gstin: bizGstin,
        fssaiLicense: bizFssai,
        phonePeUpiVpa: bizUpiVpa,
        phonePeMerchantId: bizMid,
        paymentPolicy: bizPolicy,
        planId: bizPlanId,
        tableCount: parseInt(bizTableCount, 10) || 6,
      });

      setRestaurants((prev) => {
        const exists = prev.some((r) => r.id === savedRest.id);
        return exists
          ? prev.map((r) => (r.id === savedRest.id ? savedRest : r))
          : [savedRest, ...prev];
      });
      setSubscriptions((prev) => ({ ...prev, [savedRest.id]: savedSub }));
      registerTenantMembership(savedRest.id, savedRest.name);
      setRbacRestId((prev) => prev || savedRest.id);
      setIsBusinessModalOpen(false);
      showToast(
        editingRestId
          ? `Updated local business: ${savedRest.name}`
          : `Hired local enterprise added: ${savedRest.name}`
      );
    } catch (err: any) {
      setBizError(err?.message || 'Could not save enterprise details.');
    } finally {
      setSavingBusiness(false);
    }
  };

  const handleConfirmDeleteRestaurant = async () => {
    if (!deletingRest) return;
    setIsDeleting(true);
    try {
      await deleteRestaurantTenant(deletingRest.id);
      unregisterTenantMembership(deletingRest.id);
      setRestaurants((prev) => prev.filter((r) => r.id !== deletingRest.id));
      setSubscriptions((prev) => {
        const copy = { ...prev };
        delete copy[deletingRest.id];
        return copy;
      });
      setWaiters((prev) => prev.filter((w) => w.restaurantId !== deletingRest.id));
      setMembers((prev) => prev.filter((m) => m.restaurantId !== deletingRest.id));
      showToast(`Deleted "${deletingRest.name}" from workspace & database`);
      setDeletingRest(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleAssignRbacMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rbacEmail.trim()) return;
    const nowIso = new Date().toISOString();
    const memberId = `mem_${Date.now()}`;
    const record: RestaurantMember = {
      id: memberId,
      restaurantId: rbacRestId,
      userId: `usr_${rbacEmail.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
      userEmail: rbacEmail.trim().toLowerCase(),
      displayName: rbacName.trim() || rbacEmail.split('@')[0],
      role: rbacRole,
      isActive: true,
      createdAt: nowIso,
    };

    setMembers((prev) => [record, ...prev]);
    try {
      await setDoc(doc(db, 'restaurantMembers', memberId), record);
    } catch {}

    setRbacEmail('');
    setRbacName('');
    showToast(`Assigned ${rbacRole.toUpperCase()} role to ${record.userEmail}`);
  };

  const handleRevokeMember = async (memberId: string) => {
    setMembers((prev) => prev.filter((m) => m.id !== memberId));
    try {
      await deleteDoc(doc(db, 'restaurantMembers', memberId));
    } catch {}
    showToast('RBAC membership revoked');
  };

  const handleUpdateEnquiryStatus = async (enquiryId: string | undefined, status: DemoEnquiry['status']) => {
    if (!enquiryId) return;
    setEnquiries((prev) => prev.map((e) => (e.id === enquiryId ? { ...e, status } : e)));
    try {
      await updateDoc(doc(db, 'demoEnquiries', enquiryId), { status });
    } catch {}
    showToast(`Enquiry marked ${status}`);
  };

  // RBAC GUARD: Block waiters, kitchen staff, or non-super-admin authenticated users
  if (userRole === 'waiter' || userRole === 'kitchen') {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-stone-200 p-8 text-center space-y-4">
          <ShieldAlert className="w-11 h-11 text-red-600 mx-auto" />
          <h1 className="text-xl font-bold text-stone-900">Super 360 Access Denied</h1>
          <p className="text-xs text-stone-600 leading-relaxed">
            Your active session is scoped to the <strong>{userRole}</strong> role. VSW Super 360 platform administration requires verified Super Admin privileges.
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate(userRole === 'waiter' ? '/waiter' : '/kitchen')}
              className="w-full min-h-[44px] rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition"
            >
              Return to {userRole === 'waiter' ? 'Waiter App' : 'Kitchen KDS'}
            </button>
            <button
              type="button"
              onClick={signOut}
              className="w-full min-h-[40px] rounded-xl border border-stone-200 text-stone-600 text-xs font-medium hover:bg-stone-50 transition"
            >
              Sign Out Current Role
            </button>
          </div>
        </div>
      </div>
    );
  }

  // SUPER ADMIN SIGN-IN SCREEN
  if (!isSuperAdmin) {
    return (
      <div className="min-h-screen bg-stone-950 text-stone-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-stone-900 rounded-3xl border border-stone-800 p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-orange-600 text-white flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">
              VSW Super 360 Console
            </h1>
            <p className="text-xs text-stone-400">
              Dedicated root-level control center for all restaurants, subscriptions, RBAC roles, and separate portal links.
            </p>
          </div>

          {user && user.email !== SUPER_ADMIN_EMAIL && (
            <div className="p-3.5 rounded-xl bg-amber-950/60 border border-amber-800 text-xs text-amber-200">
              Signed in as <strong>{user.email}</strong>. Super 360 requires root admin account (
              <span className="font-mono">{SUPER_ADMIN_EMAIL}</span>).
            </div>
          )}

          {authError && (
            <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-800/80 text-xs text-red-200">
              {authError}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={authLoading}
              onClick={async () => {
                setAuthError('');
                setAuthLoading(true);
                try {
                  await signInWithGoogle();
                } catch (err: any) {
                  setAuthError(
                    err?.message || 'Google sign-in was cancelled or could not be completed.'
                  );
                } finally {
                  setAuthLoading(false);
                }
              }}
              className="w-full min-h-[46px] bg-white hover:bg-stone-100 disabled:opacity-60 text-stone-900 font-semibold text-xs rounded-xl transition flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4 text-orange-600" />
              <span>
                {authLoading ? 'Completing Google Sign-In...' : `Sign In with Google (${SUPER_ADMIN_EMAIL})`}
              </span>
            </button>
          </div>

          <div className="pt-4 border-t border-stone-800 flex items-center justify-between text-xs text-stone-400">
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="hover:text-white transition"
            >
              Owner Login Portal
            </button>
            <button
              type="button"
              onClick={() => navigate('/waiter-login')}
              className="hover:text-white transition"
            >
              Separate Waiter Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Separate Role Portal Directory
  const separatePortalLinks = [
    {
      id: 'super_admin',
      title: 'VSW Super 360 Console',
      role: 'Super Admin',
      route: '/super-admin',
      description: 'Full cross-tenant control, plan overrides, RBAC role matrix, and enquiries.',
    },
    {
      id: 'owner_panel',
      title: 'Restaurant Owner Dashboard',
      role: 'Owner / Manager',
      route: '/app',
      description: 'Outlet billing, menu builder, QR tables, Inventory 360, rewards, and reports.',
    },
    {
      id: 'owner_login',
      title: 'Owner & Manager Login',
      role: 'Owner / Manager',
      route: '/login',
      description: 'Dedicated authentication portal for restaurant owners and managers.',
    },
    {
      id: 'signup',
      title: 'New Restaurant Registration',
      role: 'Onboarding',
      route: '/signup',
      description: 'Full-stack restaurant onboarding creating outlet, tables, and trial plan.',
    },
    {
      id: 'waiter_login',
      title: 'Waiter Login Portal (Separate)',
      role: 'Waiter RBAC',
      route: '/waiter-login',
      description: 'Isolated Employee Code + PIN sign-in strictly for floor service staff.',
    },
    {
      id: 'waiter_app',
      title: 'Waiter Order-Ready App',
      role: 'Waiter RBAC',
      route: '/waiter',
      description: 'Live order-ready chime notifications, table pickup queue, and settlement.',
    },
    {
      id: 'kitchen_kds',
      title: 'Kitchen KDS Terminal',
      role: 'Kitchen RBAC',
      route: '/kitchen',
      description: 'Dedicated prep screen for chefs to accept tickets and mark dishes ready.',
    },
    {
      id: 'customer_qr',
      title: 'Customer Table QR Menu',
      role: 'Public Guest',
      route: `/menu/${restaurants[0]?.id || DEMO_RESTAURANT_ID}/Table%201`,
      description: 'Guest mobile QR ordering, PhonePe checkout, and loyalty coin wallet.',
    },
  ];

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      {notice && (
        <div className="fixed top-4 right-4 z-50 bg-stone-900 text-white px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-stone-950 text-white border-b border-stone-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base tracking-tight truncate">
                VSW Super 360
              </div>
              <div className="text-[11px] text-stone-400 truncate">
                Full Platform Control · {user?.email || SUPER_ADMIN_EMAIL}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadPlatformData}
              disabled={loading}
              className="min-h-[38px] px-3 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-200 transition flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/app')}
              className="min-h-[38px] px-3 rounded-lg bg-orange-600 hover:bg-orange-700 text-xs font-semibold text-white transition flex items-center gap-1.5"
            >
              <span>Owner Panel</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={async () => {
                await signOut();
                navigate('/');
              }}
              className="min-h-[38px] px-3 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-300 transition flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Global KPIs */}
        <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-stone-200 p-4">
            <div className="text-xs font-medium text-stone-500">Registered Restaurants</div>
            <div className="text-2xl font-bold text-stone-900 tabular-nums mt-1">
              {restaurants.length}
            </div>
            <div className="text-[11px] text-emerald-700 mt-1 tabular-nums">
              {restaurants.filter((r) => r.isActive !== false).length} active outlets
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-stone-200 p-4">
            <div className="text-xs font-medium text-stone-500">Tracked Orders</div>
            <div className="text-2xl font-bold text-stone-900 tabular-nums mt-1">
              {orders.length}
            </div>
            <div className="text-[11px] text-stone-500 mt-1 tabular-nums">
              Settled GMV: {formatPaise(settledGmvPaise)}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-stone-200 p-4">
            <div className="text-xs font-medium text-stone-500">RBAC Members &amp; Waiters</div>
            <div className="text-2xl font-bold text-stone-900 tabular-nums mt-1">
              {members.length + waiters.length}
            </div>
            <div className="text-[11px] text-stone-500 mt-1 tabular-nums">
              {waiters.length} floor waiters · {members.length} RBAC accounts
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-stone-200 p-4">
            <div className="text-xs font-medium text-stone-500">Demo Enquiries</div>
            <div className="text-2xl font-bold text-stone-900 tabular-nums mt-1">
              {enquiries.length}
            </div>
            <div className="text-[11px] text-amber-700 mt-1 tabular-nums">
              {enquiries.filter((e) => e.status === 'new').length} awaiting contact
            </div>
          </div>
        </section>

        {/* Segmented Navigation Bar */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-stone-200/70 rounded-xl w-fit">
          {[
            { id: 'links', label: 'All Separate Portal Links' },
            { id: 'restaurants', label: `All Restaurants (${restaurants.length})` },
            { id: 'rbac', label: 'RBAC Roles & Waiters' },
            { id: 'enquiries', label: `Enquiries & Orders (${enquiries.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as SuperTab)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: ALL SEPARATE PORTAL LINKS */}
        {activeTab === 'links' && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-stone-900">
                  Role-Separated Admin &amp; Staff Portal Links
                </h2>
                <p className="text-xs text-stone-500">
                  Every role has its own dedicated entry link and RBAC boundary. Copy or launch any portal below.
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateBusinessModal}
                className="min-h-[40px] px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition flex items-center gap-1.5 self-start sm:self-auto"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Local Business / Enterprise</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {separatePortalLinks.map((item) => {
                const fullUrl = buildPortalUrl(item.route);
                const isCopied = copiedId === item.id;
                return (
                  <article
                    key={item.id}
                    className="bg-white rounded-2xl border border-stone-200 p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-orange-600">{item.role}</span>
                        <span className="font-mono text-[11px] text-stone-400 truncate max-w-[140px]">
                          {item.route.split('?')[0]}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-stone-900">{item.title}</h3>
                      <p className="text-xs text-stone-600 leading-relaxed">{item.description}</p>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-stone-100">
                      <div className="text-[11px] font-mono text-stone-500 bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 truncate">
                        {fullUrl}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopy(item.id, fullUrl, item.title)}
                          className="flex-1 min-h-[38px] px-3 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-800 transition flex items-center justify-center gap-1.5"
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-stone-500" />
                          )}
                          <span>{isCopied ? 'Copied' : 'Copy Link'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(item.route)}
                          className="flex-1 min-h-[38px] px-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5"
                        >
                          <span>Open</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 2: ALL RESTAURANTS & FULL PLAN CONTROL */}
        {activeTab === 'restaurants' && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search local business name, city, owner email, or ID..."
                className="w-full sm:w-80 min-h-[42px] bg-white border border-stone-200 rounded-xl px-3.5 text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
              />

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 bg-white border border-stone-200 rounded-xl">
                  {(['all', 'active', 'suspended'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                        statusFilter === st
                          ? 'bg-stone-900 text-white'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={openCreateBusinessModal}
                  className="min-h-[40px] px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Local Business</span>
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 font-semibold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-3 px-4">Business / Enterprise</th>
                      <th className="py-3 px-4">Owner &amp; City</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Subscription Override</th>
                      <th className="py-3 px-4">Separate Staff Links</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredRestaurants.map((rest) => {
                      const sub = subscriptions[rest.id];
                      const currentPlanId = sub?.planId || 'pro';
                      const isActive = rest.isActive !== false;
                      const isDummyEntry = Boolean(rest.isDemo || KNOWN_DUMMY_IDS.has(rest.id));
                      return (
                        <tr key={rest.id} className="hover:bg-stone-50/70">
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-stone-900 text-sm">{rest.name}</span>
                              {isDummyEntry && (
                                <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                                  Dummy
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-stone-400">{rest.id}</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-stone-800">{rest.ownerEmail || '—'}</div>
                            <div className="text-[11px] text-stone-500">
                              {rest.city}, {rest.state}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() => handleToggleRestaurantStatus(rest)}
                              className={`text-xs font-semibold underline ${
                                isActive ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {isActive ? 'Active (Suspend)' : 'Suspended (Activate)'}
                            </button>
                          </td>
                          <td className="py-3.5 px-4">
                            <select
                              value={currentPlanId}
                              onChange={(e) =>
                                handleOverridePlan(
                                  rest.id,
                                  e.target.value as 'starter' | 'growth' | 'pro'
                                )
                              }
                              className="min-h-[36px] bg-stone-50 border border-stone-200 rounded-lg px-2.5 text-xs font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                            >
                              <option value="starter">Starter (₹999/mo)</option>
                              <option value="growth">Growth &amp; KDS (₹1,999/mo)</option>
                              <option value="pro">Pro &amp; Inventory 360 (₹2,999/mo)</option>
                            </select>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(
                                  `w_${rest.id}`,
                                  buildPortalUrl(`/waiter-login?restaurantId=${encodeURIComponent(rest.id)}`),
                                  `${rest.name} Waiter Login`
                                )
                              }
                              className="text-xs font-medium text-stone-700 hover:text-orange-600 underline"
                            >
                              Copy Waiter Link
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(
                                  `k_${rest.id}`,
                                  buildPortalUrl(`/kitchen?restaurantId=${encodeURIComponent(rest.id)}`),
                                  `${rest.name} Kitchen KDS`
                                )
                              }
                              className="text-xs font-medium text-stone-700 hover:text-orange-600 underline"
                            >
                              Copy KDS Link
                            </button>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              onClick={() => openEditBusinessModal(rest)}
                              className="min-h-[36px] px-2.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-stone-700 text-xs font-semibold transition inline-flex items-center gap-1"
                              title="Edit Local Business / Enterprise"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingRest(rest)}
                              className="min-h-[36px] px-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold transition inline-flex items-center gap-1"
                              title="Delete Restaurant"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEnterRestaurantDashboard(rest.id)}
                              className="min-h-[36px] px-3 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition inline-flex items-center gap-1.5"
                            >
                              <span>Dashboard</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredRestaurants.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-10 px-4 text-center text-stone-500">
                          <div className="space-y-3">
                            <p className="text-xs font-medium">
                              No local businesses or enterprises registered yet.
                            </p>
                            <button
                              type="button"
                              onClick={openCreateBusinessModal}
                              className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition inline-flex items-center gap-1.5"
                            >
                              <Plus className="w-4 h-4" />
                              <span>Onboard Hired Local Business</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* TAB 3: RBAC ROLES & WAITER DIRECTORY */}
        {activeTab === 'rbac' && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Assign Role Form */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200 p-5 space-y-4 h-fit">
              <div>
                <h2 className="text-base font-bold text-stone-900">
                  Assign RBAC Role Access
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Grant scoped role permissions (`owner`, `manager`, `kitchen`, `waiter`, `cashier`, or `super_admin`).
                </p>
              </div>

              <form onSubmit={handleAssignRbacMember} className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-stone-700 mb-1">
                    Restaurant Outlet
                  </label>
                  <select
                    value={rbacRestId}
                    onChange={(e) => setRbacRestId(e.target.value)}
                    className="w-full min-h-[42px] bg-stone-50 border border-stone-200 rounded-xl px-3 font-medium"
                  >
                    {restaurants.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-stone-700 mb-1">
                    Staff Google Email
                  </label>
                  <input
                    type="email"
                    required
                    value={rbacEmail}
                    onChange={(e) => setRbacEmail(e.target.value)}
                    placeholder="staff@restaurant.in"
                    className="w-full min-h-[42px] bg-white border border-stone-200 rounded-xl px-3"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-stone-700 mb-1">
                      Display Name
                    </label>
                    <input
                      type="text"
                      value={rbacName}
                      onChange={(e) => setRbacName(e.target.value)}
                      placeholder="Chef Raghu"
                      className="w-full min-h-[42px] bg-white border border-stone-200 rounded-xl px-3"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-stone-700 mb-1">
                      RBAC Role
                    </label>
                    <select
                      value={rbacRole}
                      onChange={(e) => setRbacRole(e.target.value as RoleType)}
                      className="w-full min-h-[42px] bg-stone-50 border border-stone-200 rounded-xl px-3 font-semibold"
                    >
                      <option value="owner">Owner (Full Outlet)</option>
                      <option value="manager">Manager</option>
                      <option value="kitchen">Kitchen KDS Only</option>
                      <option value="waiter">Waiter Alerts Only</option>
                      <option value="cashier">Cashier / Orders</option>
                      <option value="super_admin">Super 360 Admin</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-semibold transition"
                >
                  Save RBAC Role Assignment
                </button>
              </form>
            </div>

            {/* Existing RBAC Members + Waiters */}
            <div className="lg:col-span-7 space-y-6">
              <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
                <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                  <h3 className="text-sm font-bold text-stone-900">
                    Assigned RBAC Members ({members.length})
                  </h3>
                </div>
                {members.length > 0 ? (
                  <ul className="divide-y divide-stone-100 text-xs">
                    {members.map((m) => (
                      <li key={m.id} className="py-3 flex items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold text-stone-900">
                            {m.displayName || m.userEmail}
                          </div>
                          <div className="text-stone-500">
                            {m.userEmail} · {m.restaurantId} ·{' '}
                            <strong className="text-orange-700 uppercase">{m.role}</strong>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRevokeMember(m.id)}
                          className="p-2 text-stone-400 hover:text-red-600 transition"
                          title="Revoke RBAC role"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-stone-500 py-4 text-center">
                    No custom RBAC staff emails assigned yet. Use the form on the left to assign roles.
                  </p>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
                <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-stone-900">
                      Waiter Staff PIN Directory ({waiters.length})
                    </h3>
                    <p className="text-xs text-stone-500">
                      Waiters sign in separately at /waiter-login using Employee Code &amp; PIN.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/waiter-login')}
                    className="text-xs font-semibold text-orange-600 hover:underline whitespace-nowrap"
                  >
                    Open Waiter Login →
                  </button>
                </div>
                <ul className="divide-y divide-stone-100 text-xs">
                  {waiters.map((w) => {
                    const isWaiterActive = w.isActive !== false;
                    return (
                      <li key={w.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold text-stone-900">
                            {w.name} ({w.employeeCode})
                          </div>
                          <div className="text-stone-500">
                            {w.restaurantId} · PIN: <span className="font-semibold text-emerald-700">Hashed</span> ·{' '}
                            {(w.assignedSections || []).join(', ')}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div
                            className={`text-[11px] font-semibold ${
                              isWaiterActive ? 'text-emerald-700' : 'text-stone-400'
                            }`}
                          >
                            {isWaiterActive ? 'Active' : 'Inactive'}
                          </div>
                          <div className="text-stone-600 tabular-nums font-medium">
                            {w.totalOrdersServed || 0} served
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          </section>
        )}

        {/* TAB 4: DEMO ENQUIRIES & GLOBAL ORDERS */}
        {activeTab === 'enquiries' && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                <h2 className="text-base font-bold text-stone-900">
                  Demo &amp; Sales Enquiries ({enquiries.length})
                </h2>
              </div>
              {enquiries.length > 0 ? (
                <ul className="divide-y divide-stone-100 text-xs">
                  {enquiries.map((enq) => (
                    <li key={enq.id || enq.phone} className="py-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-stone-900 text-sm">{enq.restaurantName}</strong>
                        <select
                          value={enq.status}
                          onChange={(e) =>
                            handleUpdateEnquiryStatus(
                              enq.id,
                              e.target.value as DemoEnquiry['status']
                            )
                          }
                          className="bg-stone-50 border border-stone-200 rounded-lg px-2 py-1 text-xs font-semibold"
                        >
                          <option value="new">New</option>
                          <option value="contacted">Contacted</option>
                          <option value="scheduled">Scheduled</option>
                          <option value="closed">Closed</option>
                        </select>
                      </div>
                      <div className="text-stone-600">
                        {enq.contactName} · {enq.phone} · {enq.city}
                      </div>
                      {enq.operationalProblem && (
                        <p className="text-stone-500">{enq.operationalProblem}</p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-stone-500 py-8 text-center">
                  No demo enquiries submitted yet.
                </p>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                <h2 className="text-base font-bold text-stone-900">
                  Cross-Tenant Order Stream ({orders.length})
                </h2>
              </div>
              {orders.length > 0 ? (
                <ul className="divide-y divide-stone-100 text-xs">
                  {orders.slice(0, 15).map((ord) => (
                    <li key={ord.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold text-stone-900">
                          #{ord.orderNumber} · {ord.tableNumber}
                        </div>
                        <div className="text-stone-500">
                          {ord.restaurantId} · {ord.status} · {formatISTDateTime(ord.createdAt)}
                        </div>
                      </div>
                      <div className="text-right font-bold tabular-nums text-stone-900">
                        {formatPaise(ord.totalPaise)}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-stone-500 py-8 text-center">
                  Live Firestore orders across all registered outlets will stream here.
                </p>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Add / Edit Local Business & Enterprise Modal */}
      {isBusinessModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-stone-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-stone-100 flex items-center justify-between bg-stone-50">
              <div>
                <h3 className="text-base font-extrabold text-stone-900">
                  {editingRestId
                    ? 'Update Enterprise / Local Business'
                    : 'Onboard Hired Local Business / Enterprise'}
                </h3>
                <p className="text-[11px] text-stone-500">
                  Save directly to Cloud Firestore &amp; local workspace without dummy data.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBusinessModalOpen(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEnterpriseBusiness} className="p-6 overflow-y-auto space-y-4 text-xs">
              {bizError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700">
                  {bizError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Business / Enterprise Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={bizName}
                    onChange={(e) => setBizName(e.target.value)}
                    placeholder="e.g. Sri Krishna Tiffins & Enterprise"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Business Format</label>
                  <select
                    value={bizOutletType}
                    onChange={(e) => setBizOutletType(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-white focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  >
                    <option value="local_enterprise">Local Business / Enterprise</option>
                    <option value="dine_in">Dine-In / Family Restaurant</option>
                    <option value="qsr">QSR / Fast Casual Counter</option>
                    <option value="cafe">Café / Bistro</option>
                    <option value="bakery">Bakery &amp; Sweet Shop</option>
                    <option value="cloud_kitchen">Cloud Kitchen</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Tagline / Subtitle</label>
                  <input
                    type="text"
                    value={bizTagline}
                    onChange={(e) => setBizTagline(e.target.value)}
                    placeholder="e.g. Fresh Meals, Sweets & Local Catering"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Category / Cuisine</label>
                  <input
                    type="text"
                    value={bizCuisine}
                    onChange={(e) => setBizCuisine(e.target.value)}
                    placeholder="e.g. Local Food Enterprise, South Indian"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Owner Name</label>
                  <input
                    type="text"
                    value={bizOwnerName}
                    onChange={(e) => setBizOwnerName(e.target.value)}
                    placeholder="Owner / Manager"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Owner Email</label>
                  <input
                    type="email"
                    value={bizOwnerEmail}
                    onChange={(e) => setBizOwnerEmail(e.target.value)}
                    placeholder="owner@business.in"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Contact Phone *</label>
                  <input
                    type="tel"
                    required
                    value={bizPhone}
                    onChange={(e) => setBizPhone(e.target.value)}
                    placeholder="10-digit mobile"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">Local Street Address *</label>
                <input
                  type="text"
                  required
                  value={bizAddress}
                  onChange={(e) => setBizAddress(e.target.value)}
                  placeholder="Shop No, Main Road, Area"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">City *</label>
                  <input
                    type="text"
                    required
                    value={bizCity}
                    onChange={(e) => setBizCity(e.target.value)}
                    placeholder="e.g. Bengaluru"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">State</label>
                  <input
                    type="text"
                    value={bizState}
                    onChange={(e) => setBizState(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">PIN Code</label>
                  <input
                    type="text"
                    value={bizPinCode}
                    onChange={(e) => setBizPinCode(e.target.value)}
                    placeholder="560001"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">GST %</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="28"
                    value={bizGstPercent}
                    onChange={(e) => setBizGstPercent(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">GSTIN (Optional)</label>
                  <input
                    type="text"
                    value={bizGstin}
                    onChange={(e) => setBizGstin(e.target.value)}
                    placeholder="29ABCDE1234F1Z5"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl font-mono focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">FSSAI License</label>
                  <input
                    type="text"
                    value={bizFssai}
                    onChange={(e) => setBizFssai(e.target.value)}
                    placeholder="14-digit FSSAI"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl font-mono focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">PhonePe UPI VPA</label>
                  <input
                    type="text"
                    value={bizUpiVpa}
                    onChange={(e) => setBizUpiVpa(e.target.value)}
                    placeholder="business@ybl"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl font-mono focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Payment Policy</label>
                  <select
                    value={bizPolicy}
                    onChange={(e) => setBizPolicy(e.target.value as any)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-white focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  >
                    <option value="hybrid">Hybrid (PhonePe / Counter)</option>
                    <option value="prepaid">Prepaid (PhonePe Only)</option>
                    <option value="postpaid">Postpaid (Counter / Waiter)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Subscription Plan</label>
                  <select
                    value={bizPlanId}
                    onChange={(e) => setBizPlanId(e.target.value as any)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-white focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  >
                    <option value="starter">Starter (₹999/mo)</option>
                    <option value="growth">Growth &amp; KDS (₹1,999/mo)</option>
                    <option value="pro">Pro &amp; Inventory 360 (₹2,999/mo)</option>
                  </select>
                </div>
              </div>

              {!editingRestId && (
                <div className="w-40">
                  <label className="block font-semibold text-stone-700 mb-1">Initial QR Tables</label>
                  <input
                    type="number"
                    min="1"
                    max="25"
                    value={bizTableCount}
                    onChange={(e) => setBizTableCount(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="pt-3 border-t border-stone-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsBusinessModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-stone-200 text-stone-700 font-semibold hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBusiness}
                  className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white font-semibold"
                >
                  {savingBusiness
                    ? 'Saving...'
                    : editingRestId
                    ? 'Save Business Updates'
                    : 'Create Local Business'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Restaurant Confirmation Modal */}
      {deletingRest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-stone-900">
                  Delete &ldquo;{deletingRest.name}&rdquo;?
                </h3>
                <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                  This permanently deletes this restaurant (<span className="font-mono">{deletingRest.id}</span>) and its categories, menu items, tables, waiters, and subscription from local storage and Cloud Firestore.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingRest(null)}
                className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDeleteRestaurant}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {isDeleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
