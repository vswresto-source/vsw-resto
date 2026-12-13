import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
import app.database.session as db_session

# Create a single, shared in-memory SQLite database for all tests
engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Force the entire app to use the test DB
db_session.engine = engine
db_session.SessionLocal = TestingSessionLocal

# Override db_session_scope to use the test session
from contextlib import contextmanager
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