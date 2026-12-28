"""Accounts that exist to be mentioned while trying the site out.

They are named tester_001, tester_002, … and have no password, so nobody can
sign in as one. Removing them takes every one away at once.
"""

from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import Conflict
from app.models.tables import Comment, Post, User

PREFIX = "tester_"
MOST = 999
BIO = "A test account. It is here to be mentioned; nobody can sign in to it."

FIRST = (
    "Asha", "Bruno", "Chen", "Dara", "Emeka", "Farah", "Goran", "Hana", "Ivan", "Jia",
    "Kofi", "Lena", "Mateo", "Nadia", "Omar", "Priya", "Quinn", "Rosa", "Sven", "Tara",
    "Umar", "Vera", "Wei", "Ximena", "Yusuf", "Zoe",
)
LAST = (
    "Abara", "Bianchi", "Costa", "Dubois", "Eriksen", "Fujita", "Gomez", "Haddad", "Ivanova",
    "Jansen", "Kowalski", "Lindqvist", "Moreau", "Nakamura", "Okafor", "Petrov", "Rahman",
)

def handle(n: int) -> str:
    return f"{PREFIX}{n:03d}"


def name(n: int) -> tuple[str, str]:
    """A made-up name, different for each of the first few hundred."""
    i = n - 1
    return FIRST[i % len(FIRST)], LAST[(i // len(FIRST) + i) % len(LAST)]


def _ours():
    return User.is_tester & User.password_hash.is_(None)


def preview(db: Session) -> list[str]:
    return list(db.scalars(select(User.handle).where(_ours()).order_by(User.handle)))


def make(db: Session, count: int) -> int:
    """Makes tester_001 up to `count`, leaving any already there alone. Says how many were made."""
    if not 1 <= count <= MOST:
        raise ValueError(f"between 1 and {MOST}")
    wanted = {handle(n): n for n in range(1, count + 1)}
    there = set(db.scalars(select(func.lower(User.handle)).where(func.lower(User.handle).in_(wanted.keys()))))
    made = 0
    for h, n in wanted.items():
        if h in there:
            continue
        first, last = name(n)
        db.add(User(is_tester=True, handle=h, first_name=first, last_name=last, bio=BIO))
        made += 1
    db.commit()
    return made


def remove(db: Session) -> int:
    """Takes every tester away, with whatever was said to or about them. Says how many went."""
    wrote = db.scalar(
        select(User.handle)
        .where(_ours())
        .where(
            or_(
                select(Post.id).where(Post.author_id == User.id).exists(),
                select(Comment.id).where(Comment.author_id == User.id).exists(),
            )
        )
        .limit(1)
    )
    if wrote:
        raise Conflict(f"{wrote} has written on the blog; delete what it wrote first")
    gone = db.execute(delete(User).where(_ours())).rowcount
    db.commit()
    return gone
