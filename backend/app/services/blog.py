"""Entries, comments and votes."""

import re
import time
from collections.abc import Iterable
from typing import Literal

from sqlalchemy import Select, Text, and_, any_, case, delete, func, literal, null, select
from sqlalchemy.dialects.postgresql import ARRAY, insert
from sqlalchemy.orm import Session

from app.core.errors import Forbidden, NotFound, Refusal
from app.models.schemas import (
    AuthorCount,
    CommentIn,
    CommentOut,
    DraftIn,
    DraftOut,
    PlacementIn,
    PostIn,
    PostOut,
    PostPage,
    Tally,
    Vote,
)
from app.models.tables import Comment, CommentVote, Post, PostDraft, PostVote, User
from app.services import inbox
from app.services.accounts import now

# a thread is one nested answer, and a page indents each level of it
MAX_DEPTH = 12

Sort = Literal["newest", "oldest", "top"]

# --------------------------------------------------------------------- shared

# a mention, spelled as `frontend/lib/markdown.ts` reads one
MENTION = re.compile(r"(?<![\w@])@([A-Za-z0-9_](?:[A-Za-z0-9_.-]*[A-Za-z0-9_])?)", re.ASCII)
CODE = re.compile(r"(?:AOJ-)?B([0-9]{1,9})", re.IGNORECASE)


def handles(body: str) -> set[str]:
    """Every handle a text names, lower-cased, whether or not it belongs to anybody."""
    return {h.lower() for h in MENTION.findall(body)}


def mentioned(db: Session, bodies: Iterable[str]) -> list[list[str]]:
    """For each text, the handles it mentions that belong to somebody."""
    named = [sorted(set(MENTION.findall(b))) for b in bodies]
    wanted = {h.lower() for hs in named for h in hs}
    if not wanted:
        return named
    # one array, not a parameter each: Postgres takes 65,535, and a few long entries could hold more
    handle = func.lower(User.handle)
    held = set(db.scalars(select(handle).where(handle == any_(literal(list(wanted), ARRAY(Text))))))
    return [[h for h in hs if h.lower() in held] for hs in named]


def _counted(target, votes, viewer: User | None):
    """The up, down and own-vote columns, and a function joining what they need."""
    totals = (
        select(
            votes.target_id,
            func.sum(case((votes.value == 1, 1), else_=0)).label("up"),
            func.sum(case((votes.value == -1, 1), else_=0)).label("down"),
        )
        .group_by(votes.target_id)
        .subquery()
    )
    up = (target.up_base + func.coalesce(totals.c.up, 0)).label("up")
    down = (target.down_base + func.coalesce(totals.c.down, 0)).label("down")
    vote = func.coalesce(votes.value, 0) if viewer else null()

    def join(q: Select) -> Select:
        q = q.outerjoin(totals, totals.c.target_id == target.id)
        if viewer:
            mine = and_(votes.target_id == target.id, votes.user_id == viewer.id)
            q = q.outerjoin(votes, mine)
        return q

    return up, down, vote.label("vote"), join


def _tally(db: Session, target, votes, id: int, viewer: User | None) -> Tally:
    up, down, vote, join = _counted(target, votes, viewer)
    row = db.execute(join(select(up, down, vote).select_from(target)).where(target.id == id)).one()
    return Tally(up=row.up, down=row.down, vote=row.vote or 0)


def _cast(db: Session, target, votes, item: Post | Comment, viewer: User, value: Vote) -> Tally:
    if item.author_id == viewer.id:
        raise Forbidden("you cannot vote on your own writing")
    if value == 0:
        db.execute(
            delete(votes).where(votes.target_id == item.id, votes.user_id == viewer.id)
        )
    else:
        db.execute(
            insert(votes)
            .values(target_id=item.id, user_id=viewer.id, value=value)
            .on_conflict_do_update(index_elements=["target_id", "user_id"], set_={"value": value})
        )
    db.commit()
    return _tally(db, target, votes, item.id, viewer)


# -------------------------------------------------------------------- entries


def _select_posts(viewer: User | None):
    up, down, vote, join = _counted(Post, PostVote, viewer)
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
    return q, up, down


