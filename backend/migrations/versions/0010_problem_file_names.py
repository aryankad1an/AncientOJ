"""Keep the complete file names Labs accepts, including duplicate suffixes."""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("problem_files", "name", type_=sa.Text())


def downgrade() -> None:
    op.alter_column("problem_files", "name", type_=sa.String(80))
