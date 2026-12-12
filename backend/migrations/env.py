"""Runs migrations against the database the app itself is configured for."""

from logging.config import fileConfig

from alembic import context

from app.core.db import Base, engine
from app.models import tables  # noqa: F401  (registers every table on Base)

if context.config.config_file_name:
    fileConfig(context.config.config_file_name, disable_existing_loggers=False)

with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
