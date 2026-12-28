import pytest
from contextlib import contextmanager
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.database.session as db_session
from app.core.config import settings
from app.models.base import Base
import app.models  # noqa: F401 - Register all SQLAlchemy models


# Enable mock authentication only for the test process.
settings.ENVIRONMENT = "test"
settings.ALLOW_MOCK_AUTH = True

# Isolated shared in-memory SQLite database.
test_engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)

TestingSessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=test_engine,
    expire_on_commit=False,
)

db_session.engine = test_engine
db_session.SessionLocal = TestingSessionLocal


@contextmanager
def test_db_session_scope():
    db = TestingSessionLocal()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


db_session.db_session_scope = test_db_session_scope

# Ensure tables exist immediately at import time for unittest.TestCase subclasses
Base.metadata.create_all(bind=test_engine)


@pytest.fixture(scope="session", autouse=True)
def setup_test_database():
    Base.metadata.create_all(bind=test_engine)
    yield
    Base.metadata.drop_all(bind=test_engine)
    test_engine.dispose()


@pytest.fixture(scope="function", autouse=True)
def reset_database():
    Base.metadata.drop_all(bind=test_engine)
    Base.metadata.create_all(bind=test_engine)
    yield
