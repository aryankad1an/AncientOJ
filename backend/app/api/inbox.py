from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import Db, Member, Reader
from app.models.schemas import (
    AlertPage,
    ChatOut,
    ChatPage,
    MessageIn,
    MessageOut,
    ReadUpTo,
    Unread,
    Who,
)
from app.services import inbox

router = APIRouter(tags=["inbox"])

Before = Annotated[int | None, Query(ge=1, lt=2**63)]


@router.get("/users")
def suggest(
    db: Db, me: Reader, q: Annotated[str, Query(pattern=r"^[A-Za-z0-9_.-]{0,24}$")] = ""
) -> list[Who]:
    """Who a half-typed mention could be; for an `@` alone, the first few by handle."""
    return inbox.suggest(db, me, q)


@router.get("/inbox")
def alerts(db: Db, me: Member, before: Before = None) -> AlertPage:
    return inbox.alerts(db, me, before)


@router.get("/inbox/unread")
def unread(db: Db, me: Member) -> Unread:
    return inbox.unread(db, me)


@router.post("/inbox/read", status_code=204)
def read(form: ReadUpTo, db: Db, me: Member) -> None:
    inbox.read_alerts(db, me, int(form.up_to))


@router.get("/messages")
def chats(db: Db, me: Member, before: Before = None) -> list[ChatOut]:
    return inbox.chats(db, me, before)


@router.get("/messages/{handle}")
def thread(handle: str, db: Db, me: Member, before: Before = None) -> ChatPage:
    return inbox.thread(db, me, handle, before)


@router.post("/messages/{handle}", status_code=201)
def send(handle: str, form: MessageIn, db: Db, me: Member) -> MessageOut:
    return inbox.send(db, me, handle, form.body)