def _posts_out(db: Session, rows) -> list[PostOut]:
    rows = list(rows)
    names = mentioned(db, (r.Post.body for r in rows))
    return [
        PostOut(
            code=r.Post.code,
            title=r.Post.title,
            author=r.handle,
            date=r.Post.created_at,
            edited=r.Post.edited_at,
            featured=r.Post.featured,
            pinned=r.Post.pinned_at is not None,
            body=r.Post.body,
            mentions=m,
            up=r.up,
            down=r.down,
            vote=r.vote or 0,
            comments=r.comments,
        )
        for r, m in zip(rows, names)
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
) -> PostPage:
    q, up, down = _select_posts(viewer)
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

    return PostPage(
        items=_posts_out(db, rows),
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


def read_post(db: Session, viewer: User | None, code: str) -> PostOut:
    post = find_post(db, code)
    q, *_ = _select_posts(viewer)
    return _posts_out(db, db.execute(q.where(Post.id == post.id)))[0]


def _mentions(
    db: Session, viewer: User, post_id: int, comment_id: int | None, body: str, was: str = ""
) -> None:
    """Alerts for whoever a text now names that it did not before; an edit does not alert twice."""
    named = inbox.ids_of(db, handles(body) - handles(was))
    inbox.alert(db, viewer, post_id, comment_id, dict.fromkeys(named, "mention"))


def _own(item: Post | Comment, viewer: User) -> None:
    if item.author_id != viewer.id:
        raise Forbidden("that is somebody else's writing")


def write_post(db: Session, viewer: User, form: PostIn) -> PostOut:
    post = Post(author_id=viewer.id, title=form.title, body=form.body)
    db.add(post)
    db.flush()
    _mentions(db, viewer, post.id, None, form.body)
    # what was being written is out now; the draft goes with the same commit
    db.execute(delete(PostDraft).where(PostDraft.user_id == viewer.id))
    db.commit()
    forget_authors()
    return read_post(db, viewer, post.code)


# --------------------------------------------------------------------- drafts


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
    _own(post, viewer)
    if (post.title, post.body) != (form.title, form.body):
        _mentions(db, viewer, post.id, None, form.body, post.body)
        post.title, post.body, post.edited_at = form.title, form.body, now()
        db.commit()
    return read_post(db, viewer, code)


def delete_post(db: Session, viewer: User, code: str) -> None:
    post = find_post(db, code)
    _own(post, viewer)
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
    return _cast(db, Post, PostVote, find_post(db, code), viewer, value)


# ------------------------------------------------------------------- comments


def _select_comments(viewer: User | None) -> Select:
    up, down, vote, join = _counted(Comment, CommentVote, viewer)
    return join(
        select(Comment, User.handle, up, down, vote)
        .select_from(Comment)
        .join(User, User.id == Comment.author_id)
    )


def _comments_out(db: Session, rows) -> list[CommentOut]:
    rows = list(rows)
    names = mentioned(db, (r.Comment.body for r in rows))
    out = []
    for r, m in zip(rows, names):
        c, gone = r.Comment, r.Comment.deleted_at is not None
        out.append(
            CommentOut(
                id=str(c.id),
                parent=str(c.parent_id) if c.parent_id else None,
                author=None if gone else r.handle,
                date=c.created_at,
                edited=None if gone else c.edited_at,
                deleted=gone,
                body="" if gone else c.body,
                mentions=[] if gone else m,
                up=0 if gone else r.up,
                down=0 if gone else r.down,
                vote=0 if gone else (r.vote or 0),
                replies=[],
            )
        )
    return out


def thread(db: Session, viewer: User | None, code: str) -> list[CommentOut]:
    """The thread under an entry: newest first, with replies in the order they were made."""
    post = find_post(db, code)
    rows = db.execute(
        _select_comments(viewer)
        .where(Comment.post_id == post.id)
        .order_by(Comment.created_at, Comment.id)
    ).all()
    items = {r.Comment.id: c for r, c in zip(rows, _comments_out(db, rows))}
    parents = {r.Comment.id: r.Comment.parent_id for r in rows}

    roots: list[CommentOut] = []
    for id, item in items.items():
        parent = parents[id]
        (roots if parent is None else items[parent].replies).append(item)

    # a reply is always the newer id, so going backwards meets the leaves first
    for id in sorted(items, reverse=True):
        item = items[id]
        if item.deleted and not item.replies:
            siblings = roots if parents[id] is None else items[parents[id]].replies
            siblings.remove(item)

    return roots[::-1]


def find_comment(db: Session, id: int) -> Comment:
    comment = db.get(Comment, id)
    if comment is None or comment.deleted_at is not None:
        raise NotFound("no such comment")
    post = db.get(Post, comment.post_id)
    if post is None or post.deleted_at is not None:
        raise NotFound("no such comment")
    return comment


def _read_comment(db: Session, viewer: User, id: int) -> CommentOut:
    return _comments_out(db, db.execute(_select_comments(viewer).where(Comment.id == id)))[0]


def _nestable(db: Session, parent: Comment) -> Comment:
    """What a reply to `parent` hangs from: an ancestor, once the thread is as deep as it goes."""
    line = [parent]
    while line[-1].parent_id is not None:
        line.append(db.get_one(Comment, line[-1].parent_id))
    return line[max(0, len(line) - (MAX_DEPTH - 1))]


def write_comment(db: Session, viewer: User, code: str, form: CommentIn) -> CommentOut:
    post = find_post(db, code)
    parent = answered = None
    if form.parent is not None:
        if not re.fullmatch(r"[0-9]{1,18}", form.parent):
            raise NotFound("no such comment")
        answered = find_comment(db, int(form.parent))
        if answered.post_id != post.id:
            raise Refusal("that comment is under another entry")
        parent = _nestable(db, answered)
    comment = Comment(
        post_id=post.id,
        parent_id=parent.id if parent else None,
        author_id=viewer.id,
        body=form.body,
    )
    db.add(comment)
    db.flush()
    # one alert each, the closest reason first: whoever was answered, then the
    # entry's author, then whoever is named. A reply hung higher up a deep
    # thread still tells the one it answered
    to: dict[int, str] = {}
    if answered:
        to[answered.author_id] = "reply"
    to.setdefault(post.author_id, "comment")
    for u in inbox.ids_of(db, handles(form.body)):
        to.setdefault(u, "mention")
    inbox.alert(db, viewer, post.id, comment.id, to)
    db.commit()
    return _read_comment(db, viewer, comment.id)


def edit_comment(db: Session, viewer: User, id: int, body: str) -> CommentOut:
    comment = find_comment(db, id)
    _own(comment, viewer)
    if comment.body != body:
        _mentions(db, viewer, comment.post_id, comment.id, body, comment.body)
        comment.body, comment.edited_at = body, now()
        db.commit()
    return _read_comment(db, viewer, id)


def delete_comment(db: Session, viewer: User, id: int) -> None:
    comment = find_comment(db, id)
    _own(comment, viewer)
    comment.deleted_at = now()
    inbox.forget(db, comment_id=comment.id)
    db.commit()


def vote_comment(db: Session, viewer: User, id: int, value: Vote) -> Tally:
    return _cast(db, Comment, CommentVote, find_comment(db, id), viewer, value)
