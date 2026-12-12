"""
Database engine and session management for VSW QR Restaurant OS.
"""

from typing import Generator, Any
from contextlib import contextmanager

from app.core.config import settings

try:
    from sqlalchemy import create_engine, text, event
    from sqlalchemy.orm import (
        sessionmaker,
        Session,
        DeclarativeBase,
    )
    from sqlalchemy.pool import StaticPool
except ImportError as exc:
    raise RuntimeError(
        "SQLAlchemy is required to run VSW QR Restaurant OS."
    ) from exc


class Base(DeclarativeBase):
    """SQLAlchemy declarative base."""
    pass


db_url = settings.DATABASE_URL

if not db_url:
    raise RuntimeError("DATABASE_URL is not configured.")

environment = str(settings.ENVIRONMENT).lower()
is_production = environment in {"production", "prod"}
is_sqlite = db_url.startswith("sqlite")

if is_production and is_sqlite:
    raise RuntimeError(
        "SQLite is not permitted in production. Configure PostgreSQL."
    )

engine_kwargs: dict[str, Any] = {
    "echo": bool(settings.DEBUG and not is_production),
    "future": True,
}

if is_sqlite:
    engine_kwargs["connect_args"] = {
        "check_same_thread": False,
    }

    if ":memory:" in db_url:
        engine_kwargs["poolclass"] = StaticPool
else:
    engine_kwargs.update({
        "pool_size": 10,
        "max_overflow": 20,
        "pool_pre_ping": True,
        "pool_recycle": 1800,
        "connect_args": {
            "connect_timeout": 10,
        },
    })

engine = create_engine(db_url, **engine_kwargs)


if is_sqlite:

    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        """Enable SQLite foreign-key enforcement."""
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA foreign_keys=ON")
        finally:
            cursor.close()


SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
)


@contextmanager
def db_session_scope():
    """Transactional database session for repository operations."""
    db = SessionLocal()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency providing a request-scoped DB session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_db_connection() -> dict[str, Any]:
    """Return database connectivity without exposing credentials."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))

        return {
            "status": "connected",
            "dialect": engine.dialect.name,
            "environment": environment,
        }
    except Exception as err:
        return {
            "status": "disconnected",
            "dialect": engine.dialect.name,
            "error": type(err).__name__,
        }
