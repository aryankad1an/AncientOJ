"""Find the submissions still waiting for a verdict without reading the rest."""

import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_submission_waiting", "submissions", ["at", "id"],
                    postgresql_where=sa.text("verdict = 'RUN'"))


def downgrade() -> None:
    op.drop_index("ix_submission_waiting", "submissions")
