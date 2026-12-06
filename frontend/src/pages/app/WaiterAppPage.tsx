import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellRing,
  Check,
  CheckCheck,
  ChefHat,
  Clock,
  Coffee,
  CreditCard,
  Smartphone,
  UserCheck,
  Utensils,
  Volume2,
  VolumeX,
  AlertCircle,
  CheckCircle2,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../lib/router';
import {
  DEMO_RESTAURANT,
  DEMO_RESTAURANT_ID,
  DEMO_TABLES,
  DEMO_WAITERS,
} from '../../lib/demoData';
import { formatISTTime, formatPaise, getElapsedMinutes } from '../../lib/currency';
import { Order, Restaurant, Table, Waiter } from '../../types';
import { PhonePeCheckoutModal } from '../../components/payment/PhonePeCheckoutModal';
import { executePostPaymentCoinCredit } from '../../lib/rewards';
import {
  WaiterNotificationItem,
  broadcastWaiterEvent,
  getBrowserNotificationPermission,
  loadWaiterAlertHistory,
  playOrderReadyChime,
  requestBrowserNotificationPermission,
  saveLocalSyncedOrder,
  saveWaiterAlertHistory,
  sendBrowserOrderReadyNotification,
  sendBrowserTableCallNotification,
  subscribeWaiterEvents,
} from '../../lib/waiterAlerts';
import {
  ServiceCallRecord,
  assignWaiterToOrderBackend,
  collectCounterPaymentBackend,
  fetchOrdersBackend,
  fetchPublicRestaurant,
  fetchServiceCallsBackend,
  fetchTablesBackend,
  fetchWaitersBackend,
  getAuthToken,
  mapBackendOrder,
  mapBackendServiceCall,
  markOrderServedBackend,
  resolveServiceCallBackend,
  verifyPhonePePaymentBackend,
} from '../../lib/api';
import {
  RealtimeConnectionStatus,
  connectFloorSocket,
} from '../../lib/realtime';
import { SearchableWaiterSelect } from '../../components/common/SearchableWaiterSelect';
import { getCachedLocalRestaurants, isRestaurantDeleted } from '../../lib/tenantManager';

const ALLOW_DEV_DEMO_ALERT = Boolean(
  import.meta.env?.DEV && import.meta.env?.VITE_ALLOW_DEMO_AUTH === 'true'
);

type WaiterTab = 'ready' | 'kitchen' | 'history';

const ACTIVE_WAITER_STORAGE_KEY = (restaurantId: string) => `vsw_active_waiter_${restaurantId}`;

