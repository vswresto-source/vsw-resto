"""
Shared test fixtures for backend/tests/.
Reuses the single isolated SQLite engine configured in app/tests/conftest.py.
"""

from app.tests.conftest import (  # noqa: F401
    test_engine as engine,
    TestingSessionLocal,
    setup_test_database,
    reset_database,
)
