"""Find the entries that link to a problem without reading every entry."""

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "CREATE INDEX ix_posts_problems ON posts (id) "
        "WHERE body LIKE '%/problemset/%' AND deleted_at IS NULL"
    )


def downgrade() -> None:
    op.drop_index("ix_posts_problems", "posts")
