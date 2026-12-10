import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChefHat,
  Check,
  Clock,
  Flame,
  KeyRound,
  Layers,
  Loader2,
  LogOut,
  PackageCheck,
  PackageX,
  RefreshCw,
  ShieldCheck,
  Store,
  UtensilsCrossed,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../lib/router';
import { DEMO_RESTAURANT, DEMO_RESTAURANT_ID } from '../../lib/demoData';
import { formatISTTime, getElapsedMinutes } from '../../lib/currency';
import { MenuItem, Order, OrderStatus, Restaurant } from '../../types';
import {
  broadcastWaiterEvent,
  playOrderReadyChime,
  saveLocalSyncedOrder,
} from '../../lib/waiterAlerts';
import {
  KitchenBulkPrepResponse,
  KotInventorySummary,
  fetchKitchenBulkPrepBackend,
  fetchKitchenTicketsBackend,
  fetchKotInventorySummaryBackend,
  fetchMenuItemsBackend,
  fetchPublicRestaurant,
  getAuthToken,
  kitchenPinLoginBackend,
  mapBackendMenuItem,
  mapBackendOrder,
  setMenuItemStockBackend,
  updateOrderStatusBackend,
} from '../../lib/api';
import {
  RealtimeConnectionStatus,
  connectFloorSocket,
} from '../../lib/realtime';
import { getCachedLocalRestaurants, isRestaurantDeleted } from '../../lib/tenantManager';

type KdsTab = 'tickets' | 'bulk_prep' | 'stock86';

