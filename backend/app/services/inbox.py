"""The inbox: what happened to you, the people writing to you, and who a mention could be."""

import re

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, aliased

from app.core.errors import Unprocessable
from app.core.limits import LIMITS
from app.models.schemas import (
    AlertOut,
    AlertPage,
    ChatOut,
    ChatPage,
    MessageOut,
    Unread,
    Who,
)
from app.models.tables import Alert, Chat, Comment, Message, Post, User
from app.services import pace, problems, profiles
from app.services.accounts import now

ALERTS_PER = 30
MESSAGES_PER = 50
CHATS_PER = 50
# a badge says "99+" past this, so nothing past it is counted
COUNT_CAP = 100
# how many people a half-typed mention offers
SUGGESTED = 8
# the longest stretch of source an alert quotes; the page clamps what it shows
EXCERPT = 600

# a mention, spelled as `frontend/lib/markdown.ts` reads one
MENTION = re.compile(r"(?<![\w@])@([A-Za-z0-9_](?:[A-Za-z0-9_.-]*[A-Za-z0-9_])?)", re.ASCII)


def who(user: User) -> Who:
    return Who(
        handle=user.handle,
        first_name=user.first_name,
        last_name=user.last_name,
        avatar=f"/api/avatars/{user.id}/{user.avatar_version}" if user.avatar_type else None,
    )


def _excerpt(text: str, you: str | None = None) -> str:
    """What an alert quotes: for a mention, the paragraph that names `you`;
    otherwise the opening one. It stays Markdown, line breaks and all, for the
    page to set; a long one is cut at a word."""
    paras = [p.strip() for p in re.split(r"\n[ \t]*\n", text) if p.strip()]
    if not paras:
        return ""
    said = paras[0]
    if you:
        said = next((p for p in paras if you.lower() in {h.lower() for h in MENTION.findall(p)}), said)
    if len(said) <= EXCERPT:
        return said
    return said[: EXCERPT - 1].rsplit(None, 1)[0].rstrip() + "…"


# ------------------------------------------------------------------- mentions


def suggest(db: Session, viewer: User | None, typed: str, *, limit: int = SUGGESTED) -> list[Who]:
    """Who a half-typed `@typed` could be: handles that start so, in order,
    the exact one first. Nothing typed yet, that is everybody, from the top.
    Yourself is left out; there is no point naming you."""
    # `_` matches any one character in LIKE; a handle's own underscore is literal
    prefix = re.sub(r"([\\_%])", r"\\\1", typed.lower()) + "%"
    handle = func.lower(User.handle)
    q = select(User).where(handle.like(prefix, escape="\\"), User.banned_at.is_(None))
    if viewer:
        q = q.where(User.id != viewer.id)
    return [who(u) for u in db.scalars(q.order_by(handle).limit(limit))]


# --------------------------------------------------------------------- alerts


def ids_of(db: Session, handles: list[str]) -> set[int]:
    """The people a text names, any case. One that names a crowd tells only the first of it."""
    if not handles:
        return set()
    first = handles[: LIMITS["mentions"]]
    return set(db.scalars(select(User.id).where(func.lower(User.handle).in_(first))))


def alert(db: Session, actor: User, post_id: int, comment_id: int | None, to: dict[int, str]) -> None:
    """One alert each, of the kind given; never to the one who did it. Past a day's worth the
    writing still stands, and nobody more is told of it. Not committed."""
    told = [(u, k) for u, k in to.items() if u != actor.id]
    if told and not actor.operator:
        sent = pace.since(db, Alert.actor_id, actor.id, Alert.created_at, "day")
        told = told[: max(0, LIMITS["pace"]["alerts"]["day"] - sent)]
    db.add_all(
        Alert(user_id=u, kind=k, actor_id=actor.id, post_id=post_id, comment_id=comment_id)
        for u, k in told
    )


def forget(db: Session, *, post_id: int | None = None, comment_id: int | None = None) -> None:
    """Alerts about writing just deleted go with it, and out of the unread count. Not committed."""
    q = delete(Alert)
    db.execute(q.where(Alert.post_id == post_id) if post_id else q.where(Alert.comment_id == comment_id))


def alerts(db: Session, viewer: User, before: int | None) -> AlertPage:
    actor = aliased(User)
    q = (
        select(
            Alert,
            actor,
            Post.id.label("post_id"),
            Post.title,
            # whole, for a mention may be anywhere in it
            func.coalesce(Comment.body, Post.body).label("text"),
        )
        .join(actor, actor.id == Alert.actor_id)
        .join(Post, Post.id == Alert.post_id)
        .outerjoin(Comment, Comment.id == Alert.comment_id)
        .where(Alert.user_id == viewer.id)
        .order_by(Alert.id.desc())
        .limit(ALERTS_PER + 1)
    )
    if before:
        q = q.where(Alert.id < before)
    rows = db.execute(q).all()
    return AlertPage(
        items=[
            AlertOut(
                id=str(r.Alert.id),
                kind=r.Alert.kind,
                actor=who(r[1]),
                post=f"AOJ-B{r.post_id:03d}",
                title=r.title,
                comment=str(r.Alert.comment_id) if r.Alert.comment_id else None,
                excerpt=_excerpt(r.text, viewer.handle if r.Alert.kind == "mention" else None),
                date=r.Alert.created_at,
                read=r.Alert.read_at is not None,
            )
            for r in rows[:ALERTS_PER]
        ],
        more=len(rows) > ALERTS_PER,
    )


