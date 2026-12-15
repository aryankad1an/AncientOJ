"""Problems published from Labs: where a problem came from, whether an operator
has approved it, whether it has been withdrawn, how the judge compares its
answers, and the pictures its statement places.

Revision ID: 0009
Revises: 0008
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("problems", sa.Column("source", sa.String(8), server_default="seed", nullable=False))
    op.add_column("problems", sa.Column("project_id", sa.String(64), nullable=True))
    op.create_unique_constraint("uq_problems_project", "problems", ["project_id"])
    # what was there before Labs was approved by being there
    op.add_column("problems", sa.Column("approved", sa.Boolean, server_default=sa.true(), nullable=False))
    op.add_column("problems", sa.Column("withdrawn", sa.Boolean, server_default=sa.false(), nullable=False))
    op.add_column("problems", sa.Column("judged_by", JSONB, nullable=True))
    op.create_table(
        "problem_files",
        sa.Column("problem_id", sa.Integer, sa.ForeignKey("problems.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("name", sa.String(80), primary_key=True),
        sa.Column("type", sa.String(40), nullable=False),
        sa.Column("data", sa.LargeBinary, nullable=False),
    )


def downgrade() -> None:
    op.drop_table("problem_files")
    for column in ("judged_by", "withdrawn", "approved"):
        op.drop_column("problems", column)
    op.drop_constraint("uq_problems_project", "problems")
    op.drop_column("problems", "project_id")
    op.drop_column("problems", "source")
