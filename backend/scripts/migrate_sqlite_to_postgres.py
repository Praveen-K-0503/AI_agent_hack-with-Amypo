"""
Idempotent SQLite -> PostgreSQL (Neon) Data Migration Script for AURA.

Safety guarantees:
- Read-only against source SQLite database (never modifies or deletes app.db).
- Never drops, truncates, or overwrites existing records in target database.
- Copies all 16 tables in strict foreign-key dependency order.
- Inserts directly via SQLAlchemy Core Table objects so SecurityEvent's
  before_insert hash-chain listener does NOT alter historical hashes.
- Supports --dry-run to inspect source row counts before migrating.
- Verifies row counts and runs verify_audit_chain() on target after copy.

Usage (from backend/):
    # 1. Dry run (no writes):
    python scripts/migrate_sqlite_to_postgres.py --dry-run

    # 2. Apply schema first using Alembic (uses DATABASE_DIRECT_URL):
    alembic upgrade head

    # 3. Copy data into target PostgreSQL / Neon (uses DATABASE_DIRECT_URL):
    python scripts/migrate_sqlite_to_postgres.py
"""

import argparse
import os
import sys
from typing import List, Tuple

from sqlalchemy import create_engine, inspect, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import sessionmaker

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from app.core.audit_chain import verify_audit_chain
from app.core.config import normalize_database_url, settings
from app.core.database import Base
import app.models  # noqa: F401
import app.qa.models  # noqa: F401
import app.student_models  # noqa: F401
import app.faculty_models  # noqa: F401

# Strict FK dependency order (parents before children)
TABLE_ORDER: List[str] = [
    "tenants",
    "agents",
    "agent_credentials",
    "operators",
    "action_logs",
    "pending_approvals",
    "policies",
    "incidents",
    "security_events",
    "system_settings",
    "model_registry",
    "model_audit_events",
    "qa_students",
    "qa_companies",
    "qa_course_catalog",
    "qa_knowledge_chunks",
    "qa_feedback",
    "chat_sessions",
    "chat_messages",
    "student_profiles",
    "faculty_student_assignments",
    "student_early_warnings",
    "student_learning_roadmaps",
    "student_learning_progress",
    "student_mcq_history",
    "student_mock_interview_attempts",
    "student_notifications",
    "student_resumes",
]


def _make_engine(url: str):
    normalized = normalize_database_url(url)
    connect_args = {}
    if normalized.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    elif (
        any(h in normalized.lower() for h in ("supabase.co", "supabase.com", "pooler.supabase.com", "neon.tech"))
        and "sslmode=" not in normalized.lower()
    ):
        connect_args["sslmode"] = "require"
    return create_engine(normalized, pool_pre_ping=True, connect_args=connect_args)


def _get_table_counts(conn, table_names: List[str]) -> dict[str, int]:
    inspector = inspect(conn)
    existing = set(inspector.get_table_names())
    counts: dict[str, int] = {}
    for name in table_names:
        if name not in existing:
            counts[name] = -1  # table missing
            continue
        table = Base.metadata.tables[name]
        rows = conn.execute(select(table)).fetchall()
        counts[name] = len(rows)
    return counts


