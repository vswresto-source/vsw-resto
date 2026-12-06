"""
Stage 1 — Secure Foundation Verification Suite.
Covers Alembic migrations, strict production settings, Firebase verification hardening,
PostgreSQL/SQLAlchemy session lifecycle, tenant/branch isolation, RBAC, and rate limiting.
"""

import os
import subprocess
import sys
import tempfile
import unittest

from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine, inspect

BACKEND_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if BACKEND_ROOT not in sys.path:
    sys.path.insert(0, BACKEND_ROOT)

from app.core.config import Settings, settings
from app.core.exceptions import UnauthorizedException
from app.core.security import limiter
from app.database.session import SessionLocal
from app.integrations.firebase_auth import TEST_MOCK_TOKENS, verify_firebase_id_token
from app.main import app
from app.models.auth import AuditLog, User, UserSession
from app.models.restaurant import Restaurant, RestaurantMember, RestaurantSetting


class TestStage1SecureFoundation(unittest.TestCase):
    """End-to-end verification tests for Stage 1 security, persistence, and multi-tenancy."""

    def setUp(self) -> None:
        self.client = TestClient(app)
        try:
            limiter._storage.reset()
        except Exception:
            pass

    def test_alembic_upgrade_downgrade_cycle(self):
        """Verify 001 -> 002 -> base -> head Alembic migrations execute cleanly via CLI with full schema parity."""
        fd, migration_db_path = tempfile.mkstemp(prefix="vsw_alembic_check_", suffix=".db")
        os.close(fd)
        alembic_bin = os.path.join(os.path.dirname(sys.executable), "alembic")
        alembic_ini = os.path.join(BACKEND_ROOT, "alembic.ini")
        db_url = f"sqlite:///{migration_db_path}"
        sub_env = {
            **os.environ,
            "ENVIRONMENT": "test",
            "ALLOW_MOCK_AUTH": "true",
            "TEST_DATABASE_URL": db_url,
        }
        try:
            res_up = subprocess.run(
                [alembic_bin, "-c", alembic_ini, "upgrade", "head"],
                cwd=BACKEND_ROOT,
                env=sub_env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res_up.returncode, 0, f"alembic upgrade head failed: {res_up.stderr}\n{res_up.stdout}")

            check_engine = create_engine(db_url)
            tables_after_upgrade = set(inspect(check_engine).get_table_names())
            for required_tbl in {
                "users",
                "user_sessions",
                "roles",
                "permissions",
                "role_permissions",
                "restaurant_settings",
                "platform_settings",
                "audit_logs",
                "restaurants",
                "branches",
                "restaurant_members",
                "orders",
                "payment_records",
            }:
                self.assertIn(required_tbl, tables_after_upgrade)

            res_down = subprocess.run(
                [alembic_bin, "-c", alembic_ini, "downgrade", "base"],
                cwd=BACKEND_ROOT,
                env=sub_env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res_down.returncode, 0, f"alembic downgrade base failed: {res_down.stderr}\n{res_down.stdout}")

            tables_after_downgrade = set(inspect(check_engine).get_table_names())
            self.assertNotIn("users", tables_after_downgrade)
            self.assertNotIn("restaurants", tables_after_downgrade)

            res_reup = subprocess.run(
                [alembic_bin, "-c", alembic_ini, "upgrade", "head"],
                cwd=BACKEND_ROOT,
                env=sub_env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res_reup.returncode, 0, f"alembic re-upgrade head failed: {res_reup.stderr}\n{res_reup.stdout}")

            tables_reupgraded = set(inspect(check_engine).get_table_names())
            self.assertIn("users", tables_reupgraded)
            self.assertIn("audit_logs", tables_reupgraded)
            check_engine.dispose()
        finally:
            if os.path.exists(migration_db_path):
                os.remove(migration_db_path)

    def test_production_config_validation_rejects_insecure_defaults(self):
        """Production/staging settings must fail fast on weak secrets, wildcard CORS, mock auth, or SQLite."""
        valid_prod_kwargs = {
            "ENVIRONMENT": "production",
            "DEBUG": False,
            "ALLOWED_ORIGINS": ["https://pos.vswrestaurantos.com"],
            "DATABASE_URL": "postgresql+psycopg2://vsw_user:strongpass@localhost:5432/vsw_restaurant_os",
            "JWT_SECRET_KEY": "A" * 40,
            "QR_TOKEN_SALT": "B" * 24,
            "ALLOW_MOCK_AUTH": False,
        }
        prod_cfg = Settings(**valid_prod_kwargs)
        self.assertEqual(prod_cfg.ENVIRONMENT, "production")

        with self.assertRaises(ValidationError):
            Settings(**{**valid_prod_kwargs, "ALLOWED_ORIGINS": "*"})

        with self.assertRaises(ValidationError):
            Settings(**{**valid_prod_kwargs, "ALLOW_MOCK_AUTH": True})

        with self.assertRaises(ValidationError):
            Settings(**{**valid_prod_kwargs, "DEBUG": True})

        with self.assertRaises(ValidationError):
            Settings(**{**valid_prod_kwargs, "DATABASE_URL": "sqlite:///local.db"})

        with self.assertRaises(ValidationError):
            Settings(**{**valid_prod_kwargs, "JWT_SECRET_KEY": "vsw-super-secret-jwt-key"})

        with self.assertRaises(ValidationError):
            Settings(**{**valid_prod_kwargs, "QR_TOKEN_SALT": "vsw-table-qr-salt"})

    def test_mock_tokens_and_unsigned_jwts_rejected_outside_test(self):
        """Verify mock-* tokens and unsigned JWTs raise UnauthorizedException outside test mode."""
        orig_env = settings.ENVIRONMENT
        orig_mock = settings.ALLOW_MOCK_AUTH
        settings.ENVIRONMENT = "production"
        settings.ALLOW_MOCK_AUTH = False
        try:
            for token in ("mock-owner-token", "mock-admin-token", "mock-staff-token"):
                with self.assertRaises(UnauthorizedException):
                    verify_firebase_id_token(token)

            unsigned_jwt = "eyJhbGciOiJub25lIn0.eyJ1aWQiOiJmYWtlIiwiZW1haWwiOiJ2MXN1d2FnYXJhajFAZ21haWwuY29tIn0."
            with self.assertRaises(UnauthorizedException):
                verify_firebase_id_token(unsigned_jwt)
        finally:
            settings.ENVIRONMENT = orig_env
            settings.ALLOW_MOCK_AUTH = orig_mock

    def test_auth_verify_session_persistence_and_logout_revocation(self):
        """Verify /auth/verify persists DB user+session+audit and /auth/logout revokes the token."""
        temp_token = "mock-session-revocation-check"
        TEST_MOCK_TOKENS[temp_token] = {
            "uid": "usr_session_check_01",
            "email": "session.check@vsw.in",
            "email_verified": True,
            "name": "Session Check User",
            "roles": ["owner"],
            "tenant_roles": {},
            "branch_scopes": {},
            "is_super_admin": False,
        }
        try:
            verify_res = self.client.post("/api/v1/auth/verify", json={"id_token": temp_token})
            self.assertEqual(verify_res.status_code, 200)
            body = verify_res.json()
            self.assertTrue(body["success"])
            session_id = body["session_id"]
            self.assertIsNotNone(session_id)

            db = SessionLocal()
            try:
                user_row = db.query(User).filter(User.firebase_uid == "usr_session_check_01").first()
                self.assertIsNotNone(user_row)
                sess_row = db.query(UserSession).filter(UserSession.id == session_id).first()
                self.assertIsNotNone(sess_row)
                self.assertTrue(sess_row.is_active)
                login_audit = (
                    db.query(AuditLog)
                    .filter(AuditLog.actor_uid == "usr_session_check_01", AuditLog.action == "auth.login")
                    .first()
                )
                self.assertIsNotNone(login_audit)
            finally:
                db.close()

            me_res = self.client.get(
                "/api/v1/auth/me", headers={"Authorization": f"Bearer {temp_token}"}
            )
            self.assertEqual(me_res.status_code, 200)

            logout_res = self.client.post(
                "/api/v1/auth/logout",
                json={"session_id": session_id},
                headers={"Authorization": f"Bearer {temp_token}"},
            )
            self.assertEqual(logout_res.status_code, 200)
            self.assertTrue(logout_res.json()["success"])

            revoked_me = self.client.get(
                "/api/v1/auth/me", headers={"Authorization": f"Bearer {temp_token}"}
            )
            self.assertEqual(revoked_me.status_code, 401)
        finally:
            TEST_MOCK_TOKENS.pop(temp_token, None)

    def test_fresh_user_has_zero_demo_restaurants(self):
        """Fresh authenticated user must see an empty restaurant list, never demo fallback data."""
        fresh_token = "mock-fresh-empty-user"
        TEST_MOCK_TOKENS[fresh_token] = {
            "uid": "usr_brand_new_01",
            "email": "brand.new@kitchen.in",
            "email_verified": True,
            "name": "Brand New Owner",
            "roles": ["user"],
            "tenant_roles": {},
            "branch_scopes": {},
            "is_super_admin": False,
        }
        try:
            r1 = self.client.get(
                "/api/v1/restaurants", headers={"Authorization": f"Bearer {fresh_token}"}
            )
            self.assertEqual(r1.status_code, 200)
            self.assertEqual(r1.json(), [])

            r2 = self.client.get(
                "/api/v1/auth/tenants", headers={"Authorization": f"Bearer {fresh_token}"}
            )
            self.assertEqual(r2.status_code, 200)
            self.assertEqual(r2.json(), [])
        finally:
            TEST_MOCK_TOKENS.pop(fresh_token, None)

    def test_onboarding_persistence_tenant_branch_and_rbac_isolation(self):
        """
        Verify onboarding persists in SQLAlchemy across sessions, cross-tenant API calls return 403,
        branch-scoped managers cannot access sibling branches, and admin endpoints reject non-super-admins.
        """
        owner_a_token = "mock-owner-tenant-a"
        manager_b_token = "mock-branch-manager-a"
        TEST_MOCK_TOKENS[owner_a_token] = {
            "uid": "usr_owner_alpha",
            "email": "alpha@spicegarden.in",
            "email_verified": True,
            "name": "Alpha Owner",
            "roles": ["owner"],
            "tenant_roles": {},
            "branch_scopes": {},
            "is_super_admin": False,
        }
        try:
            reg_payload = {
                "id": "rest_alpha_isolation",
                "name": "Alpha Spice Garden",
                "owner_name": "Alpha Owner",
                "owner_email": "alpha@spicegarden.in",
                "phone": "9880011223",
                "address": "14 Residency Road",
                "city": "Bengaluru",
                "state": "Karnataka",
                "pin_code": "560025",
                "gst_percentage": 5.0,
                "payment_policy": "hybrid",
                "plan_id": "starter",
                "table_count": 3,
            }
            reg_res = self.client.post(
                "/api/v1/restaurants/register",
                json=reg_payload,
                headers={"Authorization": f"Bearer {owner_a_token}"},
            )
            self.assertEqual(reg_res.status_code, 201)
            reg_body = reg_res.json()
            main_branch_id = reg_body["main_branch"]["id"] if "main_branch" in reg_body else reg_body["data"]["main_branch"]["id"]

            # Verify direct SQLAlchemy persistence in fresh session
            db = SessionLocal()
            try:
                rest_row = db.query(Restaurant).filter(Restaurant.id == "rest_alpha_isolation").first()
                self.assertIsNotNone(rest_row)
                self.assertEqual(rest_row.owner_id, "usr_owner_alpha")
                self.assertIsNotNone(
                    db.query(RestaurantSetting)
                    .filter(RestaurantSetting.restaurant_id == "rest_alpha_isolation")
                    .first()
                )
            finally:
                db.close()

            # Cross-tenant isolation checks against rest_demo_annapurna
            for path in (
                "/api/v1/restaurants/rest_demo_annapurna",
                "/api/v1/orders?restaurant_id=rest_demo_annapurna",
                "/api/v1/inventory/items?restaurant_id=rest_demo_annapurna",
                "/api/v1/customers?restaurant_id=rest_demo_annapurna",
                "/api/v1/waiters?restaurant_id=rest_demo_annapurna",
            ):
                resp = self.client.get(path, headers={"Authorization": f"Bearer {owner_a_token}"})
                self.assertEqual(resp.status_code, 403, f"Expected 403 for {path}, got {resp.status_code}")

            # Non-super-admin blocked from admin endpoints (403); unauthenticated gets 401
            self.assertEqual(self.client.get("/api/v1/admin/stats").status_code, 401)
            self.assertEqual(
                self.client.get(
                    "/api/v1/admin/stats", headers={"Authorization": f"Bearer {owner_a_token}"}
                ).status_code,
                403,
            )
            self.assertEqual(
                self.client.get(
                    "/api/v1/admin/audit-logs", headers={"Authorization": f"Bearer {owner_a_token}"}
                ).status_code,
                403,
            )

            # Create second branch and verify branch-scoped manager isolation
            b2_res = self.client.post(
                "/api/v1/branches",
                json={
                    "restaurant_id": "rest_alpha_isolation",
                    "name": "Alpha Jayanagar",
                    "branch_code": "ALP-JAY-02",
                    "phone": "9880011224",
                    "address": "4th Block Jayanagar",
                },
                headers={"Authorization": f"Bearer {owner_a_token}"},
            )
            self.assertEqual(b2_res.status_code, 201)
            branch_2_id = b2_res.json()["id"]

            db = SessionLocal()
            try:
                db.add(
                    RestaurantMember(
                        id="mem_alpha_branch1_mgr",
                        user_id="usr_alpha_mgr_b1",
                        user_email="mgr.b1@spicegarden.in",
                        display_name="Branch 1 Manager",
                        restaurant_id="rest_alpha_isolation",
                        branch_id=main_branch_id,
                        role="manager",
                        is_active=True,
                    )
                )
                db.commit()
            finally:
                db.close()

            TEST_MOCK_TOKENS[manager_b_token] = {
                "uid": "usr_alpha_mgr_b1",
                "email": "mgr.b1@spicegarden.in",
                "email_verified": True,
                "name": "Branch 1 Manager",
                "roles": ["manager"],
                "tenant_roles": {"rest_alpha_isolation": "manager"},
                "branch_scopes": {"rest_alpha_isolation": main_branch_id},
                "is_super_admin": False,
            }

            allowed_b1 = self.client.get(
                f"/api/v1/branches/{main_branch_id}",
                headers={"Authorization": f"Bearer {manager_b_token}"},
            )
            self.assertEqual(allowed_b1.status_code, 200)

            blocked_b2 = self.client.get(
                f"/api/v1/branches/{branch_2_id}",
                headers={"Authorization": f"Bearer {manager_b_token}"},
            )
            self.assertEqual(blocked_b2.status_code, 403)
        finally:
            TEST_MOCK_TOKENS.pop(owner_a_token, None)
            TEST_MOCK_TOKENS.pop(manager_b_token, None)

    def test_rate_limiting_and_request_id_header(self):
        """Verify X-Request-Id header and 429 RATE_LIMIT_EXCEEDED enforcement on /auth/verify."""
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200)
        self.assertIn("x-request-id", {k.lower(): v for k, v in res.headers.items()})

        try:
            limiter._storage.reset()
            hit_429 = False
            for _ in range(25):
                resp = self.client.post("/api/v1/auth/verify", json={"id_token": ""})
                if resp.status_code == 429:
                    hit_429 = True
                    self.assertEqual(resp.json()["error"]["code"], "RATE_LIMIT_EXCEEDED")
                    break
            self.assertTrue(hit_429, "Expected 429 RATE_LIMIT_EXCEEDED after exceeding AUTH_RATE_LIMIT")
        finally:
            try:
                limiter._storage.reset()
            except Exception:
                pass


if __name__ == "__main__":
    unittest.main()
