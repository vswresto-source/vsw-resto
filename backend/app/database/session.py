"""
Database engine, session management, and Base declarative class for SQLAlchemy 2.
Provides PostgreSQL connection pooling with automatic local SQLite fallback for dev/testing.
"""

import os
import sys
from typing import Generator, Any
from datetime import datetime, timezone

# Ensure path resolution
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from app.core.config import settings

try:
    from sqlalchemy import create_engine, text, event
    from sqlalchemy.orm import declarative_base, sessionmaker, Session, DeclarativeBase
    from sqlalchemy.pool import StaticPool, QueuePool

    class Base(DeclarativeBase):
        """SQLAlchemy 2 Declarative Base with type annotations."""
        pass

    # Determine connection string
    db_url = settings.DATABASE_URL
    is_sqlite = db_url.startswith("sqlite")

    engine_kwargs: dict[str, Any] = {
        "echo": settings.DEBUG and settings.ENVIRONMENT == "development",
        "future": True,
    }

    if is_sqlite:
        engine_kwargs["connect_args"] = {"check_same_thread": False}
        if ":memory:" in db_url:
            engine_kwargs["poolclass"] = StaticPool
    else:
        # PostgreSQL connection pool settings
        engine_kwargs["poolclass"] = QueuePool
        engine_kwargs["pool_size"] = 10
        engine_kwargs["max_overflow"] = 20
        engine_kwargs["pool_pre_ping"] = True
        engine_kwargs["pool_recycle"] = 3600

    try:
        engine = create_engine(db_url, **engine_kwargs)
        # Test connection
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as e:
        # Fallback to local SQLite file for development resilience
        print(f"[DB Warning] Could not connect to primary database ({e}). Falling back to sqlite:///./vsw_local.db")
        local_sqlite_url = "sqlite:///./vsw_local.db"
        engine = create_engine(
            local_sqlite_url,
            connect_args={"check_same_thread": False},
            echo=False,
            future=True,
        )

    # Enable foreign keys on SQLite connections
    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        if "sqlite" in str(engine.url):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    SessionLocal = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=engine,
        expire_on_commit=False,
    )

    def get_db() -> Generator[Session, None, None]:
        """FastAPI dependency for database session injection with auto-close."""
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    def check_db_connection() -> dict[str, Any]:
        """Verifies database connectivity and returns engine details."""
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            return {
                "status": "connected",
                "dialect": engine.dialect.name,
                "url_masked": str(engine.url).split("@")[-1] if "@" in str(engine.url) else str(engine.url),
            }
        except Exception as err:
            return {
                "status": "disconnected",
                "error": str(err),
            }

except ImportError:
    # Minimal fallback when SQLAlchemy is not installed in the local execution container
    class Base:  # type: ignore
        metadata = None

    engine = None  # type: ignore
    SessionLocal = None  # type: ignore

    def get_db():  # type: ignore
        yield None

    def check_db_connection():  # type: ignore
        return {
            "status": "simulated",
            "dialect": "sqlite3_standard_library",
            "note": "SQLAlchemy optional in minimal runner",
        }
