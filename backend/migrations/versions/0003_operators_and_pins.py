"""operators, who run the site from the site; entries pinned to the home page

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-12 20:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = '0003'
down_revision: Union[str, Sequence[str], None] = '0002'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('operator', sa.Boolean(), server_default=sa.text('false'), nullable=False))
    op.add_column('posts', sa.Column('pinned_at', sa.DateTime(timezone=True), nullable=True))
    op.create_check_constraint('ck_posts_pinned_featured', 'posts', 'pinned_at IS NULL OR featured')
    op.create_index(
        'ix_posts_home',
        'posts',
        [sa.text('pinned_at DESC NULLS LAST'), sa.text('created_at DESC')],
        unique=False,
        postgresql_where=sa.text('featured AND deleted_at IS NULL'),
    )


def downgrade() -> None:
    op.drop_index('ix_posts_home', table_name='posts', postgresql_where=sa.text('featured AND deleted_at IS NULL'))
    op.drop_constraint('ck_posts_pinned_featured', 'posts', type_='check')
    op.drop_column('posts', 'pinned_at')
    op.drop_column('users', 'operator')
