"""Record tester and generated-test ownership, problem versions and accepted judge jobs."""

from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # A handle alone never proves an existing account belongs to the tester command.
    op.execute("ALTER TABLE users ADD COLUMN is_tester boolean NOT NULL DEFAULT false")
    op.execute("ALTER TABLE problems ADD COLUMN edition integer NOT NULL DEFAULT 1")
    op.execute("ALTER TABLE submissions ADD COLUMN judge_job jsonb")
    op.execute("ALTER TABLE problem_tests ADD COLUMN generated boolean NOT NULL DEFAULT false")
    # The seed loader recognizes legacy batches from their full contents.
    # Never give a manual row to a generator based on its filename alone.


def downgrade() -> None:
    op.drop_column("problem_tests", "generated")
    op.drop_column("submissions", "judge_job")
    op.drop_column("problems", "edition")
    op.drop_column("users", "is_tester")
