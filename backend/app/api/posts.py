from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import Db, Member, Reader
from app.models.schemas import (
    CommentIn,
    CommentOut,
    DraftIn,
    DraftOut,
    PlacementIn,
    PostIn,
    PostOut,
    PostPage,
    Tally,
    VoteIn,
)
from app.services import blog, comments

router = APIRouter(prefix="/posts", tags=["blog"])


@router.get("")
def list_posts(
    db: Db,
    reader: Reader,
    author: Annotated[str | None, Query(pattern=r"^[A-Za-z0-9_.-]{1,24}$")] = None,
    featured: bool | None = None,
    sort: blog.Sort = "newest",
    page: Annotated[int, Query(ge=1, le=1_000_000)] = 1,
    per: Annotated[int, Query(ge=1, le=100)] = 20,
) -> PostPage:
    return blog.page_of_posts(
        db, reader, author=author, featured=featured, sort=sort, page=page, per=per
    )


@router.post("", status_code=201)
def write_post(form: PostIn, db: Db, me: Member) -> PostOut:
    return blog.write_post(db, me, form)


# before `/{code}`, which would otherwise take "draft" for an entry's code
@router.get("/draft")
def my_draft(db: Db, me: Member) -> DraftOut:
    """The entry being written and not yet published, kept in the account."""
    return blog.read_draft(db, me)


@router.put("/draft")
def keep_draft(form: DraftIn, db: Db, me: Member) -> DraftOut:
    return blog.save_draft(db, me, form)


@router.delete("/draft", status_code=204)
def discard_draft(db: Db, me: Member) -> None:
    blog.drop_draft(db, me)


@router.get("/{code}")
def read_post(code: str, db: Db, reader: Reader) -> PostOut:
    return blog.read_post(db, reader, code)


@router.patch("/{code}")
def edit_post(code: str, form: PostIn, db: Db, me: Member) -> PostOut:
    return blog.edit_post(db, me, code, form)


@router.delete("/{code}", status_code=204)
def delete_post(code: str, db: Db, me: Member) -> None:
    blog.delete_post(db, me, code)


@router.put("/{code}/placement")
def place(code: str, form: PlacementIn, db: Db, me: Member) -> PostOut:
    """On the home page or not, pinned or not: an operator's to say."""
    return blog.place(db, me, code, form)


@router.put("/{code}/vote")
def vote(code: str, form: VoteIn, db: Db, me: Member) -> Tally:
    return blog.vote_post(db, me, code, form.value)


@router.get("/{code}/comments")
def thread(code: str, db: Db, reader: Reader) -> list[CommentOut]:
    return comments.thread(db, reader, code)


@router.post("/{code}/comments", status_code=201)
def write_comment(code: str, form: CommentIn, db: Db, me: Member) -> CommentOut:
    return comments.write_comment(db, me, code, form)
