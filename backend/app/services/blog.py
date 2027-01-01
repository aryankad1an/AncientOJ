"""Entries: listing, reading and writing them, their drafts and where they are placed."""

import re
import time
from typing import Literal

from sqlalchemy import case, delete, func, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, defer

from app.core.errors import Forbidden, NotFound
from app.core.limits import LIMITS
from app.models.schemas import (
    AuthorCount,
    DraftIn,
    DraftOut,
    PlacementIn,
    PostIn,
    PostLink,
    PostOut,
    PostPage,
    PostPreviewOut,
    PostPreviewPage,
    Tally,
    Vote,
)
from app.models.tables import LINKS_A_PROBLEM, Comment, Post, PostDraft, PostVote, User
from app.services import inbox, pace
from app.services.accounts import now
from app.services.writing import alert_mentions, cast, counted, mentioned, own, removable

CODE = re.compile(r"(?:AOJ-)?B([0-9]{1,9})", re.IGNORECASE)

Sort = Literal["newest", "oldest", "top"]

# -------------------------------------------------------------------- entries


PREVIEW_CHARS = LIMITS["entry"]["preview"]


def _select_posts(viewer: User | None, *, preview: bool = False):
    up, down, vote, join = counted(Post, PostVote, viewer)
    comments = (
        select(func.count())
        .where(Comment.post_id == Post.id, Comment.deleted_at.is_(None))
        .correlate(Post)
        .scalar_subquery()
        .label("comments")
    )
    q = join(
        select(Post, User.handle, up, down, vote, comments)
        .select_from(Post)
        .join(User, User.id == Post.author_id)
    ).where(Post.deleted_at.is_(None))
    if preview:
        # Fetch just one extra character so the service can tell whether anything was left.
        # A deferred column must not accidentally cause a second query for the full body.
        q = q.options(defer(Post.body, raiseload=True)).add_columns(
            func.left(Post.body, PREVIEW_CHARS + 1).label("preview_body")
        )
    return q, up, down


def _posts_out(db: Session, rows, *, preview: bool = False) -> list[PostOut]:
    rows = list(rows)
    bodies = [r.preview_body if preview else r.Post.body for r in rows]
    truncated = [preview and len(body) > PREVIEW_CHARS for body in bodies]
    texts = [body[:PREVIEW_CHARS] + "..." if cut else body for body, cut in zip(bodies, truncated)]
    names = mentioned(db, texts)
    model = PostPreviewOut if preview else PostOut
    return [
        model(
            code=r.Post.code,
            title=r.Post.title,
            author=r.handle,
            date=r.Post.created_at,
            edited=r.Post.edited_at,
            featured=r.Post.featured,
            pinned=r.Post.pinned_at is not None,
            body=body,
            mentions=m,
            up=r.up,
            down=r.down,
            vote=r.vote or 0,
            comments=r.comments,
            **({"truncated": cut} if preview else {}),
        )
        for r, m, body, cut in zip(rows, names, texts, truncated)
    ]


