/**
 * VSW Restaurant OS — Real-Time WebSocket Client
 * Connects KDS, Waiter Tablets, Owner Dashboards, and Customer Order Trackers
 * to FastAPI /api/v1/ws/floor and /api/v1/ws/orders/{order_id} channels with
 * heartbeat keep-alive and exponential-backoff automatic reconnection + resync.
 */

import { API_BASE_URL } from './api';

export type RealtimeConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export interface FloorSocketEvent {
  event: string;
  restaurant_id?: string;
  branch_id?: string | null;
  data?: any;
}

export function buildWsUrl(pathAndQuery: string): string {
  const cleanPath = pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`;
  if (API_BASE_URL) {
    const wsBase = API_BASE_URL.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    return `${wsBase}${cleanPath}`;
  }
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}${cleanPath}`;
  }
  return `ws://127.0.0.1:8080${cleanPath}`;
}

export interface FloorSocketOptions {
  restaurantId: string;
  token: string;
  branchId?: string | null;
  channel?: 'all' | 'kitchen' | 'waiter' | 'dashboard';
  onEvent: (evt: FloorSocketEvent) => void;
  onStatusChange?: (status: RealtimeConnectionStatus) => void;
  onReconnect?: () => void;
}

export function connectFloorSocket(options: FloorSocketOptions): () => void {
  const {
    restaurantId,
    token,
    branchId,
    channel = 'all',
    onEvent,
    onStatusChange,
    onReconnect,
  } = options;

  let disposed = false;
  let ws: WebSocket | null = null;
  let heartbeatTimer: number | undefined;
  let reconnectTimer: number | undefined;
  let attempt = 0;
  let hasConnectedOnce = false;

  const clearTimers = () => {
    if (heartbeatTimer !== undefined) {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = undefined;
    }
    if (reconnectTimer !== undefined) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
    }
  };

  const connect = () => {
    if (disposed || !restaurantId || !token) return;

    onStatusChange?.(hasConnectedOnce ? 'reconnecting' : 'connecting');

    const params = new URLSearchParams({
      restaurant_id: restaurantId,
      token,
      channel,
    });
    if (branchId) params.set('branch_id', branchId);

    const url = buildWsUrl(`/api/v1/ws/floor?${params.toString()}`);

    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      if (disposed) {
        ws?.close();
        return;
      }
      const isReconnect = hasConnectedOnce;
      hasConnectedOnce = true;
      attempt = 0;
      onStatusChange?.('connected');

      if (isReconnect) {
        onReconnect?.();
      }

      heartbeatTimer = window.setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          try {
            ws.send('ping');
          } catch {}
        }
      }, 25000);
    };

    ws.onmessage = (msgEvt) => {
      if (disposed) return;
      try {
        const parsed = JSON.parse(msgEvt.data) as FloorSocketEvent;
        if (parsed && parsed.event && parsed.event !== 'pong') {
          onEvent(parsed);
        }
      } catch {
        // Ignore non-JSON keepalive frames
      }
    };

    ws.onclose = (closeEvt) => {
      clearTimers();
      if (disposed) {
        onStatusChange?.('disconnected');
        return;
      }
      // 4401 (Unauthorized) or 4403 (Forbidden) should not loop aggressively
      if (closeEvt.code === 4401 || closeEvt.code === 4403) {
        onStatusChange?.('disconnected');
        return;
      }
      scheduleReconnect();
    };

    ws.onerror = () => {
      // onclose handles backoff reconnection
    };
  };

  const scheduleReconnect = () => {
    if (disposed) return;
    onStatusChange?.('reconnecting');
    const delayMs = Math.min(15000, 1000 * Math.pow(2, attempt));
    attempt += 1;
    reconnectTimer = window.setTimeout(connect, delayMs);
  };

  connect();

  return () => {
    disposed = true;
    clearTimers();
    if (ws) {
      try {
        ws.close(1000, 'client_unmount');
      } catch {}
      ws = null;
    }
    onStatusChange?.('disconnected');
  };
}

export interface OrderTrackingSocketOptions {
  orderId: string;
  sessionToken: string;
  onEvent: (evt: FloorSocketEvent) => void;
  onStatusChange?: (status: RealtimeConnectionStatus) => void;
  onReconnect?: () => void;
}

export function connectOrderTrackingSocket(options: OrderTrackingSocketOptions): () => void {
  const { orderId, sessionToken, onEvent, onStatusChange, onReconnect } = options;

  let disposed = false;
  let ws: WebSocket | null = null;
  let heartbeatTimer: number | undefined;
  let reconnectTimer: number | undefined;
  let attempt = 0;
  let hasConnectedOnce = false;

  const clearTimers = () => {
    if (heartbeatTimer !== undefined) {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = undefined;
    }
    if (reconnectTimer !== undefined) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
    }
  };

  const connect = () => {
    if (disposed || !orderId || !sessionToken) return;

    onStatusChange?.(hasConnectedOnce ? 'reconnecting' : 'connecting');

    const url = buildWsUrl(
      `/api/v1/ws/orders/${encodeURIComponent(orderId)}?token=${encodeURIComponent(sessionToken)}`
    );

    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      if (disposed) {
        ws?.close();
        return;
      }
      const isReconnect = hasConnectedOnce;
      hasConnectedOnce = true;
      attempt = 0;
      onStatusChange?.('connected');
      if (isReconnect) {
        onReconnect?.();
      }
      heartbeatTimer = window.setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          try {
            ws.send('ping');
          } catch {}
        }
      }, 25000);
    };

    ws.onmessage = (msgEvt) => {
      if (disposed) return;
      try {
        const parsed = JSON.parse(msgEvt.data) as FloorSocketEvent;
        if (parsed && parsed.event && parsed.event !== 'pong') {
          onEvent(parsed);
        }
      } catch {}
    };

    ws.onclose = (closeEvt) => {
      clearTimers();
      if (disposed) {
        onStatusChange?.('disconnected');
        return;
      }
      if (closeEvt.code === 4401 || closeEvt.code === 4404) {
        onStatusChange?.('disconnected');
        return;
      }
      scheduleReconnect();
    };

    ws.onerror = () => {};
  };

  const scheduleReconnect = () => {
    if (disposed) return;
    onStatusChange?.('reconnecting');
    const delayMs = Math.min(15000, 1000 * Math.pow(2, attempt));
    attempt += 1;
    reconnectTimer = window.setTimeout(connect, delayMs);
  };

  connect();

  return () => {
    disposed = true;
    clearTimers();
    if (ws) {
      try {
        ws.close(1000, 'client_unmount');
      } catch {}
      ws = null;
    }
    onStatusChange?.('disconnected');
  };
}