export const WaiterAppPage: React.FC = () => {
  const { navigate, search } = useRouter();
  const {
    activeRestaurantId: authRestaurantId,
    waiterSession,
    isSuperAdmin,
    userRole,
    signOutWaiter,
  } = useAuth();

  // Allow deep-linking to a specific restaurant & waiter profile via query params
  const urlParams = useMemo(() => new URLSearchParams(search), [search]);
  const fallbackRealId = useMemo(() => getCachedLocalRestaurants(false)[0]?.id || '', []);
  const restaurantId =
    urlParams.get('restaurantId') ||
    waiterSession?.restaurantId ||
    authRestaurantId ||
    fallbackRealId ||
    (isRestaurantDeleted(DEMO_RESTAURANT_ID) ? '' : DEMO_RESTAURANT_ID);
  const queryWaiterId = urlParams.get('waiterId') || waiterSession?.waiterId || '';

  const isDemoAllowed =
    ALLOW_DEV_DEMO_ALERT &&
    restaurantId === DEMO_RESTAURANT_ID &&
    !isRestaurantDeleted(DEMO_RESTAURANT_ID);
  const [restaurant, setRestaurant] = useState<Restaurant>(() =>
    isDemoAllowed
      ? DEMO_RESTAURANT
      : {
          ...DEMO_RESTAURANT,
          id: restaurantId,
          name: restaurantId ? 'Loading Outlet...' : 'No Outlet Selected',
          isDemo: false,
        }
  );
  const [waiters, setWaiters] = useState<Waiter[]>(() => (isDemoAllowed ? DEMO_WAITERS : []));
  const [tables, setTables] = useState<Table[]>(() => (isDemoAllowed ? DEMO_TABLES : []));
  const [orders, setOrders] = useState<Order[]>([]);
  const [serviceCalls, setServiceCalls] = useState<ServiceCallRecord[]>([]);
  const [wsStatus, setWsStatus] = useState<RealtimeConnectionStatus>('disconnected');
  const [loadingOrders, setLoadingOrders] = useState(true);

  const [activeTab, setActiveTab] = useState<WaiterTab>('ready');
  const [selectedWaiterId, setSelectedWaiterId] = useState<string>(() => {
    if (queryWaiterId) return queryWaiterId;
    return localStorage.getItem(ACTIVE_WAITER_STORAGE_KEY(restaurantId)) || 'all';
  });
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [onlyMyOrders, setOnlyMyOrders] = useState<boolean>(false);

  // Sync selected waiter ID when waiterSession logs in
  useEffect(() => {
    if (waiterSession?.waiterId && !isSuperAdmin) {
      setSelectedWaiterId(waiterSession.waiterId);
    }
  }, [waiterSession?.waiterId, isSuperAdmin]);

  // Audio & Browser Notification Preferences
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotificationPermission()
  );

  // Notification Feed & Incoming Ready Banner
  const [alertHistory, setAlertHistory] = useState<WaiterNotificationItem[]>(() =>
    loadWaiterAlertHistory(restaurantId)
  );
  const [toastMessage, setToastMessage] = useState<string>('');

  // PhonePe QR table settlement modal
  const [paymentOrder, setPaymentOrder] = useState<Order | null>(null);
  const [isPhonePeModalOpen, setIsPhonePeModalOpen] = useState(false);

  // Live minute ticker so elapsed times stay accurate
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  // Track which order IDs were already known to be 'ready' so we only chime on new transitions
  const knownReadyIdsRef = useRef<Set<string>>(new Set());
  const initialSnapshotDoneRef = useRef<boolean>(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  // Persist selected waiter identity on this device
  useEffect(() => {
    localStorage.setItem(ACTIVE_WAITER_STORAGE_KEY(restaurantId), selectedWaiterId);
  }, [restaurantId, selectedWaiterId]);

  // Persist alert history
  useEffect(() => {
    saveWaiterAlertHistory(restaurantId, alertHistory);
  }, [restaurantId, alertHistory]);

  const selectedWaiter = useMemo(
    () => waiters.find((w) => w.id === selectedWaiterId) || null,
    [waiters, selectedWaiterId]
  );

  // Lookup table section by tableId or tableNumber
  const tableSectionMap = useMemo(() => {
    const map = new Map<string, string>();
    tables.forEach((t) => {
      map.set(t.id, t.section);
      map.set(t.tableNumber.toLowerCase(), t.section);
    });
    return map;
  }, [tables]);

  const getOrderSection = (ord: Order): string => {
    return (
      tableSectionMap.get(ord.tableId) ||
      tableSectionMap.get((ord.tableNumber || '').toLowerCase()) ||
      'Main Dining Hall'
    );
  };

  const availableSections = useMemo(() => {
    const set = new Set<string>();
    tables.forEach((t) => {
      if (t.section) set.add(t.section);
    });
    waiters.forEach((w) => {
      (w.assignedSections || []).forEach((s) => set.add(s));
    });
    return Array.from(set);
  }, [tables, waiters]);

  // Helper to register an Order-Ready notification cleanly (deduped per order ready event)
  const triggerOrderReadyNotification = (ord: Order, forceAlert = false) => {
    if (!forceAlert && knownReadyIdsRef.current.has(ord.id)) return;
    knownReadyIdsRef.current.add(ord.id);

    const itemSummary = ord.items
      .slice(0, 3)
      .map((it) => `${it.quantity}× ${it.name}`)
      .join(', ');
    const extraCount = ord.items.length > 3 ? ` +${ord.items.length - 3} more` : '';

    const notifItem: WaiterNotificationItem = {
      id: `notif_${ord.id}_${Date.now()}`,
      kind: 'order_ready',
      restaurantId: ord.restaurantId,
      orderId: ord.id,
      orderNumber: ord.orderNumber,
      tableNumber: ord.tableNumber,
      itemSummary: `${itemSummary}${extraCount}`,
      totalPaise: ord.totalPaise,
      assignedWaiterId: ord.assignedWaiterId,
      assignedWaiterName: ord.assignedWaiterName,
      createdAt: new Date().toISOString(),
      acknowledged: false,
    };

    setAlertHistory((prev) => {
      const existsUnacked = prev.some(
        (n) => n.kind === 'order_ready' && n.orderId === ord.id && !n.acknowledged
      );
      if (existsUnacked && !forceAlert) return prev;
      return [notifItem, ...prev].slice(0, 60);
    });

    if (soundEnabled) {
      playOrderReadyChime();
    }
    sendBrowserOrderReadyNotification(ord);
  };

  const isAuthorizedForWaiter =
    Boolean(waiterSession) || isSuperAdmin || userRole === 'owner' || userRole === 'manager';

  // Authoritative FastAPI sync for outlet, waiters, tables, live orders, and persistent service calls
  const syncWaiterFloorState = async (showSpinner = false) => {
    if (!restaurantId || isRestaurantDeleted(restaurantId)) {
      setWaiters([]);
      setTables([]);
      setOrders([]);
      setServiceCalls([]);
      setLoadingOrders(false);
      return;
    }
    if (showSpinner) setLoadingOrders(true);
    try {
      const pubInfo = await fetchPublicRestaurant(restaurantId).catch(() => null);
      if (pubInfo) {
        setRestaurant((prev) => ({
          ...prev,
          id: pubInfo.id,
          name: pubInfo.name,
          city: pubInfo.city || prev.city,
          gstPercentage: pubInfo.gstPercentage,
          phonePeUpiVpa: pubInfo.phonePeUpiVpa ?? prev.phonePeUpiVpa,
        }));
      }

      if (!isAuthorizedForWaiter) {
        setLoadingOrders(false);
        return;
      }

      const [liveOrders, liveWaiters, liveTables, liveCalls] = await Promise.all([
        fetchOrdersBackend(restaurantId),
        fetchWaitersBackend(restaurantId, true).catch(() => [] as Waiter[]),
        fetchTablesBackend(restaurantId).catch(() => [] as Table[]),
        fetchServiceCallsBackend(restaurantId, true).catch(() => [] as ServiceCallRecord[]),
      ]);

      liveOrders.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      setOrders(liveOrders);
      if (liveWaiters.length > 0 || !isDemoAllowed) setWaiters(liveWaiters);
      if (liveTables.length > 0 || !isDemoAllowed) setTables(liveTables);
      setServiceCalls(liveCalls);

      if (!initialSnapshotDoneRef.current) {
        liveOrders.forEach((o) => {
          if (o.status === 'ready') knownReadyIdsRef.current.add(o.id);
        });
        initialSnapshotDoneRef.current = true;
      } else {
        liveOrders.forEach((o) => {
          if (o.status === 'ready' && !knownReadyIdsRef.current.has(o.id)) {
            triggerOrderReadyNotification(o);
          } else if (o.status !== 'ready') {
            knownReadyIdsRef.current.delete(o.id);
          }
        });
      }
    } catch (err: any) {
      if (err?.status === 401 && waiterSession) {
        signOutWaiter();
      }
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    knownReadyIdsRef.current = new Set();
    initialSnapshotDoneRef.current = false;
    syncWaiterFloorState(true);

    if (!isAuthorizedForWaiter || !restaurantId) return;
    const pollTimer = window.setInterval(() => {
      if (wsStatus !== 'connected') {
        syncWaiterFloorState(false);
      }
    }, 8000);
    return () => window.clearInterval(pollTimer);
  }, [restaurantId, isAuthorizedForWaiter]);

  // Real-time Floor WebSocket subscription (/api/v1/ws/floor?channel=waiter)
  useEffect(() => {
    if (!isAuthorizedForWaiter || !restaurantId || isRestaurantDeleted(restaurantId)) {
      setWsStatus('disconnected');
      return;
    }

    let cleanup: (() => void) | undefined;
    let cancelled = false;

    const startSocket = async () => {
      const token = waiterSession?.token || (await getAuthToken());
      if (cancelled || !token) return;

      cleanup = connectFloorSocket({
        restaurantId,
        token,
        channel: 'waiter',
        onStatusChange: (st) => {
          if (!cancelled) setWsStatus(st);
        },
        onReconnect: () => {
          syncWaiterFloorState(false);
        },
        onEvent: (evt) => {
          if (cancelled) return;
          if (
            evt.event === 'order:created' ||
            evt.event === 'order:updated' ||
            evt.event === 'order:ready'
          ) {
            if (!evt.data) return;
            const mapped = mapBackendOrder(evt.data);
            setOrders((prev) => {
              const without = prev.filter((o) => o.id !== mapped.id);
              return [mapped, ...without].sort(
                (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
              );
            });
            saveLocalSyncedOrder(restaurantId, mapped);
            if (evt.event === 'order:ready' || mapped.status === 'ready') {
              triggerOrderReadyNotification(mapped);
            } else {
              knownReadyIdsRef.current.delete(mapped.id);
              setAlertHistory((prev) =>
                prev.map((n) =>
                  n.orderId === mapped.id ? { ...n, acknowledged: true } : n
                )
              );
            }
          } else if (evt.event === 'service_call:created' && evt.data) {
            const call = mapBackendServiceCall(evt.data);
            setServiceCalls((prev) => {
              if (prev.some((c) => c.id === call.id)) return prev;
              return [call, ...prev];
            });
            const callItem: WaiterNotificationItem = {
              id: call.id,
              kind: 'table_call',
              restaurantId: call.restaurantId,
              tableNumber: call.tableNumber,
              itemSummary: `${call.serviceType.toUpperCase()}${call.notes ? `: ${call.notes}` : ' request at table'}`,
              createdAt: call.createdAt,
              acknowledged: false,
            };
            setAlertHistory((prev) => [callItem, ...prev.filter((n) => n.id !== call.id)].slice(0, 60));
            if (soundEnabled) playOrderReadyChime();
            sendBrowserTableCallNotification(call.tableNumber);
            showToast(`Table ${call.tableNumber} requested ${call.serviceType}`);
          } else if (evt.event === 'service_call:resolved' && evt.data) {
            const call = mapBackendServiceCall(evt.data);
            setServiceCalls((prev) => prev.filter((c) => c.id !== call.id));
            setAlertHistory((prev) =>
              prev.map((n) => (n.id === call.id ? { ...n, acknowledged: true } : n))
            );
          }
        },
      });
    };

    startSocket();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [restaurantId, isAuthorizedForWaiter, waiterSession?.token, soundEnabled]);

  // Same-browser BroadcastChannel listener for instant local preview responsiveness
  useEffect(() => {
    const unsubscribe = subscribeWaiterEvents((msg) => {
      if (msg.restaurantId !== restaurantId) return;

      if (msg.type === 'ORDER_READY') {
        setOrders((prev) => {
          const without = prev.filter((o) => o.id !== msg.order.id);
          return [msg.order, ...without].sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        });
        triggerOrderReadyNotification(msg.order, false);
      } else if (msg.type === 'ORDER_UPDATED') {
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === msg.order.id);
          const next = exists
            ? prev.map((o) => (o.id === msg.order.id ? msg.order : o))
            : [msg.order, ...prev];
          return next.sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        });
      }
    });

    return unsubscribe;
  }, [restaurantId, soundEnabled]);

  // Filtered Lists
  const filterByScope = (ord: Order) => {
    if (sectionFilter !== 'all' && getOrderSection(ord) !== sectionFilter) {
      return false;
    }
    if (onlyMyOrders && selectedWaiterId !== 'all') {
      return ord.assignedWaiterId === selectedWaiterId;
    }
    return true;
  };

  const readyOrders = useMemo(
    () => orders.filter((o) => o.status === 'ready' && filterByScope(o)),
    [orders, sectionFilter, onlyMyOrders, selectedWaiterId, tables]
  );

  const inKitchenOrders = useMemo(
    () =>
      orders.filter(
        (o) => ['pending', 'accepted', 'preparing'].includes(o.status) && filterByScope(o)
      ),
    [orders, sectionFilter, onlyMyOrders, selectedWaiterId, tables]
  );

  const servedOrders = useMemo(
    () => orders.filter((o) => o.status === 'served' && filterByScope(o)).slice(0, 20),
    [orders, sectionFilter, onlyMyOrders, selectedWaiterId, tables]
  );

  const unackedNotifications = useMemo(
    () => alertHistory.filter((n) => !n.acknowledged),
    [alertHistory]
  );

  // Actions
  const handleEnableBrowserAlerts = async () => {
    const perm = await requestBrowserNotificationPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      showToast('Browser notifications enabled for Order Ready alerts.');
    } else if (perm === 'denied') {
      showToast('Notifications blocked in browser settings. In-app alerts & sound remain active.');
    }
  };

  const handleAcknowledgeAlert = (notifId: string, claimOrderId?: string) => {
    setAlertHistory((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, acknowledged: true } : n))
    );
    if (claimOrderId && selectedWaiter) {
      handleAssignWaiter(claimOrderId, selectedWaiter.id);
    }
  };

  const handleAcknowledgeAll = () => {
    setAlertHistory((prev) => prev.map((n) => ({ ...n, acknowledged: true })));
  };

  const handleAssignWaiter = async (orderId: string, waiterId: string) => {
    if (!waiterId) return;
    const wtr = waiters.find((w) => w.id === waiterId);
    const waiterName = wtr ? wtr.name : '';

    try {
      await assignWaiterToOrderBackend(orderId, waiterId);
      const updatedAt = new Date().toISOString();
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                assignedWaiterId: waiterId,
                assignedWaiterName: waiterName,
                pickedUpByWaiterAt: updatedAt,
                updatedAt,
              }
            : o
        )
      );
      showToast(waiterName ? `Assigned to ${waiterName}` : 'Waiter assigned');
    } catch (err: any) {
      showToast(err?.message || 'Could not assign waiter to order.');
    }
  };

  const handleServeOrder = async (ord: Order) => {
    const nowIso = new Date().toISOString();
    const waiterIdToCredit = ord.assignedWaiterId || selectedWaiter?.id;
    const waiterNameToCredit = ord.assignedWaiterName || selectedWaiter?.name;

    try {
      await markOrderServedBackend(ord.id, waiterIdToCredit);
      const updatedOrder: Order = {
        ...ord,
        status: 'served',
        assignedWaiterId: waiterIdToCredit,
        assignedWaiterName: waiterNameToCredit,
        pickedUpByWaiterAt: ord.pickedUpByWaiterAt || nowIso,
        servedAt: nowIso,
        updatedAt: nowIso,
      };
      knownReadyIdsRef.current.delete(ord.id);
      setOrders((prev) => prev.map((o) => (o.id === ord.id ? updatedOrder : o)));
      setAlertHistory((prev) =>
        prev.map((n) => (n.orderId === ord.id ? { ...n, acknowledged: true } : n))
      );
      saveLocalSyncedOrder(restaurantId, updatedOrder);
      broadcastWaiterEvent({ type: 'ORDER_UPDATED', restaurantId, order: updatedOrder });

      if (waiterIdToCredit) {
        setWaiters((prev) =>
          prev.map((w) =>
            w.id === waiterIdToCredit
              ? { ...w, totalOrdersServed: (w.totalOrdersServed || 0) + 1 }
              : w
          )
        );
      }
      showToast(`Order #${ord.orderNumber} served to ${ord.tableNumber}`);
    } catch (err: any) {
      showToast(err?.message || 'Could not mark order served.');
    }
  };

  const handleResolveServiceCall = async (call: ServiceCallRecord) => {
    try {
      await resolveServiceCallBackend(call.id);
      setServiceCalls((prev) => prev.filter((c) => c.id !== call.id));
      setAlertHistory((prev) =>
        prev.map((n) => (n.id === call.id ? { ...n, acknowledged: true } : n))
      );
      showToast(`Resolved service request for ${call.tableNumber}`);
    } catch (err: any) {
      showToast(err?.message || 'Could not resolve service request.');
    }
  };

  const handleCollectCash = async (ord: Order) => {
    try {
      await collectCounterPaymentBackend({
        order_id: ord.id,
        restaurant_id: restaurantId,
        amount_paise: ord.totalPaise,
        payment_method: 'counter_cash',
      });
      const nowIso = new Date().toISOString();
      const updatedOrder: Order = {
        ...ord,
        paymentStatus: 'counter_collected',
        paymentMethod: 'counter_cash',
        updatedAt: nowIso,
      };
      setOrders((prev) => prev.map((o) => (o.id === ord.id ? updatedOrder : o)));
      saveLocalSyncedOrder(restaurantId, updatedOrder);
      broadcastWaiterEvent({ type: 'ORDER_UPDATED', restaurantId, order: updatedOrder });

      try {
        const creditResult = await executePostPaymentCoinCredit(updatedOrder, 'counter_staff');
        if (creditResult.credited) {
          showToast(
            `Cash collected for #${ord.orderNumber}. +${creditResult.coinsAwarded} loyalty coins credited.`
          );
          return;
        }
      } catch {}

      showToast(`Cash payment recorded for #${ord.orderNumber}`);
    } catch (err: any) {
      showToast(err?.message || 'Could not record cash collection.');
    }
  };

  // Dev-only alert chime/notification test helper
  const handleSimulateReadyAlert = () => {
    if (!ALLOW_DEV_DEMO_ALERT || !isDemoAllowed) return;
    const tablePick = tables[Math.floor(Math.random() * Math.max(tables.length, 1))] || DEMO_TABLES[0];
    const orderNum = `ORD-${Math.floor(2500 + Math.random() * 7000)}`;
    const nowIso = new Date().toISOString();
    const demoOrder: Order = {
      id: `ord_waiter_demo_${Date.now()}`,
      orderNumber: orderNum,
      restaurantId,
      tableId: tablePick.id,
      tableNumber: tablePick.tableNumber,
      qrToken: tablePick.qrToken,
      customerSessionToken: `sess_sim_${Date.now()}`,
      customerName: 'Walk-in Guest',
      items: [
        {
          menuItemId: 'item_paneer_tikka',
          name: 'Paneer Tikka Platter',
          pricePaise: 22000,
          quantity: 1,
          isVeg: true,
          subtotalPaise: 22000,
        },
      ],
      itemCount: 1,
      subtotalPaise: 22000,
      gstPaise: 1100,
      totalPaise: 23100,
      currency: 'INR',
      status: 'ready',
      paymentStatus: 'counter_unpaid',
      paymentMethod: 'counter_cash',
      assignedWaiterId: selectedWaiter?.id,
      assignedWaiterName: selectedWaiter?.name,
      createdAt: new Date(Date.now() - 4 * 60 * 1000).toISOString(),
      updatedAt: nowIso,
    };

    setOrders((prev) => [demoOrder, ...prev]);
    triggerOrderReadyNotification(demoOrder, true);
    setActiveTab('ready');
    showToast(`Kitchen marked #${demoOrder.orderNumber} (${demoOrder.tableNumber}) READY`);
  };

  // RBAC Guard 1: Kitchen staff cannot open Waiter Portal
  if (userRole === 'kitchen') {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-stone-200 p-8 text-center space-y-4">
          <ShieldCheck className="w-10 h-10 text-orange-600 mx-auto" />
          <h1 className="text-lg font-bold text-stone-900">Waiter Portal Restricted</h1>
          <p className="text-xs text-stone-600">
            You are signed in as <strong>Kitchen KDS Staff</strong>. Please use your Kitchen Display terminal or sign in separately as a Waiter.
          </p>
          <button
            type="button"
            onClick={() => navigate(`/kitchen?restaurantId=${encodeURIComponent(restaurantId)}`)}
            className="w-full min-h-[44px] rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition"
          >
            Return to Kitchen KDS
          </button>
        </div>
      </div>
    );
  }

  // RBAC Guard 2: Unauthenticated visitors or non-waiter accounts must sign in via Separate Waiter Login
  if (!isAuthorizedForWaiter) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-stone-200 p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-orange-600 text-white flex items-center justify-center mx-auto">
            <UserCheck className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-stone-900">Waiter Sign-In Required</h1>
          <p className="text-xs text-stone-600 leading-relaxed">
            Waiter Order-Ready Alerts operate on a separate role-based staff session. Sign in with your Employee Code and PIN on the dedicated Waiter Login page.
          </p>
          <button
            type="button"
            onClick={() => navigate(`/waiter-login?restaurantId=${encodeURIComponent(restaurantId)}`)}
            className="w-full min-h-[44px] rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition"
          >
            Go to Separate Waiter Login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 pb-24 md:pb-12">
      {/* Transient confirmation toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed top-16 right-4 z-50 bg-stone-900 text-white px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2"
        >
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Compact Sticky Top App Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Left: Super 360 Return (only if Super Admin) OR Waiter Identity */}
          <div className="flex items-center gap-3 min-w-0">
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => navigate('/super-admin')}
                className="min-h-[40px] px-2.5 rounded-lg bg-stone-900 text-white hover:bg-stone-800 transition flex items-center gap-1.5 text-xs font-semibold shrink-0"
                title="Back to VSW Super 360 Console"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline whitespace-nowrap">Super 360</span>
              </button>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 truncate">
                <span className="truncate">{restaurant.name}</span>
                <span className="text-stone-300 hidden sm:inline" aria-hidden="true">
                  /
                </span>
                <span className="text-stone-500 font-medium hidden sm:inline whitespace-nowrap">
                  {waiterSession
                    ? `${waiterSession.name} (${waiterSession.employeeCode})`
                    : 'Waiter Ready Alerts'}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Sound, Alert Controls & Waiter Sign Out */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) playOrderReadyChime();
                showToast(next ? 'Bell chime enabled' : 'Bell chime muted');
              }}
              className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                soundEnabled
                  ? 'bg-white border-stone-200 text-stone-800 hover:bg-stone-50'
                  : 'bg-stone-100 border-stone-200 text-stone-500'
              }`}
              title={soundEnabled ? 'Mute sound alerts' : 'Enable sound alerts'}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-orange-600" />
              ) : (
                <VolumeX className="w-4 h-4 text-stone-400" />
              )}
              <span className="hidden sm:inline">{soundEnabled ? 'Chime On' : 'Muted'}</span>
            </button>

            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={handleEnableBrowserAlerts}
                className="min-h-[40px] px-3 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-xs font-medium text-stone-800 transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Bell className="w-4 h-4 text-orange-600" />
                <span className="hidden md:inline">Enable Push Alerts</span>
              </button>
            )}

            {ALLOW_DEV_DEMO_ALERT && isDemoAllowed && (
              <button
                type="button"
                onClick={handleSimulateReadyAlert}
                className="min-h-[40px] px-3.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <BellRing className="w-4 h-4" />
                <span>Test Ready Alert</span>
              </button>
            )}

            {waiterSession && (
              <button
                type="button"
                onClick={() => {
                  signOutWaiter();
                  navigate(`/waiter-login?restaurantId=${encodeURIComponent(restaurantId)}`);
                }}
                className="min-h-[40px] px-3 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-stone-700 text-xs font-medium transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
                title="Sign out of Waiter session"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 space-y-6">
        {/* PERSISTENT TABLE SERVICE REQUESTS (GUEST BUZZER) */}
        {serviceCalls.length > 0 && (
          <section
            aria-live="polite"
            className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-amber-700" />
                <h2 className="text-sm font-bold text-amber-950">
                  Guest Table Service Requests ({serviceCalls.length})
                </h2>
              </div>
              <span className="text-[11px] font-medium text-amber-800">
                Live Table Buzzer Queue
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {serviceCalls.map((call) => (
                <div
                  key={call.id}
                  className="bg-white rounded-xl border border-amber-200 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-stone-900">
                      {call.tableNumber.startsWith('Table')
                        ? call.tableNumber
                        : `Table ${call.tableNumber}`}{' '}
                      · <span className="uppercase text-amber-700">{call.serviceType}</span>
                    </div>
                    <div className="text-[11px] text-stone-500 truncate mt-0.5">
                      {call.notes || 'Requested assistance'} ·{' '}
                      <span className="tabular-nums">{formatISTTime(call.createdAt)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleResolveServiceCall(call)}
                    className="min-h-[38px] px-3 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold shrink-0 transition"
                  >
                    Resolve
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* LIVE ORDER READY NOTIFICATION BANNER (Shown when unacknowledged alerts exist) */}
        {unackedNotifications.length > 0 && (
          <section
            aria-live="polite"
            className="bg-emerald-950 text-white rounded-2xl p-4 sm:p-5 border border-emerald-800 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <BellRing className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-medium text-emerald-300">
                    {unackedNotifications.length}{' '}
                    {unackedNotifications.length === 1
                      ? 'New Notification'
                      : 'New Notifications'}
                  </div>
                  <h2 className="text-base sm:text-lg font-semibold text-white tracking-tight">
                    {unackedNotifications[0].kind === 'order_ready'
                      ? `Order #${unackedNotifications[0].orderNumber} for ${unackedNotifications[0].tableNumber} is ready at pass`
                      : `Table Service Request at ${unackedNotifications[0].tableNumber}`}
                  </h2>
                  <p className="text-xs text-emerald-100 mt-0.5">
                    {unackedNotifications[0].itemSummary} ·{' '}
                    <span className="tabular-nums">
                      {formatISTTime(unackedNotifications[0].createdAt)}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    handleAcknowledgeAlert(
                      unackedNotifications[0].id,
                      unackedNotifications[0].orderId
                    )
                  }
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-semibold text-xs transition whitespace-nowrap"
                >
                  {selectedWaiter && unackedNotifications[0].orderId
                    ? `Acknowledge & Claim (${selectedWaiter.employeeCode})`
                    : 'Acknowledge'}
                </button>
                {unackedNotifications.length > 1 && (
                  <button
                    type="button"
                    onClick={handleAcknowledgeAll}
                    className="min-h-[44px] px-3 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-emerald-100 font-medium text-xs transition whitespace-nowrap"
                  >
                    Clear All ({unackedNotifications.length})
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Shift & Filter Toolbar + Summary Metrics */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Waiter Shift Identity & Section Filters */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-stone-900 tracking-tight">
                  Floor Waiter Pickup &amp; Alerts
                </h1>
                <p className="text-xs text-stone-500 mt-0.5">
                  Select your staff profile to receive kitchen ready alerts and claim table pickups.
                </p>
              </div>

              {/* Desktop Tab Switcher */}
              <div className="hidden md:flex items-center gap-1 p-1 bg-stone-100 rounded-xl shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('ready')}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                    activeTab === 'ready'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Ready ({readyOrders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('kitchen')}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                    activeTab === 'kitchen'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  In Kitchen ({inKitchenOrders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                    activeTab === 'history'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Alert Log ({alertHistory.length})
                </button>
              </div>
            </div>

            {/* Identity & Section Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-stone-500 mb-1">
                  Active Waiter on Device
                </label>
                <select
                  value={selectedWaiterId}
                  onChange={(e) => {
                    setSelectedWaiterId(e.target.value);
                    if (e.target.value === 'all') setOnlyMyOrders(false);
                  }}
                  className="w-full min-h-[44px] bg-stone-50 border border-stone-200 rounded-xl px-3 text-xs font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="all">All Floor Waiters (Pass Monitor)</option>
                  {waiters
                    .filter((w) => w.isActive !== false)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.employeeCode})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-stone-500 mb-1">
                  Dining Section
                </label>
                <select
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value)}
                  className="w-full min-h-[44px] bg-stone-50 border border-stone-200 rounded-xl px-3 text-xs font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="all">All Sections</option>
                  {availableSections.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  disabled={selectedWaiterId === 'all'}
                  onClick={() => setOnlyMyOrders((v) => !v)}
                  className={`w-full min-h-[44px] px-3 rounded-xl border text-xs font-semibold transition flex items-center justify-center gap-2 whitespace-nowrap ${
                    selectedWaiterId === 'all'
                      ? 'bg-stone-100 border-stone-200 text-stone-400 cursor-not-allowed'
                      : onlyMyOrders
                      ? 'bg-stone-900 border-stone-900 text-white'
                      : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <span>{onlyMyOrders ? 'My Tables Only' : 'Filter: My Tables'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Compact 3-Column Metrics Strip */}
          <div className="lg:col-span-5 grid grid-cols-3 gap-3">
            <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-col justify-between">
              <span className="text-xs font-medium text-stone-500">Ready at Pass</span>
              <div className="text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums mt-2">
                {readyOrders.length}
              </div>
              <span className="text-[11px] text-stone-500 mt-1">Waiting pickup</span>
            </div>

            <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-col justify-between">
              <span className="text-xs font-medium text-stone-500">In Kitchen</span>
              <div className="text-2xl sm:text-3xl font-bold text-stone-900 tabular-nums mt-2">
                {inKitchenOrders.length}
              </div>
              <span className="text-[11px] text-stone-500 mt-1">Preparing next</span>
            </div>

            <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-col justify-between">
              <span className="text-xs font-medium text-stone-500">Served</span>
              <div className="text-2xl sm:text-3xl font-bold text-stone-900 tabular-nums mt-2">
                {selectedWaiter
                  ? selectedWaiter.totalOrdersServed || servedOrders.length
                  : servedOrders.length}
              </div>
              <span className="text-[11px] text-stone-500 mt-1">
                {selectedWaiter ? selectedWaiter.employeeCode : 'All staff'}
              </span>
            </div>
          </div>
        </section>

        {/* TAB 1: READY FOR PICKUP */}
        {activeTab === 'ready' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-stone-900">
                Orders Ready for Table Delivery
              </h2>
              <span className="text-xs text-stone-500 tabular-nums">
                {readyOrders.length} waiting at kitchen pass
              </span>
            </div>

            {loadingOrders ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-64 bg-white rounded-2xl border border-stone-200 p-5 animate-pulse"
                  />
                ))}
              </div>
            ) : readyOrders.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {readyOrders.map((ord) => {
                  const elapsed = getElapsedMinutes(ord.updatedAt || ord.createdAt);
                  const isPhonePePaid = ord.paymentStatus === 'phonepe_upi_paid';
                  const isCounterPaid = ord.paymentStatus === 'counter_collected';
                  const sectionName = getOrderSection(ord);

                  return (
                    <article
                      key={ord.id}
                      className="bg-white rounded-2xl border border-emerald-300 p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        {/* Card Header */}
                        <div className="flex items-start justify-between gap-2 pb-3 border-b border-stone-100">
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-xl font-bold text-stone-900">
                                {ord.tableNumber}
                              </h3>
                              <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                                <CheckCircleIcon />
                                Ready
                              </span>
                            </div>
                            <div className="text-xs text-stone-500 mt-0.5 tabular-nums">
                              #{ord.orderNumber} · {sectionName} · {elapsed}m ago
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="text-base font-bold text-stone-900 tabular-nums">
                              {formatPaise(ord.totalPaise)}
                            </div>
                            <div className="text-[11px] text-stone-500 tabular-nums">
                              {ord.itemCount} items
                            </div>
                          </div>
                        </div>

                        {/* Items */}
                        <ul className="space-y-1.5 text-xs">
                          {ord.items.map((it, idx) => (
                            <li
                              key={idx}
                              className="flex items-start justify-between gap-2 text-stone-800"
                            >
                              <div>
                                <span className="font-semibold text-stone-900 tabular-nums">
                                  {it.quantity}×
                                </span>{' '}
                                <span>{it.name}</span>
                                {it.notes && (
                                  <span className="block text-[11px] text-amber-700 mt-0.5">
                                    Note: {it.notes}
                                  </span>
                                )}
                              </div>
                              <span className="text-stone-500 tabular-nums shrink-0">
                                {formatPaise(it.subtotalPaise)}
                              </span>
                            </li>
                          ))}
                        </ul>

                        {ord.customerNotes && (
                          <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-xs text-amber-900">
                            <strong>Guest Note:</strong> {ord.customerNotes}
                          </div>
                        )}

                        {/* Payment Status (Clean hairline surface, unboxed status text) */}
                        <div className="pt-2 border-t border-stone-100 space-y-2 text-xs">
                          {isPhonePePaid ? (
                            <div className="flex items-center justify-between text-purple-900">
                              <span className="font-semibold flex items-center gap-1.5">
                                <Smartphone className="w-3.5 h-3.5 text-[#5f259f]" />
                                PhonePe Prepaid
                              </span>
                              <span className="font-semibold text-emerald-700">Collect ₹0</span>
                            </div>
                          ) : isCounterPaid ? (
                            <div className="flex items-center justify-between text-emerald-800">
                              <span className="font-semibold flex items-center gap-1.5">
                                <CreditCard className="w-3.5 h-3.5" />
                                Counter Settled
                              </span>
                              <span className="font-semibold">Collect ₹0</span>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between text-amber-900">
                                <span className="font-semibold flex items-center gap-1.5">
                                  <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                                  Payment Due at Table
                                </span>
                                <span className="font-bold tabular-nums">
                                  {formatPaise(ord.totalPaise)}
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPaymentOrder(ord);
                                    setIsPhonePeModalOpen(true);
                                  }}
                                  className="min-h-[40px] rounded-xl bg-[#5f259f] hover:bg-[#4d1e82] text-white font-semibold text-xs transition flex items-center justify-center gap-1.5"
                                >
                                  <Smartphone className="w-3.5 h-3.5" />
                                  <span>PhonePe QR</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCollectCash(ord)}
                                  className="min-h-[40px] rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 font-semibold text-xs transition"
                                >
                                  Collect Cash
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Waiter Claim & Primary Serve Action */}
                      <div className="space-y-2.5 pt-2 border-t border-stone-100">
                        <div className="space-y-1 text-xs">
                          <span className="text-stone-500 block">Assigned Waiter</span>
                          <SearchableWaiterSelect
                            waiters={waiters}
                            orders={orders}
                            value={ord.assignedWaiterId || ''}
                            onChange={(waiterId) => handleAssignWaiter(ord.id, waiterId)}
                            tableSection={sectionName}
                            placeholder="Unassigned"
                            compact
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => handleServeOrder(ord)}
                          className="w-full min-h-[44px] rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-semibold text-xs transition flex items-center justify-center gap-2"
                        >
                          <Utensils className="w-4 h-4" />
                          <span>Mark Picked Up &amp; Served</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center space-y-3">
                <ChefHat className="w-10 h-10 text-stone-300 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-stone-900">
                    No dishes waiting at the kitchen pass
                  </h3>
                  <p className="text-xs text-stone-500 mt-1 max-w-md mx-auto">
                    As soon as the kitchen marks any cooking ticket as Ready, you will receive an
                    instant notification and chime here.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {ALLOW_DEV_DEMO_ALERT && isDemoAllowed && (
                    <button
                      type="button"
                      onClick={handleSimulateReadyAlert}
                      className="min-h-[44px] px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition flex items-center gap-1.5"
                    >
                      <BellRing className="w-4 h-4" />
                      <span>Test Order Ready Alert</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('kitchen')}
                    className="min-h-[44px] px-4 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold transition"
                  >
                    View In-Kitchen Queue ({inKitchenOrders.length})
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 2: IN KITCHEN (UPCOMING ORDERS) */}
        {activeTab === 'kitchen' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-stone-900">
                Currently Cooking in Kitchen
              </h2>
              <span className="text-xs text-stone-500 tabular-nums">
                {inKitchenOrders.length} active tickets
              </span>
            </div>

            {inKitchenOrders.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {inKitchenOrders.map((ord) => {
                  const elapsed = getElapsedMinutes(ord.createdAt);
                  const sectionName = getOrderSection(ord);
                  const statusLabel =
                    ord.status === 'preparing'
                      ? 'Cooking'
                      : ord.status === 'accepted'
                      ? 'Accepted'
                      : 'New';

                  return (
                    <article
                      key={ord.id}
                      className="bg-white rounded-2xl border border-stone-200 p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2 pb-3 border-b border-stone-100">
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-lg font-bold text-stone-900">
                                {ord.tableNumber}
                              </h3>
                              <span
                                className={`text-xs font-semibold ${
                                  ord.status === 'preparing' ? 'text-orange-700' : 'text-amber-700'
                                }`}
                              >
                                {statusLabel}
                              </span>
                            </div>
                            <div className="text-xs text-stone-500 mt-0.5 tabular-nums">
                              #{ord.orderNumber} · {sectionName} · {elapsed}m elapsed
                            </div>
                          </div>
                          <span className="text-sm font-bold text-stone-900 tabular-nums">
                            {formatPaise(ord.totalPaise)}
                          </span>
                        </div>

                        <ul className="space-y-1.5 text-xs text-stone-700">
                          {ord.items.map((it, idx) => (
                            <li key={idx} className="flex items-center justify-between gap-2">
                              <span>
                                <strong className="text-stone-900 tabular-nums">
                                  {it.quantity}×
                                </strong>{' '}
                                {it.name}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="pt-2 border-t border-stone-100 space-y-1 text-xs">
                        <span className="text-stone-500 block">Pre-assign Waiter</span>
                        <SearchableWaiterSelect
                          waiters={waiters}
                          orders={orders}
                          value={ord.assignedWaiterId || ''}
                          onChange={(waiterId) => handleAssignWaiter(ord.id, waiterId)}
                          tableSection={sectionName}
                          placeholder="Unassigned"
                          compact
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center space-y-2">
                <Coffee className="w-10 h-10 text-stone-300 mx-auto" />
                <h3 className="text-sm font-bold text-stone-900">Kitchen queue is clear</h3>
                <p className="text-xs text-stone-500">
                  Upcoming customer QR orders being prepared will appear here before they are ready.
                </p>
              </div>
            )}
          </section>
        )}

        {/* TAB 3: ALERT LOG & RECENTLY SERVED */}
        {activeTab === 'history' && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Notification Feed */}
            <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                <div>
                  <h2 className="text-base font-bold text-stone-900">
                    Notification Feed
                  </h2>
                  <p className="text-xs text-stone-500">
                    Order-ready alerts from kitchen pass &amp; guest table calls.
                  </p>
                </div>
                {unackedNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAcknowledgeAll}
                    className="text-xs font-semibold text-orange-600 hover:underline"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              {alertHistory.length > 0 ? (
                <ul className="divide-y divide-stone-100">
                  {alertHistory.map((item) => (
                    <li
                      key={item.id}
                      className="py-3 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 text-xs font-semibold text-stone-900">
                          <span>
                            {item.kind === 'order_ready'
                              ? `Order Ready — ${item.tableNumber}`
                              : `Call Waiter — ${item.tableNumber}`}
                          </span>
                          <span className="text-stone-400 font-normal tabular-nums">
                            {formatISTTime(item.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-stone-600">
                          {item.orderNumber ? `#${item.orderNumber} · ` : ''}
                          {item.itemSummary}
                        </p>
                      </div>

                      <span
                        className={`text-xs font-medium shrink-0 ${
                          item.acknowledged ? 'text-stone-400' : 'text-emerald-700'
                        }`}
                      >
                        {item.acknowledged ? 'Seen' : 'New'}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="py-10 text-center text-xs text-stone-500">
                  No notifications received yet in this session.
                </div>
              )}
            </div>

            {/* Recently Served */}
            <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                <div>
                  <h2 className="text-base font-bold text-stone-900">
                    Recently Served Tables
                  </h2>
                  <p className="text-xs text-stone-500">
                    Completed table deliveries &amp; settlement status.
                  </p>
                </div>
                <span className="text-xs text-stone-500 tabular-nums">
                  {servedOrders.length} orders
                </span>
              </div>

              {servedOrders.length > 0 ? (
                <ul className="divide-y divide-stone-100">
                  {servedOrders.map((ord) => (
                    <li
                      key={ord.id}
                      className="py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-stone-900">
                          {ord.tableNumber} · #{ord.orderNumber}
                        </div>
                        <div className="text-stone-500 mt-0.5">
                          {ord.assignedWaiterName || 'Floor Staff'} ·{' '}
                          <span className="tabular-nums">
                            {formatISTTime(ord.servedAt || ord.updatedAt)}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-stone-900 tabular-nums">
                          {formatPaise(ord.totalPaise)}
                        </div>
                        <div className="text-[11px] text-emerald-700 font-medium">
                          {ord.paymentStatus === 'phonepe_upi_paid'
                            ? 'PhonePe Paid'
                            : ord.paymentStatus === 'counter_collected'
                            ? 'Cash Settled'
                            : 'Bill Open'}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="py-10 text-center text-xs text-stone-500">
                  Served orders will appear here after floor pickup.
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation (<= 64px height, <10% mobile viewport) */}
      <nav
        aria-label="Waiter workspace navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-stone-200 grid grid-cols-3 h-16"
      >
        <button
          type="button"
          onClick={() => setActiveTab('ready')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
            activeTab === 'ready' ? 'text-orange-600' : 'text-stone-500'
          }`}
        >
          <BellRing className="w-5 h-5" />
          <span className="tabular-nums">Ready ({readyOrders.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('kitchen')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
            activeTab === 'kitchen' ? 'text-orange-600' : 'text-stone-500'
          }`}
        >
          <Clock className="w-5 h-5" />
          <span className="tabular-nums">Kitchen ({inKitchenOrders.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
            activeTab === 'history' ? 'text-orange-600' : 'text-stone-500'
          }`}
        >
          <CheckCheck className="w-5 h-5" />
          <span className="tabular-nums">
            Alerts {unackedNotifications.length > 0 ? `(${unackedNotifications.length})` : ''}
          </span>
        </button>
      </nav>

      {/* PhonePe Table Payment Collection Modal */}
      {paymentOrder && (
        <PhonePeCheckoutModal
          isOpen={isPhonePeModalOpen}
          onClose={() => {
            setIsPhonePeModalOpen(false);
            setPaymentOrder(null);
          }}
          orderNumber={paymentOrder.orderNumber}
          tableNumber={paymentOrder.tableNumber}
          totalPaise={paymentOrder.totalPaise}
          merchantName={restaurant.name}
          merchantVpa={restaurant.phonePeUpiVpa}
          onPaymentSuccess={async (txnId) => {
            const target = paymentOrder;
            try {
              await verifyPhonePePaymentBackend({
                order_id: target.id,
                idempotency_key: `pp_${target.id}_${txnId}`,
                amount_paise: target.totalPaise,
                provider_transaction_id: txnId,
                status: 'SUCCESS',
              });
            } catch (err: any) {
              showToast(err?.message || 'PhonePe verification warning.');
            }
            const nowIso = new Date().toISOString();
            const updatedOrder: Order = {
              ...target,
              paymentStatus: 'phonepe_upi_paid',
              paymentMethod: 'phonepe_upi',
              upiTransactionId: txnId,
              updatedAt: nowIso,
            };
            setOrders((prev) => prev.map((o) => (o.id === target.id ? updatedOrder : o)));
            saveLocalSyncedOrder(restaurantId, updatedOrder);
            broadcastWaiterEvent({ type: 'ORDER_UPDATED', restaurantId, order: updatedOrder });

            try {
              await executePostPaymentCoinCredit(updatedOrder, 'phonepe');
            } catch {}

            showToast(`PhonePe payment verified (Txn: ${txnId})`);
            setIsPhonePeModalOpen(false);
            setPaymentOrder(null);
          }}
        />
      )}
    </div>
  );
};

const CheckCircleIcon: React.FC = () => (
  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
);