def read_alerts(db: Session, viewer: User, up_to: int) -> None:
    """Everything up to the newest alert the reader has been shown is read; anything since is not."""
    db.execute(
        update(Alert)
        .where(Alert.user_id == viewer.id, Alert.id <= up_to, Alert.read_at.is_(None))
        .values(read_at=now())
    )
    db.commit()


def unread(db: Session, viewer: User) -> Unread:
    capped = (
        select(Alert.id)
        .where(Alert.user_id == viewer.id, Alert.read_at.is_(None))
        .limit(COUNT_CAP)
        .subquery()
    )
    messages = db.scalar(
        select(func.coalesce(func.sum(Chat.unread), 0)).where(Chat.user_id == viewer.id)
    )
    return Unread(
        alerts=db.scalar(select(func.count()).select_from(capped)) or 0,
        messages=min(messages or 0, COUNT_CAP),
        approvals=min(problems.to_approve(db, viewer), COUNT_CAP),
    )


# ------------------------------------------------------------------- messages


def _message(m: Message, viewer: User) -> MessageOut:
    return MessageOut(id=str(m.id), mine=m.sender_id == viewer.id, body=m.body, date=m.created_at)


def _peer(db: Session, viewer: User, handle: str) -> User:
    peer = profiles.get(db, handle)
    if peer.id == viewer.id:
        raise Unprocessable("that is you")
    return peer


def _lock_pair(db: Session, left: int, right: int) -> None:
    """One transaction at a time per thread, even before either Chat row exists."""
    low, high = sorted((left, right))
    db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(f"chat:{low}:{high}", 0))))


def send(db: Session, viewer: User, handle: str, body: str) -> MessageOut:
    peer = _peer(db, viewer, handle)
    pace.allow(db, viewer, "messages", Message.sender_id, Message.created_at)
    # Allocate message IDs in preview order, before touching either side’s row.
    _lock_pair(db, viewer.id, peer.id)
    m = Message(sender_id=viewer.id, recipient_id=peer.id, body=body)
    db.add(m)
    db.flush()
    # each side's conversation points at this line; only the reader's gains an unread one
    for user, other, gained in ((viewer, peer, 0), (peer, viewer, 1)):
        row = insert(Chat).values(user_id=user.id, peer_id=other.id, last_id=m.id, unread=gained)
        db.execute(
            row.on_conflict_do_update(
                index_elements=[Chat.user_id, Chat.peer_id],
                set_={"last_id": m.id, "unread": Chat.unread + gained},
            )
        )
    db.commit()
    db.refresh(m)
    return _message(m, viewer)


def chats(db: Session, viewer: User, before: int | None) -> list[ChatOut]:
    """Your conversations, the one written in last first."""
    q = (
        select(Chat, User, Message)
        .join(User, User.id == Chat.peer_id)
        .join(Message, Message.id == Chat.last_id)
        .where(Chat.user_id == viewer.id)
        .order_by(Chat.last_id.desc())
        .limit(CHATS_PER)
    )
    if before:
        q = q.where(Chat.last_id < before)
    return [
        ChatOut(peer=who(peer), last=_message(m, viewer), unread=c.unread)
        for c, peer, m in db.execute(q)
    ]


def thread(db: Session, viewer: User, handle: str, before: int | None) -> ChatPage:
    """A conversation, a page at a time back from the latest, oldest first on the
    page. Opening it reads it."""
    peer = _peer(db, viewer, handle)
    low, high = sorted((viewer.id, peer.id))
    if before is None:
        _lock_pair(db, low, high)
    q = (
        select(Message)
        .where(
            func.least(Message.sender_id, Message.recipient_id) == low,
            func.greatest(Message.sender_id, Message.recipient_id) == high,
        )
        .order_by(Message.id.desc())
        .limit(MESSAGES_PER + 1)
    )
    if before:
        q = q.where(Message.id < before)
    found = list(db.scalars(q))
    if before is None:
        db.execute(
            update(Chat)
            .where(Chat.user_id == viewer.id, Chat.peer_id == peer.id, Chat.unread > 0)
            .values(unread=0)
        )
        db.commit()
    return ChatPage(
        peer=who(peer),
        items=[_message(m, viewer) for m in reversed(found[:MESSAGES_PER])],
        more=len(found) > MESSAGES_PER,
    )