export const KitchenAppPage: React.FC = () => {
  const { navigate, search } = useRouter();
  const {
    activeRestaurantId,
    isSuperAdmin,
    userRole,
    kitchenSession,
    signInAsKitchen,
    signOutKitchen,
  } = useAuth();

  const urlParams = useMemo(() => new URLSearchParams(search), [search]);
  const fallbackRealId = useMemo(() => getCachedLocalRestaurants(false)[0]?.id || '', []);
  const allowDevDemo = Boolean(
    import.meta.env?.DEV && import.meta.env?.VITE_ALLOW_DEMO_AUTH === 'true'
  );
  const initialRestaurantId =
    urlParams.get('restaurantId') ||
    kitchenSession?.restaurantId ||
    activeRestaurantId ||
    fallbackRealId ||
    (allowDevDemo && !isRestaurantDeleted(DEMO_RESTAURANT_ID) ? DEMO_RESTAURANT_ID : '');

  const [restaurantId, setRestaurantId] = useState<string>(initialRestaurantId);
  const [restaurant, setRestaurant] = useState<Restaurant>(() =>
    restaurantId === DEMO_RESTAURANT_ID && !isRestaurantDeleted(DEMO_RESTAURANT_ID)
      ? DEMO_RESTAURANT
      : {
          ...DEMO_RESTAURANT,
          id: restaurantId,
          name: restaurantId ? 'Loading Outlet...' : 'Select Outlet',
          isDemo: false,
        }
  );
  const [orders, setOrders] = useState<Order[]>([]);
  const [bulkPrep, setBulkPrep] = useState<KitchenBulkPrepResponse>({
    active_ticket_count: 0,
    bulk_items: [],
  });
  const [kotInvSummary, setKotInvSummary] = useState<KotInventorySummary | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);

  // KDS Login form inputs
  const [stationInput, setStationInput] = useState('Main Kitchen Pass');
  const [chefNameInput, setChefNameInput] = useState('Chef On Duty');
  const [pinInput, setPinInput] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Workspace preferences & live state
  const [kdsTab, setKdsTab] = useState<KdsTab>('tickets');
  const [stockSearch, setStockSearch] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [wsStatus, setWsStatus] = useState<RealtimeConnectionStatus>('disconnected');
  const [notice, setNotice] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  // Live minute ticker so elapsed times stay current
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setTick((v) => v + 1), 30000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const paramRestId = urlParams.get('restaurantId');
    if (paramRestId) setRestaurantId(paramRestId);
  }, [urlParams]);

  // Dedicated Kitchen Sign-in Gate if not already authenticated as Kitchen / Owner / Manager / Super Admin
  const isAuthorizedForKitchen =
    userRole !== 'waiter' &&
    (Boolean(kitchenSession?.token) ||
      isSuperAdmin ||
      userRole === 'owner' ||
      userRole === 'manager');

  const showToast = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3200);
  };

  // Fetch public outlet name & details
  useEffect(() => {
    if (!restaurantId || isRestaurantDeleted(restaurantId)) return;
    let active = true;
    fetchPublicRestaurant(restaurantId)
      .then((info) => {
        if (!active) return;
        setRestaurant((prev) => ({
          ...prev,
          id: info.id,
          name: info.name,
          city: info.city || prev.city,
          tagline: info.tagline ?? prev.tagline,
          gstPercentage: info.gstPercentage,
        }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [restaurantId]);

  const syncKitchenState = useCallback(
    async (showSpinner = false) => {
      if (!isAuthorizedForKitchen || !restaurantId || isRestaurantDeleted(restaurantId)) {
        return;
      }
      if (showSpinner) setLoadingTickets(true);
      try {
        const [ticketsRes, bulkRes, menuRes, kotSumRes] = await Promise.all([
          fetchKitchenTicketsBackend(restaurantId),
          fetchKitchenBulkPrepBackend(restaurantId).catch(() => ({
            active_ticket_count: 0,
            bulk_items: [],
          })),
          fetchMenuItemsBackend(restaurantId).catch(() => [] as MenuItem[]),
          fetchKotInventorySummaryBackend(restaurantId).catch(() => null),
        ]);
        ticketsRes.sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
        setOrders(ticketsRes);
        setBulkPrep(bulkRes);
        if (kotSumRes) setKotInvSummary(kotSumRes);
        if (menuRes.length > 0) setMenuItems(menuRes);
      } catch (err: any) {
        if (err?.status === 401) {
          signOutKitchen();
          setLoginError('Kitchen session expired or revoked. Please sign in again.');
        }
      } finally {
        if (showSpinner) setLoadingTickets(false);
      }
    },
    [isAuthorizedForKitchen, restaurantId, signOutKitchen]
  );

  // Initial load + fallback polling when WS is disconnected
  useEffect(() => {
    if (!isAuthorizedForKitchen || !restaurantId) return;
    syncKitchenState(true);

    const pollTimer = window.setInterval(() => {
      if (wsStatus !== 'connected') {
        syncKitchenState(false);
      }
    }, 8000);

    return () => window.clearInterval(pollTimer);
  }, [isAuthorizedForKitchen, restaurantId, syncKitchenState, wsStatus]);

  // Real-time WebSocket subscription on /api/v1/ws/floor?channel=kitchen
  useEffect(() => {
    if (!isAuthorizedForKitchen || !restaurantId || isRestaurantDeleted(restaurantId)) {
      setWsStatus('disconnected');
      return;
    }

    let cleanup: (() => void) | undefined;
    let cancelled = false;

    const startSocket = async () => {
      const token = kitchenSession?.token || (await getAuthToken());
      if (cancelled || !token) return;

      cleanup = connectFloorSocket({
        restaurantId,
        token,
        channel: 'kitchen',
        onStatusChange: (st) => {
          if (!cancelled) setWsStatus(st);
        },
        onReconnect: () => {
          syncKitchenState(false);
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
              const isTerminalForKds = ['served', 'cancelled', 'rejected'].includes(mapped.status);
              const without = prev.filter((o) => o.id !== mapped.id);
              const next = isTerminalForKds ? without : [...without, mapped];
              return next.sort(
                (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
              );
            });
            if (evt.event === 'order:created') {
              if (soundEnabled) playOrderReadyChime();
              showToast(`New Order #${mapped.orderNumber} (${mapped.tableNumber})`);
            }
            fetchKitchenBulkPrepBackend(restaurantId)
              .then((res) => {
                if (!cancelled) setBulkPrep(res);
              })
              .catch(() => {});
            fetchKotInventorySummaryBackend(restaurantId)
              .then((res) => {
                if (!cancelled) setKotInvSummary(res);
              })
              .catch(() => {});
          } else if (evt.event === 'menu:stock_updated' && evt.data) {
            const updatedItem = mapBackendMenuItem(evt.data);
            setMenuItems((prev) =>
              prev.map((m) => (m.id === updatedItem.id ? updatedItem : m))
            );
          } else if (evt.event === 'inventory:kot_deducted' && evt.data) {
            showToast(
              `Auto-deducted ${evt.data.deductions?.length || 0} ingredients for KOT #${
                evt.data.order_number || ''
              }`
            );
            fetchKotInventorySummaryBackend(restaurantId)
              .then((res) => {
                if (!cancelled) setKotInvSummary(res);
              })
              .catch(() => {});
          } else if (evt.event === 'inventory:kot_reversed' && evt.data) {
            showToast(
              `Stock restored for cancelled KOT #${evt.data.order_number || ''}`
            );
            fetchKotInventorySummaryBackend(restaurantId)
              .then((res) => {
                if (!cancelled) setKotInvSummary(res);
              })
              .catch(() => {});
          } else if (evt.event === 'inventory:low_stock_alert' && evt.data?.alerts?.length) {
            const names = evt.data.alerts
              .slice(0, 2)
              .map((a: any) => a.material_name)
              .join(', ');
            showToast(`Low raw stock alert: ${names}`);
          }
        },
      });
    };

    startSocket();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [isAuthorizedForKitchen, restaurantId, kitchenSession?.token, soundEnabled, syncKitchenState]);

  const handleKitchenPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    const cleanRestId = restaurantId.trim();
    const cleanPin = pinInput.trim();
    if (!cleanRestId) {
      setLoginError('Restaurant Outlet ID is required.');
      return;
    }
    if (!cleanPin) {
      setLoginError('Please enter the Kitchen Terminal PIN configured by the Owner.');
      return;
    }

    setLoginLoading(true);
    try {
      const res = await kitchenPinLoginBackend({
        restaurant_id: cleanRestId,
        pin_code: cleanPin,
        station_name: stationInput.trim() || 'Main Kitchen Pass',
      });

      signInAsKitchen({
        restaurantId: cleanRestId,
        stationName: res.station_name || stationInput.trim() || 'Main Kitchen Pass',
        staffName: chefNameInput.trim() || res.station_name || 'Kitchen Crew',
        token: res.access_token,
        sessionId: res.session_id,
        signedInAt: new Date().toISOString(),
      });
      setPinInput('');
    } catch (err: any) {
      setLoginError(
        err?.message || 'Invalid Kitchen Terminal PIN or PIN has not been configured yet.'
      );
    } finally {
      setLoginLoading(false);
    }
  };

  const handleUpdateKitchenStatus = async (ord: Order, newStatus: OrderStatus) => {
    setUpdatingOrderId(ord.id);
    try {
      const updated = await updateOrderStatusBackend(ord.id, newStatus);
      setOrders((prev) =>
        prev.map((o) => (o.id === ord.id ? updated : o))
      );
      saveLocalSyncedOrder(restaurantId, updated);
      broadcastWaiterEvent({
        type: newStatus === 'ready' ? 'ORDER_READY' : 'ORDER_UPDATED',
        restaurantId,
        order: updated,
      });

      fetchKitchenBulkPrepBackend(restaurantId)
        .then((res) => setBulkPrep(res))
        .catch(() => {});

      showToast(
        newStatus === 'ready'
          ? `Order #${updated.orderNumber} (${updated.tableNumber}) marked READY — Waiter notified`
          : `Order #${updated.orderNumber} updated to ${newStatus}`
      );
    } catch (err: any) {
      showToast(err?.message || 'Could not update ticket status.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleToggleQuick86 = async (item: MenuItem) => {
    let nextStatus: 'in_stock' | 'low_stock' | 'out_of_stock' = 'out_of_stock';
    if (!item.isAvailable) {
      nextStatus = 'in_stock';
    } else if (!item.isLowStock) {
      nextStatus = 'low_stock';
    } else {
      nextStatus = 'out_of_stock';
    }

    try {
      const updated = await setMenuItemStockBackend(
        item.id,
        nextStatus,
        nextStatus === 'low_stock' ? item.stockCount || 5 : undefined
      );
      setMenuItems((prev) => prev.map((m) => (m.id === item.id ? updated : m)));
      showToast(
        nextStatus === 'out_of_stock'
          ? `"${item.name}" marked OUT OF STOCK (86)`
          : nextStatus === 'low_stock'
          ? `"${item.name}" marked LOW STOCK`
          : `"${item.name}" restored IN STOCK`
      );
    } catch (err: any) {
      showToast(err?.message || 'Could not update item stock.');
    }
  };

  // Strict RBAC: Waiters cannot operate the Kitchen KDS
  if (userRole === 'waiter') {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-stone-200 p-8 text-center space-y-4">
          <ShieldCheck className="w-10 h-10 text-orange-600 mx-auto" />
          <h1 className="text-lg font-bold text-stone-900">Role Access Restricted</h1>
          <p className="text-xs text-stone-600">
            You are signed in as a <strong>Waiter</strong>. Kitchen KDS controls are reserved for Kitchen Staff, Managers, and Super 360 Admins.
          </p>
          <button
            type="button"
            onClick={() => navigate('/waiter')}
            className="w-full min-h-[44px] rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition"
          >
            Return to Waiter Alerts App
          </button>
        </div>
      </div>
    );
  }

  if (!isAuthorizedForKitchen) {
    return (
      <div className="min-h-screen bg-stone-950 text-stone-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-stone-900 rounded-3xl border border-stone-800 p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-orange-600 text-white flex items-center justify-center mx-auto">
              <ChefHat className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-white">Kitchen KDS Terminal</h1>
            <p className="text-xs text-stone-400">
              Authenticate with the Kitchen Terminal PIN for <strong>{restaurant.name}</strong>.
            </p>
          </div>

          {loginError && (
            <div className="p-3 bg-red-950/60 border border-red-800 text-red-200 rounded-xl text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleKitchenPinSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block text-stone-400 mb-1">Restaurant Outlet ID</label>
              <input
                type="text"
                required
                value={restaurantId}
                onChange={(e) => setRestaurantId(e.target.value)}
                placeholder="Outlet ID"
                className="w-full min-h-[44px] bg-stone-950 border border-stone-700 rounded-xl px-3 text-white font-mono focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="block text-stone-400 mb-1">Station Name</label>
              <input
                type="text"
                value={stationInput}
                onChange={(e) => setStationInput(e.target.value)}
                className="w-full min-h-[44px] bg-stone-950 border border-stone-700 rounded-xl px-3 text-white focus:outline-none focus:border-orange-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-stone-400 mb-1">Chef / Station Lead</label>
                <input
                  type="text"
                  value={chefNameInput}
                  onChange={(e) => setChefNameInput(e.target.value)}
                  className="w-full min-h-[44px] bg-stone-950 border border-stone-700 rounded-xl px-3 text-white focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-stone-400 mb-1">Kitchen PIN</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-stone-500 absolute left-3 top-3" />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={12}
                    required
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="••••"
                    className="w-full min-h-[44px] bg-stone-950 border border-stone-700 rounded-xl pl-9 pr-3 text-white font-mono focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full min-h-[46px] bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white font-semibold rounded-xl transition flex items-center justify-center gap-2"
            >
              {loginLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <span>Launch Kitchen KDS Display</span>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const activeTickets = orders.filter((o) =>
    ['pending', 'accepted', 'preparing'].includes(o.status)
  );
  const readyTickets = orders.filter((o) => o.status === 'ready');
  const filteredStockItems = menuItems.filter((item) =>
    stockSearch.trim()
      ? item.name.toLowerCase().includes(stockSearch.toLowerCase())
      : true
  );

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 pb-12">
      {notice && (
        <div className="fixed top-16 right-4 z-50 bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <header className="sticky top-0 z-30 bg-stone-900/95 backdrop-blur-md border-b border-stone-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <ChefHat className="w-5 h-5 text-orange-500 shrink-0" />
            <div className="text-sm font-semibold text-white truncate">
              {restaurant.name} <span className="text-stone-500 font-normal">· Kitchen KDS</span>
            </div>
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md ${
                wsStatus === 'connected'
                  ? 'text-emerald-400 bg-emerald-950/60'
                  : 'text-amber-300 bg-amber-950/60'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  wsStatus === 'connected' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                }`}
              />
              {wsStatus === 'connected' ? 'Live Sync' : 'Syncing'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => syncKitchenState(false)}
              className="p-2 rounded-lg border border-stone-700 text-stone-300 hover:text-white transition"
              title="Refresh KDS tickets"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              className="p-2 rounded-lg border border-stone-700 text-stone-300 hover:text-white transition"
              title={soundEnabled ? 'Mute new-ticket chime' : 'Enable new-ticket chime'}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-orange-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-stone-500" />
              )}
            </button>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => navigate('/super-admin')}
                className="px-3 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-200 transition whitespace-nowrap"
              >
                VSW Super 360
              </button>
            )}
            {kitchenSession ? (
              <button
                type="button"
                onClick={() => {
                  signOutKitchen();
                  navigate(`/kitchen?restaurantId=${encodeURIComponent(restaurantId)}`);
                }}
                className="px-3 py-2 rounded-lg border border-stone-700 text-xs font-medium text-stone-300 hover:text-white transition flex items-center gap-1.5 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>End KDS Shift</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/app')}
                className="px-3 py-2 rounded-lg border border-stone-700 text-xs font-medium text-stone-300 hover:text-white transition flex items-center gap-1.5 whitespace-nowrap"
              >
                <Store className="w-3.5 h-3.5" />
                <span>Owner Panel</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 items-stretch">
          <div className="bg-stone-900 rounded-2xl border border-stone-800 p-4">
            <div className="text-xs text-stone-400">Active Cooking Tickets</div>
            <div className="text-2xl font-bold text-white tabular-nums mt-1">
              {activeTickets.length}
            </div>
          </div>
          <div className="bg-stone-900 rounded-2xl border border-stone-800 p-4">
            <div className="text-xs text-stone-400">Ready at Pass</div>
            <div className="text-2xl font-bold text-emerald-400 tabular-nums mt-1">
              {readyTickets.length}
            </div>
          </div>
          <div className="bg-stone-900 rounded-2xl border border-stone-800 p-4">
            <div className="text-xs text-stone-400">Station</div>
            <div className="text-sm font-semibold text-orange-400 mt-2 truncate">
              {kitchenSession ? kitchenSession.stationName : 'All Kitchen Stations'}
            </div>
          </div>
          <div className="bg-stone-900 rounded-2xl border border-stone-800 p-2 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setKdsTab('tickets')}
              className={`flex-1 h-full rounded-xl text-xs font-semibold transition ${
                kdsTab === 'tickets'
                  ? 'bg-orange-600 text-white'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              Tickets
            </button>
            <button
              type="button"
              onClick={() => setKdsTab('bulk_prep')}
              className={`flex-1 h-full rounded-xl text-xs font-semibold transition ${
                kdsTab === 'bulk_prep'
                  ? 'bg-orange-600 text-white'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              Bulk Prep ({bulkPrep.bulk_items.length})
            </button>
            <button
              type="button"
              onClick={() => setKdsTab('stock86')}
              className={`flex-1 h-full rounded-xl text-xs font-semibold transition ${
                kdsTab === 'stock86'
                  ? 'bg-orange-600 text-white'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              86 Stock
            </button>
          </div>
        </div>

        {loadingTickets ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-56 bg-stone-900 rounded-2xl border border-stone-800 animate-pulse"
              />
            ))}
          </div>
        ) : kdsTab === 'tickets' ? (
          activeTickets.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeTickets.map((ord) => {
                const elapsed = getElapsedMinutes(ord.createdAt);
                const isBusy = updatingOrderId === ord.id;
                return (
                  <article
                    key={ord.id}
                    className="bg-stone-900 rounded-2xl border border-stone-800 p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between border-b border-stone-800 pb-3">
                        <div>
                          <h3 className="text-xl font-bold text-white">
                            {ord.tableNumber.startsWith('Table')
                              ? ord.tableNumber
                              : `Table ${ord.tableNumber}`}
                          </h3>
                          <div className="text-xs text-stone-400 tabular-nums mt-0.5">
                            #{ord.orderNumber} · {formatISTTime(ord.createdAt)} · {elapsed}m
                          </div>
                        </div>
                        <span
                          className={`text-xs font-semibold uppercase ${
                            ord.status === 'preparing'
                              ? 'text-orange-400'
                              : ord.status === 'accepted'
                              ? 'text-blue-400'
                              : 'text-amber-400'
                          }`}
                        >
                          {ord.status}
                        </span>
                      </div>

                      <ul className="space-y-1.5 text-xs text-stone-200">
                        {ord.items.map((it, idx) => (
                          <li key={idx}>
                            <strong className="text-white tabular-nums">{it.quantity}×</strong>{' '}
                            {it.name}
                            {it.notes && (
                              <span className="block text-amber-300 text-[11px] mt-0.5">
                                Note: {it.notes}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>

                      {ord.customerNotes && (
                        <div className="bg-amber-950/60 border border-amber-800/70 rounded-xl px-3 py-2 text-xs text-amber-200">
                          <strong>Guest Note:</strong> {ord.customerNotes}
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-stone-800 flex gap-2">
                      {ord.status === 'pending' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateKitchenStatus(ord, 'accepted')}
                          className="flex-1 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition"
                        >
                          Accept Ticket
                        </button>
                      )}
                      {ord.status === 'accepted' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateKitchenStatus(ord, 'preparing')}
                          className="flex-1 min-h-[44px] rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5"
                        >
                          <Flame className="w-4 h-4" />
                          <span>Start Cooking</span>
                        </button>
                      )}
                      {ord.status === 'preparing' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateKitchenStatus(ord, 'ready')}
                          className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5"
                        >
                          <UtensilsCrossed className="w-4 h-4" />
                          <span>Mark Ready for Waiter</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="bg-stone-900 rounded-2xl border border-stone-800 p-12 text-center space-y-2">
              <Clock className="w-10 h-10 text-stone-600 mx-auto" />
              <h2 className="text-sm font-bold text-white">No active cooking tickets</h2>
              <p className="text-xs text-stone-400">
                Incoming QR table orders will appear here automatically.
              </p>
            </div>
          )
        ) : kdsTab === 'bulk_prep' ? (
          <div className="space-y-4">
            {kotInvSummary && kotInvSummary.active_kot_requirements.length > 0 && (
              <div className="bg-stone-900 rounded-2xl border border-stone-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <Flame className="w-4 h-4 text-orange-400" />
                    <span>Live Raw Ingredient Requirements for Active KOTs</span>
                  </div>
                  {kotInvSummary.shortage_count > 0 ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-red-950/70 border border-red-700 text-red-300 text-[11px] font-bold">
                      {kotInvSummary.shortage_count} Shortage Alert(s)
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-700 text-emerald-300 text-[11px] font-bold">
                      All Ingredients Sufficient
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {kotInvSummary.active_kot_requirements.map((req) => (
                    <div
                      key={req.material_id}
                      className={`rounded-xl border p-3 text-xs ${
                        req.status === 'SHORTAGE'
                          ? 'bg-red-950/40 border-red-800/80 text-red-200'
                          : req.status === 'LOW'
                          ? 'bg-amber-950/40 border-amber-800/70 text-amber-200'
                          : 'bg-stone-950 border-stone-800 text-stone-200'
                      }`}
                    >
                      <div className="font-bold truncate">{req.material_name}</div>
                      <div className="flex items-center justify-between mt-1 font-mono text-[11px]">
                        <span>
                          Need: <strong>{req.required_qty}</strong> {req.unit}
                        </span>
                        <span className="text-stone-400">
                          Stock: {req.current_stock} {req.unit}
                        </span>
                      </div>
                      {req.shortfall_qty > 0 && (
                        <div className="text-[10px] font-bold text-red-300 mt-1">
                          Shortfall: {req.shortfall_qty} {req.unit}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {bulkPrep.bulk_items.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {bulkPrep.bulk_items.map((item) => (
                  <div
                    key={item.menu_item_id}
                    className="bg-stone-900 rounded-2xl border border-stone-800 p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-stone-800 pb-3">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 flex items-center gap-1">
                          <Layers className="w-3 h-3 text-orange-400" />
                          <span>{item.is_veg ? 'Veg' : 'Non-Veg'}</span>
                        </span>
                        <h3 className="text-base font-bold text-white mt-0.5">{item.name}</h3>
                      </div>
                      <div className="text-2xl font-black text-orange-400 tabular-nums">
                        {item.total_quantity}×
                      </div>
                    </div>
                    <ul className="space-y-1.5 text-xs">
                      {item.table_breakdown.map((tb, idx) => (
                        <li
                          key={`${tb.order_id}_${idx}`}
                          className="flex items-center justify-between text-stone-300"
                        >
                          <span>
                            <strong className="text-white">Table {tb.table_number}</strong> · #
                            {tb.order_number}
                            {tb.notes ? (
                              <span className="text-amber-300 ml-1.5">({tb.notes})</span>
                            ) : null}
                          </span>
                          <span className="font-mono font-bold text-white tabular-nums">
                            {tb.quantity}× ({tb.elapsed_minutes}m)
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-stone-900 rounded-2xl border border-stone-800 p-12 text-center space-y-2">
                <Layers className="w-10 h-10 text-stone-600 mx-auto" />
                <h2 className="text-sm font-bold text-white">No dishes in bulk prep queue</h2>
                <p className="text-xs text-stone-400">
                  Active items across all tables are aggregated here automatically for batch cooking.
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="bg-stone-900 rounded-2xl border border-stone-800 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-800 pb-3">
              <div>
                <h2 className="text-sm font-bold text-white">Quick-86 Kitchen Stock Control</h2>
                <p className="text-xs text-stone-400">
                  Cycle any dish status across customer menus and floor tablets instantaneously.
                </p>
              </div>
              <input
                type="text"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Search dish..."
                className="bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500"
              />
            </div>

            {filteredStockItems.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredStockItems.map((item) => {
                  const statusLabel = !item.isAvailable
                    ? "Out of Stock (86'd)"
                    : item.isLowStock
                    ? `Low Stock (${item.stockCount || 5})`
                    : 'In Stock';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleToggleQuick86(item)}
                      className={`p-3.5 rounded-xl border text-left transition flex items-center justify-between gap-3 ${
                        !item.isAvailable
                          ? 'bg-red-950/40 border-red-800/70 text-red-200'
                          : item.isLowStock
                          ? 'bg-amber-950/40 border-amber-800/70 text-amber-200'
                          : 'bg-stone-950 border-stone-800 text-stone-200 hover:border-stone-600'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{item.name}</div>
                        <div className="text-[11px] opacity-80 mt-0.5">{statusLabel}</div>
                      </div>
                      {!item.isAvailable ? (
                        <PackageX className="w-4 h-4 text-red-400 shrink-0" />
                      ) : (
                        <PackageCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-stone-400 py-8 text-center">
                No menu items loaded for quick-86 toggles.
              </p>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
