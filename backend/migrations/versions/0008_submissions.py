"""Public, immutable submissions."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0008"
down_revision = "0007"


def upgrade() -> None:
    op.create_table(
        "submissions",
        sa.Column("id", sa.BigInteger, primary_key=True),
        sa.Column("user_id", sa.BigInteger, sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("problem_id", sa.Integer, sa.ForeignKey("problems.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("request_id", sa.Uuid, nullable=False),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("language", sa.String(16), nullable=False),
        sa.Column("source", sa.Text, nullable=False),
        sa.Column("verdict", sa.String(16), nullable=False),
        sa.Column("report", JSONB, nullable=False),
    )
    op.create_index("uq_submission_request", "submissions", ["user_id", "request_id"], unique=True)
    op.create_index("ix_submission_profile", "submissions", ["user_id", "at", "id"])
    op.create_index("ix_submission_problem", "submissions", ["user_id", "problem_id", "at", "id"])


def downgrade() -> None:
    op.drop_table("submissions")
