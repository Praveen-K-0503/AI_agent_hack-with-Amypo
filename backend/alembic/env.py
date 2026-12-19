"""
Alembic environment for AURA.

Uses DATABASE_DIRECT_URL (Supabase direct / session-mode connection) when provided,
falling back to DATABASE_URL (e.g. sqlite:///./app.db for local dev).
Never hardcodes credentials.
"""

import os
import sys
from logging.config import fileConfig

from alembic import context
from sqlalchemy import create_engine, pool

# Ensure backend/ is importable
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from app.core.config import settings
from app.core.database import Base
import app.models  # noqa: F401  (registers PS3 governance & auth tables)
import app.qa.models  # noqa: F401  (registers PS7 Q&A & placement tables)
import app.student_models  # noqa: F401  (registers Student Portal tables)
import app.faculty_models  # noqa: F401  (registers Faculty Portal tables)

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def get_migration_url() -> str:
    return settings.resolved_direct_database_url


def run_migrations_offline() -> None:
    url = get_migration_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        render_as_batch=url.startswith("sqlite"),
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    url = get_migration_url()
    connect_args = {}
    if url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    elif (
        any(h in url.lower() for h in ("supabase.co", "supabase.com", "pooler.supabase.com", "neon.tech"))
        and "sslmode=" not in url.lower()
    ):
        connect_args["sslmode"] = "require"

    # Use NullPool for migrations so DDL never holds pooled connections open
    connectable = create_engine(
        url,
        poolclass=pool.NullPool,
        connect_args=connect_args,
    )

    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            render_as_batch=url.startswith("sqlite"),
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
