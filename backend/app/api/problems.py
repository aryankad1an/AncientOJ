from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Path, Query, Response

from app.api.deps import Db, Member
from app.models.schemas import (
    ApprovalIn, FullProblemOut, ProblemOut, RunIn, RunOut, SubmissionOut, SubmissionPage, SubmissionReport, SubmitIn,
)
from app.models.tables import Submission
from app.services import judging, problems, profiles, submissions

Before = Annotated[int | None, Query(gt=0, lt=2**63)]
SubmissionId = Annotated[int, Path(gt=0, lt=2**63)]

router = APIRouter(tags=["problems"])


@router.get("/problems")
def listing(db: Db) -> list[ProblemOut]:
    return problems.listing(db)


@router.get("/problems/{code}")
def read(code: str, db: Db) -> FullProblemOut:
    return problems.full(db, code)


@router.put("/problems/{code}/approval")
def approve(code: str, form: ApprovalIn, db: Db, me: Member) -> FullProblemOut:
    """Whether a problem published from Labs has been looked over: an operator's to say."""
    return problems.approve(db, me, code, form.approved)


@router.get("/problems/{code}/files/{name}")
def picture(code: str, name: str, db: Db) -> Response:
    f = problems.file(db, code, name)
    return Response(
        f.data,
        media_type=f.type,
        headers={
            "Cache-Control": "public, max-age=86400",
            # an SVG is a document: shown, never run
            "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/run")
def run(form: RunIn, db: Db, me: Member, response: Response) -> RunOut:
    response.headers["Cache-Control"] = "no-store"
    return judging.run(db, form)


@router.post("/submissions")
def submit(form: SubmitIn, db: Db, me: Member) -> SubmissionOut:
    return judging.submit(db, me.id, form)


@router.get("/profiles/{handle}/submissions")
def history(handle: str, db: Db, before: Before = None) -> SubmissionPage:
    return submissions.listing(db, profiles.get(db, handle).id, before)


@router.get("/problems/{code}/submissions")
def mine(code: str, db: Db, me: Member, response: Response, before: Before = None) -> SubmissionPage:
    response.headers["Cache-Control"] = "private, no-store"
    return submissions.listing(db, me.id, before, problems.find(db, code).id)


@router.get("/submissions/requests/{request_id}")
def confirmation(request_id: UUID, db: Db, me: Member, response: Response) -> SubmissionOut:
    response.headers["Cache-Control"] = "private, no-store"
    return submissions.request(db, me.id, request_id)


@router.get("/submissions/{sid}")
def detail(sid: SubmissionId, db: Db) -> SubmissionOut:
    return submissions.detail(db, Submission.id == sid)


@router.get("/submissions/{sid}/report")
def report(sid: SubmissionId, db: Db) -> SubmissionReport:
    return submissions.report(db, sid)


@router.get("/submissions/{sid}/source")
def source(sid: SubmissionId, db: Db) -> str:
    return submissions.source(db, sid)
