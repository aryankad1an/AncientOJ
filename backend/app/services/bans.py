"""Keeping somebody out, and taking down what they wrote. Both are an operator's to do."""

from sqlalchemy import delete, func, literal, or_, select, update
from sqlalchemy.orm import Session

from app.core.errors import Conflict, Forbidden
from app.models.tables import (
    Alert, Chat, Comment, CommentVote, LoginSession, MailLink, Message, Post, PostVote, Problem, ProblemVersion, User,
)
from app.services import blog, profiles
from app.services.accounts import now


def _whom(db: Session, viewer: User, handle: str) -> User:
    if not viewer.operator:
        raise Forbidden("only an operator can do that")
    return profiles.get(db, handle)


def ban(db: Session, viewer: User, handle: str, erase: bool) -> User:
    """Signs somebody out everywhere, and in nowhere. With `erase`, what others could see of theirs
    goes too; that also works on somebody who is banned already."""
    user = _whom(db, viewer, handle)
    if user.operator:
        # nor yourself, then
        raise Conflict("an operator cannot be banned")
    if user.banned_at is None:
        user.banned_at = now()
    # a session that outlived the ban would be back with the account
    db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
    db.execute(delete(MailLink).where(MailLink.user_id == user.id))
    if erase:
        _erase(db, user)
    db.commit()
    blog.forget_authors()
    return user


def lift(db: Session, viewer: User, handle: str) -> User:
    user = _whom(db, viewer, handle)
    user.banned_at = None
    db.commit()
    return user


def _erase(db: Session, user: User) -> None:
    """Entries, comments, messages, votes, picture, bio and problems. Submissions stay: they are the
    record of what was judged. Not committed."""
    theirs = select(Post.id).where(Post.author_id == user.id)
    db.execute(delete(Alert).where(or_(Alert.actor_id == user.id, Alert.post_id.in_(theirs))))
    for writing in (Post, Comment):
        db.execute(
            update(writing).where(writing.author_id == user.id, writing.deleted_at.is_(None)).values(deleted_at=now())
        )
    for votes in (PostVote, CommentVote):
        db.execute(delete(votes).where(votes.user_id == user.id))
    user.bio, user.avatar, user.avatar_type = "", None, None

    # what other people wrote to them is not theirs, so each conversation ends at the last of that
    db.execute(delete(Chat).where(or_(Chat.user_id == user.id, Chat.peer_id == user.id)))
    db.execute(delete(Message).where(Message.sender_id == user.id))
    left = select(Message.sender_id, literal(user.id), func.max(Message.id)).where(
        Message.recipient_id == user.id).group_by(Message.sender_id)
    other = select(literal(user.id), Message.sender_id, func.max(Message.id)).where(
        Message.recipient_id == user.id).group_by(Message.sender_id)
    for side in (left, other):
        db.execute(Chat.__table__.insert().from_select(["user_id", "peer_id", "last_id"], side))

    # as when they are unpublished; one that came with the site is not a member's to lose
    made = select(Problem.id).where(Problem.author_id == user.id, Problem.source == "labs")
    db.execute(delete(ProblemVersion).where(ProblemVersion.problem_id.in_(made)))
    db.execute(update(Problem).where(Problem.id.in_(made)).values(withdrawn=True))
