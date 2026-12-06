"""
VSW QR Restaurant OS — Python Backend Server
Micro REST API server implementing dine-in ordering, payment hooks, and authoritative Rewards & Coins engine.
Runs out of the box with Python 3 standard library.
"""

import sys
import os
import json
from typing import Any, Dict, List
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
import uuid
from datetime import datetime, timezone

# Ensure local imports resolve
sys.path.insert(0, os.path.dirname(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "services"))

from models import (
    Order,
    OrderItem,
    OrderStatus,
    PaymentStatus,
    PaymentMethod,
    RewardConfig,
    CustomerWallet,
    clean_indian_phone,
    validate_indian_phone,
    current_iso_timestamp,
)
from services.rewards_service import (
    calculate_order_totals_with_rewards,
    InMemoryRewardStorage,
    execute_coin_redemption,
    execute_post_payment_coin_credit,
    execute_order_refund_reversal,
)

try:
    from app.api.v1.router import dispatch_v1_route
except ImportError:
    dispatch_v1_route = None

# Shared in-memory data storage (isolated per restaurant tenant)
reward_storage = InMemoryRewardStorage()
orders_db = {}  # type: dict[str, Order]

# Pre-seed demo restaurant configuration
DEMO_RESTAURANT_ID = "annapurna_demo"
default_demo_config = RewardConfig(
    restaurantId=DEMO_RESTAURANT_ID,
    isEnabled=True,
    rewardRatePercent=5,
    coinValuePaise=100,
    minBillAmountPaise=10000,
    maxCoinsPerOrder=250,
    maxRedeemPercent=30,
    minCoinsToRedeem=10,
    coinExpiryDays=90,
)
reward_storage.configs[DEMO_RESTAURANT_ID] = default_demo_config

# Pre-seed demo customer wallet
demo_wallet = reward_storage.get_or_create_wallet(
    DEMO_RESTAURANT_ID, "9876543210", "Rahul Sharma"
)
demo_wallet.availableCoins = 120
demo_wallet.lifetimeCoinsEarned = 240
demo_wallet.lifetimeCoinsRedeemed = 120
demo_wallet.lifetimeSavingsPaise = 12000
reward_storage.save_wallet(demo_wallet)


