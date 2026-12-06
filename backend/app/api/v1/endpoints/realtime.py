"""
WebSocket real-time endpoints for Floor/Kitchen/Waiter sync and Customer Order Tracking.
"""

from typing import Optional

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.core.exceptions import UnauthorizedException, VSWBaseException
from app.core.logging import get_logger
from app.integrations.firebase_auth import verify_firebase_id_token
from app.middleware.auth import require_tenant_access
from app.realtime.hub import realtime_hub
from app.services.order_service import order_service

logger = get_logger("vsw.ws")

router = APIRouter(tags=["18. Real-Time Floor Sync"])


@router.websocket("/ws/floor")
async def floor_realtime_websocket(
    websocket: WebSocket,
    restaurant_id: str = Query(...),
    token: str = Query(...),
    branch_id: Optional[str] = Query(None),
    channel: str = Query("all"),
) -> None:
    """
    Authenticated multi-tenant WebSocket channel for Kitchen Display Systems, Waiter Tablets,
    and Restaurant Management Dashboards.
    """
    try:
        user = verify_firebase_id_token(token)
        require_tenant_access(
            restaurant_id,
            user,
            allowed_roles=[
                "owner",
                "admin",
                "manager",
                "kitchen",
                "chef",
                "waiter",
                "cashier",
                "staff",
            ],
            branch_id=branch_id,
        )
    except UnauthorizedException as exc:
        await websocket.close(code=4401, reason=exc.message[:100])
        return
    except VSWBaseException as exc:
        await websocket.close(code=4403, reason=exc.message[:100])
        return
    except Exception:
        await websocket.close(code=4401, reason="Unauthorized WebSocket connection.")
        return

    await websocket.accept()
    sub_id = realtime_hub.register_floor(
        websocket=websocket,
        restaurant_id=restaurant_id,
        branch_id=branch_id,
        channel=channel,
    )
    try:
        await websocket.send_json(
            {
                "event": "connection:ready",
                "restaurant_id": restaurant_id,
                "branch_id": branch_id,
                "data": {
                    "channel": channel,
                    "role": user.tenant_roles.get(restaurant_id)
                    or ("super_admin" if user.is_super_admin else "staff"),
                },
            }
        )
        while True:
            text = await websocket.receive_text()
            if text.strip().lower() == "ping":
                await websocket.send_json({"event": "pong"})
    except WebSocketDisconnect:
        pass
    except Exception as err:
        logger.debug("ws_floor_closed", restaurant_id=restaurant_id, error=str(err))
    finally:
        realtime_hub.unregister_floor(sub_id)


@router.websocket("/ws/orders/{order_id}")
async def order_tracking_websocket(
    websocket: WebSocket,
    order_id: str,
    token: str = Query(..., description="Customer session_token for this order"),
) -> None:
    """
    Public customer WebSocket channel scoped strictly by the order's customer_session_token.
    Emits live kitchen progress events (`order:updated`, `order:ready`) for this single order.
    """
    try:
        order = order_service.track_order(order_id, token)
    except UnauthorizedException as exc:
        await websocket.close(code=4401, reason=exc.message[:100])
        return
    except VSWBaseException as exc:
        await websocket.close(code=4404, reason=exc.message[:100])
        return
    except Exception:
        await websocket.close(code=4401, reason="Invalid tracking session.")
        return

    await websocket.accept()
    sub_id = realtime_hub.register_order(websocket=websocket, order_id=order_id)
    try:
        await websocket.send_json(
            {
                "event": "order:snapshot",
                "restaurant_id": order["restaurant_id"],
                "data": order,
            }
        )
        while True:
            text = await websocket.receive_text()
            if text.strip().lower() == "ping":
                await websocket.send_json({"event": "pong"})
    except WebSocketDisconnect:
        pass
    except Exception as err:
        logger.debug("ws_order_closed", order_id=order_id, error=str(err))
    finally:
        realtime_hub.unregister_order(sub_id)
