import React, { useEffect, useState } from 'react';
import { useRouter } from '../../lib/router';
import { Order, OrderStatus } from '../../types';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import { formatPaise, formatISTTime } from '../../lib/currency';
import {
  Clock,
  CheckCircle2,
  ChefHat,
  BellRing,
  Utensils,
  Receipt,
  AlertTriangle,
  ArrowLeft,
  XCircle,
  Wifi,
  Battery,
  Signal,
  MapPin,
  Sparkles,
  ChevronRight,
  Plus,
  ArrowRight,
  Coins,
  Loader2,
} from 'lucide-react';
import { DEMO_RESTAURANT_ID } from '../../lib/demoData';
import {
  fetchPublicRestaurant,
  mapBackendOrder,
  createPhonePeCheckoutBackend,
  checkPhonePePaymentStatusBackend,
  trackCustomerOrderBackend,
} from '../../lib/api';
import {
  connectOrderTrackingSocket,
  RealtimeConnectionStatus,
} from '../../lib/realtime';
import { CustomerWalletModal } from '../../components/rewards/CustomerWalletModal';

export const OrderStatusPage: React.FC = () => {
  const { path, search, navigate } = useRouter();

  // /order-status/:restaurantId/:orderId
  const segments = path.split('/').filter(Boolean);
  const restaurantId = segments[1] || DEMO_RESTAURANT_ID;
  const orderId = segments[2] || '';

  const queryParams = new URLSearchParams(search);
  const token = queryParams.get('token') || localStorage.getItem(`vsw_session_${orderId}`) || '';

  const [order, setOrder] = useState<Order | null>(null);
  const [restaurantName, setRestaurantName] = useState<string>(
    restaurantId === DEMO_RESTAURANT_ID ? 'Annapurna Pure Veg' : 'Restaurant'
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<RealtimeConnectionStatus>('disconnected');
  const [isStartingPhonePeCheckout, setIsStartingPhonePeCheckout] = useState(false);
  const [phonePeStatusMessage, setPhonePeStatusMessage] = useState('');
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPublicRestaurant(restaurantId)
      .then((info) => {
        if (!active) return;
        setRestaurantName(info.name);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [restaurantId]);

  useEffect(() => {
    if (!orderId) {
      setError('Invalid or missing order reference.');
      setLoading(false);
      return;
    }

    let cancelled = false;
    let pollTimer: number | undefined;
    let firestoreUnsub: (() => void) | undefined;
    let wsCleanup: (() => void) | undefined;
    let socketConnected = false;

    const startFirestoreFallback = () => {
      if (firestoreUnsub) return;
      const orderDocRef = doc(db, 'orders', orderId);
      firestoreUnsub = onSnapshot(
        orderDocRef,
        (docSnap) => {
          if (cancelled) return;
          setLoading(false);
          if (docSnap.exists()) {
            setOrder({ id: docSnap.id, ...docSnap.data() } as Order);
          } else {
            setError('Order not found or has been archived.');
          }
        },
        (err) => {
          if (cancelled) return;
          if (err?.name === 'AbortError' || err?.message?.includes?.('signal is aborted') || err?.message?.includes?.('aborted')) {
            return;
          }
          setLoading(false);
          try {
            handleFirestoreError(err, OperationType.GET, `orders/${orderId}`);
          } catch {
            setError('Permission denied or network connection lost.');
          }
        }
      );
    };

    const scheduleFallbackPoll = () => {
      if (cancelled || socketConnected || pollTimer !== undefined) return;
      pollTimer = window.setTimeout(() => {
        pollTimer = undefined;
        void fetchSnapshot();
      }, 6000);
    };

    const fetchSnapshot = async () => {
      try {
        const tracked = await trackCustomerOrderBackend(orderId, token);
        if (cancelled) return;
        setOrder(tracked);
        setError(null);
        setLoading(false);
        const terminal = ['served', 'cancelled', 'rejected'].includes(tracked.status);
        if (terminal) {
          wsCleanup?.();
          wsCleanup = undefined;
        } else if (!socketConnected) {
          scheduleFallbackPoll();
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err?.status === 401 || err?.status === 403) {
          setError(err.message || 'Valid order tracking token is required.');
          setLoading(false);
          return;
        }
        startFirestoreFallback();
      }
    };

    if (token) {
      void fetchSnapshot();
      wsCleanup = connectOrderTrackingSocket({
        orderId,
        sessionToken: token,
        onStatusChange: (status) => {
          if (cancelled) return;
          socketConnected = status === 'connected';
          setWsStatus(status);
          if (socketConnected && pollTimer !== undefined) {
            window.clearTimeout(pollTimer);
            pollTimer = undefined;
          } else if (!socketConnected && status !== 'connecting') {
            scheduleFallbackPoll();
          }
        },
        onReconnect: () => {
          if (!cancelled) void fetchSnapshot();
        },
        onEvent: (evt) => {
          if (cancelled || !evt?.data) return;
          if (
            evt.event === 'order:snapshot' ||
            evt.event === 'order:updated' ||
            evt.event === 'order:ready'
          ) {
            const mapped = mapBackendOrder(evt.data);
            setOrder(mapped);
            setError(null);
            setLoading(false);
            if (['served', 'cancelled', 'rejected'].includes(mapped.status)) {
              wsCleanup?.();
              wsCleanup = undefined;
            }
          }
        },
      });
    } else {
      startFirestoreFallback();
    }

    return () => {
      cancelled = true;
      if (pollTimer !== undefined) window.clearTimeout(pollTimer);
      if (firestoreUnsub) firestoreUnsub();
      if (wsCleanup) wsCleanup();
    };
  }, [orderId, token]);

  useEffect(() => {
    const phonePeReturnState = new URLSearchParams(search).get('phonepe');
    if (phonePeReturnState === 'unavailable') {
      setPhonePeStatusMessage(
        'Your order is booked but unpaid. PhonePe checkout could not start; you can try again below.'
      );
      return;
    }
    if (phonePeReturnState !== 'return' || !orderId || !token) return;

    let cancelled = false;
    let timer: number | undefined;
    let attempts = 0;

    const verifyStatus = async () => {
      setPhonePeStatusMessage('Confirming payment securely with PhonePe…');
      try {
        const result = await checkPhonePePaymentStatusBackend(orderId, token);
        if (cancelled) return;
        if (
          result.payment_status === 'phonepe_upi_paid' ||
          result.provider_state === 'COMPLETED'
        ) {
          const tracked = await trackCustomerOrderBackend(orderId, token);
          if (cancelled) return;
          setOrder(tracked);
          setPhonePeStatusMessage('PhonePe confirmed your payment.');
          return;
        }
        if (result.provider_state === 'FAILED') {
          setPhonePeStatusMessage(
            'PhonePe reports this payment failed. The order remains unpaid; you can retry checkout or pay at the counter.'
          );
          return;
        }
        attempts += 1;
        if (attempts < 12) {
          timer = window.setTimeout(() => void verifyStatus(), 5000);
        } else {
          setPhonePeStatusMessage(
            'Payment is still pending. Your order remains unpaid until PhonePe confirms it.'
          );
        }
      } catch (statusError: any) {
        if (!cancelled) {
          setPhonePeStatusMessage(
            statusError?.message || 'Could not verify payment with PhonePe. Your order remains unpaid.'
          );
        }
      }
    };

    void verifyStatus();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [orderId, search, token]);

  const startPhonePeCheckout = async () => {
    if (!order || !token || isStartingPhonePeCheckout) return;
    setPhonePeStatusMessage('');
    setIsStartingPhonePeCheckout(true);
    try {
      const checkout = await createPhonePeCheckoutBackend({
        order_id: order.id,
        restaurant_id: order.restaurantId,
        amount_paise: order.totalPaise,
        customer_session_token: token,
        idempotency_key: `phonepe_${crypto.randomUUID()}`,
        customer_phone: order.customerPhone || undefined,
      });
      window.location.assign(checkout.payment_url);
    } catch (checkoutError: any) {
      setPhonePeStatusMessage(
        checkoutError?.message || 'PhonePe checkout could not start. Your order remains unpaid.'
      );
      setIsStartingPhonePeCheckout(false);
    }
  };

  const steps: { status: OrderStatus; label: string; sub: string; icon: any }[] = [
    {
      status: 'pending',
      label: 'Order Placed',
      sub: 'Received by kitchen counter',
      icon: Clock,
    },
    {
      status: 'accepted',
      label: 'Order Confirmed',
      sub: 'Passed to cooking line',
      icon: CheckCircle2,
    },
    {
      status: 'preparing',
      label: 'Chef Cooking',
      sub: 'Freshly preparing your meal',
      icon: ChefHat,
    },
    {
      status: 'ready',
      label: 'Ready for Pickup',
      sub: 'Being served to your table',
      icon: BellRing,
    },
    {
      status: 'served',
      label: 'Delivered to Table',
      sub: 'Enjoy your food!',
      icon: Utensils,
    },
  ];

  const statusOrder: Record<OrderStatus, number> = {
    pending: 0,
    accepted: 1,
    preparing: 2,
    ready: 3,
    served: 4,
    rejected: -1,
    cancelled: -1,
  };

  const currentStepIndex = order ? (statusOrder[order.status] ?? 0) : 0;
  const isCancelled = order?.status === 'cancelled' || order?.status === 'rejected';

  return (
    <div className="min-h-screen bg-stone-900 sm:py-8 sm:px-4 flex items-center justify-center font-sans antialiased select-none">
      {/* Native Smartphone Container */}
      <div className="w-full sm:max-w-[420px] bg-white sm:rounded-[44px] sm:shadow-[0_25px_80px_rgba(0,0,0,0.6)] sm:border-[8px] sm:border-stone-800 min-h-screen sm:min-h-[850px] sm:max-h-[92vh] flex flex-col relative overflow-hidden text-stone-900">
        
        {/* Mobile Status Bar */}
        <div className="bg-white shrink-0 px-6 pt-3 pb-2 flex items-center justify-between text-xs font-semibold text-stone-800 border-b border-stone-50 select-none">
          <span className="text-[13px] tracking-tight font-bold">9:41</span>
          <div className="w-20 h-4 bg-stone-950 rounded-full mx-auto hidden sm:block shadow-inner" />
          <div className="flex items-center gap-1.5 text-stone-700">
            <Signal className="w-3.5 h-3.5" />
            <Wifi className="w-3.5 h-3.5" />
            <Battery className="w-4 h-4" />
          </div>
        </div>

        {/* Top App Bar */}
        <div className="bg-white px-4 py-3 border-b border-stone-100 flex items-center justify-between">
          <button
            onClick={() =>
              navigate(
                `/menu/${restaurantId}/${encodeURIComponent(order?.tableNumber || 'Table 2')}`
              )
            }
            className="flex items-center gap-1 text-xs font-bold text-stone-700 bg-stone-100 hover:bg-stone-200 px-3 py-1.5 rounded-xl transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Menu</span>
          </button>

          <span
            className={`text-[11px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full border ${
              wsStatus === 'connected'
                ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                : 'text-orange-600 bg-orange-50 border-orange-200'
            }`}
          >
            {wsStatus === 'connected' ? 'Live Kitchen Sync • WS' : 'Live Kitchen Sync'}
          </span>

          <button
            onClick={() =>
              navigate(
                `/menu/${restaurantId}/${encodeURIComponent(order?.tableNumber || 'Table 2')}`
              )
            }
            className="flex items-center gap-1 text-xs font-bold text-orange-600 hover:text-orange-700"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Dish</span>
          </button>
        </div>

        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
            <div className="w-10 h-10 border-4 border-orange-600 border-t-transparent rounded-full animate-spin mb-3" />
            <p className="text-xs font-bold text-stone-600">Connecting to kitchen station...</p>
          </div>
        ) : error || !order ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
            <AlertTriangle className="w-12 h-12 text-amber-500" />
            <h2 className="text-base font-bold text-stone-900">Order Notice</h2>
            <p className="text-xs text-stone-500 leading-relaxed">{error || 'Order record not found.'}</p>
            <button
              onClick={() => navigate(`/menu/${restaurantId}/Table%202`)}
              className="bg-stone-900 text-white font-bold text-xs px-5 py-2.5 rounded-xl"
            >
              Back to Menu
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 pb-20">
            {/* Status Hero Card */}
            <div className="bg-gradient-to-br from-orange-500 to-amber-600 text-white rounded-3xl p-5 shadow-md relative overflow-hidden">
              <div className="flex items-start justify-between relative z-10">
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-orange-200 block">
                    {order.orderNumber}
                  </span>
                  <h2 className="text-2xl font-black tracking-tight mt-0.5">
                    {order.tableNumber}
                  </h2>
                  <div className="text-[11px] text-orange-100 mt-1">
                    Placed at {formatISTTime(order.createdAt)}
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-lg font-black block">
                    {formatPaise(order.totalPaise)}
                  </span>
                  <span className="text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-md inline-block mt-0.5">
                    {order.paymentStatus === 'phonepe_upi_paid'
                      ? 'Payment verified'
                      : order.paymentStatus === 'counter_collected'
                        ? 'Paid at counter'
                        : 'Payment pending'}
                  </span>
                </div>
              </div>

              {/* Status Banner */}
              <div className="mt-4 pt-3 border-t border-white/20 flex items-center gap-2 text-xs font-bold">
                <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                <span>
                  {order.status === 'served'
                    ? 'Meal Served — Thank you!'
                    : order.status === 'ready'
                    ? 'Food is Ready! Arriving at your table.'
                    : order.status === 'preparing'
                    ? 'Chef is actively cooking your order.'
                    : order.status === 'accepted'
                    ? 'Order confirmed by restaurant.'
                    : 'Order placed, waiting for kitchen confirmation.'}
                </span>
              </div>
            </div>

            {/* Stepper Timeline */}
            {!isCancelled ? (
              <div className="bg-white rounded-3xl p-5 border border-stone-200/90 shadow-xs space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-stone-400">
                  Live Preparation Timeline
                </h3>

                <div className="relative pl-5 space-y-5 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-stone-200">
                  {steps.map((st, idx) => {
                    const isDone = currentStepIndex > idx;
                    const isCurrent = currentStepIndex === idx;

                    return (
                      <div key={st.status} className="relative flex items-start gap-3 text-xs">
                        <div
                          className={`absolute -left-5 w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-black transition ${
                            isDone
                              ? 'bg-emerald-600 text-white'
                              : isCurrent
                              ? 'bg-orange-600 text-white ring-4 ring-orange-100 animate-pulse'
                              : 'bg-stone-200 text-stone-500'
                          }`}
                        >
                          {isDone ? '✓' : idx + 1}
                        </div>

                        <div className="pl-2">
                          <div
                            className={`font-extrabold ${
                              isCurrent
                                ? 'text-orange-600 text-sm'
                                : isDone
                                ? 'text-stone-900'
                                : 'text-stone-400'
                            }`}
                          >
                            {st.label}
                          </div>
                          <div className="text-[11px] text-stone-500">{st.sub}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="bg-red-50 border border-red-200 rounded-3xl p-5 text-xs text-red-800 space-y-2">
                <div className="flex items-center gap-2 font-bold text-red-900">
                  <XCircle className="w-5 h-5 text-red-600 shrink-0" />
                  <span>Order Not Completed</span>
                </div>
                <p className="text-[11px] text-red-700">
                  {order.cancellationReason || 'Please check with your server or counter staff.'}
                </p>
              </div>
            )}

            {/* Payment Status / PhonePe Standard Checkout */}
            {order.paymentStatus === 'phonepe_upi_paid' || order.paymentStatus === 'counter_collected' ? (
              <div className="space-y-3">
                <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-3xl text-xs space-y-1.5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-black text-emerald-950">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>
                        {order.paymentStatus === 'phonepe_upi_paid'
                          ? 'Paid via PhonePe'
                          : 'Payment Collected at Counter'}
                      </span>
                    </div>
                    <span className="text-[10px] font-black bg-emerald-600 text-white px-2 py-0.5 rounded-full uppercase tracking-wider">
                      Verified
                    </span>
                  </div>
                  {order.upiTransactionId && (
                    <p className="text-[11px] text-emerald-800">
                      Transaction: <span className="font-mono font-bold">{order.upiTransactionId}</span>
                    </p>
                  )}
                  <div className="text-[10px] text-emerald-600 font-medium">
                    {formatPaise(order.totalPaise)} settled successfully
                  </div>
                </div>

                {/* Celebratory Post-Payment Reward Coins Card */}
                {order.coinsEarned && order.coinsEarned > 0 ? (
                  <div className="bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/20 border-2 border-amber-300 rounded-3xl p-4 text-xs space-y-2 shadow-xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center font-black shadow-xs">
                          <Coins className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-extrabold text-stone-900 text-xs block">
                            +{order.coinsEarned} Loyalty Coins Credited!
                          </span>
                          <span className="text-[10px] text-amber-800 font-medium">
                            Added to wallet for your next visit
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={() => setIsWalletModalOpen(true)}
                        className="text-[10px] bg-amber-600 hover:bg-amber-700 text-white font-bold px-3 py-1.5 rounded-full transition active:scale-95 shadow-2xs"
                      >
                        Passbook
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3">
                {/* PhonePe hosted checkout */}
                <div className="bg-gradient-to-br from-purple-50 via-white to-purple-50/80 border-2 border-[#5f259f]/30 p-4 rounded-3xl text-xs space-y-2.5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-[#5f259f] text-white font-black text-xs flex items-center justify-center shadow-xs">
                        पे
                      </div>
                      <span className="font-extrabold text-stone-900 text-xs">
                        PhonePe Checkout
                      </span>
                    </div>
                    <span className="font-black text-[#5f259f] text-sm">
                      {formatPaise(order.totalPaise)}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-600 leading-relaxed">
                    Pay securely on PhonePe’s hosted checkout. Your order is marked paid only after the backend verifies the transaction with PhonePe.
                  </p>
                  <button
                    onClick={() => void startPhonePeCheckout()}
                    disabled={isStartingPhonePeCheckout || !token}
                    className="w-full bg-[#5f259f] hover:bg-[#521f8a] active:scale-95 text-white font-extrabold text-xs py-2.5 rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
                  >
                    {isStartingPhonePeCheckout ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Opening secure checkout…</span>
                      </>
                    ) : (
                      <>
                        <span>Pay via PhonePe ({formatPaise(order.totalPaise)})</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                  {phonePeStatusMessage && (
                    <p role="status" className="rounded-lg bg-white/80 p-2 text-[11px] text-stone-700">
                      {phonePeStatusMessage}
                    </p>
                  )}
                </div>

                {/* Counter settlement pill */}
                <div className="bg-stone-50 border border-stone-200 p-3.5 rounded-2xl text-xs space-y-1">
                  <div className="flex items-center gap-2 font-bold text-stone-700">
                    <Receipt className="w-4 h-4 text-stone-500" />
                    <span>Counter Payment Alternative</span>
                  </div>
                  <p className="text-[11px] text-stone-500 leading-relaxed">
                    You can also settle this bill of <strong>{formatPaise(order.totalPaise)}</strong> with cash or card at the cashier desk.
                  </p>
                </div>
              </div>
            )}

            {/* Order Items Receipt Card */}
            <div className="bg-white rounded-3xl p-5 border border-stone-200/90 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-stone-400">
                  Dishes in this Ticket ({order.itemCount})
                </h3>
                <span className="text-[11px] font-bold text-stone-500">
                  Total {formatPaise(order.totalPaise)}
                </span>
              </div>

              <div className="divide-y divide-stone-100 text-xs">
                {order.items.map((item, idx) => (
                  <div key={idx} className="py-2 flex items-center justify-between">
                    <div>
                      <span className="font-extrabold text-stone-900 mr-2">
                        {item.quantity}&times;
                      </span>
                      <span className="text-stone-700 font-medium">{item.name}</span>
                      {item.notes && (
                        <div className="text-[10px] text-amber-700 mt-0.5">
                          ★ {item.notes}
                        </div>
                      )}
                    </div>
                    <span className="font-black text-stone-900 font-mono">
                      {formatPaise(item.subtotalPaise)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Bill breakdown including coin discount if redeemed */}
              <div className="pt-2 border-t border-stone-100 text-[11px] space-y-1">
                <div className="flex justify-between text-stone-500">
                  <span>Subtotal</span>
                  <span>{formatPaise(order.subtotalPaise)}</span>
                </div>
                {order.coinsRedeemed && order.coinsRedeemed > 0 ? (
                  <div className="flex justify-between text-emerald-700 font-bold">
                    <span className="flex items-center gap-1">
                      <Coins className="w-3 h-3 text-emerald-600" />
                      <span>Coin Savings ({order.coinsRedeemed} coins)</span>
                    </span>
                    <span className="font-mono">- {formatPaise(order.coinDiscountPaise || 0)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between text-stone-500">
                  <span>GST</span>
                  <span>{formatPaise(order.gstPaise)}</span>
                </div>
                <div className="flex justify-between text-stone-900 font-bold text-xs pt-1 border-t border-stone-100">
                  <span>Grand Total</span>
                  <span className="font-mono">{formatPaise(order.totalPaise)}</span>
                </div>
              </div>
            </div>

            {/* Action to order more */}
            <button
              onClick={() =>
                navigate(`/menu/${restaurantId}/${encodeURIComponent(order.tableNumber)}`)
              }
              className="w-full bg-stone-900 hover:bg-stone-800 text-white font-extrabold text-xs py-3.5 rounded-2xl shadow-sm transition flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Order More Dishes for {order.tableNumber}</span>
            </button>
          </div>
        )}

        {/* Customer Wallet Modal */}
        <CustomerWalletModal
          isOpen={isWalletModalOpen}
          onClose={() => setIsWalletModalOpen(false)}
          restaurantId={restaurantId}
          restaurantName={restaurantName}
          initialPhone={order?.customerPhone || ''}
        />
      </div>
    </div>
  );
};
