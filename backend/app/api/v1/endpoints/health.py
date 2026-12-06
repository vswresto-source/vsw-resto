"""
Health and diagnostics endpoint for VSW Restaurant OS backend.
Provides service status, active database state, uptime, and loaded modules.
"""

from datetime import datetime, timezone
import time
from typing import Any, Dict

START_TIME = time.time()

ACTIVE_MODULES = [
    "auth",
    "restaurants",
    "branches",
    "tables",
    "menu",
    "customers",
    "orders",
    "payments",
    "pos",
    "kitchen",
    "waiters",
    "inventory",
    "rewards",
    "crm",
    "subscriptions",
    "admin",
    "reports",
]


def get_health_status(database_status: str = "operational") -> Dict[str, Any]:
    """Generates the health check diagnostic payload."""
    uptime = int(time.time() - START_TIME)
    return {
        "status": "healthy",
        "service": "vsw-restaurant-os-backend",
        "version": "1.0.0",
        "environment": "development",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "uptime_seconds": uptime,
        "database": {
            "status": database_status,
            "engine": "PostgreSQL (ACID System of Record) + Firestore (Realtime Queue)",
            "migration_version": "v1.0.0_initial",
        },
        "monetary_engine": {
            "currency": "INR",
            "unit": "integer_paise",
            "paise_per_rupee": 100,
            "rounding": "strict_zero_float_tolerance",
        },
        "modules_loaded": ACTIVE_MODULES,
        "tenancy": {
            "mode": "multi_tenant_row_isolated",
            "enforcement": "strict_backend_claim_verification",
        },
    }
