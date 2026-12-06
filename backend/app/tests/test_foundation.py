"""
Automated unit tests for Phase 2: Backend Foundation and Health Endpoint.
Compatible with pytest and python -m unittest.
"""

import sys
import os
import unittest

# Ensure app is discoverable
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.core.config import settings
from app.core.exceptions import (
    VSWBaseException,
    TenantNotFoundException,
    TenantMismatchException,
    RewardInvariantException,
    ValidationException,
)
from app.api.v1.endpoints.health import get_health_status, ACTIVE_MODULES
from app.api.v1.router import dispatch_v1_route
from app.schemas.common import HealthResponse, APIResponse, ErrorResponse


class TestBackendFoundation(unittest.TestCase):
    """Test suite for backend foundation, health check, and error handling."""

    def test_health_payload_structure(self):
        """Verifies health payload contains all required diagnostics."""
        health = get_health_status()
        self.assertEqual(health["status"], "healthy")
        self.assertEqual(health["service"], "vsw-restaurant-os-backend")
        self.assertEqual(health["version"], "1.0.0")
        self.assertIn("uptime_seconds", health)
        self.assertIn("timestamp", health)
        self.assertIn("database", health)
        self.assertIn("monetary_engine", health)
        self.assertIn("modules_loaded", health)
        self.assertIn("tenancy", health)

    def test_all_17_modules_present(self):
        """Verifies all 17 SaaS modules specified in requirement are loaded."""
        expected_modules = {
            "auth", "restaurants", "branches", "tables", "menu", "customers",
            "orders", "payments", "pos", "kitchen", "waiters", "inventory",
            "rewards", "crm", "subscriptions", "admin", "reports"
        }
        loaded_modules = set(ACTIVE_MODULES)
        self.assertEqual(loaded_modules, expected_modules)
        self.assertEqual(len(loaded_modules), 17)

    def test_monetary_engine_integer_paise(self):
        """Verifies strict integer paise configuration for financial calculations."""
        health = get_health_status()
        engine = health["monetary_engine"]
        self.assertEqual(engine["currency"], "INR")
        self.assertEqual(engine["unit"], "integer_paise")
        self.assertEqual(engine["paise_per_rupee"], 100)

    def test_exception_serialization_rfc7807(self):
        """Verifies domain exceptions produce structured error envelopes."""
        exc = TenantNotFoundException(details={"restaurant_id": "invalid_tenant"})
        payload = exc.to_dict()
        self.assertEqual(payload["code"], "TENANT_NOT_FOUND")
        self.assertEqual(payload["message"], "Restaurant tenant not found or inactive.")
        self.assertEqual(payload["details"], {"restaurant_id": "invalid_tenant"})
        self.assertEqual(exc.status_code, 404)

        reward_exc = RewardInvariantException("Coins cannot be redeemed on the order they were earned.")
        self.assertEqual(reward_exc.status_code, 400)
        self.assertEqual(reward_exc.code, "REWARD_RULE_VIOLATION")

    def test_v1_route_dispatcher(self):
        """Tests standard library dispatching for /api/v1/health and unknown routes."""
        code, body = dispatch_v1_route("GET", "/api/v1/health", {})
        self.assertEqual(code, 200)
        self.assertEqual(body["status"], "healthy")

        code_404, body_404 = dispatch_v1_route("GET", "/api/v1/nonexistent", {})
        self.assertEqual(code_404, 404)
        self.assertFalse(body_404["success"])
        self.assertEqual(body_404["error"]["code"], "ENDPOINT_NOT_FOUND")


if __name__ == "__main__":
    unittest.main()
