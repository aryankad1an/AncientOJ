"""Keep a problem's new version beside the approved one until an operator approves it."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY, JSONB

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def _of_a_version() -> sa.Column:
    return sa.Column("problem_id", sa.Integer(),
                     sa.ForeignKey("problem_versions.problem_id", ondelete="CASCADE"), primary_key=True)


def upgrade() -> None:
    op.create_table(
        "problem_versions",
        sa.Column("problem_id", sa.Integer(), sa.ForeignKey("problems.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("edition", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("time_ms", sa.Integer(), nullable=False),
        sa.Column("memory_mb", sa.Integer(), nullable=False),
        sa.Column("checker", JSONB(), nullable=False),
        sa.Column("judged_by", JSONB()),
        sa.Column("doc", JSONB(), nullable=False),
        sa.Column("coauthors", ARRAY(sa.BigInteger()), server_default="{}", nullable=False),
        sa.Column("made_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_table(
        "version_tests",
        _of_a_version(),
        sa.Column("position", sa.Integer(), primary_key=True),
        sa.Column("sample", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("name", sa.String(64), nullable=False),
        sa.Column("input", sa.Text(), nullable=False),
        sa.Column("answer", sa.Text(), nullable=False),
        sa.Column("note", sa.Text()),
    )
    op.create_table(
        "version_files",
        _of_a_version(),
        sa.Column("name", sa.Text(), primary_key=True),
        sa.Column("type", sa.String(40), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
    )


def downgrade() -> None:
    for table in ("version_files", "version_tests", "problem_versions"):
        op.drop_table(table)
