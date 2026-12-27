"""Limits are written in the input format: the constraints a problem listed beside it go."""

from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("UPDATE problems SET doc = doc - 'constraints'")


def downgrade() -> None:
    # the code before this reads a problem that lists none
    pass
