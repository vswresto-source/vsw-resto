import { Order } from '../types';

export interface WaiterNotificationItem {
  id: string;
  kind: 'order_ready' | 'table_call';
  restaurantId: string;
  orderId?: string;
  orderNumber?: string;
  tableNumber: string;
  itemSummary: string;
  totalPaise?: number;
  assignedWaiterId?: string;
  assignedWaiterName?: string;
  createdAt: string;
  acknowledged: boolean;
}

const CHANNEL_NAME = 'vsw_waiter_alerts_channel';
const ORDERS_SYNC_KEY = (restaurantId: string) => `vsw_live_orders_sync_${restaurantId}`;
const ALERTS_LOG_KEY = (restaurantId: string) => `vsw_waiter_alerts_log_${restaurantId}`;

/**
 * Play a crisp two-tone kitchen pass bell chime using Web Audio API.
 * Safe no-op if audio context is unavailable or blocked before user gesture.
 */
export function playOrderReadyChime(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + startOffset);

      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    // Pleasant two-note service bell: G5 (783.99 Hz) -> C6 (1046.5 Hz)
    playTone(783.99, 0, 0.28, 0.16);
    playTone(1046.5, 0.16, 0.45, 0.18);

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 800);

    return true;
  } catch {
    return false;
  }
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function sendBrowserOrderReadyNotification(order: Order): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const summary = order.items
    .slice(0, 3)
    .map((i) => `${i.quantity}x ${i.name}`)
    .join(', ');
  const extra = order.items.length > 3 ? ` +${order.items.length - 3} more` : '';

  try {
    new Notification(`Order Ready: ${order.tableNumber}`, {
      body: `#${order.orderNumber} is ready at kitchen pass (${summary}${extra})`,
      tag: `ready_${order.id}`,
    });
  } catch {
    // Ignore browser environments that disallow Notification constructor
  }
}

export function sendBrowserTableCallNotification(tableNumber: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    new Notification(`Table Service Requested: ${tableNumber}`, {
      body: `Guest at ${tableNumber} tapped Call Waiter.`,
      tag: `call_${tableNumber}`,
    });
  } catch {
    // Ignore
  }
}

export type WaiterBroadcastMessage =
  | { type: 'ORDER_READY'; restaurantId: string; order: Order }
  | { type: 'ORDER_UPDATED'; restaurantId: string; order: Order }
  | { type: 'TABLE_CALL'; restaurantId: string; tableNumber: string; createdAt: string };

export function broadcastWaiterEvent(msg: WaiterBroadcastMessage): void {
  if (typeof window === 'undefined') return;
  try {
    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage(msg);
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel unavailability
  }

  // Persist local synced orders snapshot for cross-tab/reload demo resilience
  if (msg.type === 'ORDER_READY' || msg.type === 'ORDER_UPDATED') {
    saveLocalSyncedOrder(msg.restaurantId, msg.order);
  }
}

export function subscribeWaiterEvents(
  onMessage: (msg: WaiterBroadcastMessage) => void
): () => void {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) {
    return () => {};
  }
  const ch = new BroadcastChannel(CHANNEL_NAME);
  ch.onmessage = (event) => {
    if (event?.data && typeof event.data === 'object') {
      onMessage(event.data as WaiterBroadcastMessage);
    }
  };
  return () => {
    ch.close();
  };
}

export function loadLocalSyncedOrders(restaurantId: string): Order[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ORDERS_SYNC_KEY(restaurantId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalSyncedOrder(restaurantId: string, order: Order): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadLocalSyncedOrders(restaurantId);
    const filtered = existing.filter((o) => o.id !== order.id);
    const next = [order, ...filtered].slice(0, 50);
    localStorage.setItem(ORDERS_SYNC_KEY(restaurantId), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWaiterAlertHistory(restaurantId: string): WaiterNotificationItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ALERTS_LOG_KEY(restaurantId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWaiterAlertHistory(restaurantId: string, items: WaiterNotificationItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ALERTS_LOG_KEY(restaurantId), JSON.stringify(items.slice(0, 60)));
  } catch {
    // Ignore
  }
}
