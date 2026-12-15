from typing import Annotated

from fastapi import APIRouter, Path

from app.api.deps import Db, Member
from app.models.schemas import CommentEdit, CommentOut, Tally, VoteIn
from app.services import comments

router = APIRouter(prefix="/comments", tags=["blog"])

Id = Annotated[int, Path(ge=1, lt=2**63)]


@router.patch("/{id}")
def edit(id: Id, form: CommentEdit, db: Db, me: Member) -> CommentOut:
    return comments.edit_comment(db, me, id, form.body)


@router.delete("/{id}", status_code=204)
def delete(id: Id, db: Db, me: Member) -> None:
    comments.delete_comment(db, me, id)


@router.put("/{id}/vote")
def vote(id: Id, form: VoteIn, db: Db, me: Member) -> Tally:
    return comments.vote_comment(db, me, id, form.value)
