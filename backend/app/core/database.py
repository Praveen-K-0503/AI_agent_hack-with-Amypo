import socket
from urllib.parse import parse_qs, urlparse

from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

from app.core.config import settings


def _tcp_reachable(database_url: str, timeout: float = 2.0) -> bool:
    """Fast TCP probe so blocked campus Wi-Fi never crashes backend startup."""
    try:
        parsed = urlparse(database_url)
        host = parsed.hostname
        port = parsed.port or 5432
        if not host:
            return False
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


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
ACTIVE_DB_MODE = "sqlite" if DATABASE_URL.startswith("sqlite") else "postgresql"

# Smart dual-mode failover: use Supabase PostgreSQL whenever reachable,
# automatically fall back to local SQLite if port 5432/6543 is blocked (e.g., campus Wi-Fi)
if not DATABASE_URL.startswith("sqlite"):
    if _tcp_reachable(DATABASE_URL, timeout=2.0):
        ACTIVE_DB_MODE = "postgresql"
        print("[AURA] Connected to remote PostgreSQL database.")
    elif settings.ENV == "development":
        DATABASE_URL = "sqlite:///./app.db"
        ACTIVE_DB_MODE = "sqlite_fallback"
        print("[AURA] Remote PostgreSQL unreachable (port blocked/offline) — using local SQLite (./app.db).")

engine = create_engine(DATABASE_URL, **build_engine_kwargs(DATABASE_URL))
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
