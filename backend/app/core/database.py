from urllib.parse import parse_qs, urlparse

from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

from app.core.config import settings


_SSL_REQUIRED_HOST_SUFFIXES = (
    "supabase.co",
    "supabase.com",
    "pooler.supabase.com",
    "neon.tech",
)


def build_engine_kwargs(database_url: str) -> dict:
    """Build SQLAlchemy engine options appropriate for SQLite or PostgreSQL (Supabase / Neon)."""
    if database_url.startswith("sqlite"):
        return {"connect_args": {"check_same_thread": False}}

    connect_args: dict = {"connect_timeout": settings.DB_CONNECT_TIMEOUT}
    parsed = urlparse(database_url)
    query_params = parse_qs(parsed.query)
    host = (parsed.hostname or "").lower()

    if "sslmode" not in query_params:
        if settings.DB_SSLMODE:
            connect_args["sslmode"] = settings.DB_SSLMODE
        elif host.endswith(_SSL_REQUIRED_HOST_SUFFIXES):
            connect_args["sslmode"] = "require"

    return {
        "pool_pre_ping": True,
        "pool_recycle": settings.DB_POOL_RECYCLE,
        "pool_size": settings.DB_POOL_SIZE,
        "max_overflow": settings.DB_MAX_OVERFLOW,
        "connect_args": connect_args,
    }


DATABASE_URL = settings.resolved_database_url
engine = create_engine(DATABASE_URL, **build_engine_kwargs(DATABASE_URL))
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
