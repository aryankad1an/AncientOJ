from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext

from app.core.db import Base, engine
from tests.conftest import ALEMBIC


def changes():
    with engine.connect() as c:
        return compare_metadata(MigrationContext.configure(c, opts={"compare_type": True}), Base.metadata)


def test_the_migrations_make_what_the_code_expects():
    assert changes() == []


def test_they_can_be_undone_and_done_again():
    command.downgrade(ALEMBIC, "base")
    try:
        with engine.connect() as c:
            assert not (set(Base.metadata.tables) & set(engine.dialect.get_table_names(c)))
    finally:
        command.upgrade(ALEMBIC, "head")
    assert changes() == []
