"""
Thread-safe server-authoritative WebSocket broadcast hub for Floor, Kitchen (KDS),
Waiter Tablets, and Live Customer Order Tracking.
"""

import asyncio
import threading
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import WebSocket

from app.core.logging import get_logger

logger = get_logger("vsw.realtime")


@dataclass
class FloorSubscription:
    sub_id: str
    websocket: WebSocket
    loop: asyncio.AbstractEventLoop
    restaurant_id: str
    branch_id: Optional[str]
    channel: str  # all, kitchen, waiter, floor


@dataclass
class OrderSubscription:
    sub_id: str
    websocket: WebSocket
    loop: asyncio.AbstractEventLoop
    order_id: str


class FloorRealtimeHub:
    """Broadcasts authoritative restaurant floor and order events across WebSocket clients."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._floor_subs: Dict[str, FloorSubscription] = {}
        self._order_subs: Dict[str, OrderSubscription] = {}

    def register_floor(
        self,
        websocket: WebSocket,
        restaurant_id: str,
        branch_id: Optional[str] = None,
        channel: str = "all",
    ) -> str:
        sub_id = uuid.uuid4().hex
        loop = asyncio.get_running_loop()
        sub = FloorSubscription(
            sub_id=sub_id,
            websocket=websocket,
            loop=loop,
            restaurant_id=restaurant_id,
            branch_id=branch_id,
            channel=channel or "all",
        )
        with self._lock:
            self._floor_subs[sub_id] = sub
        return sub_id

    def unregister_floor(self, sub_id: str) -> None:
        with self._lock:
            self._floor_subs.pop(sub_id, None)

    def register_order(self, websocket: WebSocket, order_id: str) -> str:
        sub_id = uuid.uuid4().hex
        loop = asyncio.get_running_loop()
        sub = OrderSubscription(
            sub_id=sub_id,
            websocket=websocket,
            loop=loop,
            order_id=order_id,
        )
        with self._lock:
            self._order_subs[sub_id] = sub
        return sub_id

    def unregister_order(self, sub_id: str) -> None:
        with self._lock:
            self._order_subs.pop(sub_id, None)

    @staticmethod
    def _build_envelope(
        event_type: str,
        restaurant_id: str,
        payload: Dict[str, Any],
        branch_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        return {
            "event": event_type,
            "restaurant_id": restaurant_id,
            "branch_id": branch_id,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "data": payload,
        }

    def _schedule_send(self, sub_id: str, ws: WebSocket, loop: asyncio.AbstractEventLoop, message: Dict[str, Any], is_order: bool = False) -> None:
        async def _send() -> None:
            try:
                await ws.send_json(message)
            except Exception:
                if is_order:
                    self.unregister_order(sub_id)
                else:
                    self.unregister_floor(sub_id)

        try:
            running = None
            try:
                running = asyncio.get_running_loop()
            except RuntimeError:
                running = None

            if running is loop:
                asyncio.create_task(_send())
            elif not loop.is_closed():
                loop.call_soon_threadsafe(asyncio.create_task, _send())
        except Exception as err:
            logger.debug("ws_schedule_send_skipped", error=str(err))

    def publish_floor_event(
        self,
        restaurant_id: str,
        event_type: str,
        payload: Dict[str, Any],
        branch_id: Optional[str] = None,
    ) -> int:
        if not restaurant_id:
            return 0
        envelope = self._build_envelope(
            event_type=event_type,
            restaurant_id=restaurant_id,
            branch_id=branch_id,
            payload=payload,
        )
        with self._lock:
            targets: List[FloorSubscription] = [
                sub
                for sub in self._floor_subs.values()
                if sub.restaurant_id == restaurant_id
                and (sub.branch_id is None or branch_id is None or sub.branch_id == branch_id)
            ]
        for sub in targets:
            self._schedule_send(sub.sub_id, sub.websocket, sub.loop, envelope, is_order=False)
        return len(targets)

    def publish_order_event(
        self,
        order_id: str,
        restaurant_id: str,
        event_type: str,
        payload: Dict[str, Any],
    ) -> int:
        if not order_id:
            return 0
        envelope = self._build_envelope(
            event_type=event_type,
            restaurant_id=restaurant_id,
            branch_id=payload.get("branch_id") if isinstance(payload, dict) else None,
            payload=payload,
        )
        with self._lock:
            targets: List[OrderSubscription] = [
                sub for sub in self._order_subs.values() if sub.order_id == order_id
            ]
        for sub in targets:
            self._schedule_send(sub.sub_id, sub.websocket, sub.loop, envelope, is_order=True)
        return len(targets)


realtime_hub = FloorRealtimeHub()