def migrate(source_url: str, target_url: str, dry_run: bool = False) -> Tuple[bool, dict]:
    source_engine = _make_engine(source_url)
    print(f"[MIGRATE] Source: {source_url}")

    with source_engine.connect() as src_conn:
        src_counts = _get_table_counts(src_conn, TABLE_ORDER)
        print("\n[SOURCE ROW COUNTS]")
        total_rows = 0
        for name in TABLE_ORDER:
            cnt = src_counts[name]
            status = "MISSING" if cnt == -1 else str(cnt)
            print(f"  {name:<24} {status}")
            if cnt > 0:
                total_rows += cnt
        print(f"  {'TOTAL':<24} {total_rows}")

        if dry_run:
            print("\n[DRY-RUN] No writes performed. Review counts above before migrating.")
            return True, {"mode": "dry_run", "source_counts": src_counts}

        if not target_url or target_url.strip() == "":
            raise ValueError("Target database URL is required. Set DATABASE_DIRECT_URL or pass --target.")

        norm_target = normalize_database_url(target_url)
        if norm_target == normalize_database_url(source_url):
            raise ValueError("Source and target database URLs must be different.")

        target_engine = _make_engine(norm_target)
        Base.metadata.create_all(bind=target_engine)
        is_pg = norm_target.startswith("postgresql")
        is_sq = norm_target.startswith("sqlite")

        print(f"\n[MIGRATE] Target dialect: {'postgresql' if is_pg else ('sqlite' if is_sq else 'other')}")

        copied: dict[str, int] = {}
        with target_engine.connect() as dst_conn:
            before_counts = _get_table_counts(dst_conn, TABLE_ORDER)
        print("\n[TARGET ROW COUNTS — BEFORE]")
        for name in TABLE_ORDER:
            cnt = before_counts[name]
            print(f"  {name:<24} {'MISSING' if cnt == -1 else cnt}")

        with target_engine.begin() as dst_conn:
            dst_inspector = inspect(dst_conn)
            dst_tables = set(dst_inspector.get_table_names())

            missing_tables = [t for t in TABLE_ORDER if t not in dst_tables]
            if missing_tables:
                raise RuntimeError(
                    f"Target database is missing tables: {missing_tables}. "
                    "Run 'alembic upgrade head' with DATABASE_DIRECT_URL first."
                )

            # Ensure any agent_id referenced by action_logs or security_events exists in agents
            # (SQLite does not enforce FK constraints by default, whereas PostgreSQL does).
            agents_table = Base.metadata.tables["agents"]
            existing_agent_ids = {r[0] for r in dst_conn.execute(select(agents_table.c.id)).fetchall()}
            src_agents_ids = {r[0] for r in src_conn.execute(select(agents_table.c.id)).fetchall()}
            known_agent_ids = existing_agent_ids | src_agents_ids
            orphan_agent_ids = set()
            for child_name in ("action_logs", "security_events"):
                if src_counts.get(child_name, 0) > 0:
                    child_table = Base.metadata.tables[child_name]
                    if "agent_id" in child_table.c:
                        for row in src_conn.execute(select(child_table.c.agent_id)).fetchall():
                            aid = row[0]
                            if aid and aid not in known_agent_ids:
                                orphan_agent_ids.add(aid)
            if orphan_agent_ids:
                placeholder_rows = [
                    {"id": aid, "name": f"QA User {aid}", "role": "StudentAgent", "api_key_hash": None, "is_active": True, "created_at": None}
                    for aid in sorted(orphan_agent_ids)
                ]
                p_stmt = pg_insert(agents_table).on_conflict_do_nothing() if is_pg else (
                    sqlite_insert(agents_table).prefix_with("OR IGNORE") if is_sq else agents_table.insert()
                )
                dst_conn.execute(p_stmt, placeholder_rows)
                print(f"  [FIX] agents                   ensured {len(placeholder_rows)} referenced FK record(s): {sorted(orphan_agent_ids)}")

            op_id_map: dict[str, str] = {}
            valid_dst_op_ids: set[str] = set()
            valid_dst_roadmap_ids: set[str] = set()
            op_fk_cols = ("operator_id", "faculty_id", "student_id", "requested_by_operator_id")

            for name in TABLE_ORDER:
                if src_counts[name] <= 0:
                    copied[name] = 0
                    continue

                table = Base.metadata.tables[name]
                rows = [dict(r._mapping) for r in src_conn.execute(select(table)).fetchall()]

                if name != "operators" and valid_dst_op_ids:
                    filtered_rows = []
                    for row in rows:
                        skip_row = False
                        for fk_col in op_fk_cols:
                            if fk_col in row and row[fk_col] is not None:
                                if row[fk_col] in op_id_map:
                                    row[fk_col] = op_id_map[row[fk_col]]
                                if row[fk_col] not in valid_dst_op_ids:
                                    if table.c[fk_col].nullable:
                                        row[fk_col] = None
                                    else:
                                        skip_row = True
                                        break
                        if not skip_row and name == "student_learning_progress" and valid_dst_roadmap_ids:
                            if row.get("roadmap_id") not in valid_dst_roadmap_ids:
                                skip_row = True
                        if not skip_row:
                            filtered_rows.append(row)
                    rows = filtered_rows

                if not rows:
                    copied[name] = 0
                    print(f"  [SKIP] {name:<23} 0 valid row(s)")
                    continue

                # Idempotent insert: skip any row whose PK / unique constraint already exists
                if is_pg:
                    stmt = pg_insert(table).on_conflict_do_nothing()
                elif is_sq:
                    stmt = sqlite_insert(table).prefix_with("OR IGNORE")
                else:
                    stmt = table.insert()

                dst_conn.execute(stmt, rows)
                copied[name] = len(rows)
                print(f"  [OK] {name:<24} processed {len(rows)} row(s)")

                if name == "operators":
                    dst_ops = dst_conn.execute(select(table.c.id, table.c.username)).fetchall()
                    valid_dst_op_ids = {oid for oid, _ in dst_ops}
                    dst_by_user = {u: oid for oid, u in dst_ops}
                    op_id_map = {
                        r["id"]: dst_by_user[r["username"]]
                        for r in rows
                        if r.get("username") in dst_by_user and r["id"] != dst_by_user[r["username"]]
                    }
                    if op_id_map:
                        print(f"  [MAP] operators               remapped {len(op_id_map)} existing username ID(s)")
                elif name == "student_learning_roadmaps":
                    valid_dst_roadmap_ids = {
                        r[0] for r in dst_conn.execute(select(table.c.id)).fetchall()
                    }

        # Post-migration verification
        with target_engine.connect() as dst_conn:
            dst_counts = _get_table_counts(dst_conn, TABLE_ORDER)

        print("\n[VERIFICATION: SOURCE vs TARGET]")
        all_ok = True
        for name in TABLE_ORDER:
            sc = max(src_counts[name], 0)
            dc = max(dst_counts[name], 0)
            match = dc >= sc
            if not match:
                all_ok = False
            flag = "OK" if match else "MISMATCH"
            print(f"  {name:<24} src={sc:<6} dst={dc:<6} [{flag}]")

        # Verify SHA-256 audit chain integrity on target
        TargetSession = sessionmaker(bind=target_engine)
        with TargetSession() as db:
            chain_report = verify_audit_chain(db)
        print(
            f"\n[AUDIT CHAIN] valid={chain_report['valid']} "
            f"checked={chain_report['events_checked']} "
            f"first_invalid={chain_report['first_invalid_event_id']}"
        )

        if not chain_report["valid"]:
            all_ok = False

        return all_ok, {
            "mode": "execute",
            "source_counts": src_counts,
            "target_before_counts": before_counts,
            "target_counts": dst_counts,
            "copied": copied,
            "audit_chain": chain_report,
        }


def main():
    parser = argparse.ArgumentParser(description="Safely migrate AURA data from SQLite to PostgreSQL / Neon.")
    parser.add_argument(
        "--source",
        default="sqlite:///./app.db",
        help="Source SQLite URL (default: sqlite:///./app.db)",
    )
    parser.add_argument(
        "--target",
        default="",
        help="Target PostgreSQL URL (defaults to DATABASE_DIRECT_URL env var)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Inspect source row counts without writing to target.",
    )
    args = parser.parse_args()

    target_url = args.target or os.environ.get("DATABASE_DIRECT_URL") or settings.DATABASE_DIRECT_URL
    ok, _ = migrate(args.source, target_url, dry_run=args.dry_run)
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
