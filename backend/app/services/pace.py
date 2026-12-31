"""How much one member may add in a minute and in a day. It is counted from what is stored, so a
restart forgets none of it, and what was deleted since still counts."""

from datetime import timedelta
from math import ceil

from sqlalchemy import func, select
from sqlalchemy.orm import InstrumentedAttribute, Session

from app.core.errors import TooMany
from app.core.limits import LIMITS
from app.models.tables import User

SPANS = {"minute": timedelta(minutes=1), "day": timedelta(days=1)}


def since(db: Session, whose: InstrumentedAttribute, user_id: int, at: InstrumentedAttribute, span: str) -> int:
    """How many rows `user_id` has added in the last minute or day."""
    return db.scalar(
        select(func.count()).where(whose == user_id, at > func.now() - SPANS[span])
    ) or 0


def allow(db: Session, user: User, what: str, whose: InstrumentedAttribute, at: InstrumentedAttribute) -> None:
    """Refuses one more once there are as many as there may be. Who runs the site is not counted."""
    if user.operator:
        return
    # two at once would both count one too few; a member's own row makes them take turns, and
    # leaves alone whoever only refers to it
    db.execute(select(User.id).where(User.id == user.id).with_for_update(key_share=True))
    for span, most in LIMITS["pace"][what].items():
        if since(db, whose, user.id, at, span) >= most:
            ago = db.scalar(select(func.extract("epoch", func.now() - func.max(at))).where(whose == user.id))
            db.rollback()
            if span == "minute" and most == 1:
                left = max(1, ceil(60 - ago))
                raise TooMany(f"one {what.removesuffix('s')} a minute is the most; "
                              f"try again in {left} second{'s' * (left > 1)}")
            raise TooMany(
                f"that is a lot of {what} at once; wait a minute" if span == "minute"
                else f"{most:,} {what} a day is the most; try again later"
            )
