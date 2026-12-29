"""Keep test scripts, validators and checkers in the account, beside what solutions start from."""

import sqlalchemy as sa
from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None

NAME = "uq_code_templates_name"


def upgrade() -> None:
    op.add_column("code_templates", sa.Column("kind", sa.String(16), server_default="solution", nullable=False))
    op.add_column("code_templates", sa.Column("about", sa.String(140), server_default="", nullable=False))
    op.drop_index(NAME, "code_templates")
    op.create_index(NAME, "code_templates", ["user_id", "kind", "language", sa.text("lower(name)")], unique=True)


def downgrade() -> None:
    # what is not a solution has no place in the older table
    op.execute("DELETE FROM code_templates WHERE kind <> 'solution'")
    op.drop_index(NAME, "code_templates")
    op.drop_column("code_templates", "about")
    op.drop_column("code_templates", "kind")
    op.create_index(NAME, "code_templates", ["user_id", "language", sa.text("lower(name)")], unique=True)
