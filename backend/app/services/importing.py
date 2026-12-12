"""The starting content: the site's sample people, and the entries and comments they wrote."""

import json
from datetime import datetime, time, timezone

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.config import BACKEND
from app.models.tables import Comment, Post, User

SEED = BACKEND / "seed"
POSTS = SEED / "posts.json"
PEOPLE = SEED / "people.json"
PROFILE = SEED / "profile.json"


def _moment(s: str) -> datetime:
    """`2026-09-26T07:44:00Z`, or a bare date, which is its midday."""
    if "T" in s:
        return datetime.fromisoformat(s)
    return datetime.combine(datetime.fromisoformat(s), time(12), timezone.utc)


def _people(db: Session) -> dict[str, User]:
    own = json.loads(PROFILE.read_text())
    users = {}
    for p in json.loads(PEOPLE.read_text())["items"]:
        first, _, last = p["name"].partition(" ")
        extra = own if p["handle"] == own["username"] else {}
        joined = _moment(p["joined"])
        seen = extra.get("lastVisit") or p.get("lastVisit")
        users[p["handle"]] = User(
            handle=p["handle"],
            archive_handle=p["handle"],
            first_name=extra.get("firstName", first),
            last_name=extra.get("lastName", last),
            bio=extra.get("bio", p["blurb"]),
            joined_at=joined,
            last_seen_at=_moment(seen) if seen else joined,
        )
    db.add_all(users.values())
    db.flush()
    return users


def _comments(db: Session, users: dict[str, User], post: Post, items: list, parent=None) -> int:
    count = 0
    for c in items:
        comment = Comment(
            post_id=post.id,
            parent_id=parent,
            author_id=users[c["author"]].id,
            body=c["body"],
            up_base=c["up"],
            down_base=c["down"],
            created_at=_moment(c["date"]),
        )
        db.add(comment)
        db.flush()
        count += 1 + _comments(db, users, post, c.get("replies", []), comment.id)
    return count


def run(db: Session) -> str:
    """Loads everything into an empty database, or leaves one that has anything in it alone."""
    # two API processes starting at once would both find it empty
    db.execute(text("select pg_advisory_xact_lock(7236101)"))
    if db.scalar(select(func.count()).select_from(User)):
        db.rollback()
        return "content already there"

    users = _people(db)
    posts = json.loads(POSTS.read_text())
    comments = 0
    for p in posts:
        post = Post(
            id=int(p["code"].removeprefix("AOJ-B")),
            author_id=users[p["author"]].id,
            title=p["title"],
            body=p["body"],
            featured=p["featured"],
            up_base=p["up"],
            down_base=p["down"],
            created_at=_moment(p["date"]),
        )
        db.add(post)
        db.flush()
        comments += _comments(db, users, post, p["comments"])

    # the ids were given, so the counter that hands out the next one has not moved
    db.execute(
        text("select setval(pg_get_serial_sequence('posts', 'id'), (select max(id) from posts))")
    )
    db.commit()
    return f"imported {len(users)} people, {len(posts)} entries and {comments} comments"
