"""One public snapshot per deliberate submit. Never look up current tests for history: a
download hands out the problem's test only while it is still the one that was judged. What the
code printed is the submission's own, and stays. One on a problem that waits for approval is for
whoever sent it, and those who may see the problem."""

import hashlib
from datetime import datetime
from uuid import UUID

from sqlalchemy import delete, func, or_, select, text, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.errors import Conflict, NotFound, Unprocessable
from app.core.limits import LIMITS
from app.models.schemas import (
    CaseData, Progress, SubmissionOut, SubmissionPage, SubmissionPages, SubmissionReport, SubmissionSummary,
    SubmitIn,
)
from app.models.tables import Problem, ProblemTest, Submission, SubmissionOutput, User
from app.services import pace, problems

PAGE = 20
# what a report says of each case; the rest is read a case at a time, as it is opened
LISTED = ("id", "verdict", "ms", "memoryKb")
# how many bytes of a file a submission shows; the whole of it is a download
SHOWN = 256
# the verdict of a submission that has none yet, and its report until then
WAITING = "RUN"
UNJUDGED = {"failedOn": None, "ms": 0, "memoryKb": 0, "cases": [], "message": None}
# how far the judge is with each submission it is at work on; only this process needs to know
at_work: dict[int, Progress] = {}
# how a report from before outputs were kept whole ends one it cut
CUT = "\n…"


def start(text: str | None) -> str | None:
    """The first `SHOWN` bytes of `text`, less a character they would cut in two."""
    if text is None:
        return None
    return text[:SHOWN].encode()[:SHOWN].decode(errors="ignore")


def digest(input: str, answer: str) -> str:
    """Which test a case was judged on, so a later download can tell it is still that test."""
    return hashlib.sha256(f"{len(input)}:{input}{answer}".encode()).hexdigest()


def _seen_by(reader: User | None):
    """Which submissions are this reader's to see, beside the problem each is on."""
    seen = problems.seen_by(reader)
    return seen if reader is None else or_(Submission.user_id == reader.id, seen)


def _find(db: Session, reader: User | None, sid: int, *columns):
    """`columns` of a submission the reader may see, and of its problem."""
    row = db.execute(select(*columns).select_from(Submission).join(Problem)
                     .where(Submission.id == sid, _seen_by(reader))).one_or_none()
    if row is None:
        raise NotFound("there is no such submission")
    return row


def _sample(case: dict) -> bool:
    # a submission from before cases said so kept the data of its samples alone
    return case.get("sample", "input" in case)


def _listed(report: dict) -> dict:
    return {**report, "cases": [{**{k: c[k] for k in LISTED}, "sample": _sample(c)}
                                for c in report["cases"]]}


def _summaries(db: Session, q) -> list[SubmissionSummary]:
    rows = db.execute(
        q.add_columns(Submission.id, Problem.code, Problem.title, Submission.at,
                      Submission.language, Submission.verdict)
        .join(Problem).order_by(Submission.at.desc(), Submission.id.desc())
    ).all()
    return [SubmissionSummary(id=str(r.id), problem=r.code, title=r.title, at=r.at,
                              language=r.language, verdict=r.verdict,
                              progress=at_work.get(r.id) if r.verdict == WAITING else None) for r in rows]