class JSONRequestHandler(BaseHTTPRequestHandler):

    def _send_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header(
            "Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS"
        )
        self.send_header(
            "Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With"
        )

    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors_headers()
        self.end_headers()

    def _send_json(self, status_code: int, data: Any):
        response_bytes = json.dumps(data, indent=2).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(response_bytes)))
        self._send_cors_headers()
        self.end_headers()
        self.wfile.write(response_bytes)

    def _read_json_body(self) -> dict:
        content_length = int(self.headers.get("Content-Length", 0))
        if content_length <= 0:
            return {}
        raw = self.rfile.read(content_length).decode("utf-8")
        try:
            return json.loads(raw)
        except Exception:
            return {}

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        query = parse_qs(parsed.query)

        # 1. Health check
        if path == "" or path == "/health":
            self._send_json(200, {
                "status": "healthy",
                "service": "vsw-restaurant-os-backend",
                "runtime": f"python-{sys.version.split()[0]}",
                "timestamp": current_iso_timestamp(),
            })
            return

        # 2. GET /api/rewards/config/:restaurantId
        if path.startswith("/api/rewards/config/"):
            rest_id = path.split("/api/rewards/config/")[1]
            cfg = reward_storage.configs.get(rest_id, default_demo_config)
            self._send_json(200, cfg.to_dict())
            return

        # 3. GET /api/rewards/wallet/:restaurantId/:phone
        if path.startswith("/api/rewards/wallet/"):
            parts = path.split("/api/rewards/wallet/")[1].split("/")
            if len(parts) >= 2:
                rest_id, phone = parts[0], parts[1]
                wallet = reward_storage.get_wallet(rest_id, phone)
                if wallet:
                    self._send_json(200, wallet.to_dict())
                else:
                    self._send_json(200, {
                        "availableCoins": 0,
                        "customerPhone": clean_indian_phone(phone),
                        "restaurantId": rest_id,
                        "lifetimeCoinsEarned": 0,
                        "lifetimeCoinsRedeemed": 0,
                    })
                return

        # 4. GET /api/rewards/transactions/:restaurantId/:phone
        if path.startswith("/api/rewards/transactions/"):
            parts = path.split("/api/rewards/transactions/")[1].split("/")
            if len(parts) >= 2:
                rest_id, phone = parts[0], parts[1]
                txs = reward_storage.list_transactions(rest_id, phone)
                self._send_json(200, [t.to_dict() for t in txs])
                return

        # 5. GET /api/orders/:orderId
        if path.startswith("/api/orders/"):
            order_id = path.split("/api/orders/")[1]
            order = orders_db.get(order_id)
            if order:
                self._send_json(200, order.to_dict())
            else:
                self._send_json(404, {"error": "Order not found"})
            return

        # 6. GET /api/orders?restaurantId=:id
        if path == "/api/orders":
            rest_id = query.get("restaurantId", [DEMO_RESTAURANT_ID])[0]
            status_filter = query.get("status", [None])[0]
            matching = [
                o.to_dict()
                for o in orders_db.values()
                if o.restaurantId == rest_id and (not status_filter or o.status == status_filter)
            ]
            matching.sort(key=lambda x: x["createdAt"], reverse=True)
            self._send_json(200, matching)
            return

        # Forward API v1 requests
        if path.startswith("/api/v1") and dispatch_v1_route:
            q_single = {k: v[0] for k, v in query.items()}
            code, res = dispatch_v1_route("GET", path, {}, dict(self.headers), q_single)
            self._send_json(code, res)
            return

        self._send_json(404, {"error": "Not Found", "path": path})

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        body = self._read_json_body()

        # 1. POST /api/rewards/calculate
        if path == "/api/rewards/calculate":
            rest_id = body.get("restaurantId", DEMO_RESTAURANT_ID)
            subtotal_paise = int(body.get("subtotalPaise", 0))
            gst_percentage = float(body.get("gstPercentage", 5.0))
            requested_coins = int(body.get("requestedCoins", 0))
            wallet_coins = int(body.get("walletCoins", 0))

            cfg = reward_storage.configs.get(rest_id, default_demo_config)
            calc = calculate_order_totals_with_rewards(
                subtotal_paise, gst_percentage, requested_coins, wallet_coins, cfg
            )
            self._send_json(200, calc)
            return

        # 2. POST /api/rewards/config/:restaurantId
        if path.startswith("/api/rewards/config/"):
            rest_id = path.split("/api/rewards/config/")[1]
            existing = reward_storage.configs.get(rest_id, default_demo_config)
            updated = RewardConfig(
                restaurantId=rest_id,
                isEnabled=body.get("isEnabled", existing.isEnabled),
                rewardRatePercent=int(body.get("rewardRatePercent", existing.rewardRatePercent)),
                coinValuePaise=int(body.get("coinValuePaise", existing.coinValuePaise)),
                minBillAmountPaise=int(body.get("minBillAmountPaise", existing.minBillAmountPaise)),
                maxCoinsPerOrder=int(body.get("maxCoinsPerOrder", existing.maxCoinsPerOrder)),
                maxRedeemPercent=int(body.get("maxRedeemPercent", existing.maxRedeemPercent)),
                minCoinsToRedeem=int(body.get("minCoinsToRedeem", existing.minCoinsToRedeem)),
                coinExpiryDays=int(body.get("coinExpiryDays", existing.coinExpiryDays)),
                updatedAt=current_iso_timestamp(),
            )
            reward_storage.configs[rest_id] = updated
            self._send_json(200, updated.to_dict())
            return

        # 3. POST /api/orders (Create order)
        if path == "/api/orders":
            rest_id = body.get("restaurantId", DEMO_RESTAURANT_ID)
            table_number = body.get("tableNumber", "Table 1")
            raw_items = body.get("items", [])
            phone = clean_indian_phone(body.get("customerPhone"))
            customer_name = body.get("customerName")
            requested_coins = int(body.get("coinsRedeemed", 0))
            cfg = reward_storage.configs.get(rest_id, default_demo_config)

            # Compute item totals in integer paise
            parsed_items = []
            subtotal_paise = 0
            for it in raw_items:
                price = int(it.get("pricePaise", 0))
                qty = int(it.get("quantity", 1))
                item_subtotal = price * qty
                subtotal_paise += item_subtotal
                parsed_items.append(
                    OrderItem(
                        menuItemId=it.get("menuItemId", "item_1"),
                        name=it.get("name", "Dish"),
                        pricePaise=price,
                        quantity=qty,
                        isVeg=bool(it.get("isVeg", True)),
                        subtotalPaise=item_subtotal,
                        notes=it.get("notes"),
                    )
                )

            # Check wallet if coins requested
            wallet_coins = 0
            if requested_coins > 0 and phone:
                w = reward_storage.get_wallet(rest_id, phone)
                wallet_coins = w.availableCoins if w else 0

            # Calculate authoritative totals
            gst_percentage = float(body.get("gstPercentage", 5.0))
            totals = calculate_order_totals_with_rewards(
                subtotal_paise, gst_percentage, requested_coins, wallet_coins, cfg
            )

            order_id = f"ord_{int(datetime.now().timestamp()*1000)}"
            order_number = f"ORD-{int(datetime.now().timestamp()) % 10000:04d}"

            # Deduct coins if redeemed
            if totals["coinsRedeemed"] > 0 and phone:
                execute_coin_redemption(
                    rest_id, phone, order_number, totals["coinsRedeemed"], subtotal_paise, cfg, reward_storage
                )

            initial_payment_status = (
                PaymentStatus.PHONEPE_UPI_PAID
                if body.get("paymentStatus") == "phonepe_upi_paid"
                else PaymentStatus.COUNTER_UNPAID
            )

            new_order = Order(
                id=order_id,
                orderNumber=order_number,
                restaurantId=rest_id,
                tableId=f"table_{table_number.replace(' ', '_')}",
                tableNumber=table_number,
                qrToken=body.get("qrToken", "standard_token"),
                customerSessionToken=str(uuid.uuid4()),
                items=parsed_items,
                itemCount=sum(i.quantity for i in parsed_items),
                subtotalPaise=totals["subtotalPaise"],
                gstPaise=totals["gstPaise"],
                totalPaise=totals["totalPaise"],
                currency="INR",
                status=OrderStatus.PENDING,
                paymentStatus=initial_payment_status,
                paymentMethod=PaymentMethod.PHONEPE_UPI if initial_payment_status == PaymentStatus.PHONEPE_UPI_PAID else PaymentMethod.COUNTER_CASH,
                customerName=customer_name,
                customerPhone=phone,
                customerNotes=body.get("customerNotes"),
                coinsRedeemed=totals["coinsRedeemed"],
                coinDiscountPaise=totals["coinDiscountPaise"],
                coinsEarned=totals["coinsEarnableOnPayment"],
                coinsCredited=False,
            )

            orders_db[order_id] = new_order

            # If paid upfront via PhonePe, execute post-payment credit immediately
            if initial_payment_status == PaymentStatus.PHONEPE_UPI_PAID:
                execute_post_payment_coin_credit(
                    new_order, "phonepe", cfg, reward_storage
                )

            self._send_json(201, new_order.to_dict())
            return

        # 4. POST /api/orders/:orderId/pay (Mark payment verified)
        if path.startswith("/api/orders/") and path.endswith("/pay"):
            order_id = path.split("/api/orders/")[1].split("/pay")[0]
            order = orders_db.get(order_id)
            if not order:
                self._send_json(404, {"error": "Order not found"})
                return

            verified_by = body.get("verifiedBy", "counter_staff")
            method = body.get("paymentMethod", "counter_cash")

            order.paymentStatus = (
                PaymentStatus.PHONEPE_UPI_PAID
                if method == "phonepe_upi"
                else PaymentStatus.COUNTER_COLLECTED
            )
            order.updatedAt = current_iso_timestamp()

            cfg = reward_storage.configs.get(order.restaurantId, default_demo_config)
            credit_res = execute_post_payment_coin_credit(
                order, verified_by, cfg, reward_storage
            )

            self._send_json(200, {
                "order": order.to_dict(),
                "rewardCredit": credit_res,
            })
            return

        # 5. POST /api/orders/:orderId/status (Update order progression)
        if path.startswith("/api/orders/") and path.endswith("/status"):
            order_id = path.split("/api/orders/")[1].split("/status")[0]
            order = orders_db.get(order_id)
            if not order:
                self._send_json(404, {"error": "Order not found"})
                return

            new_status_str = body.get("status")
            try:
                new_status = OrderStatus(new_status_str)
                order.status = new_status
                order.updatedAt = current_iso_timestamp()

                # If rejected or cancelled, trigger coin refund reversal
                if new_status in [OrderStatus.REJECTED, OrderStatus.CANCELLED]:
                    reason = body.get("reason", "Order cancelled by kitchen")
                    cfg = reward_storage.configs.get(order.restaurantId, default_demo_config)
                    execute_order_refund_reversal(order, reason, cfg, reward_storage)

                self._send_json(200, order.to_dict())
            except ValueError:
                self._send_json(400, {"error": f"Invalid status: {new_status_str}"})
            return

        # Forward API v1 requests
        if path.startswith("/api/v1") and dispatch_v1_route:
            query = parse_qs(parsed.query)
            q_single = {k: v[0] for k, v in query.items()}
            code, res = dispatch_v1_route("POST", path, body, dict(self.headers), q_single)
            self._send_json(code, res)
            return

        self._send_json(404, {"error": "Not Found", "path": path})

    def do_PUT(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        body = self._read_json_body()
        query = parse_qs(parsed.query)
        q_single = {k: v[0] for k, v in query.items()}
        if dispatch_v1_route:
            code, res = dispatch_v1_route("PUT", path, body, dict(self.headers), q_single)
            self._send_json(code, res)
        else:
            self._send_json(404, {"error": "Not Found"})

    def do_PATCH(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        body = self._read_json_body()
        query = parse_qs(parsed.query)
        q_single = {k: v[0] for k, v in query.items()}
        if dispatch_v1_route:
            code, res = dispatch_v1_route("PATCH", path, body, dict(self.headers), q_single)
            self._send_json(code, res)
        else:
            self._send_json(404, {"error": "Not Found"})

    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        query = parse_qs(parsed.query)
        q_single = {k: v[0] for k, v in query.items()}
        if dispatch_v1_route:
            code, res = dispatch_v1_route("DELETE", path, {}, dict(self.headers), q_single)
            self._send_json(code, res)
        else:
            self._send_json(404, {"error": "Not Found"})


def run_server(port: int = 8888):
    server_address = ("127.0.0.1", port)
    try:
        httpd = HTTPServer(server_address, JSONRequestHandler)
    except OSError:
        server_address = ("127.0.0.1", 0)
        httpd = HTTPServer(server_address, JSONRequestHandler)
        port = httpd.server_address[1]

    print(f"🚀 VSW QR Restaurant OS Python Backend running at http://127.0.0.1:{port}")
    try:
        with open(os.path.join(os.path.dirname(__file__), ".port"), "w") as f:
            f.write(str(port))
    except Exception:
        pass
    httpd.serve_forever()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8888))
    run_server(port)
