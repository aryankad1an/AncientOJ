"""Call a submission that is saved and not judged yet QU, not RUN."""

import sqlalchemy as sa
from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_index("ix_submission_waiting", "submissions")
    op.execute("UPDATE submissions SET verdict = 'QU' WHERE verdict = 'RUN'")
    op.create_index("ix_submission_waiting", "submissions", ["at", "id"],
                    postgresql_where=sa.text("verdict = 'QU'"))


def downgrade() -> None:
    op.drop_index("ix_submission_waiting", "submissions")
    op.execute("UPDATE submissions SET verdict = 'RUN' WHERE verdict = 'QU'")
    op.create_index("ix_submission_waiting", "submissions", ["at", "id"],
                    postgresql_where=sa.text("verdict = 'RUN'"))
