import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from '../../lib/router';
import {
  MenuItem,
  Category,
  Restaurant,
  Table,
  OrderItem,
  Order,
  RewardConfig,
} from '../../types';
import {
  DEMO_RESTAURANT,
  DEMO_CATEGORIES,
  DEMO_MENU_ITEMS,
  DEMO_TABLES,
  DEMO_RESTAURANT_ID,
} from '../../lib/demoData';
import {
  formatPaise,
  generateCustomerSessionToken,
  isValidIndianPhone,
} from '../../lib/currency';
import {
  DEFAULT_REWARD_CONFIG,
  getRewardConfig,
  calculateOrderTotalsWithRewards,
  executeCoinRedemption,
  executePostPaymentCoinCredit,
} from '../../lib/rewards';
import { collection, addDoc, getDocs, query, where, doc, getDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import { broadcastWaiterEvent } from '../../lib/waiterAlerts';
import {
  createCustomerOrderBackend,
  createServiceCallBackend,
  fetchCategoriesBackend,
  fetchMenuItemsBackend,
  fetchPublicRestaurant,
  resolveQrTokenBackend,
  verifyPhonePePaymentBackend,
} from '../../lib/api';
import {
  UtensilsCrossed,
  ShoppingBag,
  Plus,
  Minus,
  Sparkles,
  Info,
  Clock,
  ArrowRight,
  X,
  AlertCircle,
  Loader2,
  Check,
  ShieldCheck,
  Search,
  Wifi,
  Battery,
  Signal,
  ChevronRight,
  MapPin,
  Flame,
  CheckCircle2,
  Share2,
  Coins,
} from 'lucide-react';
import { PhonePeCheckoutModal } from '../../components/payment/PhonePeCheckoutModal';
import { RewardCheckoutCard } from '../../components/rewards/RewardCheckoutCard';
import { CustomerWalletModal } from '../../components/rewards/CustomerWalletModal';

interface CartItem extends OrderItem {
  notes?: string;
}

const buildPlaceholderRestaurant = (restId: string): Restaurant => ({
  id: restId,
  name: restId === DEMO_RESTAURANT_ID ? DEMO_RESTAURANT.name : 'Loading Menu...',
  tagline: restId === DEMO_RESTAURANT_ID ? DEMO_RESTAURANT.tagline : '',
  ownerId: '',
  ownerEmail: '',
  phone: '',
  address: '',
  city: restId === DEMO_RESTAURANT_ID ? DEMO_RESTAURANT.city : '',
  state: 'Karnataka',
  pinCode: '',
  currency: 'INR',
  gstPercentage: 5,
  paymentPolicy: 'hybrid',
  enableWaiterCalling: true,
  isActive: true,
  isDemo: restId === DEMO_RESTAURANT_ID,
  createdAt: '',
  updatedAt: '',
});

export const CustomerMenu: React.FC = () => {
  const { path, search, navigate } = useRouter();

  // Parse path: /menu/:restaurantId/:tableNumber or /r/:restaurantId/table/:tableNumber
  const segments = path.split('/').filter(Boolean);
  const restaurantId = segments[1] || DEMO_RESTAURANT_ID;
  const urlTableNumber = segments[2] ? decodeURIComponent(segments[2]) : 'Table 2';

  // Parse query token
  const queryParams = new URLSearchParams(search);
  const token = queryParams.get('t') || '';

  const isDemoMenu = restaurantId === DEMO_RESTAURANT_ID;
  const [restaurant, setRestaurant] = useState<Restaurant>(() =>
    isDemoMenu ? DEMO_RESTAURANT : buildPlaceholderRestaurant(restaurantId)
  );
  const [categories, setCategories] = useState<Category[]>(() =>
    isDemoMenu ? DEMO_CATEGORIES : []
  );
  const [menuItems, setMenuItems] = useState<MenuItem[]>(() =>
    isDemoMenu ? DEMO_MENU_ITEMS : []
  );
  const [resolvedTable, setResolvedTable] = useState<{
    tableId?: string;
    tableNumber: string;
    branchId?: string | null;
    qrToken: string;
  }>({
    tableNumber: urlTableNumber,
    qrToken: token,
  });
  const [qrNotice, setQrNotice] = useState<string>('');
  const rawTableNumber = resolvedTable.tableNumber || urlTableNumber;

  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [onlyVeg, setOnlyVeg] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const cartStorageKey = `vsw_cart_${restaurantId}_${rawTableNumber}`;
  const activeCartKeyRef = useRef(cartStorageKey);
  const [cart, setCart] = useState<Record<string, CartItem>>(() => {
    try {
      const saved = localStorage.getItem(cartStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {}
    return {};
  });
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderNotes, setOrderNotes] = useState('');

  // Reload cart when table or restaurant changes, and persist cart across page reloads
  useEffect(() => {
    if (activeCartKeyRef.current !== cartStorageKey) {
      activeCartKeyRef.current = cartStorageKey;
      try {
        const saved = localStorage.getItem(cartStorageKey);
        const parsed = saved ? JSON.parse(saved) : {};
        setCart(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        setCart({});
      }
      return;
    }

    try {
      if (Object.keys(cart).length > 0) {
        localStorage.setItem(cartStorageKey, JSON.stringify(cart));
      } else {
        localStorage.removeItem(cartStorageKey);
      }
    } catch {}
  }, [cart, cartStorageKey]);

  // Payment method selection: PhonePe UPI or Counter Unpaid
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'phonepe_upi' | 'counter_unpaid'>('phonepe_upi');
  const [isPhonePeModalOpen, setIsPhonePeModalOpen] = useState(false);
  const [pendingOrderNumber, setPendingOrderNumber] = useState('');
  const [waiterCalled, setWaiterCalled] = useState(false);
  const [serviceMenuOpen, setServiceMenuOpen] = useState(false);
  const [callingServiceType, setCallingServiceType] = useState<'waiter' | 'water' | 'bill' | 'cutlery' | null>(null);
  const [serviceCallMessage, setServiceCallMessage] = useState('');

  const handleRequestTableService = async (
    serviceType: 'waiter' | 'water' | 'bill' | 'cutlery'
  ) => {
    setCallingServiceType(serviceType);
    setWaiterCalled(true);
    setServiceMenuOpen(false);
    const labelMap = {
      waiter: 'Waiter assistance',
      water: 'Drinking water',
      cutlery: 'Extra cutlery / napkins',
      bill: 'Table bill',
    };
    setServiceCallMessage(`Requesting ${labelMap[serviceType]} for ${rawTableNumber}...`);
    try {
      await createServiceCallBackend({
        restaurant_id: restaurant.id,
        table_id: resolvedTable.tableId,
        branch_id: resolvedTable.branchId ?? undefined,
        table_number: rawTableNumber,
        service_type: serviceType,
      });
      setServiceCallMessage(
        `${labelMap[serviceType]} notified for ${rawTableNumber}! A floor server will arrive shortly.`
      );
    } catch {
      setServiceCallMessage(
        `Waiter notified for ${rawTableNumber}! A floor server will arrive shortly.`
      );
    } finally {
      setCallingServiceType(null);
      broadcastWaiterEvent({
        type: 'TABLE_CALL',
        restaurantId: restaurant.id,
        tableNumber: rawTableNumber,
        createdAt: new Date().toISOString(),
      });
      window.setTimeout(() => {
        setWaiterCalled(false);
        setServiceCallMessage('');
      }, 6000);
    }
  };

  // Customization note modal for specific item
  const [activeNoteItemId, setActiveNoteItemId] = useState<string | null>(null);

  // Rewards & Coins State
  const [rewardConfig, setRewardConfig] = useState<RewardConfig>(DEFAULT_REWARD_CONFIG);
  const [selectedCoinsToRedeem, setSelectedCoinsToRedeem] = useState<number>(0);
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');

  // Quick preset cooking note chips
  const quickNotesPresets = [
    'Less Spicy',
    'Extra Chutney',
    'No Onion / Garlic',
    'Crispy Dosa',
    'Serve Piping Hot',
    'Less Oil',
  ];

  // Load live data from FastAPI/PostgreSQL first, with Firestore/local cache fallback
  useEffect(() => {
    let isMounted = true;
    setQrNotice('');

    async function loadRestaurantData() {
      // 1. Load local cache immediately so dashboard edits reflect without flicker
      const cachedRest = localStorage.getItem(`vsw_restaurant_${restaurantId}`);
      const cachedCats = localStorage.getItem(`vsw_categories_${restaurantId}`);
      const cachedItems = localStorage.getItem(`vsw_menu_items_${restaurantId}`);

      if (cachedRest && isMounted) {
        try {
          const parsed = JSON.parse(cachedRest);
          if (parsed?.name) setRestaurant(parsed);
        } catch {}
      }
      if (cachedCats && isMounted) {
        try {
          const parsed = JSON.parse(cachedCats);
          if (Array.isArray(parsed) && parsed.length > 0) setCategories(parsed);
        } catch {}
      }
      if (cachedItems && isMounted) {
        try {
          const parsed = JSON.parse(cachedItems);
          if (Array.isArray(parsed) && parsed.length > 0) setMenuItems(parsed);
        } catch {}
      }

      // Load reward config for restaurant
      getRewardConfig(restaurantId).then((cfg) => {
        if (isMounted) setRewardConfig(cfg);
      });

      // 2. Resolve physical table QR token on backend if present
      if (token) {
        try {
          const qrInfo = await resolveQrTokenBackend(token);
          if (isMounted && qrInfo.valid) {
            setResolvedTable({
              tableId: qrInfo.tableId,
              tableNumber: qrInfo.tableNumber,
              branchId: qrInfo.branchId,
              qrToken: token,
            });
            setRestaurant((prev) => ({
              ...prev,
              id: qrInfo.restaurantId,
              name: qrInfo.restaurantName,
              tagline: qrInfo.tagline ?? prev.tagline,
              city: qrInfo.city ?? prev.city,
              gstPercentage: qrInfo.gstPercentage,
              phonePeUpiVpa: qrInfo.phonePeUpiVpa ?? prev.phonePeUpiVpa,
              paymentPolicy: qrInfo.paymentPolicy,
              enableWaiterCalling: qrInfo.enableWaiterCalling,
            }));
          }
        } catch (qrErr: any) {
          if (isMounted && qrErr?.status === 404) {
            setQrNotice('QR token could not be verified or was rotated. Check table standee.');
          }
        }
      } else if (isMounted) {
        setResolvedTable({ tableNumber: urlTableNumber, qrToken: '' });
      }

      // 3. Load live restaurant info, categories, and menu items from FastAPI/PostgreSQL
      let backendLoaded = false;
      try {
        const [pubRest, liveCats, liveItems] = await Promise.all([
          fetchPublicRestaurant(restaurantId),
          fetchCategoriesBackend(restaurantId),
          fetchMenuItemsBackend(restaurantId),
        ]);

        if (isMounted) {
          const mergedRest: Restaurant = {
            ...buildPlaceholderRestaurant(restaurantId),
            ...restaurant,
            id: pubRest.id,
            name: pubRest.name,
            tagline: pubRest.tagline,
            city: pubRest.city || '',
            state: pubRest.state || 'Karnataka',
            gstPercentage: pubRest.gstPercentage,
            cuisineType: pubRest.cuisineType,
            outletType: pubRest.outletType,
            phonePeUpiVpa: pubRest.phonePeUpiVpa,
            paymentPolicy: pubRest.paymentPolicy,
            enableWaiterCalling: pubRest.enableWaiterCalling,
            isActive: pubRest.isActive,
          };
          setRestaurant(mergedRest);
          localStorage.setItem(`vsw_restaurant_${restaurantId}`, JSON.stringify(mergedRest));

          const sortedCats = [...liveCats].sort((a, b) => a.sortOrder - b.sortOrder);
          setCategories(sortedCats);
          localStorage.setItem(`vsw_categories_${restaurantId}`, JSON.stringify(sortedCats));

          setMenuItems(liveItems);
          localStorage.setItem(`vsw_menu_items_${restaurantId}`, JSON.stringify(liveItems));
          backendLoaded = true;
        }
      } catch (apiErr: any) {
        console.warn('Backend menu load notice, checking Firestore fallback:', apiErr?.message || apiErr);
      }

      if (backendLoaded) {
        if (isMounted) setLoading(false);
        return;
      }

      // 4. Fallback: fetch from Firestore when backend does not have outlet yet
      try {
        const restDoc = await getDoc(doc(db, 'restaurants', restaurantId));
        if (restDoc.exists() && isMounted) {
          const restData = { id: restDoc.id, ...restDoc.data() } as Restaurant;
          setRestaurant(restData);
          localStorage.setItem(`vsw_restaurant_${restaurantId}`, JSON.stringify(restData));
        }

        const catSnapshot = await getDocs(
          query(collection(db, 'categories'), where('restaurantId', '==', restaurantId))
        );
        if (!catSnapshot.empty && isMounted) {
          const loadedCats = catSnapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Category));
          loadedCats.sort((a, b) => a.sortOrder - b.sortOrder);
          setCategories(loadedCats);
          localStorage.setItem(`vsw_categories_${restaurantId}`, JSON.stringify(loadedCats));
        }

        const itemSnapshot = await getDocs(
          query(collection(db, 'menuItems'), where('restaurantId', '==', restaurantId))
        );
        if (!itemSnapshot.empty && isMounted) {
          const loadedItems = itemSnapshot.docs.map((d) => ({ id: d.id, ...d.data() } as MenuItem));
          setMenuItems(loadedItems);
          localStorage.setItem(`vsw_menu_items_${restaurantId}`, JSON.stringify(loadedItems));
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError' && !err?.message?.includes?.('signal is aborted')) {
          console.warn('Live menu load notice:', err?.message || err);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadRestaurantData();
    return () => {
      isMounted = false;
    };
  }, [restaurantId, token, urlTableNumber]);

  // Cart operations
  const addToCart = (item: MenuItem) => {
    if (item.isAvailable === false) return;
    setCart((prev) => {
      const existing = prev[item.id];
      const newQty = (existing?.quantity || 0) + 1;
      return {
        ...prev,
        [item.id]: {
          menuItemId: item.id,
          name: item.name,
          pricePaise: item.pricePaise,
          quantity: newQty,
          isVeg: item.isVeg,
          notes: existing?.notes,
          subtotalPaise: newQty * item.pricePaise,
        },
      };
    });
  };

  const removeFromCart = (itemId: string) => {
    setCart((prev) => {
      const existing = prev[itemId];
      if (!existing) return prev;
      if (existing.quantity <= 1) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      const newQty = existing.quantity - 1;
      return {
        ...prev,
        [itemId]: {
          ...existing,
          quantity: newQty,
          subtotalPaise: newQty * existing.pricePaise,
        },
      };
    });
  };

  const updateItemNotes = (itemId: string, noteText: string) => {
    setCart((prev) => {
      if (!prev[itemId]) return prev;
      return {
        ...prev,
        [itemId]: { ...prev[itemId], notes: noteText },
      };
    });
  };

  // Authoritative Calculations with Rewards
  const cartItemsArray = Object.values(cart);
  const totalItemCount = cartItemsArray.reduce((acc, curr) => acc + curr.quantity, 0);
  const rawSubtotalPaise = cartItemsArray.reduce((acc, curr) => acc + curr.subtotalPaise, 0);

  const {
    coinDiscountPaise,
    coinsRedeemed,
    discountedSubtotalPaise,
    gstPaise,
    totalPaise: grandTotalPaise,
    coinsEarnableOnPayment,
  } = calculateOrderTotalsWithRewards(
    rawSubtotalPaise,
    restaurant.gstPercentage || 5,
    selectedCoinsToRedeem,
    999999,
    rewardConfig
  );
  const subtotalPaise = rawSubtotalPaise;

  // Recursively remove any keys whose values are undefined
  const stripUndefined = (obj: any): any => {
    if (Array.isArray(obj)) {
      return obj.map(stripUndefined);
    }
    if (obj !== null && typeof obj === 'object') {
      const clean: Record<string, any> = {};
      for (const [key, val] of Object.entries(obj)) {
        if (val !== undefined) {
          clean[key] = stripUndefined(val);
        }
      }
      return clean;
    }
    return obj;
  };

  // Submit order to FastAPI/PostgreSQL first, then mirror to Firestore
  const executeOrderSubmission = async (
    paymentStatus: 'counter_unpaid' | 'phonepe_upi_paid',
    txnId?: string
  ) => {
    if (cartItemsArray.length === 0) return;
    setOrderError('');

    if (customerPhone && !isValidIndianPhone(customerPhone)) {
      setOrderError('Please enter a valid 10-digit Indian phone number or leave blank.');
      return;
    }

    setSubmittingOrder(true);
    const cleanPhone = customerPhone.replace(/\D/g, '').slice(-10);

    try {
      const createdOrder = await createCustomerOrderBackend({
        restaurant_id: restaurantId,
        branch_id: resolvedTable.branchId || undefined,
        table_id: resolvedTable.tableId || undefined,
        table_number: rawTableNumber,
        qr_token: resolvedTable.qrToken || token || 'standard_token',
        customer_name: customerName.trim() || undefined,
        customer_phone: cleanPhone || undefined,
        customer_notes: orderNotes.trim() || undefined,
        items: cartItemsArray.map((it) => ({
          menu_item_id: it.menuItemId,
          name: it.name,
          price_paise: Math.round(it.pricePaise),
          quantity: Math.max(1, Math.round(it.quantity)),
          is_veg: Boolean(it.isVeg),
          notes: it.notes?.trim() || undefined,
        })),
        payment_method: paymentStatus === 'phonepe_upi_paid' ? 'phonepe_upi' : 'counter_cash',
        coins_to_redeem: coinsRedeemed,
      });

      const finalOrder: Order = { ...createdOrder };

      if (paymentStatus === 'phonepe_upi_paid') {
        const verifiedTxnId = txnId?.trim() || `TXN_${createdOrder.id.slice(-8).toUpperCase()}`;
        try {
          await verifyPhonePePaymentBackend({
            order_id: createdOrder.id,
            idempotency_key: `pp_${createdOrder.id}_${verifiedTxnId}`,
            amount_paise: createdOrder.totalPaise,
            provider_transaction_id: verifiedTxnId,
            status: 'SUCCESS',
          });
          finalOrder.paymentStatus = 'phonepe_upi_paid';
          finalOrder.paymentMethod = 'phonepe_upi';
          finalOrder.upiTransactionId = verifiedTxnId;
        } catch (payErr) {
          console.warn('PhonePe callback verification notice:', payErr);
        }
      }

      const sessionToken = finalOrder.customerSessionToken || generateCustomerSessionToken();
      localStorage.setItem(`vsw_session_${finalOrder.id}`, sessionToken);

      // Record coin redemption & post-payment coin credit if applicable
      if (coinsRedeemed > 0 && cleanPhone.length === 10) {
        try {
          await executeCoinRedemption(
            restaurantId,
            cleanPhone,
            finalOrder.orderNumber,
            coinsRedeemed,
            finalOrder.subtotalPaise,
            rewardConfig
          );
        } catch (err) {
          console.warn('Could not record coin redemption in ledger:', err);
        }
      }

      if (finalOrder.paymentStatus === 'phonepe_upi_paid' && cleanPhone.length === 10) {
        try {
          await executePostPaymentCoinCredit(finalOrder, 'phonepe');
        } catch (e) {
          console.warn('Post-payment coin credit notice:', e);
        }
      }

      // Secondary best-effort Firestore mirror so real-time dashboard tabs stay synced
      try {
        await addDoc(collection(db, 'orders'), stripUndefined({ ...finalOrder, backendOrderId: finalOrder.id }));
      } catch {}

      setIsPhonePeModalOpen(false);
      setIsCartOpen(false);
      setCart({});
      setSelectedCoinsToRedeem(0);
      navigate(`/order-status/${restaurantId}/${finalOrder.id}?token=${encodeURIComponent(sessionToken)}`);
    } catch (err: any) {
      console.error('Order placement failed:', err);
      setOrderError(err?.message || 'Order submission failed. Please verify your table QR or notify restaurant staff.');
      setIsPhonePeModalOpen(false);
      setSubmittingOrder(false);
    }
  };

  const handlePlaceOrderClick = () => {
    if (cartItemsArray.length === 0) return;
    if (customerPhone && !isValidIndianPhone(customerPhone)) {
      setOrderError('Please enter a valid 10-digit Indian phone number or leave blank.');
      return;
    }
    const ordNum = `ORD-${Date.now().toString().slice(-4)}`;
    setPendingOrderNumber(ordNum);

    if (selectedPaymentMethod === 'phonepe_upi') {
      setIsPhonePeModalOpen(true);
    } else {
      executeOrderSubmission('counter_unpaid');
    }
  };

  // Filter items
  const filteredItems = menuItems.filter((item) => {
    if (activeCategory !== 'all' && item.categoryId !== activeCategory) {
      return false;
    }
    if (onlyVeg && !item.isVeg) {
      return false;
    }
    if (searchQuery.trim()) {
      const queryLower = searchQuery.toLowerCase();
      const matchName = item.name.toLowerCase().includes(queryLower);
      const matchDesc = item.description?.toLowerCase().includes(queryLower);
      if (!matchName && !matchDesc) return false;
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-stone-900 sm:py-8 sm:px-4 flex items-center justify-center font-sans antialiased select-none">
      {/* Native Smartphone Container (Pure 100% on mobile, Sleek iPhone frame on desktop) */}
      <div className="w-full sm:max-w-[420px] bg-white sm:rounded-[44px] sm:shadow-[0_25px_80px_rgba(0,0,0,0.6)] sm:border-[8px] sm:border-stone-800 h-[100dvh] sm:h-[850px] sm:max-h-[92vh] flex flex-col relative overflow-hidden text-stone-900">
        
        {/* Mobile Status Bar (Simulated on desktop / matches native app feel) */}
        <div className="bg-white shrink-0 px-6 pt-3 pb-2 flex items-center justify-between text-xs font-semibold text-stone-800 border-b border-stone-50 select-none">
          <span className="text-[13px] tracking-tight font-bold">9:41</span>
          
          {/* Dynamic Island / Speaker Pill */}
          <div className="w-20 h-4 bg-stone-950 rounded-full mx-auto hidden sm:block shadow-inner" />

          <div className="flex items-center gap-1.5 text-stone-700">
            <Signal className="w-3.5 h-3.5" />
            <Wifi className="w-3.5 h-3.5" />
            <Battery className="w-4 h-4" />
          </div>
        </div>

        {/* Top App Header with Restaurant Profile & Table Pill */}
        <header className="shrink-0 bg-gradient-to-b from-orange-50/80 via-white to-white px-4 pt-3 pb-3 border-b border-stone-100">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-orange-600 text-white flex items-center justify-center font-black text-sm shrink-0 shadow-sm ring-2 ring-orange-100">
                <UtensilsCrossed className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <h1 className="font-extrabold text-stone-900 text-sm tracking-tight truncate">
                    {restaurant.name}
                  </h1>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                </div>
                <div className="text-[11px] text-stone-500 flex items-center gap-1.5 truncate">
                  <MapPin className="w-3 h-3 text-orange-600 shrink-0" />
                  <span className="truncate">{restaurant.city || 'Bengaluru'}</span>
                  <span>&bull;</span>
                  <span className="text-emerald-700 font-bold">Pure Dine-in</span>
                </div>
              </div>
            </div>

            {/* Table Badge */}
            <div className="shrink-0 text-right">
              <div className="bg-stone-900 text-white font-extrabold text-xs px-3 py-1.5 rounded-xl shadow-xs tracking-wide uppercase flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>{rawTableNumber}</span>
              </div>
              <span className="text-[10px] text-stone-500 font-semibold block mt-0.5">
                {restaurant.paymentPolicy === 'prepaid'
                  ? 'PhonePe Prepaid'
                  : restaurant.paymentPolicy === 'postpaid'
                  ? 'Pay after meal'
                  : 'PhonePe / Cash'}
              </span>
            </div>
          </div>

          {/* Search bar & Call Waiter button */}
          <div className="mt-3 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search for Dosa, Biryani, Paneer..."
                className="w-full bg-stone-100/80 text-stone-800 placeholder-stone-400 text-xs pl-9 pr-8 py-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white transition"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-stone-400 hover:text-stone-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Optional Call Waiter Button + Service Buzzer Drawer */}
            {restaurant.enableWaiterCalling !== false && (
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setServiceMenuOpen((prev) => !prev)}
                  disabled={Boolean(callingServiceType)}
                  className={`shrink-0 px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border ${
                    waiterCalled
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : serviceMenuOpen
                      ? 'bg-orange-600 text-white border-orange-600 shadow-sm'
                      : 'bg-white text-stone-700 border-stone-200 hover:border-orange-500 shadow-xs'
                  }`}
                  title="Request waiter service at this table"
                >
                  <span>🛎️</span>
                  <span className="hidden xs:inline">
                    {waiterCalled ? 'Notified' : 'Call Waiter'}
                  </span>
                </button>

                {serviceMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-48 bg-white border border-stone-200 rounded-2xl shadow-xl p-1.5 z-50 space-y-1">
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                      Request to {rawTableNumber}
                    </div>
                    {(
                      [
                        { id: 'waiter', label: 'Call Waiter', emoji: '🙋' },
                        { id: 'water', label: 'Refill Water', emoji: '💧' },
                        { id: 'cutlery', label: 'Extra Cutlery', emoji: '🍴' },
                        { id: 'bill', label: 'Bring Bill', emoji: '🧾' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleRequestTableService(opt.id)}
                        className="w-full text-left px-2.5 py-2 rounded-xl text-xs font-bold text-stone-700 hover:bg-orange-50 hover:text-orange-700 flex items-center gap-2 transition"
                      >
                        <span>{opt.emoji}</span>
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {waiterCalled && (
            <div className="mt-2 p-2 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-[11px] font-semibold flex items-center gap-2 animate-fade-in">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              <span>
                {serviceCallMessage ||
                  `Waiter notified for ${rawTableNumber}! A floor server will arrive shortly.`}
              </span>
            </div>
          )}

          {qrNotice && (
            <div className="mt-2 p-2 bg-amber-50 text-amber-800 border border-amber-200 rounded-xl text-[11px] font-semibold flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
              <span>{qrNotice}</span>
            </div>
          )}

          {/* Quick Veg Filter & Payment Policy indicator */}
          <div className="mt-2.5 flex items-center justify-between gap-2">
            {/* Pure Veg Toggle */}
            <button
              onClick={() => setOnlyVeg(!onlyVeg)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition border ${
                onlyVeg
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                  : 'bg-white text-stone-700 border-stone-200 hover:border-emerald-500 shadow-xs'
              }`}
            >
              <span
                className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center shrink-0 ${
                  onlyVeg ? 'border-white' : 'border-emerald-600'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    onlyVeg ? 'bg-white' : 'bg-emerald-600'
                  }`}
                />
              </span>
              <span>Veg Only</span>
            </button>

            <div className="flex items-center gap-1.5">
              {rewardConfig.isEnabled && (
                <button
                  type="button"
                  onClick={() => setIsWalletModalOpen(true)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-amber-500/10 text-amber-900 border border-amber-300 hover:bg-amber-500/20 transition shadow-2xs active:scale-95"
                >
                  <Coins className="w-3.5 h-3.5 text-amber-600" />
                  <span>Rewards</span>
                </button>
              )}

              <div className="text-[11px] text-stone-500 font-medium flex items-center gap-1 bg-stone-100/70 px-2.5 py-1 rounded-lg">
                <span className="text-[#5f259f] font-bold">
                  {restaurant.paymentPolicy === 'prepaid' ? 'PhonePe UPI' : 'UPI / Cash'}
                </span>
                <span>{restaurant.paymentPolicy === 'prepaid' ? 'prepaid' : 'supported'}</span>
              </div>
            </div>
          </div>
        </header>

        {/* Category Horizontal Story Pills */}
        <div className="bg-white px-3 py-2 border-b border-stone-100 flex items-center gap-2 overflow-x-auto scrollbar-none shrink-0">
          <button
            onClick={() => setActiveCategory('all')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 transition ${
              activeCategory === 'all'
                ? 'bg-stone-900 text-white shadow-xs'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            All Dishes ({menuItems.length})
          </button>

          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 transition whitespace-nowrap ${
                activeCategory === cat.id
                  ? 'bg-orange-600 text-white shadow-xs'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Scrollable Menu Items Feed */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3 pb-28 scroll-smooth">
          {filteredItems.map((item) => {
            const inCart = cart[item.id];
            const quantity = inCart?.quantity || 0;

            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl p-3.5 border border-stone-200/90 shadow-xs flex gap-3.5 transition hover:shadow-sm relative"
              >
                {/* Details Column */}
                <div className="flex-1 min-w-0 pr-1 flex flex-col justify-between">
                  <div>
                    {/* Veg / Non-Veg Marker & Tags */}
                    <div className="flex items-center gap-1.5 mb-1">
                      <span
                        className={`w-3.5 h-3.5 rounded-xs border flex items-center justify-center shrink-0 ${
                          item.isVeg ? 'border-emerald-600' : 'border-amber-800'
                        }`}
                        title={item.isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            item.isVeg ? 'bg-emerald-600' : 'bg-amber-800'
                          }`}
                        />
                      </span>

                      {item.isSpicy && (
                        <span className="text-[10px] text-red-600 bg-red-50 font-bold px-1.5 py-0.2 rounded flex items-center gap-0.5">
                          <Flame className="w-2.5 h-2.5" />
                          <span>Spicy</span>
                        </span>
                      )}

                      {item.isAvailable === false && (
                        <span className="text-[10px] text-red-700 bg-red-100 font-black px-1.5 py-0.2 rounded uppercase tracking-wider">
                          Sold Out (86)
                        </span>
                      )}

                      {item.isAvailable !== false && item.isLowStock && (
                        <span className="text-[10px] text-amber-900 bg-amber-100 border border-amber-300 font-black px-1.5 py-0.2 rounded flex items-center gap-0.5 animate-pulse">
                          ⚡ Low Stock ({item.stockCount || 5} left)
                        </span>
                      )}

                      {item.isAvailable !== false && !item.isLowStock && item.pricePaise >= 18000 && (
                        <span className="text-[10px] text-amber-700 bg-amber-50 font-bold px-1.5 py-0.2 rounded">
                          Bestseller
                        </span>
                      )}
                    </div>

                    {/* Dish Name */}
                    <div className="flex items-center gap-1.5">
                      <h3 className={`font-extrabold text-sm leading-tight ${item.isAvailable === false ? 'text-stone-400 line-through' : 'text-stone-900'}`}>
                        {item.name}
                      </h3>
                    </div>

                    {/* Dish Price in INR */}
                    <div className="mt-1 font-black text-stone-900 text-[13px]">
                      {formatPaise(item.pricePaise)}
                    </div>

                    {/* Description */}
                    <p className="mt-1 text-[11px] text-stone-500 line-clamp-2 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  {/* Special Note Tag if present */}
                  {inCart?.notes && (
                    <div className="mt-2 text-[10px] text-amber-900 bg-amber-50 p-1 rounded-md font-medium">
                      Note: {inCart.notes}
                    </div>
                  )}
                </div>

                {/* Photo & Overlapping + ADD Button */}
                <div className="w-28 shrink-0 flex flex-col items-center justify-between relative">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className={`w-28 h-24 object-cover rounded-2xl border border-stone-100 shadow-xs ${
                        item.isAvailable === false ? 'grayscale opacity-60' : ''
                      }`}
                      loading="lazy"
                    />
                  ) : (
                    <div className={`w-28 h-24 bg-stone-100 rounded-2xl flex items-center justify-center text-stone-400 ${
                      item.isAvailable === false ? 'opacity-60' : ''
                    }`}>
                      <UtensilsCrossed className="w-6 h-6" />
                    </div>
                  )}

                  {/* Tactile Mobile ADD Button */}
                  <div className="mt-2 w-full flex justify-center">
                    {item.isAvailable === false ? (
                      <button
                        disabled
                        className="w-full bg-stone-100 text-stone-400 border border-stone-200 font-bold text-xs py-1.5 rounded-xl cursor-not-allowed text-center"
                      >
                        Sold Out
                      </button>
                    ) : quantity > 0 ? (
                      <div className="flex items-center bg-orange-600 text-white rounded-xl overflow-hidden shadow-md text-xs font-black w-full justify-between px-1 py-1">
                        <button
                          onClick={() => removeFromCart(item.id)}
                          className="w-7 h-6 flex items-center justify-center hover:bg-orange-700 rounded-lg active:scale-90 transition"
                          aria-label="Decrease"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-bold text-xs">{quantity}</span>
                        <button
                          onClick={() => addToCart(item)}
                          className="w-7 h-6 flex items-center justify-center hover:bg-orange-700 rounded-lg active:scale-90 transition"
                          aria-label="Increase"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => addToCart(item)}
                        className="w-full bg-white border-2 border-orange-600 text-orange-600 hover:bg-orange-50 font-black text-xs py-1.5 rounded-xl transition shadow-xs flex items-center justify-center gap-1 active:scale-95"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[3]" />
                        <span>ADD</span>
                      </button>
                    )}
                  </div>

                  {/* Add cooking note link */}
                  {quantity > 0 && (
                    <button
                      onClick={() => setActiveNoteItemId(item.id)}
                      className="text-[10px] text-stone-400 hover:text-orange-600 font-semibold mt-1"
                    >
                      {inCart?.notes ? 'Edit note' : '+ Cooking note'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {filteredItems.length === 0 && (
            <div className="text-center py-16 bg-white rounded-2xl border border-stone-200 p-6">
              <UtensilsCrossed className="w-10 h-10 text-stone-300 mx-auto mb-2" />
              <h4 className="font-bold text-xs text-stone-700">No dishes match</h4>
              <p className="text-[11px] text-stone-400 mt-1">
                Try clearing your search query or vegetarian toggle.
              </p>
            </div>
          )}
        </div>

        {/* Sticky Floating Bottom Cart Dock (Always pinned on mobile & desktop frame) */}
        {totalItemCount > 0 && (
          <div className="fixed sm:absolute bottom-4 inset-x-3 z-40 max-w-[420px] mx-auto pb-[env(safe-area-inset-bottom)]">
            <button
              onClick={() => setIsCartOpen(true)}
              className="w-full bg-gradient-to-r from-orange-600 to-amber-600 text-white rounded-2xl p-3.5 shadow-xl flex items-center justify-between active:scale-[0.98] transition"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center font-bold text-sm">
                  {totalItemCount}
                </div>
                <div className="text-left">
                  <div className="text-[11px] text-orange-100 font-medium">
                    {rawTableNumber} &bull; Dine-in Cart
                  </div>
                  <div className="text-sm font-extrabold leading-tight">
                    {formatPaise(grandTotalPaise)}{' '}
                    <span className="text-[10px] font-normal opacity-80">
                      (incl. {restaurant.gstPercentage ?? 5}% GST)
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 font-bold text-xs bg-white text-orange-600 px-3.5 py-2 rounded-xl shadow-xs">
                <span>View Cart</span>
                <ChevronRight className="w-4 h-4" />
              </div>
            </button>
          </div>
        )}

        {/* Item Note Modal */}
        {activeNoteItemId && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4">
            <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-stone-100">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-sm text-stone-900">
                  Special Cooking Request
                </h3>
                <button
                  onClick={() => setActiveNoteItemId(null)}
                  className="p-1 text-stone-400 hover:text-stone-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 mb-3">
                {quickNotesPresets.map((preset) => (
                  <button
                    key={preset}
                    onClick={() => {
                      updateItemNotes(activeNoteItemId, preset);
                      setActiveNoteItemId(null);
                    }}
                    className="text-[11px] font-semibold bg-stone-100 hover:bg-orange-50 hover:text-orange-600 text-stone-700 px-2.5 py-1 rounded-lg transition border border-stone-200"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <input
                type="text"
                placeholder="Or type custom cooking instruction..."
                defaultValue={cart[activeNoteItemId]?.notes || ''}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    updateItemNotes(activeNoteItemId, (e.target as HTMLInputElement).value);
                    setActiveNoteItemId(null);
                  }
                }}
                className="w-full text-xs px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none mb-3"
              />

              <button
                onClick={() => setActiveNoteItemId(null)}
                className="w-full bg-stone-900 text-white font-bold text-xs py-2.5 rounded-xl"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {/* Slide-Up Bottom Sheet Cart Drawer */}
        {isCartOpen && (
          <div className="fixed sm:absolute inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-xs">
            <div className="bg-white rounded-t-3xl max-h-[88%] flex flex-col shadow-2xl border-t border-stone-100 animate-in slide-in-from-bottom duration-200">
              {/* Drag Handle Bar */}
              <div className="w-12 h-1.5 bg-stone-300 rounded-full mx-auto my-3 shrink-0" />

              <div className="px-5 pb-3 flex items-center justify-between border-b border-stone-100">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-extrabold text-stone-900 text-base">
                      {rawTableNumber} Order
                    </span>
                    <span className="text-[10px] bg-orange-100 text-orange-800 font-bold px-1.5 py-0.5 rounded">
                      Dine-in
                    </span>
                  </div>
                  <span className="text-[11px] text-stone-500">
                    {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'} in your meal
                  </span>
                </div>

                <button
                  onClick={() => setIsCartOpen(false)}
                  className="p-1.5 text-stone-400 hover:text-stone-700 rounded-full bg-stone-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {orderError && (
                <div className="m-4 p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{orderError}</span>
                </div>
              )}

              {/* Scrollable Cart items */}
              <div className="flex-1 overflow-y-auto px-5 py-3 space-y-3">
                <div className="divide-y divide-stone-100">
                  {cartItemsArray.map((cItem) => (
                    <div key={cItem.menuItemId} className="py-2.5 flex items-center justify-between text-xs">
                      <div className="min-w-0 pr-2">
                        <div className="font-bold text-stone-900 truncate">{cItem.name}</div>
                        <div className="text-[11px] text-stone-500">
                          {formatPaise(cItem.pricePaise)} &times; {cItem.quantity}
                        </div>
                        {cItem.notes && (
                          <div className="text-[10px] text-amber-800 font-medium mt-0.5">
                            ★ {cItem.notes}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="flex items-center bg-stone-100 rounded-lg text-xs font-bold">
                          <button
                            onClick={() => removeFromCart(cItem.menuItemId)}
                            className="px-2 py-1 text-stone-600 hover:text-stone-900 active:scale-90"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-1.5 min-w-[16px] text-center">{cItem.quantity}</span>
                          <button
                            onClick={() => {
                              const originalItem = menuItems.find((m) => m.id === cItem.menuItemId);
                              if (originalItem) addToCart(originalItem);
                            }}
                            className="px-2 py-1 text-stone-600 hover:text-stone-900 active:scale-90"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        <span className="font-black text-stone-900 min-w-[55px] text-right">
                          {formatPaise(cItem.subtotalPaise)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* General Cooking instructions */}
                <div className="pt-2">
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    Special Instructions for Kitchen
                  </label>
                  <input
                    type="text"
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    placeholder="e.g. Less spicy, keep sambar piping hot"
                    className="w-full text-xs px-3 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>

                {/* Optional Customer Details */}
                <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                  <div>
                    <label className="block text-[11px] font-medium text-stone-600 mb-0.5">
                      Your Name
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Ramesh"
                      className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-stone-600 mb-0.5">
                      Mobile Number
                    </label>
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="10 digits"
                      className="w-full px-2.5 py-1.5 border border-stone-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-orange-500"
                    />
                  </div>
                </div>

                {/* Rewards & Coins Redemption Widget */}
                {rewardConfig.isEnabled && (
                  <RewardCheckoutCard
                    restaurantId={restaurantId}
                    customerPhone={customerPhone}
                    subtotalPaise={subtotalPaise}
                    config={rewardConfig}
                    selectedCoinsToRedeem={selectedCoinsToRedeem}
                    onCoinsChange={setSelectedCoinsToRedeem}
                    onOpenWalletModal={() => setIsWalletModalOpen(true)}
                  />
                )}

                {/* Payment Method Selector */}
                <div className="pt-2">
                  <label className="block text-[11px] font-bold text-stone-700 mb-1.5">
                    Select Payment Method
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedPaymentMethod('phonepe_upi')}
                      className={`p-2.5 rounded-2xl border text-left flex items-start gap-2 transition ${
                        selectedPaymentMethod === 'phonepe_upi'
                          ? 'border-[#5f259f] bg-purple-50 ring-2 ring-[#5f259f]/30'
                          : 'border-stone-200 bg-white hover:bg-stone-50'
                      }`}
                    >
                      <div className="w-6 h-6 rounded-lg bg-[#5f259f] text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                        पे
                      </div>
                      <div className="min-w-0">
                        <div className="font-extrabold text-stone-900 text-xs truncate">
                          PhonePe UPI
                        </div>
                        <span className="text-[10px] text-purple-700 font-semibold block">
                          Instant App / QR
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedPaymentMethod('counter_unpaid')}
                      className={`p-2.5 rounded-2xl border text-left flex items-start gap-2 transition ${
                        selectedPaymentMethod === 'counter_unpaid'
                          ? 'border-amber-600 bg-amber-50 ring-2 ring-amber-600/30'
                          : 'border-stone-200 bg-white hover:bg-stone-50'
                      }`}
                    >
                      <div className="w-6 h-6 rounded-lg bg-amber-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                        ₹
                      </div>
                      <div className="min-w-0">
                        <div className="font-extrabold text-stone-900 text-xs truncate">
                          Pay at Counter
                        </div>
                        <span className="text-[10px] text-amber-800 font-semibold block">
                          Cash / Card Desk
                        </span>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Bill Breakdown in Exact Paise */}
                <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200/80 text-xs space-y-1.5">
                  <div className="flex justify-between text-stone-600">
                    <span>Item Total</span>
                    <span className="font-semibold">{formatPaise(subtotalPaise)}</span>
                  </div>
                  {coinsRedeemed > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span className="flex items-center gap-1">
                        <Coins className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Coin Discount ({coinsRedeemed} coins)</span>
                      </span>
                      <span className="font-mono">- {formatPaise(coinDiscountPaise)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-stone-600">
                    <span>GST ({restaurant.gstPercentage || 5}%)</span>
                    <span className="font-semibold">{formatPaise(gstPaise)}</span>
                  </div>
                  <div className="pt-2 border-t border-stone-200 flex justify-between text-sm font-black text-stone-900">
                    <span>Total Amount</span>
                    <span className={selectedPaymentMethod === 'phonepe_upi' ? 'text-[#5f259f]' : 'text-orange-600'}>
                      {formatPaise(grandTotalPaise)}
                    </span>
                  </div>

                  {coinsEarnableOnPayment > 0 && (
                    <div className="pt-2 border-t border-dashed border-amber-200 text-[11px] text-amber-900 font-bold flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                        <span>Coins You'll Earn:</span>
                      </span>
                      <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-mono text-[10px]">
                        +{coinsEarnableOnPayment} coins on payment
                      </span>
                    </div>
                  )}
                </div>

                {/* Notice based on chosen method */}
                {selectedPaymentMethod === 'phonepe_upi' ? (
                  <div className="p-2.5 bg-purple-50 rounded-xl border border-purple-200/80 text-[11px] text-purple-950 flex items-start gap-2">
                    <div className="w-4 h-4 rounded-full bg-[#5f259f] text-white font-bold text-[9px] flex items-center justify-center shrink-0 mt-0.5">
                      पे
                    </div>
                    <span>
                      <strong>PhonePe UPI Integration:</strong> Seamlessly pay via PhonePe App or scan dynamic QR with zero transaction charges.
                    </span>
                  </div>
                ) : (
                  <div className="p-2.5 bg-amber-50 rounded-xl border border-amber-200/80 text-[11px] text-amber-900 flex items-start gap-2">
                    <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Pay at Counter:</strong> Order goes directly to chefs now. Settle your bill at the counter before leaving.
                    </span>
                  </div>
                )}
              </div>

              {/* Bottom CTA Button */}
              <div className="p-4 border-t border-stone-100 bg-white">
                <button
                  onClick={handlePlaceOrderClick}
                  disabled={submittingOrder}
                  className={`w-full active:scale-[0.98] disabled:opacity-50 text-white font-extrabold text-sm py-3.5 rounded-2xl shadow-lg transition flex items-center justify-center gap-2 ${
                    selectedPaymentMethod === 'phonepe_upi'
                      ? 'bg-[#5f259f] hover:bg-[#521f8a]'
                      : 'bg-orange-600 hover:bg-orange-700'
                  }`}
                >
                  {submittingOrder ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Placing Order...</span>
                    </>
                  ) : selectedPaymentMethod === 'phonepe_upi' ? (
                    <>
                      <span>Pay via PhonePe &bull; {formatPaise(grandTotalPaise)}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <span>Send Order to Kitchen &bull; {formatPaise(grandTotalPaise)}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PhonePe Dynamic UPI Modal */}
        <PhonePeCheckoutModal
          isOpen={isPhonePeModalOpen}
          onClose={() => setIsPhonePeModalOpen(false)}
          orderNumber={pendingOrderNumber || 'ORD-NEW'}
          tableNumber={rawTableNumber}
          totalPaise={grandTotalPaise}
          merchantName={restaurant.name}
          merchantVpa={restaurant.phonePeUpiVpa || 'annapurna.restaurant@ybl'}
          onPaymentSuccess={async (txnId) => {
            await executeOrderSubmission('phonepe_upi_paid', txnId);
          }}
        />

        {/* Customer Rewards Wallet Modal */}
        <CustomerWalletModal
          isOpen={isWalletModalOpen}
          onClose={() => setIsWalletModalOpen(false)}
          restaurantId={restaurantId}
          restaurantName={restaurant.name}
          initialPhone={customerPhone}
        />
      </div>
    </div>
  );
};
