from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Path, Query, Response

from app.api.deps import Db, Member, Reader
from app.models.schemas import (
    ApprovalIn, ApprovalOut, CaseData, FullProblemOut, PostLink, ProblemOut, ProblemState, RunIn, RunOut,
    SubmissionOut, SubmissionPage, SubmissionPages, SubmissionReport, SubmitIn,
)
from app.models.tables import Submission
from app.services import blog, judging, problems, profiles, submissions
from app.services.runs import runs

Before = Annotated[int | None, Query(gt=0, lt=2**63)]
SubmissionId = Annotated[int, Path(gt=0, lt=2**63)]
CaseNumber = Annotated[int, Path(gt=0, lt=2**31)]
# the version of a problem that waits for approval; left out, the problem as it is
Version = Literal["waiting"] | None

router = APIRouter(tags=["problems"])


@router.get("/problems")
def listing(
    db: Db, reader: Reader, author: Annotated[str | None, Query(max_length=24)] = None
) -> list[ProblemOut]:
    return problems.listing(db, reader, author)


@router.get("/problems/mine")
def states(db: Db, me: Member, response: Response) -> list[ProblemState]:
    response.headers["Cache-Control"] = "private, no-store"
    return problems.states(db, me)


@router.get("/problems/approvals")
def approvals(db: Db, me: Member, response: Response) -> list[ApprovalOut]:
    """The problems, and the newer versions of them, that wait for an operator."""
    response.headers["Cache-Control"] = "private, no-store"
    return problems.approvals(db, me)


@router.get("/problems/{code}")
def read(code: str, db: Db, reader: Reader, version: Version = None) -> FullProblemOut:
    return problems.full(db, code, reader, version == "waiting")


@router.put("/problems/{code}/approval")
def approve(code: str, form: ApprovalIn, db: Db, me: Member) -> FullProblemOut:
    """Whether a problem published from Labs has been looked over: an operator's to say."""
    return problems.approve(db, me, code, form.approved, form.edition)


@router.get("/problems/{code}/posts")
def discussed(code: str, db: Db, reader: Reader) -> list[PostLink]:
    return blog.about(db, problems.find(db, code, reader).code)


@router.get("/problems/{code}/files/{name}")
def picture(code: str, name: str, db: Db, reader: Reader, version: Version = None) -> Response:
    f = problems.file(db, code, name, reader, version == "waiting")
    return Response(
        f.data,
        media_type=f.type,
        headers={
            # whose it is to see can change: asked for again each time, and kept by the reader alone
            "Cache-Control": "private, no-cache",
            # an SVG is a document: shown, never run
            "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/run")
def run(form: RunIn, db: Db, me: Member, response: Response) -> RunOut:
    response.headers["Cache-Control"] = "no-store"
    return judging.run(db, me, form)


@router.get("/runs/{id}")
def ran(id: str, me: Member, response: Response) -> RunOut:
    response.headers["Cache-Control"] = "no-store"
    return runs.read(me.id, id)


@router.get("/runs/{id}/cases/{n}/{part}")
def run_file(id: str, n: CaseNumber, part: Literal["input", "answer", "output"], me: Member) -> Response:
    return Response(runs.file(me.id, id, n, part), media_type="text/plain", headers={
        "Cache-Control": "private, no-store",
        "Content-Disposition": f'attachment; filename="{part}.txt"',
        "X-Content-Type-Options": "nosniff",
    })


@router.post("/submissions")
def submit(form: SubmitIn, db: Db, me: Member) -> SubmissionOut:
    return judging.submit(db, me, form)


@router.get("/profiles/{handle}/submissions")
def history(
    handle: str, db: Db, reader: Reader, page: Annotated[int, Query(ge=1, lt=2**31)] = 1
) -> SubmissionPages:
    return submissions.numbered(db, reader, profiles.get(db, handle).id, page)


@router.get("/problems/{code}/submissions")
def mine(code: str, db: Db, me: Member, response: Response, before: Before = None) -> SubmissionPage:
    response.headers["Cache-Control"] = "private, no-store"
    return submissions.listing(db, me.id, before, problems.find(db, code, me).id)


@router.get("/submissions/requests/{request_id}")
def confirmation(request_id: UUID, db: Db, me: Member, response: Response) -> SubmissionOut:
    response.headers["Cache-Control"] = "private, no-store"
    return submissions.request(db, me, request_id)


@router.get("/submissions/{sid}")
def detail(sid: SubmissionId, db: Db, reader: Reader) -> SubmissionOut:
    return submissions.detail(db, reader, Submission.id == sid)


@router.get("/submissions/{sid}/report")
def report(sid: SubmissionId, db: Db, reader: Reader) -> SubmissionReport:
    return submissions.report(db, reader, sid)


@router.get("/submissions/{sid}/cases/{n}")
def case(sid: SubmissionId, n: CaseNumber, db: Db, reader: Reader) -> CaseData:
    return submissions.case(db, reader, sid, n)


@router.get("/submissions/{sid}/cases/{n}/{part}")
def case_file(
    sid: SubmissionId, n: CaseNumber, part: Literal["input", "answer", "output"], db: Db, reader: Reader
) -> Response:
    name, text = submissions.case_file(db, reader, sid, n, part)
    return Response(text, media_type="text/plain; charset=utf-8", headers={
        "Content-Disposition": f'attachment; filename="{name}"',
        "X-Content-Type-Options": "nosniff",
    })


@router.get("/submissions/{sid}/source")
def source(sid: SubmissionId, db: Db, reader: Reader) -> str:
    return submissions.source(db, reader, sid)