def numbered(db: Session, reader: User | None, user_id: int, page: int) -> SubmissionPages:
    """The `page`th PAGE of somebody's submissions, from 1, the latest first; past the last, the last."""
    theirs = [Submission.user_id == user_id, _seen_by(reader)]
    total = db.scalar(select(func.count()).select_from(Submission).join(Problem).where(*theirs)) or 0
    pages = max(1, -(-total // PAGE))
    page = min(page, pages)
    items = _summaries(db, select().select_from(Submission).where(*theirs)
                       .limit(PAGE).offset((page - 1) * PAGE))
    return SubmissionPages(items=items, page=page, pages=pages, total=total)


def listing(db: Session, user_id: int, before: int | None, problem_id: int | None = None) -> SubmissionPage:
    scope = [Submission.user_id == user_id]
    if problem_id is not None:
        scope.append(Submission.problem_id == problem_id)
    if before is not None:
        at = db.scalar(select(Submission.at).where(*scope, Submission.id == before))
        if at is None:
            raise Unprocessable("unknown submission cursor")
        scope.append(tuple_(Submission.at, Submission.id) < (at, before))
    rows = _summaries(db, select().select_from(Submission).where(*scope).limit(PAGE + 1))
    return SubmissionPage(items=rows[:PAGE], next=rows[PAGE - 1].id if len(rows) > PAGE else None)


def report(db: Session, reader: User | None, sid: int) -> SubmissionReport:
    data, = _find(db, reader, sid, Submission.report)
    return SubmissionReport(**_listed(data))


def unkept(db: Session) -> list[int]:
    """Submissions judged before each case said which test it was: their tests can't be shown
    or downloaded until they are judged again."""
    return list(db.scalars(
        select(Submission.id).where(text(
            "exists (select 1 from jsonb_array_elements(submissions.report->'cases') c where not c ? 'digest')"
        )).order_by(Submission.id)
    ))


def case(db: Session, reader: User | None, sid: int, n: int) -> CaseData:
    """The `n`th case of a submission, from 1, as it was judged. A submission keeps what its code
    printed; the test's input and answer are the problem's, shown while it is still that test."""
    c, problem_id = _find(db, reader, sid, Submission.report["cases"][n - 1], Submission.problem_id)
    if c is None:
        raise NotFound("the submission has no such case")
    test = _judged_on(db, problem_id, c)
    printed = {
        "output": c.get("output"), "output_bytes": c.get("outputBytes"), "message": c.get("message"),
    }
    whole = ["output"] if _printed(c) is not None or db.scalar(select(_kept(sid, n).exists())) else []
    if test is None:
        # an older submission kept its samples' text; a test since changed has none to show
        return CaseData(input=c.get("input"), expected=c.get("expected"), **printed,
                        downloads=whole, changed="digest" in c)
    return CaseData(input=start(test.input), input_bytes=len(test.input.encode()),
                    expected=start(test.answer), expected_bytes=len(test.answer.encode()), **printed,
                    downloads=["input", "answer", *whole])


def _judged_on(db: Session, problem_id: int, c: dict) -> ProblemTest | None:
    """The problem's test this case was judged on, while it is still that test."""
    if "digest" not in c:
        return None
    test = db.scalar(select(ProblemTest).where(ProblemTest.problem_id == problem_id,
                                               ProblemTest.position == int(c["id"])))
    return test if test and digest(test.input, test.answer) == c["digest"] else None


def _kept(sid: int, n: int):
    return select(SubmissionOutput.text).where(SubmissionOutput.submission_id == sid, SubmissionOutput.n == n)


def _printed(c: dict) -> str | None:
    """What the code printed on a case, where the report has all of it."""
    shown = c.get("output")
    if shown is None:
        return None
    if "outputBytes" not in c:
        return None if shown.endswith(CUT) else shown
    return shown if len(shown.encode()) >= c["outputBytes"] else None


def keep_outputs(db: Session, sid: int, outputs: dict[int, str]) -> None:
    """Keeps the outputs that are longer than a report shows, in place of any kept before. Past a
    day's worth none are, and the report has the start of each."""
    db.execute(delete(SubmissionOutput).where(SubmissionOutput.submission_id == sid))
    if not outputs:
        return
    # each may be megabytes, so there is only so much of a member's to keep whole in a day
    whose = select(Submission.user_id).where(Submission.id == sid).scalar_subquery()
    kept = db.scalar(
        select(func.coalesce(func.sum(func.octet_length(SubmissionOutput.text)), 0))
        .join(Submission, Submission.id == SubmissionOutput.submission_id)
        .where(Submission.user_id == whose, Submission.at > func.now() - pace.SPANS["day"])
    )
    if kept + sum(len(text.encode()) for text in outputs.values()) <= LIMITS["outputBytesADay"]:
        db.add_all(SubmissionOutput(submission_id=sid, n=n, text=text) for n, text in outputs.items())


def case_file(db: Session, reader: User | None, sid: int, n: int, part: str) -> tuple[str, str]:
    """The whole input or answer of the test the `n`th case was judged on, or what the code printed
    on it, and a name to save it as."""
    report, problem_id, code = _find(db, reader, sid, Submission.report, Problem.id, Problem.code)
    cases = report["cases"]
    if n > len(cases):
        raise NotFound("the submission has no such case")
    c = cases[n - 1]
    kind = _sample(c)
    k = sum(_sample(x) == kind for x in cases[:n])
    name = f"{code}-{'sample' if kind else 'test'}-{k}-{part}"
    if part == "output":
        output = _printed(c)
        if output is None:
            output = db.scalar(_kept(sid, n))
        if output is None:
            raise Conflict("only the start of this output was kept")
        # a very long one is kept up to a limit; the name says when that was not all of it
        kept = len(output.encode())
        return f"{name}{f'-first-{kept}-bytes' if kept < c.get('outputBytes', 0) else ''}.txt", output
    test = _judged_on(db, problem_id, c)
    if test is None:
        raise Conflict("this test has changed since the submission was judged" if "digest" in c
                       else "this submission was judged before its tests could be downloaded")
    return f"{name}.txt", test.input if part == "input" else test.answer


def source(db: Session, reader: User | None, sid: int) -> str:
    return _find(db, reader, sid, Submission.source)[0]


def detail(db: Session, reader: User | None, *conditions) -> SubmissionOut:
    row = db.execute(select(Submission, Problem.code, Problem.title)
                     .join(Problem).where(_seen_by(reader), *conditions)).one_or_none()
    if row is None:
        raise NotFound("there is no such submission")
    s, code, title = row
    return SubmissionOut(id=str(s.id), problem=code, title=title, at=s.at, language=s.language,
                         verdict=s.verdict, source=s.source, **_listed(s.report))


def request(db: Session, member: User, request_id: UUID) -> SubmissionOut:
    return detail(db, member, Submission.user_id == member.id, Submission.request_id == request_id)


def previous(db: Session, member: User, form: SubmitIn, problem: Problem) -> SubmissionOut | None:
    if form.request_id is None:
        raise Unprocessable("Reload the page before submitting public code.")
    try:
        old = request(db, member, form.request_id)
    except NotFound:
        return None
    if (old.problem, old.language, old.source) != (problem.code, form.language, form.source):
        raise Conflict("this submission request was already used")
    return old


def receive(db: Session, user_id: int, form: SubmitIn, problem: Problem, at: datetime) -> int | None:
    """Writes a submission down before it is judged, for the caller to commit. None when the same
    request, delivered twice, is there already."""
    pace.allow(db, db.get_one(User, user_id), "submissions", Submission.user_id, Submission.at)
    return db.scalar(insert(Submission).values(
        user_id=user_id, problem_id=problem.id, request_id=form.request_id,
        language=form.language, source=form.source, at=at, verdict=WAITING, report=UNJUDGED,
    ).on_conflict_do_nothing(index_elements=["user_id", "request_id"]).returning(Submission.id))


def is_waiting(db: Session, sid: int) -> bool:
    return db.scalar(select(Submission.verdict).where(Submission.id == sid)) == WAITING


def waiting(db: Session) -> dict[int, int]:
    """Submissions with no verdict yet, the longest waiting first, and whose each is."""
    rows = db.execute(select(Submission.id, Submission.user_id).where(Submission.verdict == WAITING)
                      .order_by(Submission.at, Submission.id))
    return {sid: member for sid, member in rows}
