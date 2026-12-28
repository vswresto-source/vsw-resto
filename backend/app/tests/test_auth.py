import sys
import os
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from firebase_admin import auth as firebase_admin_auth

from app.integrations.firebase_auth import verify_firebase_id_token
from app.middleware.auth import require_roles, require_tenant_access
from app.core.exceptions import UnauthorizedException, ForbiddenException, TenantMismatchException
from app.api.v1.router import dispatch_v1_route

class TestFirebaseAuthAndTenantIsolation(unittest.TestCase):
    """Test suite for authentication verification and tenant scoping."""

    def test_mock_owner_token_verification(self):
        user = verify_firebase_id_token("mock-owner-token")
        self.assertEqual(user.user_id, "owner_demo_annapurna")
        self.assertEqual(user.email, "owner@annapurna.com")
        self.assertIn("owner", user.roles)
        self.assertEqual(user.tenant_roles.get("rest_demo_annapurna"), "owner")

    def test_mock_staff_token_verification(self):
        user = verify_firebase_id_token("mock-staff-token")
        self.assertEqual(user.user_id, "staff_waiter_ramesh")
        self.assertIn("staff", user.roles)
        self.assertEqual(user.tenant_roles.get("rest_demo_annapurna"), "waiter")

    def test_mock_admin_token_verification(self):
        user = verify_firebase_id_token("mock-admin-token")
        self.assertTrue(user.is_super_admin)
        self.assertIn("admin", user.roles)

    def test_missing_or_invalid_token(self):
        with self.assertRaises(UnauthorizedException):
            verify_firebase_id_token("")
        
        with self.assertRaises(UnauthorizedException):
            verify_firebase_id_token("invalid_random_garbage_token")

    def test_expired_and_invalid_firebase_tokens_are_rejected_safely(self):
        token = "test-token-must-not-appear-in-logs"
        app = object()
        cases = (

            (firebase_admin_auth.ExpiredIdTokenError("expired", None), "expired_token"),
            (firebase_admin_auth.InvalidIdTokenError("invalid", None), "invalid_token"),
        )

        with patch(
            "app.integrations.firebase_auth.initialize_firebase",
            return_value=app,
        ), patch(
            "app.integrations.firebase_auth.firebase_auth.verify_id_token"
        ) as verify:
            for error, category in cases:
                with self.subTest(category=category):
                    verify.reset_mock()
                    verify.side_effect = error

                    with self.assertLogs(
                        "app.integrations.firebase_auth",
                        level="WARNING",
                    ) as captured_logs:
                        with self.assertRaises(UnauthorizedException):
                            verify_firebase_id_token(token)

                    verify.assert_called_once_with(
                        token,
                        app=app,
                        check_revoked=True,
                    )
                    log_output = "\n".join(captured_logs.output)
                    self.assertIn(f"category={category}", log_output)
                    self.assertNotIn(token, log_output)

    def test_require_roles_success(self):
        user = verify_firebase_id_token("mock-owner-token")
        checker = require_roles(["owner", "admin"])
        result = checker(user)
        self.assertEqual(result.uid, user.uid)

    def test_require_roles_forbidden(self):
        user = verify_firebase_id_token("mock-staff-token")
        checker = require_roles(["owner", "admin"])
        with self.assertRaises(ForbiddenException):
            checker(user)

    def test_tenant_access_allowed_for_valid_tenant(self):
        user = verify_firebase_id_token("mock-owner-token")
        # rest_demo_annapurna is allowed with owner role
        require_tenant_access("rest_demo_annapurna", user, allowed_roles=["owner"])

    def test_tenant_access_blocked_for_foreign_tenant(self):
        user = verify_firebase_id_token("mock-owner-token")
        with self.assertRaises(TenantMismatchException):
            require_tenant_access("rest_foreign_restaurant_999", user)

    def test_super_admin_bypasses_tenant_boundaries(self):
        admin_user = verify_firebase_id_token("mock-admin-token")
        # Super admin can access any restaurant tenant without explicit role in tenant_roles
        require_tenant_access("rest_foreign_restaurant_999", admin_user, allowed_roles=["owner"])

    def test_dispatch_verify_endpoint(self):
        code, res = dispatch_v1_route(
            "POST",
            "/api/v1/auth/verify",
            {"id_token": "mock-owner-token"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertEqual(res["user"]["uid"], "owner_demo_annapurna")
        self.assertGreaterEqual(len(res["accessible_tenants"]), 1)

    def test_dispatch_verify_endpoint_missing_token(self):
        code, res = dispatch_v1_route("POST", "/api/v1/auth/verify", {})
        self.assertEqual(code, 400)
        self.assertFalse(res["success"])

    def test_dispatch_auth_me_endpoint(self):
        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/auth/me",
            {},
            headers={"Authorization": "mock-staff-token"},
        )
        self.assertEqual(code, 200)
        self.assertEqual(res["uid"], "staff_waiter_ramesh")

    def test_dispatch_auth_tenants_endpoint(self):
        code, res = dispatch_v1_route(
            "GET",
            "/api/v1/auth/tenants",
            {},
            headers={"Authorization": "mock-owner-token"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertGreaterEqual(len(res["data"]), 1)


if __name__ == "__main__":
    unittest.main()
