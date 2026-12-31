"""The database: one engine, one session per request."""

import asyncio
from collections.abc import AsyncIterator

import anyio
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.core.errors import Unavailable

# How many requests are at work at once. Each holds a connection from its first question to its end,
# and goes back for a thread in between. So there are fewer of them than threads (anyio has 40) and
# than connections: with more, those with a thread wait for a connection while those with a
# connection wait for a thread, and nobody is answered. The connections past this many are for the
# judging threads and the mail.
AT_ONCE = 32
CONNECTIONS = 40
# seconds a request waits for its turn before it is told to come back
TURN_S = 10

engine = create_engine(settings.database_url, pool_pre_ping=True, pool_size=20, max_overflow=CONNECTIONS - 20)
SessionLocal = sessionmaker(engine, expire_on_commit=False)
room = asyncio.Semaphore(AT_ONCE)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncIterator[Session]:
    """A session, once it is this request's turn. Waiting for that takes no thread."""
    try:
        async with asyncio.timeout(TURN_S):
            await room.acquire()
    except TimeoutError:
        raise Unavailable("a lot of people are here right now; try again shortly") from None
    try:
        db = SessionLocal()
        try:
            yield db
        finally:
            # given back even where the reader has gone
            with anyio.CancelScope(shield=True):
                await run_in_threadpool(db.close)
    finally:
        room.release()
