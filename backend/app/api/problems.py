from fastapi import APIRouter

from app.api.deps import Db, Member
from app.models.schemas import FullProblemOut, ProblemOut, RunIn, RunOut, SubmissionOut, SubmitIn
from app.services import judging, problems

router = APIRouter(tags=["problems"])


@router.get("/problems")
def listing(db: Db) -> list[ProblemOut]:
    return problems.listing(db)


@router.get("/problems/{code}")
def read(code: str, db: Db) -> FullProblemOut:
    return problems.full(db, code)


@router.post("/run")
def run(form: RunIn, db: Db, me: Member) -> RunOut:
    return judging.run(db, form)


@router.post("/submissions")
def submit(form: SubmitIn, db: Db, me: Member) -> SubmissionOut:
    return judging.submit(db, form)
