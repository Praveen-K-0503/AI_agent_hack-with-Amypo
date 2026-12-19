"""Add campus roles, operator profile columns, and password_reset_tokens table.

Revision ID: a1b2c3d4e5f6
Revises: 8749e2d5f936
Create Date: 2026-12-19
"""
from alembic import op
import sqlalchemy as sa

revision = "a1b2c3d4e5f6"
down_revision = "8749e2d5f936"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Add optional profile columns to operators
    with op.batch_alter_table("operators") as batch_op:
        batch_op.add_column(sa.Column("full_name", sa.String(), nullable=True))
        batch_op.add_column(sa.Column("email", sa.String(), nullable=True))
        batch_op.add_column(sa.Column("department", sa.String(), nullable=True))
        batch_op.add_column(sa.Column("phone", sa.String(), nullable=True))
        batch_op.create_index("ix_operators_email", ["email"], unique=True)

    # 2. Migrate legacy role names and update CHECK constraint
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("ALTER TABLE operators DROP CONSTRAINT IF EXISTS ck_operators_role")
        op.execute("UPDATE operators SET role = 'placement_officer' WHERE role = 'reviewer'")
        op.execute("UPDATE operators SET role = 'security_analyst' WHERE role = 'analyst'")
        op.execute("UPDATE operators SET role = 'student' WHERE role = 'viewer'")
        op.execute(
            "ALTER TABLE operators ADD CONSTRAINT ck_operators_role "
            "CHECK (role IN ('admin', 'placement_officer', 'security_analyst', 'faculty', 'student'))"
        )

    # 3. Create password_reset_tokens table
    op.create_table(
        "password_reset_tokens",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("used_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_password_reset_tokens_operator_id", "password_reset_tokens", ["operator_id"])
    op.create_index("ix_password_reset_tokens_token_hash", "password_reset_tokens", ["token_hash"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_password_reset_tokens_token_hash", table_name="password_reset_tokens")
    op.drop_index("ix_password_reset_tokens_operator_id", table_name="password_reset_tokens")
    op.drop_table("password_reset_tokens")

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("ALTER TABLE operators DROP CONSTRAINT IF EXISTS ck_operators_role")
        op.execute("UPDATE operators SET role = 'reviewer' WHERE role = 'placement_officer'")
        op.execute("UPDATE operators SET role = 'analyst' WHERE role = 'security_analyst'")
        op.execute("UPDATE operators SET role = 'viewer' WHERE role IN ('student', 'faculty')")
        op.execute(
            "ALTER TABLE operators ADD CONSTRAINT ck_operators_role "
            "CHECK (role IN ('admin', 'reviewer', 'analyst', 'viewer'))"
        )

    with op.batch_alter_table("operators") as batch_op:
        batch_op.drop_index("ix_operators_email")
        batch_op.drop_column("phone")
        batch_op.drop_column("department")
        batch_op.drop_column("email")
        batch_op.drop_column("full_name")
