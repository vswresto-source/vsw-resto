import sys
import os
import unittest
import time
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.integrations.phonepe_gateway import PhonePeGatewayClient
from app.services.order_service import order_service
from app.services.payment_service import PaymentService, payment_service
from app.repositories.payment_repo import PaymentRepository
from app.api.v1.router import dispatch_v1_route
from app.core.exceptions import (
    PaymentVerificationException,
    UnauthorizedException,
    ValidationException,
)


class FakePhonePeGateway:
    def __init__(self):
        self.config = SimpleNamespace(
            PHONEPE_REDIRECT_URL=(
                "https://restaurant.example/#/order-status/{restaurant_id}/"
                "{order_id}?phonepe=return"
            )
        )
        self.last_checkout = None
        self.status_response = {}

    def create_checkout(self, **kwargs):
        self.last_checkout = kwargs
        return {
            "state": "PENDING",
            "redirectUrl": "https://mercury-uat.phonepe.com/transact/test-session",
        }

    def get_order_status(self, merchant_order_id):
        self.last_status_order_id = merchant_order_id
        return self.status_response

class TestOrdersAndPayments(unittest.TestCase):
    """Test order lifecycles and verified PhonePe / counter payments."""

    def test_order_creation_with_integer_paise_math(self):
        order_payload = {
            "restaurant_id": "rest_demo_annapurna",
            "table_id": "tbl_anna_02",
            "table_number": "2",
            "qr_token": "qr_anna_tbl_02_secure77k",
            "customer_name": "Pooja Hegde",
            "customer_phone": "+91 91234 56789",
            "items": [
                {
                    "menu_item_id": "item_paneer_butter",
                    "name": "Paneer Butter Masala",
                    "price_paise": 26000,
                    "quantity": 1,
                    "is_veg": True,
                },
                {
                    "menu_item_id": "item_butter_naan",
                    "name": "Butter Garlic Naan",
                    "price_paise": 6500,
                    "quantity": 2,
                    "is_veg": True,
                },
            ],
            "payment_method": "phonepe_upi",
        }

        created = order_service.create_order(order_payload)
        self.assertTrue(created["id"].startswith("ord_"))
        self.assertTrue(created["order_number"].startswith("VSW-ORD-"))
        self.assertEqual(created["subtotal_paise"], 39000) # 26000 + 13000
        # 5% of 39000 = 1950 paise
        self.assertEqual(created["gst_paise"], 1950)
        self.assertEqual(created["total_paise"], 40950)
        # 1 coin per 10000 paise spent
        self.assertEqual(created["coins_earned"], 4)
        self.assertEqual(created["status"], "pending")
        self.assertEqual(created["payment_status"], "counter_unpaid")

    def test_order_empty_items_rejected(self):
        with self.assertRaises(ValidationException):
            order_service.create_order({
                "restaurant_id": "rest_demo_annapurna",
                "table_id": "tbl_anna_02",
                "qr_token": "qr_anna_tbl_02_secure77k",
                "items": [],
            })

    def test_order_status_transitions(self):
        # Update existing demo order
        updated = order_service.update_order_status("ord_demo_live_01", "ready")
        self.assertEqual(updated["status"], "ready")

        updated2 = order_service.update_order_status(
            "ord_demo_live_01",
            "served",
            assigned_waiter_name="Ramesh Kumar (W-01)"
        )
        self.assertEqual(updated2["status"], "served")
        self.assertEqual(updated2["assigned_waiter_name"], "Ramesh Kumar (W-01)")

    def _create_phonepe_test_order(self):
        order = order_service.create_order({
            "restaurant_id": "rest_demo_annapurna",
            "table_id": "tbl_anna_01",
            "table_number": "1",
            "qr_token": "qr_anna_tbl_01_secure98x",
            "items": [
                {
                    "menu_item_id": "item_crispy_corn",
                    "name": "Crispy Chilli Corn",
                    "price_paise": 18000,
                    "quantity": 1,
                    "is_veg": True,
                }
            ],
            "payment_method": "phonepe_upi",
        })
        return order, FakePhonePeGateway(), PaymentRepository()

    def test_phonepe_checkout_is_pending_until_verified(self):
        order, gateway, payments = self._create_phonepe_test_order()
        service = PaymentService(
            payment_repo=payments,
            order_svc=order_service,
            phonepe_client=gateway,
        )
        checkout = service.initiate_phonepe_checkout(
            order_id=order["id"],
            restaurant_id=order["restaurant_id"],
            amount_paise=order["total_paise"],
            idempotency_key=f"test_{order['id']}",
            customer_session_token=order["customer_session_token"],
        )
        self.assertEqual(checkout["payment_status"], "PENDING")
        self.assertTrue(checkout["payment_url"].startswith("https://"))
        self.assertIn(order["id"], gateway.last_checkout["redirect_url"])
        self.assertNotIn(order["customer_session_token"], gateway.last_checkout["redirect_url"])
        self.assertEqual(order_service.get_order(order["id"])["payment_status"], "counter_unpaid")
        repeated_checkout = service.initiate_phonepe_checkout(
            order_id=order["id"],
            restaurant_id=order["restaurant_id"],
            amount_paise=order["total_paise"],
            idempotency_key=f"test_{order['id']}",
            customer_session_token=order["customer_session_token"],
        )
        self.assertEqual(repeated_checkout["payment_id"], checkout["payment_id"])

        gateway.status_response = {
            "merchantOrderId": checkout["merchant_order_id"],
            "state": "COMPLETED",
            "amount": order["total_paise"],
            "paymentDetails": [
                {"state": "COMPLETED", "amount": order["total_paise"], "transactionId": "OM123"}
            ],
        }
        verified = service.check_phonepe_payment(
            order["id"], order["customer_session_token"]
        )
        self.assertEqual(verified["payment_status"], "phonepe_upi_paid")
        self.assertEqual(
            order_service.get_order(order["id"])["payment_status"],
            "phonepe_upi_paid",
        )

    def test_phonepe_status_requires_order_session_token(self):
        order, gateway, payments = self._create_phonepe_test_order()
        service = PaymentService(
            payment_repo=payments,
            order_svc=order_service,
            phonepe_client=gateway,
        )
        service.initiate_phonepe_checkout(
            order_id=order["id"],
            restaurant_id=order["restaurant_id"],
            amount_paise=order["total_paise"],
            idempotency_key=f"test_{order['id']}",
            customer_session_token=order["customer_session_token"],
        )
        with self.assertRaises(UnauthorizedException):
            service.check_phonepe_payment(order["id"], "invalid-session-token")

    def test_customer_order_tracking_requires_token_and_does_not_return_it(self):
        order, _, _ = self._create_phonepe_test_order()
        path = f"/api/v1/orders/track/{order['id']}"
        status, _ = dispatch_v1_route(
            "GET",
            path,
            {},
            {},
            {"token": "invalid-session-token"},
        )
        self.assertEqual(status, 401)

        status, response = dispatch_v1_route(
            "GET",
            path,
            {},
            {},
            {"token": order["customer_session_token"]},
        )
        self.assertEqual(status, 200)
        self.assertNotIn("customer_session_token", response["data"])

    def test_phonepe_amount_mismatch_does_not_mark_order_paid(self):
        order, gateway, payments = self._create_phonepe_test_order()
        service = PaymentService(
            payment_repo=payments,
            order_svc=order_service,
            phonepe_client=gateway,
        )
        checkout = service.initiate_phonepe_checkout(
            order_id=order["id"],
            restaurant_id=order["restaurant_id"],
            amount_paise=order["total_paise"],
            idempotency_key=f"test_{order['id']}",
            customer_session_token=order["customer_session_token"],
        )
        gateway.status_response = {
            "merchantOrderId": checkout["merchant_order_id"],
            "state": "COMPLETED",
            "amount": order["total_paise"] - 1,
            "paymentDetails": [
                {"state": "COMPLETED", "amount": order["total_paise"] - 1, "transactionId": "OM456"}
            ],
        }
        with self.assertRaises(PaymentVerificationException):
            service.check_phonepe_payment(order["id"], order["customer_session_token"])
        self.assertEqual(order_service.get_order(order["id"])["payment_status"], "counter_unpaid")

    def test_phonepe_failed_status_keeps_order_unpaid(self):
        order, gateway, payments = self._create_phonepe_test_order()
        service = PaymentService(
            payment_repo=payments,
            order_svc=order_service,
            phonepe_client=gateway,
        )
        service.initiate_phonepe_checkout(
            order_id=order["id"],
            restaurant_id=order["restaurant_id"],
            amount_paise=order["total_paise"],
            idempotency_key=f"test_{order['id']}",
            customer_session_token=order["customer_session_token"],
        )
        gateway.status_response = {"state": "FAILED"}
        result = service.check_phonepe_payment(
            order["id"], order["customer_session_token"]
        )
        self.assertEqual(result["provider_state"], "FAILED")
        self.assertEqual(result["payment_status"], "counter_unpaid")
        self.assertEqual(order_service.get_order(order["id"])["payment_status"], "counter_unpaid")

    def test_phonepe_client_uses_current_oauth_and_checkout_api(self):
        config = SimpleNamespace(
            PHONEPE_ENV="SANDBOX",
            PHONEPE_CLIENT_ID="test-client",
            PHONEPE_CLIENT_SECRET="test-secret",
            PHONEPE_CLIENT_VERSION="1",
            PHONEPE_REDIRECT_URL="https://restaurant.example/#/order-status/{restaurant_id}/{order_id}",
        )
        client = PhonePeGatewayClient(config)
        auth_response = SimpleNamespace(
            status_code=200,
            json=lambda: {
                "access_token": "test-access-token",
                "expires_at": int(time.time()) + 600,
            },
        )
        checkout_response = SimpleNamespace(
            status_code=200,
            json=lambda: {
                "state": "PENDING",
                "redirectUrl": "https://mercury-uat.phonepe.com/transact/test",
            },
        )
        status_response = SimpleNamespace(status_code=200, json=lambda: {"state": "PENDING"})

        with patch("app.integrations.phonepe_gateway.requests.post", return_value=auth_response) as auth_call:
            with patch(
                "app.integrations.phonepe_gateway.requests.request",
                side_effect=[checkout_response, status_response],
            ) as request_call:
                client.create_checkout(
                    merchant_order_id="VSW_test_order_123456789012",
                    amount_paise=10000,
                    redirect_url="https://restaurant.example/return",
                )
                client.get_order_status("VSW_test_order_123456789012")

        self.assertEqual(
            auth_call.call_args.args[0],
            "https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token",
        )
        self.assertEqual(
            auth_call.call_args.kwargs["data"]["grant_type"],
            "client_credentials",
        )
        self.assertEqual(
            request_call.call_args_list[0].args[1],
            "https://api-preprod.phonepe.com/apis/pg-sandbox/checkout/v2/pay",
        )
        self.assertEqual(
            request_call.call_args_list[0].kwargs["headers"]["Authorization"],
            "O-Bearer test-access-token",
        )
        self.assertEqual(
            request_call.call_args_list[1].args[1],
            "https://api-preprod.phonepe.com/apis/pg-sandbox/checkout/v2/order/"
            "VSW_test_order_123456789012/status",
        )

    def test_client_cannot_verify_phonepe_payment(self):
        status, response = dispatch_v1_route(
            "POST",
            "/api/v1/payments/phonepe/verify",
            {
                "order_id": "ord_demo_live_01",
                "idempotency_key": "idemp_verify_callback_99",
                "amount_paise": 57750,
                "provider_transaction_id": "TXN_PHONEPE_123456",
                "status": "SUCCESS",
            },
            {},
        )
        self.assertEqual(status, 400)
        self.assertEqual(response["error"]["code"], "PAYMENT_VERIFICATION_FAILED")

    def test_counter_payment_collection(self):
        # Create a fresh order for cash collection
        order = order_service.create_order({
            "restaurant_id": "rest_demo_annapurna",
            "table_id": "tbl_anna_01",
            "table_number": "1",
            "qr_token": "qr_anna_tbl_01_secure98x",
            "items": [
                {
                    "menu_item_id": "item_crispy_corn",
                    "name": "Crispy Chilli Corn",
                    "price_paise": 18000,
                    "quantity": 1,
                    "is_veg": True,
                }
            ],
            "payment_method": "counter_cash",
        })
        self.assertEqual(order["payment_status"], "counter_unpaid")

        # Waiter collects cash at table
        collect_res = payment_service.collect_counter_payment(
            order_id=order["id"],
            restaurant_id="rest_demo_annapurna",
            amount_paise=order["total_paise"],
            payment_method="counter_cash",
            collected_by_staff_id="staff_waiter_ramesh",
        )
        self.assertTrue(collect_res["success"])
        self.assertEqual(collect_res["payment_status"], "counter_collected")

        # Check order is updated
        updated_order = order_service.get_order(order["id"])
        self.assertEqual(updated_order["payment_status"], "counter_collected")
        self.assertEqual(updated_order["payment_method"], "counter_cash")

    def test_dispatch_order_and_payment_routes(self):
        # Dispatch GET /api/v1/orders
        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/orders",
            {},
            headers={"Authorization": "mock-owner-token"},
            query_params={"restaurant_id": "rest_demo_annapurna"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertGreaterEqual(len(res["data"]), 1)

        # Dispatch POST /api/v1/payments/counter-collect
        code, res = dispatch_v1_route(
            "POST",
            "/api/v1/payments/counter-collect",
            {
                "order_id": "ord_demo_live_01",
                "restaurant_id": "rest_demo_annapurna",
                "amount_paise": 57750,
                "payment_method": "counter_upi",
            },
            headers={"Authorization": "mock-staff-token"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertEqual(res["data"]["payment_status"], "counter_collected")


if __name__ == "__main__":
    unittest.main()