def page_of_posts(
    db: Session,
    viewer: User | None,
    *,
    author: str | None,
    featured: bool | None,
    sort: Sort,
    page: int,
    per: int,
    preview: bool = False,
) -> PostPage:
    q, up, down = _select_posts(viewer, preview=preview)
    # counted without the votes and comments each row carries
    counted = select(func.count()).select_from(Post).where(Post.deleted_at.is_(None))
    if author:
        mine = func.lower(User.handle) == author.lower()
        q = q.where(mine)
        counted = counted.join(User, User.id == Post.author_id).where(mine)
    if featured is not None:
        q = q.where(Post.featured.is_(featured))
        counted = counted.where(Post.featured.is_(featured))

    total = db.scalar(counted) or 0
    pages = max(1, -(-total // per))
    page = min(page, pages)

    order = {
        "newest": (Post.created_at.desc(), Post.id.desc()),
        "oldest": (Post.created_at.asc(), Post.id.asc()),
        "top": ((up - down).desc(), Post.created_at.desc(), Post.id.desc()),
    }[sort]
    if featured:
        # the home page: what is pinned heads it, the latest pin first
        order = (Post.pinned_at.desc().nulls_last(), *order)
    rows = db.execute(q.order_by(*order).limit(per).offset((page - 1) * per))

    model = PostPreviewPage if preview else PostPage
    return model(
        items=_posts_out(db, rows, preview=preview),
        page=page,
        pages=pages,
        total=total,
        authors=_authors(db, author),
    )


# as many as a filter's list can usefully offer; everyone else is found by handle
AUTHORS = 50
# counting them reads every entry, so the count is kept a while: forgotten when
# this process writes or deletes one, and out of date by this long at most otherwise
AUTHORS_KEPT = 60.0
_most: tuple[float, list[tuple[int, int]]] | None = None


def forget_authors() -> None:
    global _most
    _most = None


def _most_written(db: Session) -> list[tuple[int, int]]:
    """Who has written most, by id, with how much."""
    global _most
    if _most is None or time.monotonic() - _most[0] > AUTHORS_KEPT:
        rows = db.execute(
            select(Post.author_id, func.count())
            .where(Post.deleted_at.is_(None))
            .group_by(Post.author_id)
            .order_by(func.count().desc(), Post.author_id)
            .limit(AUTHORS)
        )
        _most = (time.monotonic(), [(id, n) for id, n in rows])
    return _most[1]


def _authors(db: Session, chosen: str | None) -> list[AuthorCount]:
    """Who has written most, and whoever is chosen however little they wrote, by handle.
    Handles are read afresh: somebody may have changed theirs."""
    counts = dict(_most_written(db))
    found = {
        handle: counts[id]
        for id, handle in db.execute(select(User.id, User.handle).where(User.id.in_(counts)))
    }
    if chosen and chosen.lower() not in {h.lower() for h in found}:
        row = db.execute(
            select(User.handle, func.count())
            .join(Post, Post.author_id == User.id)
            .where(Post.deleted_at.is_(None), func.lower(User.handle) == chosen.lower())
            .group_by(User.handle)
        ).first()
        if row:
            found[row[0]] = row[1]
    return [AuthorCount(handle=h, count=n) for h, n in sorted(found.items(), key=lambda a: a[0].lower())]


def find_post(db: Session, code: str) -> Post:
    m = CODE.fullmatch(code)
    post = db.get(Post, int(m[1])) if m and int(m[1]) < 2**31 else None
    if post is None or post.deleted_at is not None:
        raise NotFound("no such entry")
    return post


def linked_posts(db: Session, viewer: User | None, codes: list[str], on_page: list[str], *, preview: bool = False) -> list[PostOut]:
    """Fetch the off-page entries in one batch, treating b2 and AOJ-B002 as the same link."""
    if not codes:
        return []
    present = {int(m[1]) for code in on_page if (m := CODE.fullmatch(code))}
    order = {}
    for index, code in enumerate(codes):
        match = CODE.fullmatch(code)
        if match and (pid := int(match[1])) not in present:
            order.setdefault(pid, index)
    if not order:
        return []
    # Apply the limit after excluding missing and deleted entries.
    q, *_ = _select_posts(viewer, preview=preview)
    rows = db.execute(q.where(Post.id.in_(order.keys())).order_by(case(order, value=Post.id)).limit(5))
    return _posts_out(db, rows, preview=preview)


def read_post(db: Session, viewer: User | None, code: str, *, preview: bool = False) -> PostOut:
    match = CODE.fullmatch(code)
    if not match or int(match[1]) >= 2**31:
        raise NotFound("no such entry")
    q, *_ = _select_posts(viewer, preview=preview)
    rows = _posts_out(db, db.execute(q.where(Post.id == int(match[1]))), preview=preview)
    if not rows:
        raise NotFound("no such entry")
    return rows[0]


# as many as are worth listing under a problem
ABOUT = 10


def about(db: Session, code: str) -> list[PostLink]:
    """The entries that link to a problem's page, the most liked first."""
    slug = re.escape(code.removeprefix("AOJ-"))
    q, up, down = _select_posts(None)
    rows = db.execute(
        # said as `ix_posts_problems` says it, so entries that link to no problem are never read
        q.where(text(LINKS_A_PROBLEM), Post.body.regexp_match(f"/problemset/(aoj-)?{slug}(?![a-z0-9_-])", "i"))
        .order_by((up - down).desc(), Post.created_at.desc(), Post.id.desc())
        .limit(ABOUT)
    )
    return [PostLink(code=r.Post.code, title=r.Post.title, author=r.handle, date=r.Post.created_at) for r in rows]


def write_post(db: Session, viewer: User, form: PostIn) -> PostOut:
    pace.allow(db, viewer, "entries", Post.author_id, Post.created_at)
    post = Post(author_id=viewer.id, title=form.title, body=form.body)
    db.add(post)
    db.flush()
    alert_mentions(db, viewer, post.id, None, form.body)
    # what was being written is out now; the draft goes with the same commit
    db.execute(delete(PostDraft).where(PostDraft.user_id == viewer.id))
    db.commit()
    forget_authors()
    return read_post(db, viewer, post.code)


# --------------------------------------------------------------------- drafts


def has_draft(db: Session, viewer: User) -> bool:
    return bool(db.scalar(select(select(PostDraft.user_id).where(PostDraft.user_id == viewer.id).exists())))


def read_draft(db: Session, viewer: User) -> DraftOut:
    draft = db.get(PostDraft, viewer.id)
    if draft is None:
        return DraftOut()
    return DraftOut(title=draft.title, body=draft.body, saved=draft.saved_at)


def save_draft(db: Session, viewer: User, form: DraftIn) -> DraftOut:
    """Keeps the draft as sent. One with nothing in it is no draft, and is dropped."""
    if not (form.title + form.body).strip():
        drop_draft(db, viewer)
        return DraftOut()
    # two tabs can save at once; whichever lands last is the draft
    db.execute(
        insert(PostDraft)
        .values(user_id=viewer.id, title=form.title, body=form.body)
        .on_conflict_do_update(
            index_elements=[PostDraft.user_id],
            set_={"title": form.title, "body": form.body, "saved_at": func.now()},
        )
    )
    db.commit()
    return read_draft(db, viewer)


def drop_draft(db: Session, viewer: User) -> None:
    db.execute(delete(PostDraft).where(PostDraft.user_id == viewer.id))
    db.commit()


def edit_post(db: Session, viewer: User, code: str, form: PostIn) -> PostOut:
    post = find_post(db, code)
    own(post, viewer)
    if (post.title, post.body) != (form.title, form.body):
        alert_mentions(db, viewer, post.id, None, form.body, post.body)
        post.title, post.body, post.edited_at = form.title, form.body, now()
        db.commit()
    return read_post(db, viewer, code)


def delete_post(db: Session, viewer: User, code: str) -> None:
    post = find_post(db, code)
    removable(post, viewer)
    post.deleted_at = now()
    inbox.forget(db, post_id=post.id)
    db.commit()
    forget_authors()


def place_post(db: Session, post: Post, home: bool, pinned: bool) -> None:
    """Put an entry on the home page or take it off, pinned or not. Pinning puts
    it there; taking it off unpins it. A pin already there keeps its place."""
    post.featured = home or pinned
    if not pinned:
        post.pinned_at = None
    elif post.pinned_at is None:
        post.pinned_at = now()
    db.commit()


def place(db: Session, viewer: User, code: str, form: PlacementIn) -> PostOut:
    if not viewer.operator:
        raise Forbidden("only an operator can do that")
    place_post(db, find_post(db, code), form.home, form.pinned)
    return read_post(db, viewer, code)


def vote_post(db: Session, viewer: User, code: str, value: Vote) -> Tally:
    return cast(db, Post, PostVote, find_post(db, code), viewer, value)
