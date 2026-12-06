"""
Automated unit tests for Phase 3: PostgreSQL Models and Safe Alembic Migrations.
Tests SQLAlchemy 2 metadata, tenant scoping, integer paise column rules, and migration validity.
"""

import sys
import os
import unittest

# Ensure path resolution
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

import app.models as models
from app.database.session import Base, check_db_connection
import importlib


class TestDatabaseAndMigrations(unittest.TestCase):
    """Test suite for database schemas, models, and migrations."""

    def test_database_connection_diagnostics(self):
        """Verifies database connectivity check returns valid dialect and status."""
        res = check_db_connection()
        self.assertIn("status", res)
        self.assertIn("dialect", res)

    def test_all_12_tables_registered_in_metadata(self):
        """Verifies all 12 core tables are declared in the SQLAlchemy Base metadata."""
        if Base.metadata is None:
            self.skipTest("SQLAlchemy Base.metadata is not initialized in minimal environment")

        registered_tables = set(Base.metadata.tables.keys())
        expected_tables = {
            "restaurants",
            "branches",
            "restaurant_members",
            "menu_categories",
            "menu_items",
            "restaurant_tables",
            "orders",
            "order_items",
            "payment_records",
            "reward_configs",
            "customer_wallets",
            "reward_ledger_transactions",
        }
        for table in expected_tables:
            self.assertIn(table, registered_tables, f"Table {table} missing from Base.metadata")

    def test_tenant_scoping_enforcement(self):
        """Verifies every tenant-scoped table has a restaurant_id column."""
        if Base.metadata is None:
            self.skipTest("SQLAlchemy Base.metadata is not initialized in minimal environment")

        tenant_tables = [
            "branches",
            "restaurant_members",
            "menu_categories",
            "menu_items",
            "restaurant_tables",
            "orders",
            "payment_records",
            "reward_configs",
            "customer_wallets",
            "reward_ledger_transactions",
        ]
        for tbl_name in tenant_tables:
            tbl = Base.metadata.tables[tbl_name]
            self.assertIn("restaurant_id", tbl.columns, f"{tbl_name} missing tenant column 'restaurant_id'")
            self.assertFalse(tbl.columns["restaurant_id"].nullable, f"{tbl_name}.restaurant_id must be non-nullable")

    def test_integer_paise_integrity(self):
        """Verifies all monetary columns are integers (no floating point currency)."""
        if Base.metadata is None:
            self.skipTest("SQLAlchemy Base.metadata is not initialized in minimal environment")

        paise_columns = [
            ("menu_items", "price_paise"),
            ("orders", "subtotal_paise"),
            ("orders", "gst_paise"),
            ("orders", "total_paise"),
            ("payment_records", "amount_paise"),
            ("reward_configs", "coin_value_paise"),
            ("reward_configs", "min_bill_amount_paise"),
            ("customer_wallets", "lifetime_savings_paise"),
            ("reward_ledger_transactions", "coin_value_paise"),
            ("reward_ledger_transactions", "equivalent_paise"),
        ]
        for tbl_name, col_name in paise_columns:
            tbl = Base.metadata.tables[tbl_name]
            self.assertIn(col_name, tbl.columns, f"Missing {col_name} on {tbl_name}")
            col_type = str(tbl.columns[col_name].type).upper()
            self.assertTrue("INT" in col_type, f"{tbl_name}.{col_name} must be integer type, got {col_type}")

    def test_migration_functions_defined(self):
        """Verifies the initial Alembic migration file contains valid upgrade and downgrade hooks."""
        import importlib
        migration_mod = importlib.import_module("alembic.versions.001_initial_schema")
        self.assertTrue(hasattr(migration_mod, "upgrade"))
        self.assertTrue(hasattr(migration_mod, "downgrade"))
        self.assertEqual(migration_mod.revision, "001_initial_schema")


if __name__ == "__main__":
    unittest.main()
