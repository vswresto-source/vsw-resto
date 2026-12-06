import React, { useEffect, useState, useMemo } from 'react';
import { useRouter } from '../../lib/router';
import { useAuth } from '../../context/AuthContext';
import {
  Order,
  OrderStatus,
  MenuItem,
  Category,
  Table,
  Restaurant,
  Waiter,
} from '../../types';
import {
  DEMO_RESTAURANT,
  DEMO_CATEGORIES,
  DEMO_MENU_ITEMS,
  DEMO_TABLES,
  DEMO_WAITERS,
  DEMO_RESTAURANT_ID,
} from '../../lib/demoData';
import {
  formatPaise,
  rupeesToPaise,
  paiseToRupees,
  formatISTDateTime,
  formatISTTime,
  isTodayInIST,
  getElapsedMinutes,
  generateSecureTableToken,
  isValidIndianPinCode,
  isValidIndianPhone,
} from '../../lib/currency';
import {
  collection,
  query,
  where,
  onSnapshot,
  doc,
  updateDoc,
  addDoc,
  deleteDoc,
  getDocs,
  setDoc,
  getDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import {
  LayoutDashboard,
  ChefHat,
  UtensilsCrossed,
  QrCode,
  BarChart3,
  Settings,
  Bell,
  CheckCircle2,
  Clock,
  Check,
  X,
  Plus,
  Trash2,
  Edit2,
  ExternalLink,
  Printer,
  AlertCircle,
  RefreshCw,
  ShoppingBag,
  DollarSign,
  TrendingUp,
  Receipt,
  Eye,
  LogOut,
  Sparkles,
  Coins,
  CloudUpload,
  Save,
  Database,
  Users,
  UserCheck,
  Grid,
  List,
  Layers,
  Search,
  Smartphone,
  CheckCheck,
  History,
  AlertTriangle,
  Ban,
  PackageX,
  PackageCheck,
  Warehouse,
  Boxes,
  CreditCard,
  Lock,
  Zap,
  Shield,
  Copy,
  Building2,
} from 'lucide-react';
import { PrintableQRModal } from '../../components/common/PrintableQRModal';
import { RewardsManager } from '../../components/dashboard/RewardsManager';
import { OrderHistoryTab } from '../../components/dashboard/OrderHistoryTab';
import { Inventory360Manager } from '../../components/dashboard/Inventory360Manager';
import { PhonePeCheckoutModal } from '../../components/payment/PhonePeCheckoutModal';
import { SubscriptionPaymentModal } from '../../components/payment/SubscriptionPaymentModal';
import { getSubscription, enrollSubscription, checkPlanAccess, DEFAULT_SUBSCRIPTION } from '../../lib/subscriptions';
import { PROPOSED_PRICING_PLANS } from '../../lib/pricingPlans';
import { executePostPaymentCoinCredit, executeOrderRefundReversal } from '../../lib/rewards';
import { DEMO_HISTORICAL_ORDERS } from '../../lib/demoData';
import { SubscriptionInfo, PricingPlan } from '../../types';
import { broadcastWaiterEvent } from '../../lib/waiterAlerts';
import { SearchableWaiterSelect } from '../../components/common/SearchableWaiterSelect';
import {
  deleteRestaurantTenant,
  getCachedLocalRestaurants,
  isRestaurantDeleted,
  KNOWN_DUMMY_IDS,
  stripUndefinedFields,
} from '../../lib/tenantManager';
import {
  BranchRecord,
  ServiceCallRecord,
  WaiterStaffProfile,
  assignWaiterToOrderBackend,
  collectCounterPaymentBackend,
  createBranchBackend,
  createCategoryBackend,
  createMenuItemBackend,
  createTableBackend,
  createWaiterBackend,
  deleteMenuItemBackend,
  deleteTableBackend,
  deleteWaiterBackend,
  fetchBranchesBackend,
  fetchCategoriesBackend,
  fetchKitchenConfigBackend,
  fetchMenuItemsBackend,
  fetchOrdersBackend,
  fetchRestaurantDetailsBackend,
  fetchServiceCallsBackend,
  fetchTablesBackend,
  fetchWaitersBackend,
  getAuthToken,
  mapBackendMenuItem,
  mapBackendOrder,
  mapBackendServiceCall,
  markOrderServedBackend,
  regenerateTableQrBackend,
  resolveServiceCallBackend,
  setKitchenPinBackend,
  setMenuItemStockBackend,
  updateMenuItemBackend,
  updateOrderStatusBackend,
  updateRestaurantBackend,
  updateWaiterBackend,
} from '../../lib/api';
import {
  connectFloorSocket,
  RealtimeConnectionStatus,
} from '../../lib/realtime';

const EMPTY_RESTAURANT_TEMPLATE: Restaurant = {
  id: '',
  name: 'No Active Outlet',
  tagline: '',
  ownerId: '',
  ownerEmail: '',
  ownerName: '',
  phone: '',
  address: '',
  city: '',
  state: 'Karnataka',
  pinCode: '',
  currency: 'INR',
  gstPercentage: 5,
  cuisineType: 'Local Business / Multi-Cuisine',
  outletType: 'local_enterprise',
  paymentPolicy: 'hybrid',
  enableWaiterCalling: true,
  isActive: true,
  isDemo: false,
  createdAt: '',
  updatedAt: '',
};

export const RestaurantApp: React.FC = () => {
  const { navigate, search } = useRouter();
  const {
    user,
    userRole,
    isSuperAdmin,
    isDemoUser,
    activeRestaurantId,
    setActiveRestaurantId,
    registerTenantMembership,
    unregisterTenantMembership,
    accessibleTenants,
    signOut,
  } = useAuth();

  const urlParams = useMemo(() => new URLSearchParams(search), [search]);
  const requestedRestaurantId = urlParams.get('restaurantId') || '';

  useEffect(() => {
    if (requestedRestaurantId && requestedRestaurantId !== activeRestaurantId) {
      if (isSuperAdmin || accessibleTenants.some((t) => t.restaurant_id === requestedRestaurantId)) {
        setActiveRestaurantId(requestedRestaurantId);
      }
    }
  }, [requestedRestaurantId, activeRestaurantId, isSuperAdmin, accessibleTenants, setActiveRestaurantId]);

  const [activeTab, setActiveTab] = useState<
    'orders' | 'kitchen' | 'menu' | 'tables' | 'waiters' | 'history' | 'inventory' | 'reports' | 'rewards' | 'settings' | 'subscription'
  >('orders');

  // Subscription state & PhonePe modal
  const [subscription, setSubscription] = useState<SubscriptionInfo>(DEFAULT_SUBSCRIPTION);
  const [isSubPaymentModalOpen, setIsSubPaymentModalOpen] = useState(false);
  const [selectedPlanForUpgrade, setSelectedPlanForUpgrade] = useState<PricingPlan | null>(null);
  const [isDeleteOutletModalOpen, setIsDeleteOutletModalOpen] = useState(false);
  const [deletingOutlet, setDeletingOutlet] = useState(false);

  const [restaurant, setRestaurant] = useState<Restaurant>(() =>
    activeRestaurantId === DEMO_RESTAURANT_ID && !isRestaurantDeleted(DEMO_RESTAURANT_ID)
      ? DEMO_RESTAURANT
      : EMPTY_RESTAURANT_TEMPLATE
  );
  const [orders, setOrders] = useState<Order[]>([]);
  const [categories, setCategories] = useState<Category[]>(() =>
    activeRestaurantId === DEMO_RESTAURANT_ID && !isRestaurantDeleted(DEMO_RESTAURANT_ID)
      ? DEMO_CATEGORIES
      : []
  );
  const [menuItems, setMenuItems] = useState<MenuItem[]>(() =>
    activeRestaurantId === DEMO_RESTAURANT_ID && !isRestaurantDeleted(DEMO_RESTAURANT_ID)
      ? DEMO_MENU_ITEMS
      : []
  );
  const [tables, setTables] = useState<Table[]>(() =>
    activeRestaurantId === DEMO_RESTAURANT_ID && !isRestaurantDeleted(DEMO_RESTAURANT_ID)
      ? DEMO_TABLES
      : []
  );
  const [waiters, setWaiters] = useState<Waiter[]>(() =>
    activeRestaurantId === DEMO_RESTAURANT_ID && !isRestaurantDeleted(DEMO_RESTAURANT_ID)
      ? DEMO_WAITERS
      : []
  );
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [serviceCalls, setServiceCalls] = useState<ServiceCallRecord[]>([]);
  const [wsStatus, setWsStatus] = useState<RealtimeConnectionStatus>('disconnected');
  const [kitchenConfig, setKitchenConfig] = useState<{
    has_kds_pin: boolean;
    kot_print_enabled: boolean;
  }>({ has_kds_pin: false, kot_print_enabled: true });
  const [newKitchenPin, setNewKitchenPin] = useState('');
  const [savingKitchenPin, setSavingKitchenPin] = useState(false);
  const [pendingDeleteConfirm, setPendingDeleteConfirm] = useState<{
    kind: 'menuItem' | 'table' | 'waiter';
    id: string;
    label: string;
  } | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);
  const [pinResetWaiter, setPinResetWaiter] = useState<WaiterStaffProfile | null>(null);
  const [resetPinValue, setResetPinValue] = useState('');
  const [savingWaiterPin, setSavingWaiterPin] = useState(false);
  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchCode, setNewBranchCode] = useState('');
  const [newBranchPhone, setNewBranchPhone] = useState('');
  const [newBranchAddress, setNewBranchAddress] = useState('');

  // Combined historical orders (Live orders + Demo historical orders only for demo restaurant)
  const allHistoryOrders = useMemo(() => {
    if (activeRestaurantId !== DEMO_RESTAURANT_ID) {
      return orders;
    }
    const liveIds = new Set(orders.map((o) => o.id));
    const nonDuplicatedDemo = DEMO_HISTORICAL_ORDERS.filter((o) => !liveIds.has(o.id));
    return [...orders, ...nonDuplicatedDemo];
  }, [orders, activeRestaurantId]);

  // View modes
  const [ordersViewMode, setOrdersViewMode] = useState<'list' | 'cards'>('list');
  const [kdsViewMode, setKdsViewMode] = useState<'tickets' | 'horizontal_list' | 'bulk_prep'>('tickets');
  const [menuViewMode, setMenuViewMode] = useState<'horizontal_list' | 'grid'>('horizontal_list');
  const [menuSearchQuery, setMenuSearchQuery] = useState('');
  const [menuActiveCategoryFilter, setMenuActiveCategoryFilter] = useState('all');

  // Waiter modal & payment states
  const [isWaiterModalOpen, setIsWaiterModalOpen] = useState(false);
  const [newWaiterName, setNewWaiterName] = useState('');
  const [newWaiterPhone, setNewWaiterPhone] = useState('');
  const [newWaiterCode, setNewWaiterCode] = useState('');
  const [newWaiterPin, setNewWaiterPin] = useState('1234');
  const [newWaiterSection, setNewWaiterSection] = useState('Main Dining Hall');
  const [selectedOrderForWaiterPayment, setSelectedOrderForWaiterPayment] = useState<Order | null>(null);
  const [isWaiterPhonePeModalOpen, setIsWaiterPhonePeModalOpen] = useState(false);

  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [selectedTableForQR, setSelectedTableForQR] = useState<Table | null>(null);
  const [isQRModalOpen, setIsQRModalOpen] = useState(false);

  // Menu item modal state
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemCatId, setItemCatId] = useState('');
  const [itemPriceRupees, setItemPriceRupees] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemIsVeg, setItemIsVeg] = useState(true);
  const [itemIsSpicy, setItemIsSpicy] = useState(false);
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [itemIsAvailable, setItemIsAvailable] = useState(true);
  const [itemIsLowStock, setItemIsLowStock] = useState(false);
  const [itemStockCount, setItemStockCount] = useState('5');

  // KDS Live 86 Search and Quick Bar state
  const [kdsSearch86Query, setKdsSearch86Query] = useState('');
  const [isKds86BarExpanded, setIsKds86BarExpanded] = useState(false);

  // Table modal state
  const [isTableModalOpen, setIsTableModalOpen] = useState(false);
  const [newTableNumber, setNewTableNumber] = useState('');
  const [newTableCapacity, setNewTableCapacity] = useState('4');
  const [newTableSection, setNewTableSection] = useState('Main Dining Hall');

  // Category modal state
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  // Rejection modal
  const [rejectingOrderId, setRejectingOrderId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('Kitchen busy / Out of ingredients');

  const [actionNotice, setActionNotice] = useState<string>('');

  const showNotice = (msg: string) => {
    setActionNotice(msg);
    setTimeout(() => setActionNotice(''), 4000);
  };

  const [isSyncing, setIsSyncing] = useState(false);

  // Real-time Orders, Service Calls & Inventory Events (FastAPI WebSocket primary + fallback polling + Firestore listener)
  useEffect(() => {
    if (!activeRestaurantId || isRestaurantDeleted(activeRestaurantId)) {
      setOrders([]);
      setServiceCalls([]);
      setWsStatus('disconnected');
      return;
    }

    let cancelled = false;
    let disposeSocket: (() => void) | null = null;
    let liveWsConnected = false;

    const refreshBackendLiveFloor = async () => {
      try {
        const [backendOrders, backendCalls] = await Promise.all([
          fetchOrdersBackend(activeRestaurantId),
          fetchServiceCallsBackend(activeRestaurantId, true).catch(() => null),
        ]);
        if (!cancelled) {
          backendOrders.sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
          setOrders(backendOrders);
          if (backendCalls) {
            setServiceCalls(backendCalls);
          }
        }
      } catch {
        // Firestore listener below keeps orders hydrated when backend is unreachable
      }
    };

    refreshBackendLiveFloor();

    const initSocket = async () => {
      const token = await getAuthToken();
      if (cancelled || !token) return;
      disposeSocket = connectFloorSocket({
        restaurantId: activeRestaurantId,
        token,
        channel: 'dashboard',
        onStatusChange: (status) => {
          liveWsConnected = status === 'connected';
          if (!cancelled) setWsStatus(status);
        },
        onReconnect: () => {
          refreshBackendLiveFloor();
        },
        onEvent: (evt) => {
          if (cancelled) return;
          if (evt.event === 'order:created' || evt.event === 'order:updated' || evt.event === 'order:ready') {
            const rawOrder = evt.data?.order || evt.data;
            if (rawOrder?.id) {
              const mapped = mapBackendOrder(rawOrder);
              setOrders((prev) => {
                const exists = prev.some((o) => o.id === mapped.id);
                const next = exists
                  ? prev.map((o) => (o.id === mapped.id ? mapped : o))
                  : [mapped, ...prev];
                return next.sort(
                  (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
                );
              });
              if (evt.event === 'order:created') {
                showNotice(`New order #${mapped.orderNumber} from ${mapped.tableNumber}`);
              }
            }
          } else if (evt.event === 'service_call:created') {
            const rawCall = evt.data?.service_call || evt.data;
            if (rawCall) {
              const call = mapBackendServiceCall(rawCall);
              setServiceCalls((prev) => {
                if (prev.some((c) => c.id === call.id)) return prev;
                return [call, ...prev];
              });
              showNotice(`Table ${call.tableNumber} requested ${String(call.serviceType).toUpperCase()}`);
            }
          } else if (evt.event === 'service_call:resolved') {
            const callId = evt.data?.call_id || evt.data?.id;
            if (callId) {
              setServiceCalls((prev) => prev.filter((c) => c.id !== callId && c.callId !== callId));
            }
          } else if (evt.event === 'menu:stock_updated') {
            const rawItem = evt.data?.menu_item;
            if (rawItem?.id) {
              const mappedItem = mapBackendMenuItem(rawItem);
              setMenuItems((prev) => {
                const next = prev.map((m) => (m.id === mappedItem.id ? mappedItem : m));
                localStorage.setItem(`vsw_menu_items_${activeRestaurantId}`, JSON.stringify(next));
                return next;
              });
              if (evt.data?.auto_86) {
                showNotice(`Auto-86: "${mappedItem.name}" marked unavailable due to stockout.`);
              }
            } else {
              fetchMenuItemsBackend(activeRestaurantId)
                .then((fresh) => {
                  if (!cancelled) {
                    setMenuItems(fresh);
                    localStorage.setItem(`vsw_menu_items_${activeRestaurantId}`, JSON.stringify(fresh));
                  }
                })
                .catch(() => {});
            }
          } else if (evt.event === 'inventory:kot_deducted') {
            const ordNum = evt.data?.order_number ? `#${evt.data.order_number} ` : '';
            const count = evt.data?.deducted_count;
            showNotice(`KOT ${ordNum}auto-deducted ${count ?? ''} raw material(s) from Inventory.`);
          } else if (evt.event === 'inventory:low_stock_alert') {
            const matName = evt.data?.material_name || evt.data?.name || 'Ingredient';
            showNotice(`Low inventory alert: ${matName} reached reorder threshold.`);
          }
        },
      });
    };

    initSocket();

    const pollId = window.setInterval(() => {
      if (!liveWsConnected) {
        refreshBackendLiveFloor();
      }
    }, 6000);

    const ordersQuery = query(
      collection(db, 'orders'),
      where('restaurantId', '==', activeRestaurantId)
    );

    const unsubscribe = onSnapshot(
      ordersQuery,
      (snapshot) => {
        const loadedOrders = snapshot.docs.map(
          (d) => ({ id: d.id, ...d.data() } as Order)
        );
        loadedOrders.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setOrders((prev) => {
          if (prev.length === 0) return loadedOrders;
          const byId = new Map<string, Order>();
          loadedOrders.forEach((o) => byId.set(o.id, o));
          prev.forEach((o) => byId.set(o.id, o));
          return Array.from(byId.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        });
      },
      (err) => {
        if (err?.name === 'AbortError' || err?.message?.includes?.('signal is aborted') || err?.message?.includes?.('aborted')) {
          return;
        }
        console.warn('Realtime orders snapshot listener info:', err.message);
      }
    );

    return () => {
      cancelled = true;
      disposeSocket?.();
      window.clearInterval(pollId);
      unsubscribe();
    };
  }, [activeRestaurantId]);

  // Load Menu, Categories, Tables, Branches, and Restaurant Profile from FastAPI/PostgreSQL + Firestore fallback
  useEffect(() => {
    if (!activeRestaurantId || isRestaurantDeleted(activeRestaurantId)) {
      const localList = getCachedLocalRestaurants(false);
      if (localList.length > 0) {
        setActiveRestaurantId(localList[0].id);
      } else {
        setRestaurant(EMPTY_RESTAURANT_TEMPLATE);
        setCategories([]);
        setMenuItems([]);
        setTables([]);
        setWaiters([]);
        setBranches([]);
      }
      return;
    }

    // 1. Load local cache immediately for instantaneous UI response
    const cachedRest = localStorage.getItem(`vsw_restaurant_${activeRestaurantId}`);
    const cachedCats = localStorage.getItem(`vsw_categories_${activeRestaurantId}`);
    const cachedItems = localStorage.getItem(`vsw_menu_items_${activeRestaurantId}`);
    const cachedTables = localStorage.getItem(`vsw_tables_${activeRestaurantId}`);

    const isDemoTenant =
      activeRestaurantId === DEMO_RESTAURANT_ID && !isRestaurantDeleted(DEMO_RESTAURANT_ID);

    if (cachedRest) {
      try {
        const parsed = JSON.parse(cachedRest);
        if (parsed?.name) setRestaurant(parsed);
      } catch {}
    } else if (isDemoTenant) {
      setRestaurant(DEMO_RESTAURANT);
    } else {
      setRestaurant({
        ...EMPTY_RESTAURANT_TEMPLATE,
        id: activeRestaurantId,
        name: 'Loading Outlet...',
        isDemo: false,
      });
    }

    if (cachedCats) {
      try {
        const parsed = JSON.parse(cachedCats);
        if (Array.isArray(parsed)) setCategories(parsed);
      } catch {}
    } else {
      setCategories(isDemoTenant ? DEMO_CATEGORIES : []);
    }

    if (cachedItems) {
      try {
        const parsed = JSON.parse(cachedItems);
        if (Array.isArray(parsed)) setMenuItems(parsed);
      } catch {}
    } else {
      setMenuItems(isDemoTenant ? DEMO_MENU_ITEMS : []);
    }

    if (cachedTables) {
      try {
        const parsed = JSON.parse(cachedTables);
        if (Array.isArray(parsed)) setTables(parsed);
      } catch {}
    } else {
      setTables(isDemoTenant ? DEMO_TABLES : []);
    }

    const cachedWaiters = localStorage.getItem(`vsw_waiters_${activeRestaurantId}`);
    if (cachedWaiters) {
      try {
        const parsed = JSON.parse(cachedWaiters);
        if (Array.isArray(parsed)) setWaiters(parsed);
      } catch {}
    } else {
      setWaiters(isDemoTenant ? DEMO_WAITERS : []);
    }

    let cancelled = false;

    // 2. Fetch authoritative data from FastAPI/PostgreSQL, falling back to Firestore if needed
    async function loadData() {
      try {
        const subData = await getSubscription(activeRestaurantId);
        if (!cancelled) setSubscription(subData);
      } catch {}

      try {
        const [restData, branchList, cats, items, tbls, backendWaiters, backendCalls, kdsCfg] =
          await Promise.all([
            fetchRestaurantDetailsBackend(activeRestaurantId),
            fetchBranchesBackend(activeRestaurantId).catch(() => []),
            fetchCategoriesBackend(activeRestaurantId),
            fetchMenuItemsBackend(activeRestaurantId),
            fetchTablesBackend(activeRestaurantId),
            fetchWaitersBackend(activeRestaurantId).catch(() => null),
            fetchServiceCallsBackend(activeRestaurantId, true).catch(() => null),
            fetchKitchenConfigBackend(activeRestaurantId).catch(() => null),
          ]);
        if (cancelled) return;

        setRestaurant(restData);
        localStorage.setItem(`vsw_restaurant_${activeRestaurantId}`, JSON.stringify(restData));

        setBranches(branchList);

        const sortedCats = [...cats].sort((a, b) => a.sortOrder - b.sortOrder);
        setCategories(sortedCats);
        localStorage.setItem(`vsw_categories_${activeRestaurantId}`, JSON.stringify(sortedCats));

        setMenuItems(items);
        localStorage.setItem(`vsw_menu_items_${activeRestaurantId}`, JSON.stringify(items));

        setTables(tbls);
        localStorage.setItem(`vsw_tables_${activeRestaurantId}`, JSON.stringify(tbls));

        if (backendWaiters) {
          setWaiters(backendWaiters);
          localStorage.setItem(`vsw_waiters_${activeRestaurantId}`, JSON.stringify(backendWaiters));
        }
        if (backendCalls) {
          setServiceCalls(backendCalls);
        }
        if (kdsCfg) {
          setKitchenConfig({
            has_kds_pin: Boolean(kdsCfg.has_kds_pin),
            kot_print_enabled: kdsCfg.kot_print_enabled ?? true,
          });
        }
        return;
      } catch (backendErr: any) {
        console.warn('Backend outlet load notice, trying Firestore:', backendErr?.message || backendErr);
      }

      try {
        const restDoc = await getDoc(doc(db, 'restaurants', activeRestaurantId));
        if (restDoc.exists() && !cancelled) {
          const restData = { id: restDoc.id, ...restDoc.data() } as Restaurant;
          setRestaurant(restData);
          localStorage.setItem(`vsw_restaurant_${activeRestaurantId}`, JSON.stringify(restData));
        }

        const catSnapshot = await getDocs(
          query(collection(db, 'categories'), where('restaurantId', '==', activeRestaurantId))
        );
        if (!catSnapshot.empty && !cancelled) {
          const cats = catSnapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Category));
          cats.sort((a, b) => a.sortOrder - b.sortOrder);
          setCategories(cats);
          localStorage.setItem(`vsw_categories_${activeRestaurantId}`, JSON.stringify(cats));
        }

        const itemSnapshot = await getDocs(
          query(collection(db, 'menuItems'), where('restaurantId', '==', activeRestaurantId))
        );
        if (!itemSnapshot.empty && !cancelled) {
          const items = itemSnapshot.docs.map((d) => ({ id: d.id, ...d.data() } as MenuItem));
          setMenuItems(items);
          localStorage.setItem(`vsw_menu_items_${activeRestaurantId}`, JSON.stringify(items));
        }

        const tableSnapshot = await getDocs(
          query(collection(db, 'tables'), where('restaurantId', '==', activeRestaurantId))
        );
        if (!tableSnapshot.empty && !cancelled) {
          const tbls = tableSnapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Table));
          setTables(tbls);
          localStorage.setItem(`vsw_tables_${activeRestaurantId}`, JSON.stringify(tbls));
        }

        const waiterSnapshot = await getDocs(
          query(collection(db, 'waiters'), where('restaurantId', '==', activeRestaurantId))
        );
        if (!waiterSnapshot.empty && !cancelled) {
          const wtrs = waiterSnapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Waiter));
          setWaiters(wtrs);
          localStorage.setItem(`vsw_waiters_${activeRestaurantId}`, JSON.stringify(wtrs));
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError' && !err?.message?.includes?.('signal is aborted')) {
          console.warn('Data load info from Firestore:', err?.message || err);
        }
      }
    }
    loadData();
    return () => {
      cancelled = true;
    };
  }, [activeRestaurantId]);

  // Order status transitions
  const updateOrderStatus = async (orderId: string, newStatus: OrderStatus) => {
    const updatedAt = new Date().toISOString();
    const target = orders.find((o) => o.id === orderId);
    if (target) {
      const updatedOrder: Order = { ...target, status: newStatus, updatedAt };
      broadcastWaiterEvent({
        type: newStatus === 'ready' ? 'ORDER_READY' : 'ORDER_UPDATED',
        restaurantId: activeRestaurantId,
        order: updatedOrder,
      });
    }

    try {
      const updated = await updateOrderStatusBackend(orderId, newStatus);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      try {
        await updateDoc(doc(db, 'orders', orderId), { status: newStatus, updatedAt });
      } catch {}
      showNotice(`Order updated to: ${newStatus.toUpperCase()}`);
    } catch (err: any) {
      try {
        await updateDoc(doc(db, 'orders', orderId), { status: newStatus, updatedAt });
      } catch {}
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: newStatus, updatedAt } : o))
      );
      showNotice(`Order updated to: ${newStatus.toUpperCase()}`);
    }
  };

  const handleRejectOrder = async () => {
    if (!rejectingOrderId) return;
    const targetOrder = orders.find((o) => o.id === rejectingOrderId);
    try {
      const updated = await updateOrderStatusBackend(rejectingOrderId, 'rejected', {
        cancellation_reason: rejectionReason,
      });
      setOrders((prev) => prev.map((o) => (o.id === rejectingOrderId ? updated : o)));
      try {
        await updateDoc(doc(db, 'orders', rejectingOrderId), {
          status: 'rejected',
          cancellationReason: rejectionReason,
          updatedAt: new Date().toISOString(),
        });
      } catch {}
      showNotice('Order has been rejected.');
    } catch {
      try {
        await updateDoc(doc(db, 'orders', rejectingOrderId), {
          status: 'rejected',
          cancellationReason: rejectionReason,
          updatedAt: new Date().toISOString(),
        });
      } catch {}
      setOrders((prev) =>
        prev.map((o) =>
          o.id === rejectingOrderId
            ? { ...o, status: 'rejected', cancellationReason: rejectionReason }
            : o
        )
      );
      showNotice('Order has been rejected.');
    }

    // If customer had redeemed coins on this order, reverse and restore them
    if (targetOrder) {
      try {
        await executeOrderRefundReversal(targetOrder, rejectionReason);
      } catch (revErr) {
        console.warn('Coin reversal notice:', revErr);
      }
    }

    setRejectingOrderId(null);
  };

  const handleMarkPaymentCollected = async (orderId: string) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    try {
      await collectCounterPaymentBackend({
        order_id: orderId,
        restaurant_id: activeRestaurantId,
        amount_paise: targetOrder?.totalPaise || 0,
        payment_method: 'counter_cash',
      });
    } catch {}

    try {
      await updateDoc(doc(db, 'orders', orderId), {
        paymentStatus: 'counter_collected',
        updatedAt: new Date().toISOString(),
      });
    } catch {}

    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, paymentStatus: 'counter_collected' } : o
      )
    );
    showNotice('Payment marked as Counter Collected.');

    // Trigger authoritative post-payment coin crediting to customer wallet
    if (targetOrder) {
      const orderToCredit: Order = {
        ...targetOrder,
        paymentStatus: 'counter_collected',
      };
      try {
        const creditResult = await executePostPaymentCoinCredit(orderToCredit, 'counter_staff');
        if (creditResult.credited) {
          showNotice(`Payment collected! +${creditResult.coinsAwarded} reward coins credited to customer wallet.`);
        }
      } catch (rewardErr) {
        console.warn('Post-payment coin credit notice:', rewardErr);
      }
    }
  };

  // Sync and Seed All Data to Firestore
  const handleSyncAllToFirestore = async () => {
    if (!activeRestaurantId) return;
    setIsSyncing(true);
    try {
      // 1. Save restaurant doc
      const cleanRestPayload = stripUndefinedFields({
        ...restaurant,
        id: activeRestaurantId,
        currency: 'INR' as const,
        isDemo: KNOWN_DUMMY_IDS.has(activeRestaurantId) ? Boolean(restaurant.isDemo) : false,
        updatedAt: new Date().toISOString(),
      });
      await setDoc(doc(db, 'restaurants', activeRestaurantId), cleanRestPayload, { merge: true });
      localStorage.setItem(`vsw_restaurant_${activeRestaurantId}`, JSON.stringify(restaurant));

      // 2. Save categories
      for (const cat of categories) {
        await setDoc(
          doc(db, 'categories', cat.id),
          stripUndefinedFields({ ...cat, restaurantId: activeRestaurantId }),
          { merge: true }
        );
      }
      localStorage.setItem(`vsw_categories_${activeRestaurantId}`, JSON.stringify(categories));

      // 3. Save menu items with integer paise
      for (const it of menuItems) {
        await setDoc(
          doc(db, 'menuItems', it.id),
          stripUndefinedFields({
            ...it,
            restaurantId: activeRestaurantId,
            pricePaise: Math.round(it.pricePaise),
            updatedAt: new Date().toISOString(),
          }),
          { merge: true }
        );
      }
      localStorage.setItem(`vsw_menu_items_${activeRestaurantId}`, JSON.stringify(menuItems));

      // 4. Save tables
      for (const tbl of tables) {
        await setDoc(
          doc(db, 'tables', tbl.id),
          stripUndefinedFields({ ...tbl, restaurantId: activeRestaurantId }),
          { merge: true }
        );
      }
      localStorage.setItem(`vsw_tables_${activeRestaurantId}`, JSON.stringify(tables));

      showNotice('✅ All restaurant data, dishes, categories, and tables synchronized to database!');
    } catch (err: any) {
      console.warn('Sync notice:', err?.message || err);
      // Ensure locally cached regardless
      localStorage.setItem(`vsw_restaurant_${activeRestaurantId}`, JSON.stringify(restaurant));
      localStorage.setItem(`vsw_categories_${activeRestaurantId}`, JSON.stringify(categories));
      localStorage.setItem(`vsw_menu_items_${activeRestaurantId}`, JSON.stringify(menuItems));
      localStorage.setItem(`vsw_tables_${activeRestaurantId}`, JSON.stringify(tables));
      showNotice('Data synchronized locally.');
    } finally {
      setIsSyncing(false);
    }
  };

  // Save Restaurant / Local Enterprise Profile Settings
  const handleSaveRestaurantSettings = async () => {
    if (!activeRestaurantId) return;
    if (!restaurant.name.trim()) {
      showNotice('Business / Outlet name cannot be empty.');
      return;
    }

    const cleanGst = Number.isFinite(Number(restaurant.gstPercentage))
      ? Number(restaurant.gstPercentage)
      : 5;

    let savedRest: Restaurant = {
      ...restaurant,
      id: activeRestaurantId,
      name: restaurant.name.trim(),
      ownerId: restaurant.ownerId || user?.uid || 'local_enterprise_owner',
      currency: 'INR',
      gstPercentage: cleanGst,
      isDemo: false,
      updatedAt: new Date().toISOString(),
    };

    try {
      savedRest = await updateRestaurantBackend(activeRestaurantId, {
        name: savedRest.name,
        tagline: savedRest.tagline?.trim() || undefined,
        phone: savedRest.phone?.trim() || undefined,
        address: savedRest.address?.trim() || undefined,
        city: savedRest.city?.trim() || undefined,
        state: savedRest.state?.trim() || undefined,
        pin_code: savedRest.pinCode?.trim() || undefined,
        gst_percentage: cleanGst,
        gstin: savedRest.gstin?.trim() || undefined,
        fssai_license: savedRest.fssaiLicense?.trim() || undefined,
        cuisine_type: savedRest.cuisineType?.trim() || undefined,
        outlet_type: savedRest.outletType || undefined,
        phonepe_upi_vpa: savedRest.phonePeUpiVpa?.trim() || undefined,
        phonepe_merchant_id: savedRest.phonePeMerchantId?.trim() || undefined,
        payment_policy: savedRest.paymentPolicy || 'hybrid',
        enable_waiter_calling: savedRest.enableWaiterCalling !== false,
      });
    } catch (backendErr: any) {
      if (backendErr?.status === 403 || backendErr?.status === 422) {
        showNotice(backendErr.message);
        return;
      }
      console.warn('Backend profile save notice:', backendErr?.message || backendErr);
    }

    try {
      await setDoc(doc(db, 'restaurants', activeRestaurantId), stripUndefinedFields(savedRest), {
        merge: true,
      });
    } catch {}

    setRestaurant(savedRest);
    localStorage.setItem(`vsw_restaurant_${activeRestaurantId}`, JSON.stringify(savedRest));
    registerTenantMembership(activeRestaurantId, savedRest.name);
    showNotice('✅ Local Business / Enterprise profile and UPI settings saved!');
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRestaurantId || !newBranchName.trim() || !newBranchCode.trim()) return;
    try {
      const created = await createBranchBackend(activeRestaurantId, {
        name: newBranchName.trim(),
        branch_code: newBranchCode.trim().toUpperCase(),
        phone: (newBranchPhone.trim() || restaurant.phone || '9845000000').trim(),
        address: (newBranchAddress.trim() || restaurant.address || restaurant.city || 'Main Street').trim(),
      });
      setBranches((prev) => [...prev, created]);
      setIsBranchModalOpen(false);
      setNewBranchName('');
      setNewBranchCode('');
      setNewBranchPhone('');
      setNewBranchAddress('');
      showNotice(`✅ Branch "${created.name}" (${created.branchCode}) added.`);
    } catch (err: any) {
      showNotice(err?.message || 'Could not create branch.');
    }
  };

  // Delete current dummy or unused outlet cleanly
  const handleDeleteCurrentOutlet = async () => {
    if (!activeRestaurantId) return;
    setDeletingOutlet(true);
    try {
      const deletedId = activeRestaurantId;
      const deletedName = restaurant.name || deletedId;
      await deleteRestaurantTenant(deletedId);
      unregisterTenantMembership(deletedId);
      setIsDeleteOutletModalOpen(false);
      const remaining = getCachedLocalRestaurants(false).filter((r) => r.id !== deletedId);
      if (remaining.length > 0) {
        setActiveRestaurantId(remaining[0].id);
        showNotice(`Removed "${deletedName}". Switched to ${remaining[0].name}.`);
      } else {
        setRestaurant(EMPTY_RESTAURANT_TEMPLATE);
        setCategories([]);
        setMenuItems([]);
        setTables([]);
        setWaiters([]);
        showNotice(`Removed "${deletedName}". Register your local business to continue.`);
      }
    } finally {
      setDeletingOutlet(false);
    }
  };

  // Menu items Inventory & Stock Management CRUD
  const handleSetItemStockStatus = async (
    itemId: string,
    status: 'in_stock' | 'low_stock' | 'out_of_stock',
    customCount?: number
  ) => {
    const isAvailable = status !== 'out_of_stock';
    const isLowStock = status === 'low_stock';
    const target = menuItems.find((i) => i.id === itemId);
    const dishName = target ? target.name : 'Dish';

    const stockCountValue = isLowStock
      ? customCount !== undefined
        ? customCount
        : target?.stockCount || 5
      : undefined;

    let canonicalItem: MenuItem | null = null;
    try {
      canonicalItem = await setMenuItemStockBackend(itemId, status, stockCountValue);
    } catch (err: any) {
      if (err?.status === 403) {
        showNotice(err.message);
        return;
      }
    }

    const patch: any = {
      isAvailable,
      isLowStock,
      updatedAt: new Date().toISOString(),
    };
    if (stockCountValue !== undefined) {
      patch.stockCount = stockCountValue;
    }

    try {
      await setDoc(doc(db, 'menuItems', itemId), patch, { merge: true });
    } catch {}

    const updated = menuItems.map((i) => {
      if (i.id === itemId) {
        return (
          canonicalItem || {
            ...i,
            isAvailable,
            isLowStock,
            stockCount: stockCountValue,
          }
        );
      }
      return i;
    });

    setMenuItems(updated);
    localStorage.setItem(`vsw_menu_items_${activeRestaurantId}`, JSON.stringify(updated));

    if (status === 'out_of_stock') {
      showNotice(`🛑 "${dishName}" marked OUT OF STOCK (86'd) globally. Customer menus updated.`);
    } else if (status === 'low_stock') {
      showNotice(`⚠️ "${dishName}" highlighted as LOW STOCK (${stockCountValue} portions remaining).`);
    } else {
      showNotice(`✅ "${dishName}" restored to IN STOCK.`);
    }
  };

  // Toggle availability: cycles in_stock -> low_stock (highlighted) -> out_of_stock -> in_stock
  const handleToggleItemAvailability = async (itemId: string, currentItem: MenuItem) => {
    let nextStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
    if (!currentItem.isAvailable) {
      nextStatus = 'in_stock';
    } else if (!currentItem.isLowStock) {
      nextStatus = 'low_stock';
    } else {
      nextStatus = 'out_of_stock';
    }
    await handleSetItemStockStatus(itemId, nextStatus);
  };

  // Bulk update availability / stock status for all dishes in a menu category
  const handleBulkCategoryMenuStock = async (
    categoryId: string,
    status: 'in_stock' | 'low_stock' | 'out_of_stock'
  ) => {
    const targetItems = menuItems.filter((i) => i.categoryId === categoryId);
    if (targetItems.length === 0) return;

    const catName = categories.find((c) => c.id === categoryId)?.name || 'Category';
    const isAvailable = status !== 'out_of_stock';
    const isLowStock = status === 'low_stock';
    const nowIso = new Date().toISOString();

    await Promise.allSettled(
      targetItems.map((i) =>
        setMenuItemStockBackend(
          i.id,
          status,
          isLowStock ? i.stockCount || 5 : undefined
        )
      )
    );

    const updated = menuItems.map((i) => {
      if (i.categoryId !== categoryId) return i;
      return {
        ...i,
        isAvailable,
        isLowStock,
        stockCount: isLowStock ? i.stockCount || 5 : undefined,
      };
    });

    setMenuItems(updated);
    localStorage.setItem(`vsw_menu_items_${activeRestaurantId}`, JSON.stringify(updated));

    await Promise.allSettled(
      targetItems.map((i) => {
        const patch: Record<string, unknown> = {
          isAvailable,
          isLowStock,
          updatedAt: nowIso,
        };
        if (isLowStock) {
          patch.stockCount = i.stockCount || 5;
        }
        return setDoc(doc(db, 'menuItems', i.id), patch, { merge: true });
      })
    );

    const label =
      status === 'in_stock'
        ? 'In Stock'
        : status === 'low_stock'
        ? 'Low Stock'
        : "Out of Stock (86'd)";
    showNotice(`Updated all ${targetItems.length} dishes in "${catName}" to ${label}.`);
  };

  const handleSaveMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const paise = rupeesToPaise(itemPriceRupees);
    if (!itemName.trim() || paise <= 0) return;

    const targetCategoryId = itemCatId || categories[0]?.id || 'cat_south_indian';
    const parsedStockCount = itemIsLowStock ? parseInt(itemStockCount, 10) || 5 : undefined;

    if (editingItem) {
      let updated: MenuItem = {
        ...editingItem,
        name: itemName.trim(),
        categoryId: targetCategoryId,
        pricePaise: paise,
        description: itemDesc.trim(),
        isVeg: itemIsVeg,
        isSpicy: itemIsSpicy,
        isAvailable: itemIsAvailable,
        isLowStock: itemIsLowStock,
        stockCount: parsedStockCount,
        imageUrl: itemImageUrl.trim(),
        updatedAt: new Date().toISOString(),
      };
      try {
        updated = await updateMenuItemBackend(editingItem.id, {
          category_id: targetCategoryId,
          name: updated.name,
          description: updated.description,
          price_paise: paise,
          is_veg: itemIsVeg,
          is_spicy: itemIsSpicy,
          is_available: itemIsAvailable,
          is_low_stock: itemIsLowStock,
          stock_count: parsedStockCount ?? null,
          image_url: updated.imageUrl || undefined,
        });
      } catch (err: any) {
        if (err?.status === 403 || err?.status === 422) {
          showNotice(err.message);
          return;
        }
      }
      try {
        await setDoc(doc(db, 'menuItems', updated.id), stripUndefinedFields(updated), { merge: true });
      } catch {}
      const updatedList = menuItems.map((i) => (i.id === editingItem.id ? updated : i));
      setMenuItems(updatedList);
      localStorage.setItem(`vsw_menu_items_${activeRestaurantId}`, JSON.stringify(updatedList));
      showNotice(`Dish "${updated.name}" updated (${formatPaise(updated.pricePaise)}).`);
    } else {
      const resolvedImage =
        itemImageUrl.trim() ||
        'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80';
      let newItem: MenuItem = {
        id: `item_${Date.now()}`,
        restaurantId: activeRestaurantId,
        categoryId: targetCategoryId,
        name: itemName.trim(),
        pricePaise: paise,
        description: itemDesc.trim(),
        isVeg: itemIsVeg,
        isSpicy: itemIsSpicy,
        isAvailable: itemIsAvailable,
        isLowStock: itemIsLowStock,
        stockCount: parsedStockCount,
        imageUrl: resolvedImage,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      try {
        newItem = await createMenuItemBackend({
          restaurant_id: activeRestaurantId,
          category_id: targetCategoryId,
          name: newItem.name,
          description: newItem.description,
          price_paise: paise,
          is_veg: itemIsVeg,
          is_spicy: itemIsSpicy,
          is_available: itemIsAvailable,
          is_low_stock: itemIsLowStock,
          stock_count: parsedStockCount ?? null,
          image_url: resolvedImage,
        });
      } catch (err: any) {
        if (err?.status === 403 || err?.status === 422) {
          showNotice(err.message);
          return;
        }
      }
      try {
        await setDoc(doc(db, 'menuItems', newItem.id), stripUndefinedFields(newItem), { merge: true });
      } catch {}
      const updatedList = [...menuItems, newItem];
      setMenuItems(updatedList);
      localStorage.setItem(`vsw_menu_items_${activeRestaurantId}`, JSON.stringify(updatedList));
      showNotice(`New dish "${newItem.name}" added to menu.`);
    }

    setIsItemModalOpen(false);
    setEditingItem(null);
    setItemName('');
    setItemPriceRupees('');
    setItemDesc('');
    setItemImageUrl('');
    setItemIsAvailable(true);
    setItemIsLowStock(false);
    setItemStockCount('5');
  };

  const handleDeleteMenuItem = (itemId: string) => {
    const target = menuItems.find((i) => i.id === itemId);
    setPendingDeleteConfirm({
      kind: 'menuItem',
      id: itemId,
      label: target?.name || 'Menu Item',
    });
  };

  // Add Table
  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableNumber.trim()) return;

    let newTable: Table = {
      id: `tbl_${Date.now()}`,
      restaurantId: activeRestaurantId,
      tableNumber: newTableNumber.trim(),
      capacity: parseInt(newTableCapacity, 10) || 4,
      section: newTableSection.trim(),
      qrToken: generateSecureTableToken(),
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    try {
      newTable = await createTableBackend({
        restaurant_id: activeRestaurantId,
        branch_id: branches[0]?.id,
        table_number: newTable.tableNumber,
        capacity: newTable.capacity,
        section: newTable.section,
      });
    } catch (err: any) {
      if (err?.status === 403 || err?.status === 422) {
        showNotice(err.message);
        return;
      }
    }

    try {
      await setDoc(doc(db, 'tables', newTable.id), stripUndefinedFields(newTable), { merge: true });
    } catch {}
    const updated = [...tables, newTable];
    setTables(updated);
    localStorage.setItem(`vsw_tables_${activeRestaurantId}`, JSON.stringify(updated));
    setIsTableModalOpen(false);
    setNewTableNumber('');
    showNotice('New table registered with unique QR token.');
  };

  const handleRegenerateTableQr = async (tableId: string) => {
    try {
      const updatedTbl = await regenerateTableQrBackend(tableId);
      const updated = tables.map((t) => (t.id === tableId ? updatedTbl : t));
      setTables(updated);
      localStorage.setItem(`vsw_tables_${activeRestaurantId}`, JSON.stringify(updated));
      try {
        await setDoc(doc(db, 'tables', tableId), stripUndefinedFields(updatedTbl), { merge: true });
      } catch {}
      showNotice(`QR token rotated for ${updatedTbl.tableNumber}. Old QR standees are now revoked.`);
    } catch (err: any) {
      showNotice(err?.message || 'Could not regenerate QR token.');
    }
  };

  const handleDeleteTable = (tableId: string) => {
    const target = tables.find((t) => t.id === tableId);
    setPendingDeleteConfirm({
      kind: 'table',
      id: tableId,
      label: target?.tableNumber || 'Table',
    });
  };

  // Add Category
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;

    let newCat: Category = {
      id: `cat_${Date.now()}`,
      restaurantId: activeRestaurantId,
      name: newCategoryName.trim(),
      sortOrder: categories.length + 1,
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    try {
      newCat = await createCategoryBackend({
        restaurant_id: activeRestaurantId,
        name: newCat.name,
        sort_order: newCat.sortOrder,
      });
    } catch (err: any) {
      if (err?.status === 403 || err?.status === 422) {
        showNotice(err.message);
        return;
      }
    }

    try {
      await setDoc(doc(db, 'categories', newCat.id), stripUndefinedFields(newCat), { merge: true });
    } catch {}
    const updated = [...categories, newCat];
    setCategories(updated);
    localStorage.setItem(`vsw_categories_${activeRestaurantId}`, JSON.stringify(updated));
    setIsCategoryModalOpen(false);
    setNewCategoryName('');
    showNotice('New menu category created.');
  };

  // Waiter & Table Service Actions (FastAPI/PostgreSQL primary + Firestore fallback)
  const handleAssignWaiterToOrder = async (orderId: string, waiterId: string) => {
    const selectedWaiter = waiters.find((w) => w.id === waiterId);
    let waiterName = selectedWaiter ? selectedWaiter.name : '';
    const updatedAt = new Date().toISOString();

    if (waiterId) {
      try {
        const res = await assignWaiterToOrderBackend(orderId, waiterId);
        if (res?.assigned_waiter_name) waiterName = res.assigned_waiter_name;
      } catch (err: any) {
        if (err?.status === 403 || err?.status === 422) {
          showNotice(err.message);
          return;
        }
      }
    }

    try {
      await updateDoc(doc(db, 'orders', orderId), {
        assignedWaiterId: waiterId,
        assignedWaiterName: waiterName,
        updatedAt,
      });
    } catch {}

    setOrders((prev) =>
      prev.map((o) => {
        if (o.id === orderId) {
          const updatedOrder: Order = {
            ...o,
            assignedWaiterId: waiterId,
            assignedWaiterName: waiterName,
            updatedAt,
          };
          broadcastWaiterEvent({
            type: 'ORDER_UPDATED',
            restaurantId: activeRestaurantId,
            order: updatedOrder,
          });
          return updatedOrder;
        }
        return o;
      })
    );
    showNotice(waiterName ? `Waiter "${waiterName}" assigned to Order.` : 'Waiter unassigned.');
  };

  const handleWaiterServeOrder = async (targetOrder: Order) => {
    const servedAt = new Date().toISOString();
    try {
      await markOrderServedBackend(targetOrder.id, targetOrder.assignedWaiterId);
    } catch (err: any) {
      if (err?.status === 403 || err?.status === 422) {
        showNotice(err.message);
        return;
      }
    }
    try {
      await updateDoc(doc(db, 'orders', targetOrder.id), {
        status: 'served',
        servedAt,
        updatedAt: servedAt,
      });
    } catch {}

    setOrders((prev) =>
      prev.map((o) =>
        o.id === targetOrder.id
          ? { ...o, status: 'served', servedAt }
          : o
      )
    );
    if (targetOrder.assignedWaiterId) {
      setWaiters((prev) =>
        prev.map((w) =>
          w.id === targetOrder.assignedWaiterId
            ? { ...w, totalOrdersServed: (w.totalOrdersServed || 0) + 1 }
            : w
        )
      );
    }
    showNotice(`Order #${targetOrder.orderNumber} served to ${targetOrder.tableNumber}!`);
  };

  const handleAddWaiter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWaiterName.trim()) return;

    const cleanCode = (newWaiterCode.trim() || `W-0${waiters.length + 1}`).toUpperCase();
    const cleanPhone = newWaiterPhone.trim() || '9876543210';
    const cleanSections = newWaiterSection ? [newWaiterSection.trim()] : ['Main Dining Hall'];
    const rawPin = newWaiterPin.trim();

    let createdWaiter: WaiterStaffProfile = {
      id: `wtr_${Date.now()}`,
      restaurantId: activeRestaurantId,
      name: newWaiterName.trim(),
      phone: cleanPhone,
      employeeCode: cleanCode,
      assignedSections: cleanSections,
      isActive: true,
      hasPin: Boolean(rawPin),
      totalOrdersServed: 0,
      createdAt: new Date().toISOString(),
    };

    try {
      createdWaiter = await createWaiterBackend({
        restaurant_id: activeRestaurantId,
        branch_id: branches[0]?.id,
        name: createdWaiter.name,
        phone: createdWaiter.phone,
        employee_code: createdWaiter.employeeCode,
        pin_code: rawPin || undefined,
        assigned_sections: cleanSections,
        is_active: true,
      });
    } catch (err: any) {
      if (err?.status === 403 || err?.status === 422 || err?.status === 409) {
        showNotice(err.message);
        return;
      }
    }

    try {
      const firestoreCopy = { ...createdWaiter };
      delete firestoreCopy.pinCode;
      await setDoc(doc(db, 'waiters', createdWaiter.id), stripUndefinedFields(firestoreCopy), { merge: true });
    } catch {}

    const updated = [...waiters, createdWaiter];
    setWaiters(updated);
    localStorage.setItem(`vsw_waiters_${activeRestaurantId}`, JSON.stringify(updated));
    setIsWaiterModalOpen(false);
    setNewWaiterName('');
    setNewWaiterPhone('');
    setNewWaiterCode('');
    setNewWaiterPin('');
    showNotice(`Waiter "${createdWaiter.name}" (${createdWaiter.employeeCode}) registered with hashed PIN.`);
  };

  const handleToggleWaiterActive = async (waiterId: string) => {
    const target = waiters.find((w) => w.id === waiterId);
    if (!target) return;

    const nextActive = target.isActive === false;
    let updatedWaiter: WaiterStaffProfile = { ...target, isActive: nextActive };

    try {
      updatedWaiter = await updateWaiterBackend(waiterId, { is_active: nextActive });
    } catch (err: any) {
      if (err?.status === 403 || err?.status === 422) {
        showNotice(err.message);
        return;
      }
    }

    const updated = waiters.map((w) => (w.id === waiterId ? updatedWaiter : w));
    setWaiters(updated);
    localStorage.setItem(`vsw_waiters_${activeRestaurantId}`, JSON.stringify(updated));

    try {
      const firestoreCopy = { ...updatedWaiter };
      delete firestoreCopy.pinCode;
      await setDoc(doc(db, 'waiters', waiterId), stripUndefinedFields(firestoreCopy), { merge: true });
    } catch {}

    showNotice(`Waiter "${target.name}" marked ${nextActive ? 'Active' : 'Inactive'}.`);
  };

  const handleDeleteWaiter = (waiterId: string) => {
    const target = waiters.find((w) => w.id === waiterId);
    setPendingDeleteConfirm({
      kind: 'waiter',
      id: waiterId,
      label: target?.name || 'Waiter',
    });
  };

  const executePendingDelete = async () => {
    if (!pendingDeleteConfirm) return;
    setDeletingTarget(true);
    const { kind, id } = pendingDeleteConfirm;
    try {
      if (kind === 'menuItem') {
        try {
          await deleteMenuItemBackend(id);
        } catch (err: any) {
          if (err?.status === 403) {
            showNotice(err.message);
            return;
          }
        }
        try {
          await deleteDoc(doc(db, 'menuItems', id));
        } catch {}
        const updated = menuItems.filter((i) => i.id !== id);
        setMenuItems(updated);
        localStorage.setItem(`vsw_menu_items_${activeRestaurantId}`, JSON.stringify(updated));
        showNotice('Menu item removed.');
      } else if (kind === 'table') {
        try {
          await deleteTableBackend(id);
        } catch (err: any) {
          if (err?.status === 403) {
            showNotice(err.message);
            return;
          }
        }
        try {
          await deleteDoc(doc(db, 'tables', id));
        } catch {}
        const updated = tables.filter((t) => t.id !== id);
        setTables(updated);
        localStorage.setItem(`vsw_tables_${activeRestaurantId}`, JSON.stringify(updated));
        showNotice('Table removed.');
      } else if (kind === 'waiter') {
        try {
          await deleteWaiterBackend(id);
        } catch (err: any) {
          if (err?.status === 403) {
            showNotice(err.message);
            return;
          }
        }
        try {
          await deleteDoc(doc(db, 'waiters', id));
        } catch {}
        const updated = waiters.filter((w) => w.id !== id);
        setWaiters(updated);
        localStorage.setItem(`vsw_waiters_${activeRestaurantId}`, JSON.stringify(updated));
        showNotice('Waiter profile removed.');
      }
      setPendingDeleteConfirm(null);
    } finally {
      setDeletingTarget(false);
    }
  };

  const handleResetWaiterPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinResetWaiter) return;
    const cleanPin = resetPinValue.trim();
    if (!/^\d{4,8}$/.test(cleanPin)) {
      showNotice('Enter a valid 4 to 8 digit numeric PIN.');
      return;
    }
    setSavingWaiterPin(true);
    try {
      const updatedWaiter = await updateWaiterBackend(pinResetWaiter.id, { pin_code: cleanPin });
      const next = waiters.map((w) =>
        w.id === pinResetWaiter.id ? { ...updatedWaiter, hasPin: true } : w
      );
      setWaiters(next);
      localStorage.setItem(`vsw_waiters_${activeRestaurantId}`, JSON.stringify(next));
      showNotice(`Updated staff PIN for ${pinResetWaiter.name}.`);
      setPinResetWaiter(null);
      setResetPinValue('');
    } catch (err: any) {
      showNotice(err?.message || 'Could not reset waiter PIN.');
    } finally {
      setSavingWaiterPin(false);
    }
  };

  const handleResolveServiceCall = async (callId: string) => {
    try {
      await resolveServiceCallBackend(callId);
      setServiceCalls((prev) => prev.filter((c) => c.id !== callId && c.callId !== callId));
      showNotice('Guest service request marked resolved.');
    } catch (err: any) {
      showNotice(err?.message || 'Could not resolve service request.');
    }
  };

  const handleSaveKitchenPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = newKitchenPin.trim();
    if (!/^\d{4,8}$/.test(cleanPin)) {
      showNotice('Kitchen Terminal PIN must be 4 to 8 digits.');
      return;
    }
    setSavingKitchenPin(true);
    try {
      const res = await setKitchenPinBackend(activeRestaurantId, cleanPin);
      setKitchenConfig((prev) => ({ ...prev, has_kds_pin: Boolean(res.has_kds_pin) }));
      setNewKitchenPin('');
      showNotice('Kitchen KDS terminal PIN saved securely.');
    } catch (err: any) {
      showNotice(err?.message || 'Could not update Kitchen PIN.');
    } finally {
      setSavingKitchenPin(false);
    }
  };

  // Chef's Bulk Prep items aggregation across all active cooking tickets
  const bulkPrepQueue = useMemo(() => {
    const activeCookingOrders = orders.filter((o) =>
      ['pending', 'accepted', 'preparing'].includes(o.status)
    );
    const map: Record<
      string,
      {
        menuItemId: string;
        name: string;
        isVeg: boolean;
        totalQuantity: number;
        tableBreakdown: {
          tableNumber: string;
          orderNumber: string;
          quantity: number;
          status: OrderStatus;
          orderId: string;
          notes?: string;
          elapsedMinutes: number;
        }[];
      }
    > = {};

    activeCookingOrders.forEach((ord) => {
      const elapsed = getElapsedMinutes(ord.createdAt);
      ord.items.forEach((it) => {
        if (!map[it.menuItemId]) {
          map[it.menuItemId] = {
            menuItemId: it.menuItemId,
            name: it.name,
            isVeg: it.isVeg,
            totalQuantity: 0,
            tableBreakdown: [],
          };
        }
        map[it.menuItemId].totalQuantity += it.quantity;
        map[it.menuItemId].tableBreakdown.push({
          tableNumber: ord.tableNumber,
          orderNumber: ord.orderNumber,
          quantity: it.quantity,
          status: ord.status,
          orderId: ord.id,
          notes: it.notes,
          elapsedMinutes: elapsed,
        });
      });
    });

    return Object.values(map).sort((a, b) => b.totalQuantity - a.totalQuantity);
  }, [orders]);

  // Analytics calculations (strict Asia/Kolkata day boundaries)
  const todaysOrders = orders.filter((o) => isTodayInIST(o.createdAt));
  // Operational total excludes rejected and cancelled
  const validTodaysOrders = todaysOrders.filter(
    (o) => o.status !== 'rejected' && o.status !== 'cancelled'
  );
  const todaysTotalPaise = validTodaysOrders.reduce((acc, curr) => acc + curr.totalPaise, 0);
  const todaysOrderCount = validTodaysOrders.length;
  const averageOrderPaise = todaysOrderCount > 0 ? Math.round(todaysTotalPaise / todaysOrderCount) : 0;

  // Item velocity ranking
  const itemCounts: Record<string, { name: string; count: number; totalPaise: number }> = {};
  orders.forEach((o) => {
    if (o.status !== 'rejected' && o.status !== 'cancelled') {
      o.items.forEach((it) => {
        if (!itemCounts[it.menuItemId]) {
          itemCounts[it.menuItemId] = { name: it.name, count: 0, totalPaise: 0 };
        }
        itemCounts[it.menuItemId].count += it.quantity;
        itemCounts[it.menuItemId].totalPaise += it.subtotalPaise;
      });
    }
  });
  const popularItems = Object.values(itemCounts).sort((a, b) => b.count - a.count);

  // Lookup table dining section by tableId or tableNumber
  const tableSectionLookup = useMemo(() => {
    const map = new Map<string, string>();
    tables.forEach((t) => {
      if (t.section) {
        map.set(t.id, t.section);
        map.set(t.tableNumber.toLowerCase(), t.section);
      }
    });
    return map;
  }, [tables]);

  const getOrderTableSection = (ord: Order): string =>
    tableSectionLookup.get(ord.tableId) ||
    tableSectionLookup.get((ord.tableNumber || '').toLowerCase()) ||
    '';

  // Filtered orders for view
  const filteredOrders = orders.filter((o) => {
    if (orderStatusFilter === 'all') return true;
    return o.status === orderStatusFilter;
  });

  // Strict RBAC Guard: Waiters & Kitchen staff cannot open the Owner/Manager Admin Panel
  if (userRole === 'waiter') {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-stone-200 p-8 text-center space-y-4 shadow-sm">
          <Shield className="w-10 h-10 text-orange-600 mx-auto" />
          <h1 className="text-xl font-bold text-stone-900">Admin Panel Restricted</h1>
          <p className="text-xs text-stone-600 leading-relaxed">
            Waiter accounts operate exclusively inside the dedicated Waiter Order-Ready Portal and cannot access Restaurant Owner Admin settings.
          </p>
          <button
            type="button"
            onClick={() => navigate(`/waiter?restaurantId=${encodeURIComponent(activeRestaurantId)}`)}
            className="w-full min-h-[44px] rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition"
          >
            Go to Waiter Portal
          </button>
        </div>
      </div>
    );
  }

  if (userRole === 'kitchen') {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-stone-200 p-8 text-center space-y-4 shadow-sm">
          <ChefHat className="w-10 h-10 text-orange-600 mx-auto" />
          <h1 className="text-xl font-bold text-stone-900">Admin Panel Restricted</h1>
          <p className="text-xs text-stone-600 leading-relaxed">
            Kitchen KDS staff accounts operate exclusively in the standalone Kitchen Display terminal.
          </p>
          <button
            type="button"
            onClick={() => navigate(`/kitchen?restaurantId=${encodeURIComponent(activeRestaurantId)}`)}
            className="w-full min-h-[44px] rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition"
          >
            Go to Kitchen KDS
          </button>
        </div>
      </div>
    );
  }

  if (!activeRestaurantId || isRestaurantDeleted(activeRestaurantId)) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-stone-200 p-8 text-center space-y-4 shadow-sm">
          <Building2 className="w-10 h-10 text-orange-600 mx-auto" />
          <h1 className="text-xl font-bold text-stone-900">No Active Local Business Selected</h1>
          <p className="text-xs text-stone-600 leading-relaxed">
            The dummy outlet has been removed. Onboard your hired local business or enterprise outlet to start managing orders, QR tables, and inventory.
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate('/signup')}
              className="w-full min-h-[44px] rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition"
            >
              + Onboard Local Business / Enterprise
            </button>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => navigate('/super-admin')}
                className="w-full min-h-[44px] rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition"
              >
                Open VSW Super 360 Console
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 flex flex-col md:flex-row">
      {/* Toast Notice */}
      {actionNotice && (
        <div className="fixed top-4 right-4 z-50 bg-stone-900 text-white px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2 animate-bounce">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{actionNotice}</span>
        </div>
      )}

      {/* Sidebar Navigation */}
      <aside className="w-full md:w-64 bg-stone-900 text-stone-300 p-4 sm:p-6 shrink-0 flex flex-col justify-between border-r border-stone-800">
        <div className="space-y-6">
          {/* Logo & Tenant badge */}
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-orange-600 text-white flex items-center justify-center">
                <QrCode className="w-4 h-4" />
              </div>
              <span className="font-extrabold text-white text-base tracking-tight">
                VSW QR OS
              </span>
            </div>

            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => navigate('/super-admin')}
                className="mt-3 w-full flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition shadow-xs"
              >
                <span className="flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5" />
                  <span>VSW Super 360</span>
                </span>
                <span>&larr; Console</span>
              </button>
            )}

            <div className="mt-3 p-2.5 bg-stone-800/80 rounded-xl border border-stone-700 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-stone-400 uppercase tracking-wider font-semibold">
                  Active Tenant
                </span>
                <button
                  type="button"
                  onClick={() => navigate('/signup')}
                  className="text-[10px] text-orange-400 hover:text-orange-300 font-semibold"
                >
                  + New Outlet
                </button>
              </div>
              {accessibleTenants.length > 1 ? (
                <select
                  value={activeRestaurantId}
                  onChange={(e) => setActiveRestaurantId(e.target.value)}
                  className="w-full bg-stone-900 text-white font-bold text-xs px-2 py-1.5 rounded-lg border border-stone-700 focus:outline-none focus:border-orange-500"
                >
                  {accessibleTenants.map((t) => (
                    <option key={t.restaurant_id} value={t.restaurant_id}>
                      {t.restaurant_name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="font-bold text-white text-xs truncate">
                  {restaurant.name}
                </div>
              )}
              {restaurant.isDemo && (
                <span className="inline-block text-[10px] bg-amber-500/20 text-amber-300 font-bold px-1.5 py-0.5 rounded">
                  Demo Instance
                </span>
              )}
            </div>

            <button
              onClick={handleSyncAllToFirestore}
              disabled={isSyncing}
              className="mt-2 w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-orange-600/20 hover:bg-orange-600/30 text-orange-400 border border-orange-500/30 text-[11px] font-semibold transition disabled:opacity-50"
            >
              <CloudUpload className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Sync All to Database'}</span>
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1 text-xs font-medium">
            <button
              onClick={() => setActiveTab('orders')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'orders'
                  ? 'bg-orange-600 text-white font-semibold shadow-xs'
                  : 'hover:bg-stone-800 text-stone-300'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Live Orders &amp; Counter</span>
              {orders.filter((o) => o.status === 'pending').length > 0 && (
                <span className="ml-auto bg-amber-400 text-stone-950 text-[10px] font-black px-1.5 py-0.5 rounded-full animate-pulse">
                  {orders.filter((o) => o.status === 'pending').length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('kitchen')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'kitchen'
                  ? 'bg-orange-600 text-white font-semibold shadow-xs'
                  : 'hover:bg-stone-800 text-stone-300'
              }`}
            >
              <ChefHat className="w-4 h-4" />
              <span>Kitchen KDS Display</span>
              <span className="ml-auto text-[9px] bg-stone-900 border border-stone-700 text-stone-300 font-bold px-1.5 py-0.2 rounded">
                GROWTH+
              </span>
            </button>

            <button
              onClick={() => setActiveTab('menu')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'menu'
                  ? 'bg-orange-600 text-white font-semibold shadow-xs'
                  : 'hover:bg-stone-800 text-stone-300'
              }`}
            >
              <UtensilsCrossed className="w-4 h-4" />
              <span>Menu &amp; Categories</span>
            </button>

            <button
              onClick={() => setActiveTab('tables')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'tables'
                  ? 'bg-orange-600 text-white font-semibold shadow-xs'
                  : 'hover:bg-stone-800 text-stone-300'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>Tables &amp; QR Generator</span>
            </button>

            <button
              onClick={() => setActiveTab('waiters')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'waiters'
                  ? 'bg-orange-600 text-white font-semibold shadow-xs'
                  : 'hover:bg-stone-800 text-stone-300'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>Waiters &amp; Service</span>
              {orders.filter((o) => o.status === 'ready').length > 0 ? (
                <span className="ml-auto bg-emerald-400 text-stone-950 text-[10px] font-black px-1.5 py-0.5 rounded-full animate-pulse">
                  {orders.filter((o) => o.status === 'ready').length} Ready
                </span>
              ) : (
                <span className="ml-auto text-[9px] bg-stone-900 border border-stone-700 text-stone-300 font-bold px-1.5 py-0.2 rounded">
                  GROWTH+
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('history')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'history'
                  ? 'bg-orange-600 text-white font-semibold shadow-xs'
                  : 'hover:bg-stone-800 text-stone-300'
              }`}
            >
              <History className="w-4 h-4" />
              <span>Order History &amp; Audits</span>
              <span className="ml-auto text-[9px] bg-stone-900 border border-stone-700 text-stone-300 font-bold px-1.5 py-0.2 rounded">
                GROWTH+
              </span>
            </button>

            <button
              onClick={() => setActiveTab('inventory')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'inventory'
                  ? 'bg-orange-600 text-white font-semibold shadow-xs'
                  : 'hover:bg-stone-800 text-stone-300'
              }`}
            >
              <Warehouse className="w-4 h-4" />
              <span>Inventory 360</span>
              <span className="ml-auto text-[10px] bg-stone-950/80 border border-stone-700/80 text-orange-400 font-bold px-1.5 py-0.5 rounded">
                PRO
              </span>
            </button>

            <button
              onClick={() => setActiveTab('reports')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'reports'
                  ? 'bg-orange-600 text-white font-semibold shadow-xs'
                  : 'hover:bg-stone-800 text-stone-300'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>Reports (Asia/Kolkata)</span>
              <span className="ml-auto text-[9px] bg-stone-900 border border-stone-700 text-stone-300 font-bold px-1.5 py-0.2 rounded">
                GROWTH+
              </span>
            </button>

            <button
              onClick={() => setActiveTab('rewards')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'rewards'
                  ? 'bg-orange-600 text-white font-semibold shadow-xs'
                  : 'hover:bg-stone-800 text-stone-300'
              }`}
            >
              <Coins className="w-4 h-4" />
              <span>Rewards &amp; Loyalty</span>
              <span className="ml-auto text-[10px] bg-stone-950/80 border border-stone-700/80 text-purple-400 font-bold px-1.5 py-0.5 rounded">
                PRO
              </span>
            </button>

            <button
              onClick={() => setActiveTab('subscription')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'subscription'
                  ? 'bg-orange-600 text-white font-semibold shadow-xs'
                  : 'hover:bg-stone-800 text-stone-300'
              }`}
            >
              <CreditCard className="w-4 h-4 text-purple-400" />
              <span>Subscription &amp; Plans</span>
              <span className="ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wide bg-purple-500/20 text-purple-300 border border-purple-500/40">
                {isSuperAdmin ? 'SUPER 360' : subscription.planId.toUpperCase()}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('settings')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                activeTab === 'settings'
                  ? 'bg-orange-600 text-white font-semibold shadow-xs'
                  : 'hover:bg-stone-800 text-stone-300'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>Restaurant Profile</span>
            </button>
          </nav>
        </div>

        {/* Bottom links & signout */}
        <div className="pt-6 border-t border-stone-800 space-y-2 text-xs">
          <button
            onClick={() => {
              const previewTable = tables[0];
              if (previewTable) {
                navigate(
                  `/menu/${restaurant.id}/${encodeURIComponent(previewTable.tableNumber)}?t=${encodeURIComponent(previewTable.qrToken)}`
                );
              } else {
                navigate(`/menu/${restaurant.id}/Table%201`);
              }
            }}
            className="w-full text-left px-3 py-2 rounded-lg bg-stone-800/60 hover:bg-stone-800 text-orange-400 font-semibold flex items-center justify-between"
          >
            <span>Customer QR Preview</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => navigate('/')}
            className="w-full text-left px-3 py-1.5 text-stone-400 hover:text-white"
          >
            &larr; Public Website
          </button>

          <button
            onClick={signOut}
            className="w-full text-left px-3 py-1.5 text-stone-400 hover:text-red-400 flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 p-4 sm:p-8 overflow-y-auto max-w-7xl">
        {/* TAB 1: LIVE ORDERS & COUNTER */}
        {activeTab === 'orders' && (
          <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
                    Live Orders &amp; Counter Settlement
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                      wsStatus === 'connected'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        wsStatus === 'connected' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                      }`}
                    />
                    {wsStatus === 'connected' ? 'Live Sync' : 'Syncing'}
                  </span>
                </div>
                <p className="text-xs text-stone-500 mt-0.5">
                  Real-time table orders feed. Switch between dense horizontal list and visual cards.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* View Switcher: List vs Cards */}
                <div className="flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200 text-xs">
                  <button
                    onClick={() => setOrdersViewMode('list')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition ${
                      ordersViewMode === 'list'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>List View</span>
                  </button>
                  <button
                    onClick={() => setOrdersViewMode('cards')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition ${
                      ordersViewMode === 'cards'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    <Grid className="w-3.5 h-3.5" />
                    <span>Cards View</span>
                  </button>
                </div>

                {/* Status Filter Tabs */}
                <div className="flex items-center gap-1 overflow-x-auto pb-1 text-xs">
                  {['all', 'pending', 'accepted', 'preparing', 'ready', 'served'].map((st) => (
                    <button
                      key={st}
                      onClick={() => setOrderStatusFilter(st)}
                      className={`px-3 py-1.5 rounded-lg font-semibold uppercase tracking-wider text-[11px] transition ${
                        orderStatusFilter === st
                          ? 'bg-stone-900 text-white shadow-xs'
                          : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-50'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* View Mode 1: Dense Horizontal List View */}
            {ordersViewMode === 'list' && (
              <div className="bg-white rounded-2xl border border-stone-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 font-semibold uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="py-3 px-4">Table / Order</th>
                        <th className="py-3 px-4">Time &amp; Wait</th>
                        <th className="py-3 px-4">Items Summary</th>
                        <th className="py-3 px-4">Total Amount</th>
                        <th className="py-3 px-4">Payment Status</th>
                        <th className="py-3 px-4">Assigned Waiter</th>
                        <th className="py-3 px-4">Kitchen Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {filteredOrders.map((ord) => {
                        const elapsedMin = getElapsedMinutes(ord.createdAt);
                        const isPaid = ord.paymentStatus === 'counter_collected';
                        const isPhonePe = ord.paymentStatus === 'phonepe_upi_paid';

                        return (
                          <tr
                            key={ord.id}
                            className={`hover:bg-stone-50/80 transition ${
                              ord.status === 'pending' ? 'bg-amber-50/40' : ''
                            }`}
                          >
                            {/* Table & Order Number */}
                            <td className="py-3 px-4">
                              <div className="font-extrabold text-stone-900 text-sm">
                                {ord.tableNumber}
                              </div>
                              <div className="text-[11px] font-mono text-stone-500">
                                #{ord.orderNumber}
                              </div>
                            </td>

                            {/* Time & Elapsed */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="text-stone-700 font-medium">
                                {formatISTTime(ord.createdAt)}
                              </div>
                              <div className={`text-[10px] font-bold ${elapsedMin >= 15 ? 'text-red-600' : 'text-stone-400'}`}>
                                {elapsedMin} min ago
                              </div>
                            </td>

                            {/* Items Summary */}
                            <td className="py-3 px-4 max-w-xs">
                              <div className="flex flex-wrap gap-1">
                                {ord.items.map((it, idx) => (
                                  <span
                                    key={idx}
                                    className="inline-flex items-center gap-1 bg-stone-100 text-stone-800 px-2 py-0.5 rounded text-[11px] font-medium"
                                  >
                                    <strong className="text-stone-900">{it.quantity}&times;</strong>
                                    <span className="truncate max-w-[120px]">{it.name}</span>
                                  </span>
                                ))}
                              </div>
                              {ord.customerNotes && (
                                <div className="text-[10px] text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded mt-1 truncate">
                                  Note: {ord.customerNotes}
                                </div>
                              )}
                            </td>

                            {/* Total Amount */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="font-extrabold text-stone-900 text-sm">
                                {formatPaise(ord.totalPaise)}
                              </span>
                            </td>

                            {/* Payment Status */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              {isPhonePe ? (
                                <div>
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-purple-100 text-[#5f259f] border border-purple-200 px-2 py-0.5 rounded">
                                    ✓ PhonePe UPI
                                  </span>
                                  {ord.upiTransactionId && (
                                    <div className="text-[9px] font-mono text-purple-700 truncate max-w-[100px]">
                                      {ord.upiTransactionId}
                                    </div>
                                  )}
                                </div>
                              ) : isPaid ? (
                                <span className="inline-block text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded">
                                  ✓ Counter Settled
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  <span className="inline-block text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded">
                                    ⚠️ Unpaid
                                  </span>
                                  <button
                                    onClick={() => handleMarkPaymentCollected(ord.id)}
                                    className="block text-[10px] text-emerald-700 hover:text-emerald-900 font-semibold underline"
                                  >
                                    Collect Cash
                                  </button>
                                </div>
                              )}
                            </td>

                            {/* Assigned Waiter */}
                            <td className="py-3 px-4 min-w-[215px]">
                              <SearchableWaiterSelect
                                waiters={waiters}
                                orders={orders}
                                value={ord.assignedWaiterId || ''}
                                onChange={(waiterId) => handleAssignWaiterToOrder(ord.id, waiterId)}
                                tableSection={getOrderTableSection(ord)}
                                placeholder="Assign Waiter..."
                                compact
                              />
                            </td>

                            {/* Kitchen Status Badge */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded ${
                                  ord.status === 'pending'
                                    ? 'bg-amber-100 text-amber-900'
                                    : ord.status === 'accepted'
                                    ? 'bg-blue-100 text-blue-900'
                                    : ord.status === 'preparing'
                                    ? 'bg-orange-100 text-orange-900'
                                    : ord.status === 'ready'
                                    ? 'bg-emerald-100 text-emerald-900'
                                    : ord.status === 'served'
                                    ? 'bg-stone-100 text-stone-800'
                                    : 'bg-red-100 text-red-900'
                                }`}
                              >
                                {ord.status}
                              </span>
                            </td>

                            {/* Actions */}
                            <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                              {ord.status === 'pending' && (
                                <>
                                  <button
                                    onClick={() => updateOrderStatus(ord.id, 'accepted')}
                                    className="bg-orange-600 hover:bg-orange-700 text-white font-bold px-2.5 py-1 rounded-lg text-[11px] transition"
                                  >
                                    Accept
                                  </button>
                                  <button
                                    onClick={() => setRejectingOrderId(ord.id)}
                                    className="border border-red-200 text-red-600 hover:bg-red-50 font-bold px-2 py-1 rounded-lg text-[11px] transition"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}

                              {ord.status === 'accepted' && (
                                <button
                                  onClick={() => updateOrderStatus(ord.id, 'preparing')}
                                  className="bg-orange-600 hover:bg-orange-700 text-white font-bold px-2.5 py-1 rounded-lg text-[11px] transition"
                                >
                                  Start Cooking
                                </button>
                              )}

                              {ord.status === 'preparing' && (
                                <button
                                  onClick={() => updateOrderStatus(ord.id, 'ready')}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-2.5 py-1 rounded-lg text-[11px] transition"
                                >
                                  Mark Ready
                                </button>
                              )}

                              {ord.status === 'ready' && (
                                <button
                                  onClick={() => handleWaiterServeOrder(ord)}
                                  className="bg-stone-900 hover:bg-stone-800 text-white font-bold px-2.5 py-1 rounded-lg text-[11px] transition"
                                >
                                  Serve Table
                                </button>
                              )}

                              {ord.status === 'served' && (
                                <span className="text-stone-400 font-medium text-[11px]">
                                  Served ✓
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {filteredOrders.length === 0 && (
                  <div className="py-16 text-center">
                    <ShoppingBag className="w-10 h-10 text-stone-300 mx-auto mb-2" />
                    <h3 className="text-sm font-bold text-stone-700">No active orders</h3>
                    <p className="text-xs text-stone-400 mt-1">
                      Orders submitted from table QR scans will appear here instantly.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* View Mode 2: Visual Cards Grid */}
            {ordersViewMode === 'cards' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredOrders.map((ord) => {
                  const elapsedMin = getElapsedMinutes(ord.createdAt);
                  const isPaid = ord.paymentStatus === 'counter_collected';
                  const isPhonePe = ord.paymentStatus === 'phonepe_upi_paid';

                  return (
                    <div
                      key={ord.id}
                      className={`bg-white rounded-2xl p-5 border shadow-xs flex flex-col justify-between transition ${
                        ord.status === 'pending'
                          ? 'border-amber-400 ring-2 ring-amber-400/40'
                          : 'border-stone-200'
                      }`}
                    >
                      <div>
                        {/* Order top info */}
                        <div className="flex items-start justify-between border-b border-stone-100 pb-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-stone-900 text-base">
                                {ord.tableNumber}
                              </span>
                              <span
                                className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded ${
                                  ord.status === 'pending'
                                    ? 'bg-amber-100 text-amber-900'
                                    : ord.status === 'accepted'
                                    ? 'bg-blue-100 text-blue-900'
                                    : ord.status === 'preparing'
                                    ? 'bg-orange-100 text-orange-900'
                                    : ord.status === 'ready'
                                    ? 'bg-emerald-100 text-emerald-900'
                                    : ord.status === 'served'
                                    ? 'bg-stone-100 text-stone-800'
                                    : 'bg-red-100 text-red-900'
                                }`}
                              >
                                {ord.status}
                              </span>
                            </div>
                            <div className="text-[11px] text-stone-400 mt-0.5">
                              {ord.orderNumber} &bull; {formatISTTime(ord.createdAt)} ({elapsedMin}m ago)
                            </div>
                          </div>

                          <div className="text-right">
                            <span className="font-extrabold text-stone-900 text-sm">
                              {formatPaise(ord.totalPaise)}
                            </span>
                            {isPhonePe ? (
                              <div>
                                <span className="inline-block text-[10px] font-black bg-purple-100 text-[#5f259f] border border-purple-200 px-2 py-0.5 rounded mt-0.5">
                                  ✓ PhonePe UPI Paid
                                </span>
                                {ord.upiTransactionId && (
                                  <div className="text-[9px] font-mono text-purple-700 truncate max-w-[120px] mt-0.5">
                                    {ord.upiTransactionId}
                                  </div>
                                )}
                              </div>
                            ) : isPaid ? (
                              <span className="block text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded mt-0.5">
                                Counter Settled
                              </span>
                            ) : (
                              <span className="block text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded mt-0.5">
                                Unpaid at Counter
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Items */}
                        <div className="py-3 space-y-1.5 text-xs">
                          {ord.items.map((it, iIdx) => (
                            <div key={iIdx} className="flex justify-between items-center text-stone-700">
                              <div>
                                <strong className="text-stone-900">{it.quantity}&times;</strong> {it.name}
                              </div>
                              <span className="text-stone-500 font-mono">
                                {formatPaise(it.subtotalPaise)}
                              </span>
                            </div>
                          ))}
                        </div>

                        {ord.customerNotes && (
                          <div className="bg-amber-50 text-amber-900 p-2 rounded-lg text-[11px] mb-3">
                            <strong>Note:</strong> {ord.customerNotes}
                          </div>
                        )}

                        {/* Assigned Waiter */}
                        <div className="mt-2 pt-2 border-t border-stone-100 space-y-1 text-xs">
                          <span className="text-[11px] text-stone-400 font-medium block">
                            Assigned Waiter
                          </span>
                          <SearchableWaiterSelect
                            waiters={waiters}
                            orders={orders}
                            value={ord.assignedWaiterId || ''}
                            onChange={(waiterId) => handleAssignWaiterToOrder(ord.id, waiterId)}
                            tableSection={getOrderTableSection(ord)}
                            placeholder="Unassigned"
                            compact
                          />
                        </div>
                      </div>

                      {/* Operational Action buttons */}
                      <div className="pt-3 border-t border-stone-100 space-y-2">
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          {ord.status === 'pending' && (
                            <>
                              <button
                                onClick={() => updateOrderStatus(ord.id, 'accepted')}
                                className="bg-orange-600 hover:bg-orange-700 text-white font-bold py-2 rounded-xl transition text-center shadow-xs"
                              >
                                Accept Order
                              </button>
                              <button
                                onClick={() => setRejectingOrderId(ord.id)}
                                className="border border-red-200 text-red-600 hover:bg-red-50 font-bold py-2 rounded-xl transition text-center"
                              >
                                Reject
                              </button>
                            </>
                          )}

                          {ord.status === 'accepted' && (
                            <button
                              onClick={() => updateOrderStatus(ord.id, 'preparing')}
                              className="col-span-2 bg-orange-600 hover:bg-orange-700 text-white font-bold py-2 rounded-xl transition"
                            >
                              Start Kitchen Prep
                            </button>
                          )}

                          {ord.status === 'preparing' && (
                            <button
                              onClick={() => updateOrderStatus(ord.id, 'ready')}
                              className="col-span-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2 rounded-xl transition"
                            >
                              Mark Ready for Waiter
                            </button>
                          )}

                          {ord.status === 'ready' && (
                            <button
                              onClick={() => handleWaiterServeOrder(ord)}
                              className="col-span-2 bg-stone-900 hover:bg-stone-800 text-white font-bold py-2 rounded-xl transition"
                            >
                              Mark as Served to Table
                            </button>
                          )}

                          {ord.status === 'served' && (
                            <div className="col-span-2 text-center text-xs text-stone-500 font-semibold py-1">
                              Order Completed ✓
                            </div>
                          )}
                        </div>

                        {/* Payment Collection Action */}
                        {!isPaid && !isPhonePe && (
                          <button
                            onClick={() => handleMarkPaymentCollected(ord.id)}
                            className="w-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold py-1.5 rounded-xl text-xs transition"
                          >
                            Mark Counter Payment Collected (₹)
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {filteredOrders.length === 0 && (
                  <div className="col-span-full py-16 text-center bg-white rounded-3xl border border-stone-200">
                    <ShoppingBag className="w-12 h-12 text-stone-300 mx-auto mb-3" />
                    <h3 className="text-sm font-bold text-stone-700">No active orders</h3>
                    <p className="text-xs text-stone-400 mt-1">
                      Orders submitted from table QR scans will appear here instantly.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: KITCHEN DISPLAY SYSTEM (KDS) */}
        {activeTab === 'kitchen' && (
          <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight flex items-center gap-2">
                  <ChefHat className="w-6 h-6 text-orange-600" />
                  <span>Kitchen Display System (KDS)</span>
                </h1>
                <p className="text-xs text-stone-500 mt-0.5">
                  Chef&apos;s kitchen workstation. Switch between aggregated bulk cooking queue, horizontal list, and ticket cards.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* View Switcher: Bulk Prep vs Tickets Grid vs Horizontal List */}
                <div className="flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200 text-xs">
                  <button
                    onClick={() => setKdsViewMode('bulk_prep')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition ${
                      kdsViewMode === 'bulk_prep'
                        ? 'bg-stone-900 text-white shadow-xs'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 text-orange-400" />
                    <span>🍳 Bulk Cooking Queue</span>
                    {bulkPrepQueue.length > 0 && (
                      <span className="bg-orange-600 text-white text-[10px] px-1.5 py-0.2 rounded-full font-black">
                        {bulkPrepQueue.reduce((a, c) => a + c.totalQuantity, 0)}
                      </span>
                    )}
                  </button>
                  <button
                    onClick={() => setKdsViewMode('horizontal_list')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition ${
                      kdsViewMode === 'horizontal_list'
                        ? 'bg-stone-900 text-white shadow-xs'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Horizontal List</span>
                  </button>
                  <button
                    onClick={() => setKdsViewMode('tickets')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition ${
                      kdsViewMode === 'tickets'
                        ? 'bg-stone-900 text-white shadow-xs'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    <Grid className="w-3.5 h-3.5" />
                    <span>Ticket Cards</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs font-semibold bg-emerald-50 text-emerald-800 px-3 py-1.5 rounded-xl border border-emerald-200">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Live Kitchen Stream</span>
                </div>
              </div>
            </div>

            {/* KDS LIVE QUICK-86 & KITCHEN INVENTORY BAR */}
            {(() => {
              const outOfStockItems = menuItems.filter((i) => !i.isAvailable);
              const lowStockItems = menuItems.filter((i) => i.isAvailable && i.isLowStock);
              const matchingSearchDishes = kdsSearch86Query.trim()
                ? menuItems.filter(
                    (i) =>
                      i.name.toLowerCase().includes(kdsSearch86Query.toLowerCase()) ||
                      i.description?.toLowerCase().includes(kdsSearch86Query.toLowerCase())
                  )
                : [];

              return (
                <div className="bg-stone-900 border border-stone-800 rounded-2xl p-3.5 shadow-md text-white space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0">
                        <Ban className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-black text-xs sm:text-sm text-stone-100 uppercase tracking-wider">
                            Kitchen Quick 86 &amp; Live Stock Bar
                          </h3>
                          <span className="text-[10px] bg-red-950 text-red-300 font-bold px-2 py-0.5 rounded-full border border-red-800">
                            {outOfStockItems.length} Sold Out (86&apos;d)
                          </span>
                          {lowStockItems.length > 0 && (
                            <span className="text-[10px] bg-amber-950 text-amber-300 font-bold px-2 py-0.5 rounded-full border border-amber-800">
                              {lowStockItems.length} Low Stock
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-stone-400 mt-0.5">
                          Instantly mark dishes Out of Stock or Low Stock globally. Customer QR menus update in real-time.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="relative min-w-[210px]">
                        <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={kdsSearch86Query}
                          onChange={(e) => setKdsSearch86Query(e.target.value)}
                          placeholder="Quick 86 dish (e.g. Paneer Tikka)..."
                          className="w-full pl-8 pr-3 py-1.5 text-xs bg-stone-800 border border-stone-700 rounded-xl text-white placeholder-stone-500 focus:outline-none focus:ring-1 focus:ring-red-500"
                        />
                        {kdsSearch86Query && (
                          <button
                            onClick={() => setKdsSearch86Query('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white text-xs"
                          >
                            &times;
                          </button>
                        )}
                      </div>

                      <button
                        onClick={() => setIsKds86BarExpanded(!isKds86BarExpanded)}
                        className="bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold px-3 py-1.5 rounded-xl border border-stone-700 transition flex items-center gap-1 shrink-0"
                      >
                        <span>{isKds86BarExpanded ? 'Hide All Dishes' : 'Manage All Dishes'}</span>
                        <span className="text-stone-400 text-[10px]">({menuItems.length})</span>
                      </button>
                    </div>
                  </div>

                  {/* Search query match dropdown/drawer */}
                  {kdsSearch86Query.trim() && (
                    <div className="bg-stone-800/90 border border-stone-700 rounded-xl p-2.5 space-y-1.5 max-h-52 overflow-y-auto">
                      <div className="text-[10px] uppercase font-bold text-stone-400 tracking-wider px-1">
                        Dishes matching &quot;{kdsSearch86Query}&quot;:
                      </div>
                      {matchingSearchDishes.length === 0 ? (
                        <div className="text-xs text-stone-400 py-2 px-1">
                          No matching dishes in menu.
                        </div>
                      ) : (
                        matchingSearchDishes.map((d) => (
                          <div
                            key={d.id}
                            className="flex items-center justify-between p-2 rounded-lg bg-stone-900 border border-stone-800 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  d.isVeg ? 'bg-emerald-500' : 'bg-amber-600'
                                }`}
                              />
                              <span className="font-bold text-stone-100">{d.name}</span>
                              <span className="text-[10px] text-stone-400">
                                ({formatPaise(d.pricePaise)})
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {d.isAvailable ? (
                                <>
                                  <button
                                    onClick={() =>
                                      handleSetItemStockStatus(
                                        d.id,
                                        d.isLowStock ? 'in_stock' : 'low_stock'
                                      )
                                    }
                                    className={`px-2 py-1 rounded-md text-[10px] font-bold transition ${
                                      d.isLowStock
                                        ? 'bg-amber-900 text-amber-200 border border-amber-600'
                                        : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
                                    }`}
                                  >
                                    {d.isLowStock ? '⚠️ Low Stock Active' : 'Mark Low'}
                                  </button>
                                  <button
                                    onClick={() => handleSetItemStockStatus(d.id, 'out_of_stock')}
                                    className="bg-red-600 hover:bg-red-700 text-white font-black text-[10px] px-2.5 py-1 rounded-md transition shadow-xs flex items-center gap-1"
                                  >
                                    <Ban className="w-2.5 h-2.5" />
                                    <span>86 Out of Stock</span>
                                  </button>
                                </>
                              ) : (
                                <button
                                  onClick={() => handleSetItemStockStatus(d.id, 'in_stock')}
                                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] px-2.5 py-1 rounded-md transition flex items-center gap-1"
                                >
                                  <Check className="w-2.5 h-2.5" />
                                  <span>Restore In Stock</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* Active 86'd & Low Stock Chips */}
                  {(outOfStockItems.length > 0 || lowStockItems.length > 0) && !kdsSearch86Query && (
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs scrollbar-none pt-1 border-t border-stone-800/80">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-stone-400 shrink-0">
                        Current 86 &amp; Low Stock:
                      </span>
                      {outOfStockItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-1.5 bg-red-950/80 border border-red-800 text-red-200 px-2.5 py-1 rounded-xl text-xs shrink-0"
                        >
                          <span className="font-bold text-red-300">🛑 {item.name}</span>
                          <span className="text-[10px] bg-red-900 text-white px-1 rounded font-black">
                            86&apos;d
                          </span>
                          <button
                            onClick={() => handleSetItemStockStatus(item.id, 'in_stock')}
                            className="ml-1 text-[10px] underline text-emerald-300 hover:text-emerald-200 font-bold"
                            title="Click to restore dish to In Stock"
                          >
                            Restore
                          </button>
                        </div>
                      ))}
                      {lowStockItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-1.5 bg-amber-950/80 border border-amber-800 text-amber-200 px-2.5 py-1 rounded-xl text-xs shrink-0"
                        >
                          <span className="font-bold text-amber-300">⚠️ {item.name}</span>
                          <span className="text-[10px] bg-amber-900 text-amber-100 px-1 rounded font-bold">
                            {item.stockCount || 5} left
                          </span>
                          <button
                            onClick={() => handleSetItemStockStatus(item.id, 'out_of_stock')}
                            className="ml-1 text-[10px] underline text-red-300 hover:text-red-200 font-bold"
                            title="Mark 86 Out of Stock"
                          >
                            86 Now
                          </button>
                          <button
                            onClick={() => handleSetItemStockStatus(item.id, 'in_stock')}
                            className="text-[10px] underline text-stone-400 hover:text-stone-200"
                            title="Restore In Stock"
                          >
                            Restock
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Expanded View: Quick 86 matrix for all dishes */}
                  {isKds86BarExpanded && !kdsSearch86Query && (
                    <div className="pt-2 border-t border-stone-800 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 max-h-60 overflow-y-auto">
                      {menuItems.map((item) => (
                        <div
                          key={item.id}
                          className={`p-2 rounded-xl border text-xs flex flex-col justify-between transition ${
                            !item.isAvailable
                              ? 'bg-red-950/50 border-red-800'
                              : item.isLowStock
                              ? 'bg-amber-950/40 border-amber-800'
                              : 'bg-stone-800/80 border-stone-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-extrabold text-stone-200 truncate">
                              {item.name}
                            </span>
                            <span className="text-[10px] text-stone-400">
                              {formatPaise(item.pricePaise)}
                            </span>
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-1">
                            <span
                              className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded ${
                                !item.isAvailable
                                  ? 'bg-red-900 text-red-200'
                                  : item.isLowStock
                                  ? 'bg-amber-900 text-amber-200'
                                  : 'bg-emerald-900 text-emerald-200'
                              }`}
                            >
                              {!item.isAvailable
                                ? "86'd"
                                : item.isLowStock
                                ? 'Low Stock'
                                : 'In Stock'}
                            </span>
                            <div className="flex items-center gap-1">
                              {!item.isAvailable ? (
                                <button
                                  onClick={() => handleSetItemStockStatus(item.id, 'in_stock')}
                                  className="text-[10px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white px-2 py-0.5 rounded"
                                >
                                  Restock
                                </button>
                              ) : (
                                <>
                                  <button
                                    onClick={() =>
                                      handleSetItemStockStatus(
                                        item.id,
                                        item.isLowStock ? 'in_stock' : 'low_stock'
                                      )
                                    }
                                    className="text-[10px] font-bold bg-stone-700 hover:bg-stone-600 text-amber-300 px-1.5 py-0.5 rounded"
                                    title="Toggle Low Stock"
                                  >
                                    Low
                                  </button>
                                  <button
                                    onClick={() =>
                                      handleSetItemStockStatus(item.id, 'out_of_stock')
                                    }
                                    className="text-[10px] font-bold bg-red-600 hover:bg-red-500 text-white px-2 py-0.5 rounded"
                                    title="Mark Out of Stock (86)"
                                  >
                                    86
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* KDS MODE 1: CHEF'S BULK COOKING QUEUE */}
            {kdsViewMode === 'bulk_prep' && (
              <div className="space-y-4">
                <div className="p-4 bg-stone-900 text-white rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-stone-800">
                  <div>
                    <h3 className="font-extrabold text-sm text-orange-400 flex items-center gap-1.5">
                      <span>🍳 Aggregated Bulk Preparation Summary</span>
                    </h3>
                    <p className="text-xs text-stone-300 mt-0.5">
                      Combines matching dishes across all live table orders so chefs can batch-cook identical dishes efficiently.
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-semibold">
                    <span className="bg-stone-800 px-3 py-1.5 rounded-xl text-stone-300">
                      Active Dishes: <strong className="text-white">{bulkPrepQueue.length}</strong>
                    </span>
                    <span className="bg-orange-600 px-3 py-1.5 rounded-xl text-white">
                      Total Portions to Cook:{' '}
                      <strong>{bulkPrepQueue.reduce((a, c) => a + c.totalQuantity, 0)}</strong>
                    </span>
                  </div>
                </div>

                {bulkPrepQueue.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {bulkPrepQueue.map((item) => {
                      const longestWait = Math.max(...item.tableBreakdown.map((t) => t.elapsedMinutes));
                      const isUrgent = longestWait >= 15;
                      const matchedDish = menuItems.find(
                        (m) =>
                          m.id === item.menuItemId ||
                          m.name.trim().toLowerCase() === item.name.trim().toLowerCase()
                      );
                      const isDishOut = matchedDish ? !matchedDish.isAvailable : false;
                      const isDishLow = matchedDish ? !!matchedDish.isLowStock : false;

                      return (
                        <div
                          key={item.menuItemId}
                          className={`bg-stone-900 text-white rounded-3xl p-5 border-2 shadow-lg flex flex-col justify-between transition ${
                            isDishOut
                              ? 'border-red-600 bg-red-950/20'
                              : isUrgent
                              ? 'border-red-500'
                              : 'border-stone-800'
                          }`}
                        >
                          <div>
                            {/* Dish header & total bulk badge */}
                            <div className="flex items-start justify-between gap-3 border-b border-stone-800 pb-3">
                              <div className="flex items-center gap-3">
                                <span
                                  className={`w-3.5 h-3.5 rounded-xs border flex items-center justify-center shrink-0 ${
                                    item.isVeg ? 'border-emerald-500' : 'border-amber-600'
                                  }`}
                                >
                                  <span
                                    className={`w-2 h-2 rounded-full ${
                                      item.isVeg ? 'bg-emerald-500' : 'bg-amber-600'
                                    }`}
                                  />
                                </span>
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h4 className="font-black text-lg text-white leading-tight">
                                      {item.name}
                                    </h4>
                                    {isDishOut && (
                                      <span className="bg-red-600 text-white text-[9px] font-black uppercase px-1.5 py-0.5 rounded tracking-wider">
                                        86&apos;d Sold Out
                                      </span>
                                    )}
                                    {isDishLow && !isDishOut && (
                                      <span className="bg-amber-600 text-white text-[9px] font-black uppercase px-1.5 py-0.5 rounded tracking-wider">
                                        Low Stock
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-stone-400 mt-0.5">
                                    Across {item.tableBreakdown.length} active order ticket{item.tableBreakdown.length > 1 ? 's' : ''}
                                  </div>
                                </div>
                              </div>

                              <div className="text-right">
                                <div className="inline-flex items-center justify-center bg-orange-600 text-white font-black text-xl px-3 py-1 rounded-2xl shadow-sm">
                                  {item.totalQuantity}&times;
                                </div>
                                <div className={`text-[10px] font-bold mt-1 ${isUrgent ? 'text-red-400 animate-pulse' : 'text-stone-400'}`}>
                                  Wait: {longestWait}m
                                </div>
                              </div>
                            </div>

                            {/* Chef Quick Stock & 86 Button for this Dish */}
                            {matchedDish && (
                              <div className="py-2 px-3 bg-stone-800/80 rounded-xl my-2.5 flex items-center justify-between border border-stone-700/60">
                                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider flex items-center gap-1">
                                  <PackageX className="w-3 h-3 text-red-400" />
                                  <span>Kitchen Stock:</span>
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {isDishOut ? (
                                    <button
                                      onClick={() => handleSetItemStockStatus(matchedDish.id, 'in_stock')}
                                      className="bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[10px] px-2.5 py-1 rounded-lg transition shadow-xs flex items-center gap-1"
                                      title="Click to restore to In Stock globally"
                                    >
                                      <Check className="w-3 h-3" />
                                      <span>Restore Stock</span>
                                    </button>
                                  ) : (
                                    <>
                                      <button
                                        onClick={() =>
                                          handleSetItemStockStatus(
                                            matchedDish.id,
                                            isDishLow ? 'in_stock' : 'low_stock'
                                          )
                                        }
                                        className={`px-2 py-1 rounded-lg text-[10px] font-bold transition flex items-center gap-1 border ${
                                          isDishLow
                                            ? 'bg-amber-900/80 border-amber-500 text-amber-200'
                                            : 'bg-stone-700 hover:bg-stone-600 border-stone-600 text-stone-300'
                                        }`}
                                        title="Toggle Low Stock indicator for this dish"
                                      >
                                        <AlertTriangle className="w-2.5 h-2.5 text-amber-400" />
                                        <span>{isDishLow ? 'Low Stock' : 'Mark Low'}</span>
                                      </button>
                                      <button
                                        onClick={() => handleSetItemStockStatus(matchedDish.id, 'out_of_stock')}
                                        className="bg-red-600 hover:bg-red-700 text-white font-black text-[10px] px-2.5 py-1 rounded-lg transition shadow-xs flex items-center gap-1"
                                        title="Mark this dish Out of Stock (86) globally"
                                      >
                                        <Ban className="w-2.5 h-2.5" />
                                        <span>86 Out of Stock</span>
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            )}

                            {/* Table Breakdown */}
                            <div className="py-3 space-y-2">
                              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                                Table Allocation:
                              </span>
                              <div className="space-y-1.5">
                                {item.tableBreakdown.map((t, idx) => (
                                  <div
                                    key={idx}
                                    className="flex items-center justify-between bg-stone-800/80 px-3 py-2 rounded-xl text-xs"
                                  >
                                    <div className="flex items-center gap-2">
                                      <span className="font-extrabold text-orange-400">
                                        {t.tableNumber}
                                      </span>
                                      <span className="text-stone-400 font-mono text-[10px]">
                                        #{t.orderNumber}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      {t.notes && (
                                        <span className="text-[10px] text-amber-300 font-medium truncate max-w-[100px]">
                                          ★ {t.notes}
                                        </span>
                                      )}
                                      <span className="bg-stone-700 text-white font-black px-2 py-0.5 rounded-lg text-xs">
                                        {t.quantity}&times;
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Quick bulk action: Advance all associated orders */}
                          <div className="pt-3 border-t border-stone-800 flex gap-2">
                            <button
                              onClick={() => {
                                item.tableBreakdown.forEach((t) => {
                                  if (t.status === 'pending' || t.status === 'accepted') {
                                    updateOrderStatus(t.orderId, 'preparing');
                                  }
                                });
                              }}
                              className="flex-1 bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold py-2 rounded-xl text-xs transition text-center"
                            >
                              Cook All
                            </button>
                            <button
                              onClick={() => {
                                item.tableBreakdown.forEach((t) => {
                                  updateOrderStatus(t.orderId, 'ready');
                                });
                              }}
                              className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2 rounded-xl text-xs transition text-center shadow-xs"
                            >
                              Mark All Ready
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="py-16 text-center bg-white rounded-3xl border border-stone-200">
                    <ChefHat className="w-12 h-12 text-stone-300 mx-auto mb-3" />
                    <h3 className="text-sm font-bold text-stone-700">Kitchen bulk queue is clear!</h3>
                    <p className="text-xs text-stone-400 mt-1">
                      No dishes in pending or preparing status at the moment.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* KDS MODE 2: HORIZONTAL LIST VIEW */}
            {kdsViewMode === 'horizontal_list' && (
              <div className="bg-white rounded-2xl border border-stone-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 font-semibold uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="py-3 px-4">Table / Ticket</th>
                        <th className="py-3 px-4">Wait Time</th>
                        <th className="py-3 px-4">Dishes To Cook</th>
                        <th className="py-3 px-4">Kitchen Notes</th>
                        <th className="py-3 px-4">Current Status</th>
                        <th className="py-3 px-4 text-right">Kitchen Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {orders
                        .filter((o) => ['pending', 'accepted', 'preparing'].includes(o.status))
                        .map((ticket) => {
                          const elapsed = getElapsedMinutes(ticket.createdAt);
                          const isLongWait = elapsed >= 15;

                          return (
                            <tr key={ticket.id} className="hover:bg-stone-50/80 transition">
                              <td className="py-3 px-4">
                                <span className="font-black text-stone-900 text-base">
                                  {ticket.tableNumber}
                                </span>
                                <div className="text-[11px] font-mono text-stone-400">
                                  #{ticket.orderNumber}
                                </div>
                              </td>

                              <td className="py-3 px-4 whitespace-nowrap">
                                <span
                                  className={`inline-block font-extrabold px-2.5 py-1 rounded-lg text-xs ${
                                    isLongWait
                                      ? 'bg-red-500 text-white animate-pulse'
                                      : elapsed >= 10
                                      ? 'bg-amber-100 text-amber-900'
                                      : 'bg-stone-100 text-stone-700'
                                  }`}
                                >
                                  {elapsed} min
                                </span>
                              </td>

                              <td className="py-3 px-4">
                                <div className="space-y-1">
                                  {ticket.items.map((it, idx) => {
                                    const mItem = menuItems.find(
                                      (m) =>
                                        m.id === it.menuItemId ||
                                        m.name.trim().toLowerCase() === it.name.trim().toLowerCase()
                                    );
                                    const isOut = mItem ? !mItem.isAvailable : false;

                                    return (
                                      <div key={idx} className="flex items-center justify-between gap-2 py-0.5">
                                        <div className="flex items-center gap-2">
                                          <span className="w-5 h-5 rounded-md bg-orange-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                                            {it.quantity}
                                          </span>
                                          <span className="font-bold text-stone-900">{it.name}</span>
                                          {isOut && (
                                            <span className="bg-red-100 text-red-700 text-[9px] font-black uppercase px-1 rounded">
                                              86&apos;d
                                            </span>
                                          )}
                                          {it.notes && (
                                            <span className="text-[10px] text-amber-700 bg-amber-50 px-1 rounded">
                                              ★ {it.notes}
                                            </span>
                                          )}
                                        </div>
                                        {mItem && (
                                          <button
                                            onClick={() =>
                                              handleSetItemStockStatus(
                                                mItem.id,
                                                isOut ? 'in_stock' : 'out_of_stock'
                                              )
                                            }
                                            className={`text-[10px] px-2 py-0.5 rounded font-black transition flex items-center gap-1 ${
                                              isOut
                                                ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border border-emerald-300'
                                                : 'bg-stone-100 hover:bg-red-50 text-stone-500 hover:text-red-700 hover:border hover:border-red-200'
                                            }`}
                                            title={
                                              isOut
                                                ? 'Item is 86 sold out. Click to restore In Stock'
                                                : 'Quick 86: Mark dish Out of Stock globally'
                                            }
                                          >
                                            {isOut ? 'Restock' : '86 Dish'}
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>

                              <td className="py-3 px-4 max-w-xs text-stone-600">
                                {ticket.customerNotes ? (
                                  <span className="text-[11px] text-amber-800 bg-amber-50 px-2 py-1 rounded-lg block">
                                    {ticket.customerNotes}
                                  </span>
                                ) : (
                                  <span className="text-stone-300 italic">None</span>
                                )}
                              </td>

                              <td className="py-3 px-4 whitespace-nowrap">
                                <span
                                  className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded ${
                                    ticket.status === 'preparing'
                                      ? 'bg-orange-100 text-orange-900'
                                      : 'bg-blue-100 text-blue-900'
                                  }`}
                                >
                                  {ticket.status}
                                </span>
                              </td>

                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                {ticket.status === 'preparing' ? (
                                  <button
                                    onClick={() => updateOrderStatus(ticket.id, 'ready')}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-xl text-xs transition shadow-xs"
                                  >
                                    Mark Ready
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => updateOrderStatus(ticket.id, 'preparing')}
                                    className="bg-orange-600 hover:bg-orange-700 text-white font-bold px-3 py-1.5 rounded-xl text-xs transition shadow-xs"
                                  >
                                    Start Cooking
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>

                {orders.filter((o) => ['pending', 'accepted', 'preparing'].includes(o.status)).length === 0 && (
                  <div className="py-16 text-center">
                    <ChefHat className="w-10 h-10 text-stone-300 mx-auto mb-2" />
                    <h3 className="text-sm font-bold text-stone-700">Kitchen tickets clear!</h3>
                    <p className="text-xs text-stone-400 mt-1">
                      No active tickets requiring preparation.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* KDS MODE 3: TICKETS CARDS GRID */}
            {kdsViewMode === 'tickets' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {orders
                  .filter((o) => ['pending', 'accepted', 'preparing'].includes(o.status))
                  .map((ticket) => {
                    const elapsed = getElapsedMinutes(ticket.createdAt);
                    const isLongWait = elapsed >= 15;

                    return (
                      <div
                        key={ticket.id}
                        className={`bg-stone-900 text-white rounded-3xl p-5 border-2 shadow-md flex flex-col justify-between ${
                          isLongWait ? 'border-red-500' : 'border-stone-700'
                        }`}
                      >
                        <div>
                          {/* Header */}
                          <div className="flex items-start justify-between border-b border-stone-800 pb-3">
                            <div>
                              <span className="text-2xl font-black text-orange-400">
                                {ticket.tableNumber}
                              </span>
                              <div className="text-[11px] text-stone-400">
                                {ticket.orderNumber}
                              </div>
                            </div>

                            <div className="text-right">
                              <span
                                className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
                                  isLongWait
                                    ? 'bg-red-500 text-white animate-pulse'
                                    : 'bg-stone-800 text-stone-300'
                                }`}
                              >
                                {elapsed} min
                              </span>
                              <span className="text-[10px] uppercase font-bold text-stone-400 block mt-1">
                                {ticket.status}
                              </span>
                            </div>
                          </div>

                          {/* Order line items with large quantity */}
                          <div className="py-4 space-y-3">
                            {ticket.items.map((it, idx) => {
                              const mItem = menuItems.find(
                                (m) =>
                                  m.id === it.menuItemId ||
                                  m.name.trim().toLowerCase() === it.name.trim().toLowerCase()
                              );
                              const isOut = mItem ? !mItem.isAvailable : false;

                              return (
                                <div key={idx} className="flex items-center justify-between gap-3">
                                  <div className="flex items-start gap-3">
                                    <span className="w-7 h-7 rounded-lg bg-orange-600 text-white font-black text-sm flex items-center justify-center shrink-0">
                                      {it.quantity}
                                    </span>
                                    <div>
                                      <div className="flex items-center gap-2">
                                        <div className="font-extrabold text-base text-white">
                                          {it.name}
                                        </div>
                                        {isOut && (
                                          <span className="bg-red-600 text-white text-[9px] font-black uppercase px-1.5 py-0.5 rounded tracking-wider">
                                            86&apos;d
                                          </span>
                                        )}
                                      </div>
                                      {it.notes && (
                                        <div className="text-xs text-amber-300 font-medium">
                                          ★ {it.notes}
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {mItem && (
                                    <button
                                      onClick={() =>
                                        handleSetItemStockStatus(
                                          mItem.id,
                                          isOut ? 'in_stock' : 'out_of_stock'
                                        )
                                      }
                                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 transition flex items-center gap-1 border ${
                                        isOut
                                          ? 'bg-emerald-900/80 hover:bg-emerald-800 text-emerald-200 border-emerald-600'
                                          : 'bg-stone-800 hover:bg-red-950 text-stone-300 hover:text-red-300 border-stone-700 hover:border-red-600'
                                      }`}
                                      title={
                                        isOut
                                          ? 'Dish is 86 sold out. Click to restore In Stock'
                                          : 'Quick 86: Mark dish Out of Stock globally'
                                      }
                                    >
                                      {isOut ? (
                                        <>
                                          <Check className="w-2.5 h-2.5 text-emerald-400" />
                                          <span>Restock</span>
                                        </>
                                      ) : (
                                        <>
                                          <Ban className="w-2.5 h-2.5 text-red-400" />
                                          <span>86 Dish</span>
                                        </>
                                      )}
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {ticket.customerNotes && (
                            <div className="bg-amber-950/60 border border-amber-800/80 text-amber-200 p-2.5 rounded-xl text-xs mb-4">
                              <strong>Kitchen Note:</strong> {ticket.customerNotes}
                            </div>
                          )}
                        </div>

                        {/* Action */}
                        <div className="pt-3 border-t border-stone-800">
                          {ticket.status === 'preparing' ? (
                            <button
                              onClick={() => updateOrderStatus(ticket.id, 'ready')}
                              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm py-3 rounded-2xl transition shadow-sm"
                            >
                              Mark Ready for Waiter
                            </button>
                          ) : (
                            <button
                              onClick={() => updateOrderStatus(ticket.id, 'preparing')}
                              className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-2xl transition shadow-sm"
                            >
                              Start Cooking
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                {orders.filter((o) => ['pending', 'accepted', 'preparing'].includes(o.status))
                  .length === 0 && (
                  <div className="col-span-full py-16 text-center bg-white rounded-3xl border border-stone-200">
                    <ChefHat className="w-12 h-12 text-stone-300 mx-auto mb-3" />
                    <h3 className="text-sm font-bold text-stone-700">Kitchen queue clear!</h3>
                    <p className="text-xs text-stone-400 mt-1">
                      No pending food tickets at the moment.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: MENU & CATEGORY MANAGEMENT */}
        {activeTab === 'menu' && (
          <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
                  Menu &amp; Category Management
                </h1>
                <p className="text-xs text-stone-500 mt-0.5">
                  Update dish details, integer paise pricing (₹), and instant in-stock availability.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* View switcher: Horizontal Table List vs Grid Cards */}
                <div className="flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200 text-xs mr-2">
                  <button
                    onClick={() => setMenuViewMode('horizontal_list')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition ${
                      menuViewMode === 'horizontal_list'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Horizontal Table</span>
                  </button>
                  <button
                    onClick={() => setMenuViewMode('grid')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition ${
                      menuViewMode === 'grid'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    <Grid className="w-3.5 h-3.5" />
                    <span>Grid Cards</span>
                  </button>
                </div>

                <button
                  onClick={handleSyncAllToFirestore}
                  disabled={isSyncing}
                  className="bg-stone-900 hover:bg-stone-800 text-white font-semibold text-xs px-3.5 py-2.5 rounded-xl transition flex items-center gap-1.5 disabled:opacity-50"
                  title="Synchronize all menu dishes and categories to the Firestore database"
                >
                  <CloudUpload className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Syncing...' : 'Sync Menu to DB'}</span>
                </button>
                <button
                  onClick={() => setIsCategoryModalOpen(true)}
                  className="bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 font-semibold text-xs px-3.5 py-2.5 rounded-xl transition"
                >
                  + Add Category
                </button>
                <button
                  onClick={() => {
                    setEditingItem(null);
                    setItemName('');
                    setItemCatId(categories[0]?.id || '');
                    setItemPriceRupees('');
                    setItemDesc('');
                    setItemIsVeg(true);
                    setItemIsSpicy(false);
                    setItemIsAvailable(true);
                    setItemIsLowStock(false);
                    setItemStockCount('5');
                    setItemImageUrl('');
                    setIsItemModalOpen(true);
                  }}
                  className="bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs px-4 py-2.5 rounded-xl transition shadow-sm flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Dish</span>
                </button>
              </div>
            </div>

            {/* Filter and Search Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-stone-200">
              {/* Category Horizontal Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-none">
                <button
                  onClick={() => setMenuActiveCategoryFilter('all')}
                  className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition ${
                    menuActiveCategoryFilter === 'all'
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  All Dishes ({menuItems.length})
                </button>
                {categories.map((cat) => {
                  const count = menuItems.filter((i) => i.categoryId === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      onClick={() => setMenuActiveCategoryFilter(cat.id)}
                      className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition ${
                        menuActiveCategoryFilter === cat.id
                          ? 'bg-stone-900 text-white'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                      }`}
                    >
                      {cat.name} ({count})
                    </button>
                  );
                })}
              </div>

              {/* Search Box */}
              <div className="relative min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={menuSearchQuery}
                  onChange={(e) => setMenuSearchQuery(e.target.value)}
                  placeholder="Search dish or ingredient..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-orange-500"
                />
              </div>
            </div>

            {menuActiveCategoryFilter !== 'all' && (() => {
              const selectedCat = categories.find((c) => c.id === menuActiveCategoryFilter);
              const catDishesCount = menuItems.filter(
                (i) => i.categoryId === menuActiveCategoryFilter
              ).length;
              if (!selectedCat || catDishesCount === 0) return null;
              return (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-stone-50 border border-stone-200 rounded-2xl px-4 py-2.5 text-xs">
                  <div className="text-stone-700 font-medium">
                    Category Stock Update: <strong className="text-stone-900">{selectedCat.name}</strong>{' '}
                    <span className="text-stone-500 tabular-nums">({catDishesCount} dishes)</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleBulkCategoryMenuStock(selectedCat.id, 'in_stock')}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg transition whitespace-nowrap"
                    >
                      Mark All In Stock
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBulkCategoryMenuStock(selectedCat.id, 'low_stock')}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-semibold rounded-lg transition whitespace-nowrap"
                    >
                      Mark All Low Stock
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBulkCategoryMenuStock(selectedCat.id, 'out_of_stock')}
                      className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg transition whitespace-nowrap"
                    >
                      Mark All 86 Out
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Compute filtered menu items */}
            {(() => {
              const filteredMenuItems = menuItems.filter((it) => {
                const matchesCat =
                  menuActiveCategoryFilter === 'all' || it.categoryId === menuActiveCategoryFilter;
                const matchesSearch =
                  !menuSearchQuery ||
                  it.name.toLowerCase().includes(menuSearchQuery.toLowerCase()) ||
                  it.description?.toLowerCase().includes(menuSearchQuery.toLowerCase());
                return matchesCat && matchesSearch;
              });

              if (filteredMenuItems.length === 0) {
                return (
                  <div className="py-16 text-center bg-white rounded-3xl border border-stone-200">
                    <UtensilsCrossed className="w-10 h-10 text-stone-300 mx-auto mb-2" />
                    <h3 className="text-sm font-bold text-stone-700">No dishes found</h3>
                    <p className="text-xs text-stone-400 mt-1">
                      Try adjusting the search query or select a different category.
                    </p>
                  </div>
                );
              }

              return menuViewMode === 'horizontal_list' ? (
                /* HORIZONTAL LIST TABLE VIEW */
                <div className="bg-white rounded-2xl border border-stone-200 shadow-xs overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 font-semibold uppercase tracking-wider text-[10px]">
                        <tr>
                          <th className="py-3 px-4">Dish</th>
                          <th className="py-3 px-4">Category</th>
                          <th className="py-3 px-4">Description</th>
                          <th className="py-3 px-4">Price (INR)</th>
                          <th className="py-3 px-4">Inventory Stock</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {filteredMenuItems.map((item) => {
                          const cat = categories.find((c) => c.id === item.categoryId);

                          return (
                            <tr
                              key={item.id}
                              className={`transition ${
                                !item.isAvailable
                                  ? 'bg-stone-50/70 border-l-4 border-l-red-500 opacity-80'
                                  : item.isLowStock
                                  ? 'bg-amber-50/70 border-l-4 border-l-amber-500'
                                  : 'hover:bg-stone-50/80'
                              }`}
                            >
                              {/* Dish thumbnail & name */}
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="flex items-center gap-3">
                                  {item.imageUrl ? (
                                    <img
                                      src={item.imageUrl}
                                      alt={item.name}
                                      className="w-10 h-10 rounded-lg object-cover border border-stone-200 shrink-0"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 rounded-lg bg-stone-100 flex items-center justify-center text-stone-400 shrink-0 font-bold text-xs">
                                      🍛
                                    </div>
                                  )}
                                  <div>
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`w-3 h-3 rounded-xs border flex items-center justify-center shrink-0 ${
                                          item.isVeg ? 'border-emerald-600' : 'border-amber-800'
                                        }`}
                                      >
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full ${
                                            item.isVeg ? 'bg-emerald-600' : 'bg-amber-800'
                                          }`}
                                        />
                                      </span>
                                      <span className="font-extrabold text-stone-900 text-sm">
                                        {item.name}
                                      </span>
                                      {item.isSpicy && (
                                        <span className="text-[10px]" title="Spicy">
                                          🌶️
                                        </span>
                                      )}
                                      {!item.isAvailable && (
                                        <span className="bg-red-100 text-red-700 text-[9px] font-black uppercase px-1.5 py-0.5 rounded tracking-wider">
                                          86&apos;d Sold Out
                                        </span>
                                      )}
                                      {item.isAvailable && item.isLowStock && (
                                        <span className="bg-amber-100 text-amber-800 text-[9px] font-black uppercase px-1.5 py-0.5 rounded tracking-wider animate-pulse">
                                          Low Stock
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-stone-400 font-mono">
                                      ID: {item.id}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {/* Category tag */}
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span className="bg-stone-100 text-stone-700 px-2.5 py-1 rounded-lg text-[11px] font-semibold">
                                  {cat?.name || 'General'}
                                </span>
                              </td>

                              {/* Description */}
                              <td className="py-3 px-4 max-w-sm text-stone-500">
                                <p className="line-clamp-2 text-xs">{item.description}</p>
                              </td>

                              {/* Price */}
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span className="font-extrabold text-stone-900 text-sm">
                                  {formatPaise(item.pricePaise)}
                                </span>
                              </td>

                              {/* Inventory Stock Indicator & Quick Toggles */}
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="space-y-1.5">
                                  {/* Primary Status Indicator Badge (click cycles status) */}
                                  <button
                                    onClick={() => handleToggleItemAvailability(item.id, item)}
                                    className={`inline-flex items-center gap-1.5 text-xs font-black px-3 py-1 rounded-xl transition cursor-pointer shadow-2xs border ${
                                      !item.isAvailable
                                        ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                                        : item.isLowStock
                                        ? 'bg-amber-100 text-amber-900 border-amber-300 animate-pulse'
                                        : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                    }`}
                                    title="Click to cycle status: In Stock → Low Stock → Out of Stock (86)"
                                  >
                                    {!item.isAvailable ? (
                                      <>
                                        <Ban className="w-3 h-3 text-red-600" />
                                        <span>✕ 86 Out of Stock</span>
                                      </>
                                    ) : item.isLowStock ? (
                                      <>
                                        <AlertTriangle className="w-3 h-3 text-amber-600" />
                                        <span>⚠️ Low Stock ({item.stockCount || 5} left)</span>
                                      </>
                                    ) : (
                                      <>
                                        <Check className="w-3 h-3 text-emerald-600" />
                                        <span>✓ In Stock</span>
                                      </>
                                    )}
                                  </button>

                                  {/* Quick One-Click Status Selector Pills */}
                                  <div className="flex items-center gap-1 text-[10px] font-bold">
                                    <button
                                      onClick={() => handleSetItemStockStatus(item.id, 'in_stock')}
                                      className={`px-1.5 py-0.5 rounded transition ${
                                        item.isAvailable && !item.isLowStock
                                          ? 'bg-emerald-600 text-white font-black'
                                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                                      }`}
                                      title="Set In Stock"
                                    >
                                      In Stock
                                    </button>
                                    <button
                                      onClick={() => handleSetItemStockStatus(item.id, 'low_stock')}
                                      className={`px-1.5 py-0.5 rounded transition ${
                                        item.isAvailable && item.isLowStock
                                          ? 'bg-amber-500 text-white font-black'
                                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                                      }`}
                                      title="Highlight as Low Stock"
                                    >
                                      Low Stock
                                    </button>
                                    <button
                                      onClick={() => handleSetItemStockStatus(item.id, 'out_of_stock')}
                                      className={`px-1.5 py-0.5 rounded transition ${
                                        !item.isAvailable
                                          ? 'bg-red-600 text-white font-black'
                                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                                      }`}
                                      title="Mark Out of Stock (86)"
                                    >
                                      86 Out
                                    </button>
                                  </div>
                                </div>
                              </td>

                              {/* Actions */}
                              <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                                <button
                                  onClick={() => {
                                    setEditingItem(item);
                                    setItemName(item.name);
                                    setItemCatId(item.categoryId);
                                    setItemPriceRupees(paiseToRupees(item.pricePaise).toString());
                                    setItemDesc(item.description);
                                    setItemIsVeg(item.isVeg);
                                    setItemIsSpicy(!!item.isSpicy);
                                    setItemIsAvailable(item.isAvailable !== false);
                                    setItemIsLowStock(!!item.isLowStock);
                                    setItemStockCount(item.stockCount ? item.stockCount.toString() : '5');
                                    setItemImageUrl(item.imageUrl || '');
                                    setIsItemModalOpen(true);
                                  }}
                                  className="p-1.5 text-stone-500 hover:text-stone-900 bg-stone-100 hover:bg-stone-200 rounded-lg inline-flex items-center gap-1 font-semibold text-[11px]"
                                  title="Edit Dish"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  onClick={() => handleDeleteMenuItem(item.id)}
                                  className="p-1.5 text-red-500 hover:text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1 font-semibold text-[11px]"
                                  title="Delete Dish"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                /* GRID CARDS VIEW */
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredMenuItems.map((item) => (
                    <div
                      key={item.id}
                      className={`bg-white rounded-2xl p-4 border shadow-xs flex flex-col justify-between transition ${
                        !item.isAvailable
                          ? 'border-red-300 bg-red-50/10'
                          : item.isLowStock
                          ? 'border-amber-400 bg-amber-50/20'
                          : 'border-stone-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-3.5 h-3.5 rounded-xs border flex items-center justify-center shrink-0 ${
                                item.isVeg ? 'border-emerald-600' : 'border-amber-800'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  item.isVeg ? 'bg-emerald-600' : 'bg-amber-800'
                                }`}
                              />
                            </span>
                            <div>
                              <h3 className="font-bold text-stone-900 text-sm">{item.name}</h3>
                              {item.isSpicy && (
                                <span className="text-[10px]" title="Spicy">
                                  🌶️
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="font-extrabold text-stone-900 text-sm">
                            {formatPaise(item.pricePaise)}
                          </span>
                        </div>

                        <p className="text-xs text-stone-500 mt-2 line-clamp-2">
                          {item.description}
                        </p>

                        {item.imageUrl && (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="w-full h-28 object-cover rounded-xl mt-3 border border-stone-100"
                          />
                        )}
                      </div>

                      <div className="pt-3 mt-3 border-t border-stone-100 flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <button
                            onClick={() => handleToggleItemAvailability(item.id, item)}
                            className={`text-xs font-black px-2.5 py-1 rounded-xl transition flex items-center gap-1 border ${
                              !item.isAvailable
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : item.isLowStock
                                ? 'bg-amber-100 text-amber-900 border-amber-300'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}
                          >
                            {!item.isAvailable
                              ? '✕ 86 Out of Stock'
                              : item.isLowStock
                              ? `⚠️ Low Stock (${item.stockCount || 5} left)`
                              : '✓ In Stock'}
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => {
                                setEditingItem(item);
                                setItemName(item.name);
                                setItemCatId(item.categoryId);
                                setItemPriceRupees(paiseToRupees(item.pricePaise).toString());
                                setItemDesc(item.description);
                                setItemIsVeg(item.isVeg);
                                setItemIsSpicy(!!item.isSpicy);
                                setItemIsAvailable(item.isAvailable !== false);
                                setItemIsLowStock(!!item.isLowStock);
                                setItemStockCount(item.stockCount ? item.stockCount.toString() : '5');
                                setItemImageUrl(item.imageUrl || '');
                                setIsItemModalOpen(true);
                              }}
                              className="p-1.5 text-stone-400 hover:text-stone-700"
                              title="Edit Dish"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteMenuItem(item.id)}
                              className="p-1.5 text-stone-400 hover:text-red-600"
                              title="Delete Dish"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Quick 1-click pills */}
                        <div className="flex items-center gap-1 text-[10px] font-bold">
                          <button
                            onClick={() => handleSetItemStockStatus(item.id, 'in_stock')}
                            className={`flex-1 py-1 rounded transition text-center ${
                              item.isAvailable && !item.isLowStock
                                ? 'bg-emerald-600 text-white font-black'
                                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                            }`}
                          >
                            In Stock
                          </button>
                          <button
                            onClick={() => handleSetItemStockStatus(item.id, 'low_stock')}
                            className={`flex-1 py-1 rounded transition text-center ${
                              item.isAvailable && item.isLowStock
                                ? 'bg-amber-500 text-white font-black'
                                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                            }`}
                          >
                            Low Stock
                          </button>
                          <button
                            onClick={() => handleSetItemStockStatus(item.id, 'out_of_stock')}
                            className={`flex-1 py-1 rounded transition text-center ${
                              !item.isAvailable
                                ? 'bg-red-600 text-white font-black'
                                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                            }`}
                          >
                            86 Out
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        )}

        {/* TAB 4: TABLES & QR CODE GENERATOR */}
        {activeTab === 'tables' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
                  Tables &amp; Unguessable QR Standees
                </h1>
                <p className="text-xs text-stone-500 mt-0.5">
                  Manage restaurant dining tables and generate high-density printable QR standees.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleSyncAllToFirestore}
                  disabled={isSyncing}
                  className="bg-stone-900 hover:bg-stone-800 text-white font-semibold text-xs px-3.5 py-2.5 rounded-xl transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CloudUpload className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Syncing...' : 'Sync Tables to DB'}</span>
                </button>
                <button
                  onClick={() => setIsTableModalOpen(true)}
                  className="bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs px-4 py-2.5 rounded-xl transition shadow-sm flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Register New Table</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {tables.map((tbl) => (
                <div
                  key={tbl.id}
                  className="bg-white rounded-2xl p-5 border border-stone-200 shadow-xs flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-stone-900 text-base">
                        {tbl.tableNumber}
                      </span>
                      <span className="text-[10px] font-semibold text-stone-500 bg-stone-100 px-2 py-0.5 rounded">
                        Cap: {tbl.capacity}
                      </span>
                    </div>

                    <div className="text-xs text-stone-500 mt-1">{tbl.section}</div>

                    <div className="mt-4 p-3 bg-stone-50 rounded-xl border border-stone-100 text-center">
                      <QrCode className="w-16 h-16 text-stone-800 mx-auto" />
                      <div className="text-[10px] font-mono text-stone-400 mt-1 truncate">
                        {tbl.qrToken}
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 mt-3 border-t border-stone-100 space-y-2">
                    <button
                      onClick={() => {
                        setSelectedTableForQR(tbl);
                        setIsQRModalOpen(true);
                      }}
                      className="w-full bg-stone-900 hover:bg-stone-800 text-white font-semibold text-xs py-2 rounded-xl transition flex items-center justify-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print Standee Card</span>
                    </button>

                    <button
                      onClick={() =>
                        navigate(
                          `/menu/${restaurant.id}/${encodeURIComponent(tbl.tableNumber)}?t=${encodeURIComponent(tbl.qrToken)}`
                        )
                      }
                      className="w-full bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-xs py-1.5 rounded-xl transition flex items-center justify-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Test Menu URL</span>
                    </button>

                    <button
                      onClick={() => handleRegenerateTableQr(tbl.id)}
                      className="w-full bg-orange-50 hover:bg-orange-100 text-orange-800 font-semibold text-xs py-1.5 rounded-xl transition flex items-center justify-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Rotate QR Token</span>
                    </button>

                    <button
                      onClick={() => handleDeleteTable(tbl.id)}
                      className="w-full text-stone-400 hover:text-red-600 text-[11px] py-1 transition flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove Table</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: WAITERS & TABLE SERVICE */}
        {activeTab === 'waiters' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight flex items-center gap-2">
                  <UserCheck className="w-6 h-6 text-orange-600" />
                  <span>Waiters &amp; Table Service</span>
                </h1>
                <p className="text-xs text-stone-500 mt-0.5">
                  Live table delivery queue for food marked ready by the kitchen. Verify PhonePe payment status or collect at table.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    const link = `${window.location.origin}/#/waiter-login?restaurantId=${encodeURIComponent(activeRestaurantId)}`;
                    navigator.clipboard?.writeText(link).catch(() => {});
                    showNotice('Copied separate Waiter Login link');
                  }}
                  className="bg-stone-900 hover:bg-stone-800 text-white font-semibold text-xs px-3.5 py-2.5 rounded-xl transition shadow-sm flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copy Separate Waiter Login Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const link = `${window.location.origin}/#/kitchen?restaurantId=${encodeURIComponent(activeRestaurantId)}`;
                    navigator.clipboard?.writeText(link).catch(() => {});
                    showNotice('Copied separate Kitchen KDS link');
                  }}
                  className="bg-white hover:bg-stone-50 text-stone-800 border border-stone-300 font-semibold text-xs px-3.5 py-2.5 rounded-xl transition flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5 text-orange-600" />
                  <span>Copy Kitchen KDS Link</span>
                </button>
                <button
                  onClick={() => setIsWaiterModalOpen(true)}
                  className="bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs px-4 py-2.5 rounded-xl transition shadow-sm flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Register Waiter</span>
                </button>
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block">
                    Ready for Table Delivery
                  </span>
                  <div className="text-2xl font-black text-stone-900 mt-1 flex items-center gap-2">
                    <span>{orders.filter((o) => o.status === 'ready').length}</span>
                    {orders.filter((o) => o.status === 'ready').length > 0 && (
                      <span className="text-xs bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full animate-pulse">
                        Active Pickup
                      </span>
                    )}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold">
                  🛎️
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block">
                    Active Floor Waiters
                  </span>
                  <div className="text-2xl font-black text-stone-900 mt-1">
                    {waiters.filter((w) => w.isActive !== false).length}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-700 flex items-center justify-center font-bold">
                  <Users className="w-5 h-5 text-orange-600" />
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block">
                    Total Tables Served Today
                  </span>
                  <div className="text-2xl font-black text-stone-900 mt-1">
                    {waiters.reduce((a, w) => a + (w.totalOrdersServed || 0), 0)}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center font-bold">
                  <CheckCheck className="w-5 h-5 text-blue-600" />
                </div>
              </div>
            </div>

            {/* Pending Guest Service Calls Banner / Queue */}
            {serviceCalls.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-3xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Bell className="w-5 h-5 text-amber-600 animate-bounce" />
                    <h3 className="font-extrabold text-amber-950 text-sm">
                      Pending Guest Service Buzzer Requests ({serviceCalls.length})
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-amber-800">
                    Live Floor Buzzer Queue
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {serviceCalls.map((call) => (
                    <div
                      key={call.id}
                      className="bg-white rounded-2xl p-3.5 border border-amber-200 flex items-center justify-between gap-3 shadow-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-extrabold text-stone-900 text-sm">
                          {call.tableNumber}
                        </div>
                        <div className="text-[11px] font-bold uppercase text-orange-700">
                          {call.serviceType}
                        </div>
                        {call.notes && (
                          <div className="text-[11px] text-stone-500 truncate mt-0.5">
                            {call.notes}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleResolveServiceCall(call.id)}
                        className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-bold shrink-0 transition"
                      >
                        Resolve
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SECTION 1: READY FOR SERVICE QUEUE */}
            <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                <div>
                  <h3 className="font-extrabold text-stone-900 text-base flex items-center gap-2">
                    <span>🛎️ Kitchen Ready Orders &ndash; Table Delivery Queue</span>
                  </h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Chefs have marked these tickets ready. Waiters pick up from pass and serve to guest table.
                  </p>
                </div>
                <span className="text-xs font-bold bg-emerald-50 text-emerald-700 px-3 py-1 rounded-xl border border-emerald-200">
                  {orders.filter((o) => o.status === 'ready').length} Orders Waiting for Pickup
                </span>
              </div>

              {orders.filter((o) => o.status === 'ready').length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
                  {orders
                    .filter((o) => o.status === 'ready')
                    .map((ord) => {
                      const elapsed = getElapsedMinutes(ord.createdAt);
                      const isPhonePePaid = ord.paymentStatus === 'phonepe_upi_paid';
                      const isCounterPaid = ord.paymentStatus === 'counter_collected';
                      const isPaid = isPhonePePaid || isCounterPaid;

                      return (
                        <div
                          key={ord.id}
                          className="bg-white rounded-2xl p-5 border-2 border-emerald-300 shadow-sm flex flex-col justify-between"
                        >
                          <div>
                            {/* Header */}
                            <div className="flex items-start justify-between border-b border-stone-100 pb-3">
                              <div>
                                <span className="font-black text-2xl text-stone-900">
                                  {ord.tableNumber}
                                </span>
                                <div className="text-[11px] font-mono text-stone-500">
                                  #{ord.orderNumber} &bull; {elapsed}m ago
                                </div>
                              </div>
                              <div className="text-right">
                                <span className="font-extrabold text-stone-900 text-base">
                                  {formatPaise(ord.totalPaise)}
                                </span>
                                <span className="block text-[10px] font-black uppercase text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded mt-1">
                                  Ready at Pass
                                </span>
                              </div>
                            </div>

                            {/* Dishes List */}
                            <div className="py-3 space-y-1.5 text-xs">
                              {ord.items.map((it, idx) => (
                                <div key={idx} className="flex justify-between items-center text-stone-800">
                                  <div>
                                    <strong className="text-stone-900">{it.quantity}&times;</strong> {it.name}
                                  </div>
                                  <span className="font-mono text-stone-500">
                                    {formatPaise(it.subtotalPaise)}
                                  </span>
                                </div>
                              ))}
                            </div>

                            {ord.customerNotes && (
                              <div className="bg-amber-50 text-amber-900 p-2 rounded-xl text-[11px] mb-3">
                                <strong>Guest Note:</strong> {ord.customerNotes}
                              </div>
                            )}

                            {/* PAYMENT VERIFICATION STATUS BANNER */}
                            <div className="my-2 p-3 rounded-xl border text-xs">
                              {isPhonePePaid ? (
                                <div className="bg-purple-50/80 border-purple-200 -m-3 p-3 rounded-xl">
                                  <div className="flex items-center gap-1.5 text-[#5f259f] font-black">
                                    <span>✓ PhonePe Verified &ndash; Prepaid</span>
                                  </div>
                                  <p className="text-[11px] text-purple-900 mt-1 leading-snug">
                                    Payment settled directly via PhonePe UPI. <strong>Collect ₹0 at table.</strong> Deliver food directly.
                                  </p>
                                  {ord.upiTransactionId && (
                                    <div className="text-[9px] font-mono text-purple-700 truncate mt-1">
                                      TxID: {ord.upiTransactionId}
                                    </div>
                                  )}
                                </div>
                              ) : isCounterPaid ? (
                                <div className="bg-emerald-50 border-emerald-200 -m-3 p-3 rounded-xl">
                                  <div className="flex items-center gap-1.5 text-emerald-800 font-bold">
                                    <span>✓ Settled at Counter</span>
                                  </div>
                                  <p className="text-[11px] text-emerald-700 mt-1 leading-snug">
                                    Cash payment already settled with counter cashier.
                                  </p>
                                </div>
                              ) : (
                                <div className="bg-amber-50 border-amber-200 -m-3 p-3 rounded-xl space-y-2">
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-1.5 text-amber-900 font-black">
                                      <span>⚠️ Payment Due at Table: {formatPaise(ord.totalPaise)}</span>
                                    </div>
                                  </div>
                                  <p className="text-[11px] text-amber-800 leading-snug">
                                    Postpaid dining. Collect via PhonePe QR or cash from guest at table.
                                  </p>
                                  <div className="flex gap-2 pt-1">
                                    <button
                                      onClick={() => {
                                        setSelectedOrderForWaiterPayment(ord);
                                        setIsWaiterPhonePeModalOpen(true);
                                      }}
                                      className="flex-1 bg-[#5f259f] hover:bg-[#4d1e82] text-white font-bold py-1.5 px-2 rounded-lg text-[11px] transition flex items-center justify-center gap-1 shadow-xs"
                                    >
                                      <Smartphone className="w-3 h-3" />
                                      <span>PhonePe QR</span>
                                    </button>
                                    <button
                                      onClick={() => handleMarkPaymentCollected(ord.id)}
                                      className="flex-1 bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 font-bold py-1.5 px-2 rounded-lg text-[11px] transition text-center"
                                    >
                                      Collect Cash
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Assigned Waiter Searchable Dropdown */}
                            <div className="pt-2 space-y-1 text-xs">
                              <span className="text-stone-400 font-medium text-[11px] block">
                                Serving Waiter
                              </span>
                              <SearchableWaiterSelect
                                waiters={waiters}
                                orders={orders}
                                value={ord.assignedWaiterId || ''}
                                onChange={(waiterId) => handleAssignWaiterToOrder(ord.id, waiterId)}
                                tableSection={getOrderTableSection(ord)}
                                placeholder="Assign Waiter..."
                                compact
                              />
                            </div>
                          </div>

                          {/* Serve Action */}
                          <div className="pt-3 border-t border-stone-100 mt-3">
                            <button
                              onClick={() => handleWaiterServeOrder(ord)}
                              className="w-full bg-stone-900 hover:bg-stone-800 text-white font-black py-2.5 rounded-xl transition text-xs shadow-xs flex items-center justify-center gap-2"
                            >
                              <span>🛎️ Serve Order to {ord.tableNumber}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              ) : (
                <div className="py-12 text-center bg-stone-50 rounded-2xl border border-stone-100">
                  <ChefHat className="w-10 h-10 text-stone-300 mx-auto mb-2" />
                  <h4 className="text-sm font-bold text-stone-700">All prepared dishes served!</h4>
                  <p className="text-xs text-stone-400 mt-1">
                    When the kitchen marks cooking tickets ready, they appear here for waiter pickup and table delivery.
                  </p>
                </div>
              )}
            </div>

            {/* SECTION 2: WAITERS & FLOOR STAFF DIRECTORY */}
            <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                <div>
                  <h3 className="font-extrabold text-stone-900 text-base">
                    Floor Staff &amp; Waiters Directory
                  </h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Manage service personnel, assign dining sections, and track table delivery counts.
                  </p>
                </div>
                <span className="text-xs text-stone-500 font-semibold tabular-nums">
                  {waiters.filter((w) => w.isActive !== false).length} Active &middot; {waiters.length} Registered Staff
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 font-semibold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-3 px-4">Code &amp; PIN</th>
                      <th className="py-3 px-4">Staff Name</th>
                      <th className="py-3 px-4">Phone Number</th>
                      <th className="py-3 px-4">Assigned Section</th>
                      <th className="py-3 px-4">Tables Served</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {waiters.map((wtr) => {
                      const isWaiterActive = wtr.isActive !== false;
                      return (
                        <tr
                          key={wtr.id}
                          className={`transition ${
                            isWaiterActive
                              ? 'hover:bg-stone-50/80'
                              : 'bg-stone-50/70 opacity-75 hover:bg-stone-100/70'
                          }`}
                        >
                          <td className="py-3 px-4 font-mono">
                            <span
                              className={`font-bold ${
                                isWaiterActive ? 'text-orange-600' : 'text-stone-400'
                              }`}
                            >
                              {wtr.employeeCode}
                            </span>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] font-sans">
                              <span
                                className={
                                  ((wtr as WaiterStaffProfile).hasPin ?? Boolean(wtr.pinCode))
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-amber-700 font-semibold'
                                }
                              >
                                PIN:{' '}
                                {((wtr as WaiterStaffProfile).hasPin ?? Boolean(wtr.pinCode))
                                  ? 'Hashed'
                                  : 'Not Set'}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setPinResetWaiter(wtr as WaiterStaffProfile);
                                  setResetPinValue('');
                                }}
                                className="text-orange-600 hover:underline font-semibold"
                              >
                                Reset PIN
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4 font-extrabold text-stone-900 text-sm">
                            {wtr.name}
                          </td>
                          <td className="py-3 px-4 text-stone-600 font-mono">
                            {wtr.phone}
                          </td>
                          <td className="py-3 px-4">
                            <span className="bg-stone-100 text-stone-700 px-2.5 py-1 rounded-lg text-[11px] font-semibold">
                              {(wtr.assignedSections || []).join(', ')}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-extrabold text-stone-900 tabular-nums">
                            {wtr.totalOrdersServed || 0}
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isWaiterActive}
                              aria-label={`Set ${wtr.name} ${isWaiterActive ? 'Inactive' : 'Active'}`}
                              onClick={() => handleToggleWaiterActive(wtr.id)}
                              className="inline-flex items-center gap-2.5 py-0.5 px-1 -mx-1 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                            >
                              <span
                                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-150 ${
                                  isWaiterActive
                                    ? 'bg-emerald-600 border-emerald-600'
                                    : 'bg-stone-300 border-stone-300'
                                }`}
                              >
                                <span
                                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform duration-150 ${
                                    isWaiterActive ? 'translate-x-[18px]' : 'translate-x-[2px]'
                                  }`}
                                />
                              </span>
                              <span
                                className={`text-xs font-semibold ${
                                  isWaiterActive ? 'text-emerald-700' : 'text-stone-500'
                                }`}
                              >
                                {isWaiterActive ? 'Active' : 'Inactive'}
                              </span>
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => handleDeleteWaiter(wtr.id)}
                              className="p-1.5 text-stone-400 hover:text-red-600 rounded-lg transition"
                              title="Remove Waiter"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB: ORDER HISTORY & AUDITS */}
        {activeTab === 'history' && (
          <OrderHistoryTab
            orders={allHistoryOrders}
            restaurant={restaurant}
          />
        )}

        {/* TAB: VSW INVENTORY 360 */}
        {activeTab === 'inventory' && (
          <Inventory360Manager
            restaurant={restaurant}
            menuItems={menuItems}
            orders={orders}
            onMenuItemsSynced={async () => {
              try {
                const fresh = await fetchMenuItemsBackend(activeRestaurantId);
                setMenuItems(fresh);
                localStorage.setItem(`vsw_menu_items_${activeRestaurantId}`, JSON.stringify(fresh));
              } catch {}
            }}
          />
        )}

        {/* TAB 5: REPORTS & AUDIT LOG (Asia/Kolkata) */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
                Business Day Reports &amp; Analytics
              </h1>
              <p className="text-xs text-stone-500 mt-0.5">
                Computed on real persisted records within <strong>Asia/Kolkata</strong> day boundaries.
              </p>
            </div>

            {/* Metrics cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-xs">
                <span className="text-xs font-bold text-stone-500 uppercase tracking-wider">
                  Today&rsquo;s Orders (IST)
                </span>
                <div className="text-3xl font-extrabold text-stone-900 mt-2">
                  {todaysOrderCount}
                </div>
                <div className="text-[11px] text-stone-400 mt-1">
                  Excludes cancelled/rejected orders
                </div>
              </div>

              <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-xs">
                <span className="text-xs font-bold text-stone-500 uppercase tracking-wider">
                  Today&rsquo;s Order Value
                </span>
                <div className="text-3xl font-extrabold text-orange-600 mt-2">
                  {formatPaise(todaysTotalPaise)}
                </div>
                <div className="text-[11px] text-stone-400 mt-1">
                  Gross dine-in counter order total
                </div>
              </div>

              <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-xs">
                <span className="text-xs font-bold text-stone-500 uppercase tracking-wider">
                  Average Order Value (AOV)
                </span>
                <div className="text-3xl font-extrabold text-stone-900 mt-2">
                  {formatPaise(averageOrderPaise)}
                </div>
                <div className="text-[11px] text-stone-400 mt-1">
                  Per confirmed table ticket
                </div>
              </div>
            </div>

            {/* Notice on financial interpretation */}
            <div className="p-4 bg-stone-100 rounded-2xl border border-stone-200 text-xs text-stone-600">
              <strong className="text-stone-900">Operational Accounting Disclosure:</strong>{' '}
              These metrics reflect operational order totals submitted and processed through the QR OS. They represent table order volume and should not be treated as formal audited tax or accounting revenue.
            </div>

            {/* Popular Items Breakdown */}
            <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-xs">
              <h3 className="text-base font-bold text-stone-900 mb-4">
                Popular Dishes Ordered
              </h3>
              <div className="divide-y divide-stone-100 text-xs">
                {popularItems.slice(0, 5).map((pop, idx) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className="w-5 h-5 rounded-full bg-stone-100 font-bold text-stone-600 flex items-center justify-center text-[11px]">
                        {idx + 1}
                      </span>
                      <span className="font-bold text-stone-800">{pop.name}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-stone-900">{pop.count} orders</span>
                      <div className="text-[11px] text-stone-400 font-mono">
                        {formatPaise(pop.totalPaise)}
                      </div>
                    </div>
                  </div>
                ))}
                {popularItems.length === 0 && (
                  <div className="text-stone-400 py-4 text-center">
                    No orders recorded yet.
                  </div>
                )}
              </div>
            </div>

            {/* Complete Orders Audit Table */}
            <div className="bg-white rounded-2xl border border-stone-200 shadow-xs overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-stone-200 font-bold text-sm text-stone-900">
                Order History &amp; Audit Log
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="p-3">Order #</th>
                      <th className="p-3">Table</th>
                      <th className="p-3">Date / Time (IST)</th>
                      <th className="p-3">Items</th>
                      <th className="p-3">Total (₹)</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Counter Settle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {orders.map((ord) => (
                      <tr key={ord.id} className="hover:bg-stone-50/50">
                        <td className="p-3 font-mono font-bold text-stone-900">
                          {ord.orderNumber}
                        </td>
                        <td className="p-3 font-semibold">{ord.tableNumber}</td>
                        <td className="p-3 text-stone-500">{formatISTDateTime(ord.createdAt)}</td>
                        <td className="p-3 text-stone-600">{ord.itemCount} items</td>
                        <td className="p-3 font-bold font-mono text-stone-900">
                          {formatPaise(ord.totalPaise)}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                              ord.status === 'served'
                                ? 'bg-emerald-100 text-emerald-900'
                                : ord.status === 'rejected'
                                ? 'bg-red-100 text-red-900'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {ord.status}
                          </span>
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              ord.paymentStatus === 'phonepe_upi_paid'
                                ? 'text-[#5f259f] bg-purple-100 border border-purple-200'
                                : ord.paymentStatus === 'counter_collected'
                                ? 'text-emerald-700 bg-emerald-50'
                                : 'text-amber-800 bg-amber-50'
                            }`}
                          >
                            {ord.paymentStatus === 'phonepe_upi_paid'
                              ? 'PhonePe UPI'
                              : ord.paymentStatus === 'counter_collected'
                              ? 'Counter Paid'
                              : 'Unpaid'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: REWARDS & COINS MANAGEMENT */}
        {activeTab === 'rewards' && (
          <RewardsManager
            restaurantId={activeRestaurantId}
            orders={orders}
            onShowNotice={showNotice}
          />
        )}

        {/* TAB 7: RESTAURANT / LOCAL ENTERPRISE PROFILE & SETTINGS */}
        {activeTab === 'settings' && (
          <div className="space-y-6 max-w-2xl">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
                  Local Business &amp; Enterprise Profile
                </h1>
                <p className="text-xs text-stone-500 mt-0.5">
                  Update hired local business details, GST/FSSAI compliance, PhonePe UPI settlement, and address settings.
                </p>
              </div>
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => navigate('/super-admin')}
                  className="px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition flex items-center gap-1.5"
                >
                  <Shield className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Manage All Outlets in Super 360</span>
                </button>
              )}
            </div>

            <div className="bg-white p-6 sm:p-8 rounded-3xl border border-stone-200 shadow-xs space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Business / Outlet Name</label>
                  <input
                    type="text"
                    value={restaurant.name}
                    onChange={(e) => setRestaurant({ ...restaurant, name: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Outlet Format</label>
                  <select
                    value={restaurant.outletType || 'local_enterprise'}
                    onChange={(e) => setRestaurant({ ...restaurant, outletType: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none bg-white"
                  >
                    <option value="local_enterprise">Local Business / Enterprise Outlet</option>
                    <option value="dine_in">Dine-In / Family Restaurant</option>
                    <option value="qsr">QSR / Fast Casual Counter</option>
                    <option value="cafe">Café / Bistro / Tea Bar</option>
                    <option value="bakery">Bakery &amp; Sweet Shop</option>
                    <option value="cloud_kitchen">Cloud Kitchen</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Tagline / Subtitle</label>
                  <input
                    type="text"
                    value={restaurant.tagline || ''}
                    onChange={(e) => setRestaurant({ ...restaurant, tagline: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Cuisine / Business Category</label>
                  <input
                    type="text"
                    value={restaurant.cuisineType || ''}
                    onChange={(e) => setRestaurant({ ...restaurant, cuisineType: e.target.value })}
                    placeholder="e.g. Local Business / Multi-Cuisine"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Owner / Manager Name</label>
                  <input
                    type="text"
                    value={restaurant.ownerName || ''}
                    onChange={(e) => setRestaurant({ ...restaurant, ownerName: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Owner Email</label>
                  <input
                    type="email"
                    value={restaurant.ownerEmail || ''}
                    onChange={(e) => setRestaurant({ ...restaurant, ownerEmail: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">Street Address</label>
                <input
                  type="text"
                  value={restaurant.address || ''}
                  onChange={(e) => setRestaurant({ ...restaurant, address: e.target.value })}
                  placeholder="Full shop / street address"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={restaurant.phone}
                    onChange={(e) => setRestaurant({ ...restaurant, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">PIN Code</label>
                  <input
                    type="text"
                    value={restaurant.pinCode}
                    onChange={(e) => setRestaurant({ ...restaurant, pinCode: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">City</label>
                  <input
                    type="text"
                    value={restaurant.city}
                    onChange={(e) => setRestaurant({ ...restaurant, city: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">State</label>
                  <input
                    type="text"
                    value={restaurant.state}
                    onChange={(e) => setRestaurant({ ...restaurant, state: e.target.value })}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">GST Rate (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={28}
                    step={0.5}
                    value={restaurant.gstPercentage ?? 5}
                    onChange={(e) =>
                      setRestaurant({ ...restaurant, gstPercentage: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">GSTIN (Optional)</label>
                  <input
                    type="text"
                    value={restaurant.gstin || ''}
                    onChange={(e) => setRestaurant({ ...restaurant, gstin: e.target.value })}
                    placeholder="29ABCDE1234F1Z5"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">FSSAI License (Optional)</label>
                  <input
                    type="text"
                    value={restaurant.fssaiLicense || ''}
                    onChange={(e) => setRestaurant({ ...restaurant, fssaiLicense: e.target.value })}
                    placeholder="14-digit FSSAI ID"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
                  <span className="text-[10px] text-stone-400 uppercase tracking-wider block font-semibold">
                    Currency
                  </span>
                  <strong className="text-stone-900 text-sm">INR (₹)</strong>
                </div>
                <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
                  <span className="text-[10px] text-stone-400 uppercase tracking-wider block font-semibold">
                    GST Rate
                  </span>
                  <strong className="text-stone-900 text-sm">{restaurant.gstPercentage}%</strong>
                </div>
                <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
                  <span className="text-[10px] text-stone-400 uppercase tracking-wider block font-semibold">
                    Timezone
                  </span>
                  <strong className="text-stone-900 text-sm">Asia/Kolkata</strong>
                </div>
              </div>

              {/* PhonePe Business UPI Settings */}
              <div className="mt-4 p-4 rounded-2xl bg-gradient-to-br from-purple-50/70 via-white to-purple-50/50 border border-purple-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-[#5f259f] text-white font-black text-xs flex items-center justify-center shadow-xs">
                      पे
                    </div>
                    <div>
                      <h4 className="font-extrabold text-stone-900 text-xs">
                        PhonePe Merchant Integration
                      </h4>
                      <p className="text-[10px] text-purple-800">
                        Receive instant UPI settlements on table orders
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] bg-[#5f259f] text-white font-bold px-2 py-0.5 rounded-full">
                    Active
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block font-semibold text-stone-700 text-[11px] mb-1">
                      PhonePe Merchant UPI VPA / ID
                    </label>
                    <input
                      type="text"
                      value={restaurant.phonePeUpiVpa || ''}
                      onChange={(e) =>
                        setRestaurant({ ...restaurant, phonePeUpiVpa: e.target.value })
                      }
                      placeholder="e.g. restaurant@ybl"
                      className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-[#5f259f] focus:outline-none bg-white font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-stone-700 text-[11px] mb-1">
                      PhonePe Merchant ID (MID)
                    </label>
                    <input
                      type="text"
                      value={restaurant.phonePeMerchantId || ''}
                      onChange={(e) =>
                        setRestaurant({ ...restaurant, phonePeMerchantId: e.target.value })
                      }
                      placeholder="e.g. M230616048"
                      className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-[#5f259f] focus:outline-none bg-white font-mono text-xs"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-stone-500 leading-relaxed">
                  When guests choose PhonePe at the table, dynamic QR codes and intent links directly credit this merchant UPI VPA with zero platform commission.
                </p>
              </div>

              {/* DYNAMIC PAYMENT & ORDERING POLICY */}
              <div className="mt-4 p-5 rounded-2xl bg-white border-2 border-stone-200 space-y-4">
                <div>
                  <div className="flex items-center justify-between">
                    <h4 className="font-extrabold text-stone-900 text-sm flex items-center gap-2">
                      <span>⚙️ Table Payment &amp; Ordering Policy</span>
                    </h4>
                    <span className="text-[10px] font-mono uppercase bg-orange-100 text-orange-900 font-bold px-2 py-0.5 rounded">
                      Current: {restaurant.paymentPolicy || 'hybrid'}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 mt-1">
                    Configure whether table guests must pay upfront via PhonePe UPI before cooking begins or settle their bill after dining.
                  </p>
                </div>

                <div className="space-y-3">
                  {/* Option 1: Prepaid */}
                  <label
                    className={`block p-4 rounded-xl border-2 cursor-pointer transition ${
                      restaurant.paymentPolicy === 'prepaid'
                        ? 'border-orange-600 bg-orange-50/50'
                        : 'border-stone-200 hover:border-stone-300'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="paymentPolicy"
                        value="prepaid"
                        checked={restaurant.paymentPolicy === 'prepaid'}
                        onChange={() => setRestaurant({ ...restaurant, paymentPolicy: 'prepaid' })}
                        className="mt-1 text-orange-600 focus:ring-orange-500"
                      />
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <strong className="text-stone-900 text-xs">
                            1. Prepaid Mode &ndash; Pay First via PhonePe UPI
                          </strong>
                          <span className="text-[10px] bg-purple-100 text-[#5f259f] font-bold px-2 py-0.2 rounded-full">
                            QSR / Cafe Model
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-600 leading-relaxed">
                          Guests must complete PhonePe UPI payment at table checkout before their order is sent to the kitchen.
                        </p>
                        <div className="bg-white/80 p-2 rounded-lg border border-stone-200/60 text-[10px] text-stone-500">
                          <strong>Why Cafes &amp; Quick-Service use this:</strong> Eliminates unpaid table walkouts, speeds up kitchen preparation (only verified orders are cooked), and eliminates cashier bottleneck queues at closing time.
                        </div>
                      </div>
                    </div>
                  </label>

                  {/* Option 2: Postpaid */}
                  <label
                    className={`block p-4 rounded-xl border-2 cursor-pointer transition ${
                      restaurant.paymentPolicy === 'postpaid'
                        ? 'border-orange-600 bg-orange-50/50'
                        : 'border-stone-200 hover:border-stone-300'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="paymentPolicy"
                        value="postpaid"
                        checked={restaurant.paymentPolicy === 'postpaid'}
                        onChange={() => setRestaurant({ ...restaurant, paymentPolicy: 'postpaid' })}
                        className="mt-1 text-orange-600 focus:ring-orange-500"
                      />
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <strong className="text-stone-900 text-xs">
                            2. Postpaid Mode &ndash; Pay After Dining (Waiter Service)
                          </strong>
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.2 rounded-full">
                            Family &amp; Fine Dining
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-600 leading-relaxed">
                          Orders are transmitted straight to the kitchen. Waiters serve food, and guests settle the final bill at the end via Cash or Waiter&apos;s PhonePe QR.
                        </p>
                        <div className="bg-white/80 p-2 rounded-lg border border-stone-200/60 text-[10px] text-stone-500">
                          <strong>Why Family &amp; Fine-Dining use this:</strong> Guests frequently order in multiple rounds (starters, main course, extra naans, desserts). Paying upfront every round disrupts conversation. Waiter manages service and delivers final bill at the end.
                        </div>
                      </div>
                    </div>
                  </label>

                  {/* Option 3: Hybrid */}
                  <label
                    className={`block p-4 rounded-xl border-2 cursor-pointer transition ${
                      (restaurant.paymentPolicy === 'hybrid' || !restaurant.paymentPolicy)
                        ? 'border-orange-600 bg-orange-50/50'
                        : 'border-stone-200 hover:border-stone-300'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="paymentPolicy"
                        value="hybrid"
                        checked={restaurant.paymentPolicy === 'hybrid' || !restaurant.paymentPolicy}
                        onChange={() => setRestaurant({ ...restaurant, paymentPolicy: 'hybrid' })}
                        className="mt-1 text-orange-600 focus:ring-orange-500"
                      />
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <strong className="text-stone-900 text-xs">
                            3. Hybrid Mode &ndash; Guest Chooses at Table Checkout
                          </strong>
                          <span className="text-[10px] bg-blue-100 text-blue-800 font-bold px-2 py-0.2 rounded-full">
                            Casual Dining (Recommended)
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-600 leading-relaxed">
                          Guests can choose to either pay instantly via PhonePe for priority service, or select &quot;Pay after dining&quot; for traditional table service.
                        </p>
                        <div className="bg-white/80 p-2 rounded-lg border border-stone-200/60 text-[10px] text-stone-500">
                          <strong>Why Casual Dining uses this:</strong> Gives diners the freedom: solo diners or rushed lunch guests pay instantly with PhonePe, while larger leisurely groups pay the waiter at the end.
                        </div>
                      </div>
                    </div>
                  </label>
                </div>

                <div className="pt-2 border-t border-stone-100 flex items-center justify-between">
                  <div>
                    <strong className="text-stone-900 text-xs block">Enable Waiter Calling on Table Menu</strong>
                    <span className="text-[11px] text-stone-500">
                      Shows a &quot;Call Waiter / Request Service&quot; button on customer table view.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={restaurant.enableWaiterCalling !== false}
                    onChange={(e) =>
                      setRestaurant({ ...restaurant, enableWaiterCalling: e.target.checked })
                    }
                    className="w-4 h-4 text-orange-600 rounded focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="pt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleSaveRestaurantSettings}
                  className="bg-stone-900 hover:bg-stone-800 text-white font-semibold text-xs px-6 py-2.5 rounded-xl transition flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Local Business Settings</span>
                </button>

                <button
                  type="button"
                  onClick={handleSyncAllToFirestore}
                  disabled={isSyncing}
                  className="bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs px-6 py-2.5 rounded-xl transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CloudUpload className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Syncing to Database...' : 'Sync All Data to Firestore'}</span>
                </button>
              </div>
            </div>

            {/* Kitchen Display Terminal (KDS) PIN Security */}
            <div className="bg-white border border-stone-200 rounded-3xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-orange-600" />
                    <span>Kitchen Display Terminal (KDS) PIN</span>
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Configure a dedicated hashed terminal PIN so chefs can sign into the standalone Kitchen KDS screen.
                  </p>
                </div>
                <span
                  className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${
                    kitchenConfig.has_kds_pin
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {kitchenConfig.has_kds_pin ? 'KDS PIN Configured' : 'KDS PIN Not Set'}
                </span>
              </div>

              <form onSubmit={handleSaveKitchenPin} className="flex flex-wrap items-center gap-3 text-xs">
                <input
                  type="password"
                  inputMode="numeric"
                  minLength={4}
                  maxLength={8}
                  value={newKitchenPin}
                  onChange={(e) => setNewKitchenPin(e.target.value)}
                  placeholder="Enter new 4–8 digit Kitchen PIN"
                  className="flex-1 min-w-[220px] px-3.5 py-2.5 border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500 font-mono"
                />
                <button
                  type="submit"
                  disabled={savingKitchenPin}
                  className="px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-semibold transition disabled:opacity-50"
                >
                  {savingKitchenPin
                    ? 'Saving...'
                    : kitchenConfig.has_kds_pin
                    ? 'Rotate KDS PIN'
                    : 'Set KDS PIN'}
                </button>
              </form>
            </div>

            {/* Outlet Branches Management */}
            <div className="bg-white border border-stone-200 rounded-3xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-orange-600" />
                    <span>Outlet Branches ({branches.length})</span>
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Manage branches linked to {restaurant.name} for table and order routing.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsBranchModalOpen((v) => !v)}
                  className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isBranchModalOpen ? 'Cancel' : 'Add Branch'}</span>
                </button>
              </div>

              {isBranchModalOpen && (
                <form
                  onSubmit={handleCreateBranch}
                  className="p-4 rounded-2xl bg-stone-50 border border-stone-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
                >
                  <input
                    type="text"
                    required
                    value={newBranchName}
                    onChange={(e) => setNewBranchName(e.target.value)}
                    placeholder="Branch Name (e.g. Koramangala Express)"
                    className="px-3 py-2 border border-stone-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  <input
                    type="text"
                    required
                    value={newBranchCode}
                    onChange={(e) => setNewBranchCode(e.target.value)}
                    placeholder="Branch Code (e.g. BLR-KOR-02)"
                    className="px-3 py-2 border border-stone-300 rounded-xl bg-white font-mono uppercase focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  <input
                    type="tel"
                    value={newBranchPhone}
                    onChange={(e) => setNewBranchPhone(e.target.value)}
                    placeholder="Branch Phone (optional)"
                    className="px-3 py-2 border border-stone-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  <input
                    type="text"
                    value={newBranchAddress}
                    onChange={(e) => setNewBranchAddress(e.target.value)}
                    placeholder="Branch Address (optional)"
                    className="px-3 py-2 border border-stone-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs"
                    >
                      Save Branch
                    </button>
                  </div>
                </form>
              )}

              {branches.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {branches.map((br) => (
                    <div
                      key={br.id}
                      className="p-3.5 rounded-2xl border border-stone-200 bg-stone-50/70 flex items-start justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-stone-900">{br.name}</div>
                        <div className="text-[11px] font-mono text-stone-500">{br.branchCode}</div>
                        <div className="text-[11px] text-stone-600 mt-1">{br.address}</div>
                      </div>
                      {br.isMainBranch && (
                        <span className="text-[10px] font-bold bg-orange-100 text-orange-800 px-2 py-0.5 rounded-full shrink-0">
                          HQ
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Danger Zone: Delete Dummy / Unused Outlet */}
            <div className="bg-red-50/70 border border-red-200 rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-extrabold text-red-900 flex items-center gap-1.5">
                  <Trash2 className="w-4 h-4 text-red-600" />
                  <span>
                    {restaurant.isDemo || KNOWN_DUMMY_IDS.has(activeRestaurantId)
                      ? 'Remove Dummy Demo Restaurant'
                      : 'Delete This Outlet'}
                  </span>
                </h3>
                <p className="text-xs text-red-700 mt-1">
                  Permanently remove <strong>{restaurant.name}</strong> ({activeRestaurantId}) from this workspace and Cloud Firestore.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsDeleteOutletModalOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition shrink-0"
              >
                Delete Outlet
              </button>
            </div>
          </div>
        )}

        {/* TAB 8: SUBSCRIPTION & SAAS PLANS */}
        {activeTab === 'subscription' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-800 px-2.5 py-0.5 rounded-full border border-purple-200">
                    SaaS License &bull; {subscription.status}
                  </span>
                  <span className="text-[10px] font-bold text-stone-500">
                    Active Plan: <strong className="text-stone-900">{subscription.planName}</strong>
                  </span>
                </div>
                <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
                  Subscription &amp; Module Access
                </h1>
                <p className="text-xs text-stone-500 mt-0.5">
                  Manage your restaurant SaaS tier, pay via PhonePe UPI for immediate activation, or upgrade to access advanced kitchen and inventory modules.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => navigate('/pricing')}
                  className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-semibold text-xs transition flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Public Pricing Page</span>
                </button>
              </div>
            </div>

            {/* Current Active Plan Overview Card */}
            <div className="bg-linear-to-r from-stone-900 via-stone-800 to-stone-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
              <div className="absolute top-0 right-0 w-80 h-80 bg-orange-600/10 rounded-full blur-3xl pointer-events-none" />
              <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                  <div className="flex items-center gap-2 text-orange-400 text-xs font-bold uppercase tracking-wider">
                    <Sparkles className="w-4 h-4" />
                    <span>Current Active Subscription</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-black text-white mt-1">
                    {subscription.planName}
                  </h2>
                  <div className="flex items-center gap-4 mt-2 text-xs text-stone-300">
                    <div>
                      Billing Cycle: <strong className="text-white capitalize">{subscription.billingCycle}</strong>
                    </div>
                    <div>&bull;</div>
                    <div>
                      Status: <strong className="text-emerald-400">{subscription.status}</strong>
                    </div>
                    <div>&bull;</div>
                    <div>
                      Valid Till: <strong className="text-white">{new Date(subscription.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</strong>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {subscription.features.slice(0, 4).map((f, idx) => (
                      <span
                        key={idx}
                        className="text-[11px] bg-white/10 text-stone-200 px-3 py-1 rounded-full border border-white/10"
                      >
                        ✓ {f}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="text-left md:text-right shrink-0 bg-white/5 p-5 rounded-2xl border border-white/10 backdrop-blur-xs">
                  <div className="text-xs text-stone-400">Monthly Plan Rate</div>
                  <div className="text-3xl font-black text-white tracking-tight mt-0.5">
                    {formatPaise(subscription.pricePaise)}
                  </div>
                  <div className="text-[10px] text-stone-400 mt-0.5">
                    Paid via PhonePe (Txn: {subscription.upiTransactionId?.slice(0, 14)}...)
                  </div>
                </div>
              </div>
            </div>

            {/* Change / Upgrade Plan Section */}
            <div className="pt-2">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-lg font-bold text-stone-900">
                    Switch or Upgrade Your Plan
                  </h3>
                  <p className="text-xs text-stone-500">
                    Select a tier below. When you pay via PhonePe UPI, your restaurant will be enrolled immediately and features unlock instantly.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {PROPOSED_PRICING_PLANS.map((plan) => {
                  const isCurrent =
                    subscription.planId.toLowerCase() === plan.id.toLowerCase() ||
                    (plan.id === 'pro' && subscription.planId.toLowerCase().includes('pro')) ||
                    (plan.id === 'growth' && subscription.planId.toLowerCase().includes('growth'));

                  return (
                    <div
                      key={plan.id}
                      className={`p-6 rounded-3xl border flex flex-col justify-between transition relative ${
                        isCurrent
                          ? 'bg-emerald-50/40 border-emerald-400 ring-2 ring-emerald-500 shadow-md'
                          : plan.isPopular
                          ? 'bg-white border-orange-400 shadow-md ring-1 ring-orange-300'
                          : 'bg-white border-stone-200 shadow-xs'
                      }`}
                    >
                      {isCurrent && (
                        <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-emerald-600 text-white text-[10px] font-bold px-3 py-0.5 rounded-full uppercase tracking-wider shadow-xs flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Active Plan</span>
                        </div>
                      )}
                      {!isCurrent && plan.isPopular && (
                        <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-orange-600 text-white text-[10px] font-bold px-3 py-0.5 rounded-full uppercase tracking-wider shadow-xs">
                          {plan.badge || 'Recommended'}
                        </div>
                      )}

                      <div>
                        <div className="flex items-center justify-between">
                          <h4 className="font-bold text-stone-900 text-base">{plan.name}</h4>
                          <span className="text-[10px] font-semibold text-stone-500 bg-stone-100 px-2 py-0.5 rounded">
                            {plan.badge || 'SaaS'}
                          </span>
                        </div>

                        <div className="mt-3 flex items-baseline gap-1">
                          <span className="text-3xl font-black text-stone-900 tracking-tight">
                            {plan.displayPrice}
                          </span>
                          <span className="text-xs text-stone-500">/ month</span>
                        </div>

                        <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                          {plan.description}
                        </p>

                        <div className="mt-5 pt-4 border-t border-stone-100 space-y-2.5">
                          <div className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                            Plan Capabilities:
                          </div>
                          {plan.features.map((f, fIdx) => (
                            <div key={fIdx} className="flex items-start gap-2 text-xs text-stone-700">
                              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span className="leading-tight">{f}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="mt-6 pt-4 border-t border-stone-100">
                        <button
                          onClick={() => {
                            setSelectedPlanForUpgrade(plan);
                            setIsSubPaymentModalOpen(true);
                          }}
                          className={`w-full py-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm ${
                            isCurrent
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : plan.isPopular
                              ? 'bg-orange-600 hover:bg-orange-700 text-white'
                              : 'bg-stone-900 hover:bg-stone-800 text-white'
                          }`}
                        >
                          <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
                          <span>
                            {isCurrent ? 'Renew via PhonePe' : `Enroll in ${plan.name} Plan`}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Item Modal */}
      {isItemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl relative border border-stone-100">
            <button
              onClick={() => setIsItemModalOpen(false)}
              className="absolute top-5 right-5 text-stone-400 hover:text-stone-700"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-lg font-bold text-stone-900 mb-4">
              {editingItem ? 'Edit Menu Dish' : 'Add New Menu Dish'}
            </h2>
            <form onSubmit={handleSaveMenuItem} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-stone-700 mb-1">Dish Name</label>
                <input
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g. Rava Onion Dosa"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-stone-700 mb-1">Category</label>
                  <select
                    value={itemCatId}
                    onChange={(e) => setItemCatId(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-stone-700 mb-1">Price (₹ INR)</label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    value={itemPriceRupees}
                    onChange={(e) => setItemPriceRupees(e.target.value)}
                    placeholder="e.g. 120"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-stone-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={itemDesc}
                  onChange={(e) => setItemDesc(e.target.value)}
                  placeholder="Appetizing description..."
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-stone-700 mb-1">Image URL (Optional)</label>
                <input
                  type="url"
                  value={itemImageUrl}
                  onChange={(e) => setItemImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-6 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemIsVeg}
                    onChange={(e) => setItemIsVeg(e.target.checked)}
                    className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="font-semibold text-emerald-700">Pure Vegetarian</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemIsSpicy}
                    onChange={(e) => setItemIsSpicy(e.target.checked)}
                    className="rounded border-stone-300 text-red-600 focus:ring-red-500"
                  />
                  <span className="font-semibold text-red-700">Spicy Preparation</span>
                </label>
              </div>

              {/* Inventory & Stock Status */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3 space-y-2 mt-2">
                <label className="block font-bold text-stone-800 text-[11px] uppercase tracking-wider">
                  Inventory &amp; Stock Availability
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setItemIsAvailable(true);
                      setItemIsLowStock(false);
                    }}
                    className={`py-1.5 px-2 rounded-xl text-xs font-bold transition border ${
                      itemIsAvailable && !itemIsLowStock
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    ✓ In Stock
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setItemIsAvailable(true);
                      setItemIsLowStock(true);
                    }}
                    className={`py-1.5 px-2 rounded-xl text-xs font-bold transition border ${
                      itemIsAvailable && itemIsLowStock
                        ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                        : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    ⚠️ Low Stock
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setItemIsAvailable(false);
                      setItemIsLowStock(false);
                    }}
                    className={`py-1.5 px-2 rounded-xl text-xs font-bold transition border ${
                      !itemIsAvailable
                        ? 'bg-red-600 text-white border-red-600 shadow-xs'
                        : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    🛑 86 Sold Out
                  </button>
                </div>

                {itemIsLowStock && itemIsAvailable && (
                  <div className="pt-2 border-t border-stone-200 flex items-center justify-between gap-3">
                    <span className="text-[11px] text-stone-600 font-medium">
                      Portions remaining before 86:
                    </span>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={itemStockCount}
                      onChange={(e) => setItemStockCount(e.target.value)}
                      placeholder="e.g. 5"
                      className="w-20 px-2 py-1 text-xs border border-stone-300 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-amber-500 text-center font-bold"
                    />
                  </div>
                )}
              </div>

              <div className="pt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsItemModalOpen(false)}
                  className="px-4 py-2 text-stone-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-orange-600 text-white font-semibold px-5 py-2 rounded-xl hover:bg-orange-700 transition"
                >
                  Save Dish
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Table Modal */}
      {isTableModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl relative border border-stone-100">
            <button
              onClick={() => setIsTableModalOpen(false)}
              className="absolute top-5 right-5 text-stone-400 hover:text-stone-700"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-lg font-bold text-stone-900 mb-4">Register Table</h2>
            <form onSubmit={handleAddTable} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-stone-700 mb-1">Table Label / Number</label>
                <input
                  type="text"
                  required
                  value={newTableNumber}
                  onChange={(e) => setNewTableNumber(e.target.value)}
                  placeholder="e.g. Table 5 or T-12"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-stone-700 mb-1">Seating Capacity</label>
                <input
                  type="number"
                  value={newTableCapacity}
                  onChange={(e) => setNewTableCapacity(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-stone-700 mb-1">Dining Section</label>
                <input
                  type="text"
                  value={newTableSection}
                  onChange={(e) => setNewTableSection(e.target.value)}
                  placeholder="e.g. AC Section, Terrace, Garden"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsTableModalOpen(false)}
                  className="px-4 py-2 text-stone-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-orange-600 text-white font-semibold px-5 py-2 rounded-xl hover:bg-orange-700 transition"
                >
                  Generate QR &amp; Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl relative border border-stone-100">
            <button
              onClick={() => setIsCategoryModalOpen(false)}
              className="absolute top-5 right-5 text-stone-400 hover:text-stone-700"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-lg font-bold text-stone-900 mb-4">Add Menu Category</h2>
            <form onSubmit={handleAddCategory} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-stone-700 mb-1">Category Name</label>
                <input
                  type="text"
                  required
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="e.g. Tandoori Starters"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCategoryModalOpen(false)}
                  className="px-4 py-2 text-stone-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-orange-600 text-white font-semibold px-5 py-2 rounded-xl hover:bg-orange-700 transition"
                >
                  Create Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Order Rejection Modal */}
      {rejectingOrderId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl relative border border-stone-100">
            <h2 className="text-lg font-bold text-stone-900 mb-2">Reject Order</h2>
            <p className="text-xs text-stone-500 mb-4">
              Select or enter the operational reason for rejecting this order ticket:
            </p>
            <div className="space-y-3 text-xs">
              <select
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none bg-white"
              >
                <option value="Kitchen rush / High order volume">Kitchen rush / High order volume</option>
                <option value="Item ingredient out of stock">Item ingredient out of stock</option>
                <option value="Kitchen closed for shift change">Kitchen closed for shift change</option>
                <option value="Other operational reason">Other operational reason</option>
              </select>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectingOrderId(null)}
                  className="px-4 py-2 text-stone-600"
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  onClick={handleRejectOrder}
                  className="bg-red-600 text-white font-semibold px-5 py-2 rounded-xl hover:bg-red-700 transition"
                >
                  Confirm Rejection
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Register Waiter Modal */}
      {isWaiterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl relative border border-stone-100">
            <button
              onClick={() => setIsWaiterModalOpen(false)}
              className="absolute top-5 right-5 text-stone-400 hover:text-stone-700"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-lg font-bold text-stone-900 mb-1 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-orange-600" />
              <span>Register Floor Waiter</span>
            </h2>
            <p className="text-xs text-stone-500 mb-4">
              Add a waiter or server for table order delivery and payment collection.
            </p>
            <form onSubmit={handleAddWaiter} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-stone-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={newWaiterName}
                  onChange={(e) => setNewWaiterName(e.target.value)}
                  placeholder="e.g. Suresh Kumar"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-stone-700 mb-1">Employee Code</label>
                  <input
                    type="text"
                    value={newWaiterCode}
                    onChange={(e) => setNewWaiterCode(e.target.value)}
                    placeholder="e.g. W-04"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-stone-700 mb-1">Staff Login PIN</label>
                  <input
                    type="text"
                    maxLength={8}
                    value={newWaiterPin}
                    onChange={(e) => setNewWaiterPin(e.target.value)}
                    placeholder="1234"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-stone-700 mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={newWaiterPhone}
                    onChange={(e) => setNewWaiterPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-stone-700 mb-1">Assigned Section</label>
                  <input
                    type="text"
                    value={newWaiterSection}
                    onChange={(e) => setNewWaiterSection(e.target.value)}
                    placeholder="Main Dining Hall"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsWaiterModalOpen(false)}
                  className="px-4 py-2 text-stone-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-orange-600 text-white font-semibold px-5 py-2 rounded-xl hover:bg-orange-700 transition shadow-xs"
                >
                  Save Waiter Profile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Waiter Dynamic PhonePe QR Modal for Table Payment Collection */}
      {selectedOrderForWaiterPayment && (
        <PhonePeCheckoutModal
          isOpen={isWaiterPhonePeModalOpen}
          onClose={() => {
            setIsWaiterPhonePeModalOpen(false);
            setSelectedOrderForWaiterPayment(null);
          }}
          orderNumber={selectedOrderForWaiterPayment.orderNumber}
          tableNumber={selectedOrderForWaiterPayment.tableNumber}
          totalPaise={selectedOrderForWaiterPayment.totalPaise}
          merchantName={restaurant.name}
          merchantVpa={restaurant.phonePeUpiVpa || 'annapurna.restaurant@ybl'}
          onPaymentSuccess={async (txnId) => {
            const ord = selectedOrderForWaiterPayment;
            try {
              await updateDoc(doc(db, 'orders', ord.id), {
                paymentStatus: 'phonepe_upi_paid',
                upiTransactionId: txnId,
                updatedAt: new Date().toISOString(),
              });
            } catch (e) {}
            setOrders((prev) =>
              prev.map((o) =>
                o.id === ord.id
                  ? { ...o, paymentStatus: 'phonepe_upi_paid', upiTransactionId: txnId }
                  : o
              )
            );
            try {
              await executePostPaymentCoinCredit(
                { ...ord, paymentStatus: 'phonepe_upi_paid', upiTransactionId: txnId },
                'counter_staff'
              );
            } catch (err) {}
            showNotice(`PhonePe payment verified (Txn: ${txnId})! Order marked paid.`);
            setIsWaiterPhonePeModalOpen(false);
            setSelectedOrderForWaiterPayment(null);
          }}
        />
      )}

      {/* Printable QR Standee Modal */}
      <PrintableQRModal
        isOpen={isQRModalOpen}
        onClose={() => setIsQRModalOpen(false)}
        table={selectedTableForQR}
        restaurant={restaurant}
      />

      {/* Subscription PhonePe UPI Payment Modal */}
      {selectedPlanForUpgrade && (
        <SubscriptionPaymentModal
          isOpen={isSubPaymentModalOpen}
          onClose={() => {
            setIsSubPaymentModalOpen(false);
            setSelectedPlanForUpgrade(null);
          }}
          plan={selectedPlanForUpgrade}
          restaurantName={restaurant.name}
          restaurantId={activeRestaurantId}
          onEnrollmentSuccess={async (txnId) => {
            const planKey = selectedPlanForUpgrade.id as 'starter' | 'growth' | 'pro';
            const updated = await enrollSubscription(
              activeRestaurantId,
              planKey,
              selectedPlanForUpgrade.name,
              selectedPlanForUpgrade.monthlyPricePaise,
              txnId,
              selectedPlanForUpgrade.features
            );
            setSubscription(updated);
            showNotice(`Subscribed to ${selectedPlanForUpgrade.name}! Immediate plan access granted.`);
            setIsSubPaymentModalOpen(false);
            setSelectedPlanForUpgrade(null);
          }}
        />
      )}
      {/* Delete Outlet Confirmation Modal */}
      {isDeleteOutletModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-stone-900">
                    Delete Outlet Permanently?
                  </h3>
                  <p className="text-xs text-stone-500">
                    {restaurant.name} ({activeRestaurantId})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDeleteOutletModalOpen(false)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-stone-600 leading-relaxed">
              This removes the dummy or unused outlet from your workspace and deletes its tenant configuration, categories, tables, and subscription records from Cloud Firestore.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsDeleteOutletModalOpen(false)}
                disabled={deletingOutlet}
                className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 text-xs font-semibold hover:bg-stone-50 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteCurrentOutlet}
                disabled={deletingOutlet}
                className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition disabled:opacity-50"
              >
                {deletingOutlet ? 'Deleting...' : 'Confirm Delete Outlet'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Reset Waiter PIN Modal */}
      {pinResetWaiter && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-stone-900">Reset Staff Login PIN</h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  {pinResetWaiter.name} ({pinResetWaiter.employeeCode})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPinResetWaiter(null)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleResetWaiterPin} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-stone-700 mb-1">
                  New 4&ndash;8 Digit PIN (stored securely hashed)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  minLength={4}
                  maxLength={8}
                  value={resetPinValue}
                  onChange={(e) => setResetPinValue(e.target.value)}
                  placeholder="Enter new PIN"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPinResetWaiter(null)}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingWaiterPin}
                  className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold disabled:opacity-50"
                >
                  {savingWaiterPin ? 'Saving...' : 'Update PIN'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Generic In-App Delete Confirmation Modal */}
      {pendingDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-stone-900">
                    Confirm Removal
                  </h3>
                  <p className="text-xs text-stone-500">{pendingDeleteConfirm.label}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingDeleteConfirm(null)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              Are you sure you want to remove <strong>{pendingDeleteConfirm.label}</strong>? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingDeleteConfirm(null)}
                disabled={deletingTarget}
                className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 text-xs font-semibold hover:bg-stone-50 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executePendingDelete}
                disabled={deletingTarget}
                className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition disabled:opacity-50"
              >
                {deletingTarget ? 'Removing...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
