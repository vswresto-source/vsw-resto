import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
import app.database.session as db_session
from app.models.base import Base
import app.models

# Create a single, shared in-memory SQLite database
test_engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

# Override the app's database engine to point to the test DB
db_session.engine = test_engine
db_session.SessionLocal = TestingSessionLocal

Base.metadata.create_all(bind=test_engine)

@pytest.fixture(scope="session", autouse=True)
def setup_test_database():
    """Ensure all tables are created before tests run."""
    Base.metadata.create_all(bind=test_engine)
    yield
    Base.metadata.drop_all(bind=test_engine)


@pytest.fixture(scope="function", autouse=True)
def reset_database():
    """Reset the database between tests."""
    Base.metadata.drop_all(bind=test_engine)
    Base.metadata.create_all(bind=test_engine)
    yield