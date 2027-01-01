"""Threads under entries: comments, replies hung no deeper than a page can indent, and their votes."""

import re

from sqlalchemy import Select, func, select, tuple_
from sqlalchemy.orm import Session

from app.core.errors import NotFound, Refusal
from app.models.schemas import CommentIn, CommentOut, Tally, Vote
from app.models.tables import Comment, CommentVote, Post, User
from app.services import inbox, pace
from app.services.accounts import now
from app.services.blog import find_post
from app.services.writing import alert_mentions, cast, counted, handles, mentioned, own, removable

# a thread is one nested answer, and a page indents each level of it
MAX_DEPTH = 12


def _select_comments(viewer: User | None) -> Select:
    up, down, vote, join = counted(Comment, CommentVote, viewer)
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


def page_of(db: Session, viewer: User | None, code: str, parent: int | None, after: int | None, per: int):
    """Only one level, with a cursor that remains stable when other readers post."""
    post = find_post(db, code)
    if parent is not None:
        p = db.get(Comment, parent)
        if p is None or p.post_id != post.id:
            raise NotFound("no such comment")
    # A deleted comment is retained exactly when it connects a live descendant to the thread.
    live = select(Comment.id, Comment.parent_id).where(
        Comment.post_id == post.id, Comment.deleted_at.is_(None)
    ).cte(recursive=True)
    live = live.union(select(Comment.id, Comment.parent_id).join(live, Comment.id == live.c.parent_id))
    query = _select_comments(viewer).where(
        Comment.post_id == post.id, Comment.parent_id == parent,
        Comment.id.in_(select(live.c.id))
    )
    if after is not None:
        anchor = db.get(Comment, after)
        if anchor is None or anchor.post_id != post.id or anchor.parent_id != parent:
            raise NotFound("no such comment page")
        key = tuple_(Comment.created_at, Comment.id)
        position = tuple_(anchor.created_at, anchor.id)
        query = query.where(key < position if parent is None else key > position)
    order = (Comment.created_at.desc(), Comment.id.desc()) if parent is None else (Comment.created_at, Comment.id)
    rows = list(db.execute(query.order_by(*order).limit(per + 1)))
    more = len(rows) > per
    rows = rows[:per]
    items = _comments_out(db, rows)
    counts = dict(db.execute(select(live.c.parent_id, func.count()).where(
        live.c.parent_id.in_([r.Comment.id for r in rows])
    ).group_by(live.c.parent_id)).all())
    total = db.scalar(select(func.count()).select_from(Comment).where(
        Comment.post_id == post.id, Comment.deleted_at.is_(None)
    )) or 0
    return {"items": [{**c.model_dump(mode="json", by_alias=True), "replyCount": counts.get(int(c.id), 0)}
                      for c in items], "next": items[-1].id if more else None, "total": total}


def find_comment(db: Session, id: int) -> Comment:
    comment = db.get(Comment, id)
    if comment is None or comment.deleted_at is not None:
        raise NotFound("no such comment")
    post = db.get(Post, comment.post_id)
    if post is None or post.deleted_at is not None:
        raise NotFound("no such comment")
    return comment


def detail(db: Session, viewer: User | None, id: int) -> CommentOut:
    find_comment(db, id)
    return _read_comment(db, viewer, id)


def _read_comment(db: Session, viewer: User | None, id: int) -> CommentOut:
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
    pace.allow(db, viewer, "comments", Comment.author_id, Comment.created_at)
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
    own(comment, viewer)
    if comment.body != body:
        alert_mentions(db, viewer, comment.post_id, comment.id, body, comment.body)
        comment.body, comment.edited_at = body, now()
        db.commit()
    return _read_comment(db, viewer, id)


def delete_comment(db: Session, viewer: User, id: int) -> None:
    comment = find_comment(db, id)
    removable(comment, viewer)
    comment.deleted_at = now()
    inbox.forget(db, comment_id=comment.id)
    db.commit()


def vote_comment(db: Session, viewer: User, id: int, value: Vote) -> Tally:
    return cast(db, Comment, CommentVote, find_comment(db, id), viewer, value)
