"""One public snapshot per deliberate submit. Never look up current tests for history: a
download hands out the problem's test only while it is still the one that was judged."""

import hashlib
from datetime import datetime
from uuid import UUID

from sqlalchemy import func, select, text, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.errors import Conflict, NotFound, Unavailable, Unprocessable
from app.models.schemas import (
    CaseData, SubmissionOut, SubmissionPage, SubmissionPages, SubmissionReport, SubmissionSummary,
    SubmitIn,
)
from app.models.tables import Problem, ProblemTest, Submission

PAGE = 20
# what a report says of each case; the rest is read a case at a time, as it is opened
LISTED = ("id", "verdict", "ms", "memoryKb")
# how much of a test's text a submission shows: enough to see where it went wrong
SHOWN = 1024


def clip(text: str | None) -> str | None:
    """The start of `text`, cut at a line where it can be, with an ellipsis line if anything is left out."""
    if text is None or len(text) <= SHOWN:
        return text
    cut = text.rfind("\n", 0, SHOWN)
    return text[: cut if cut > 0 else SHOWN] + "\n…"


def digest(input: str, answer: str) -> str:
    """Which test a case was judged on, so a later download can tell it is still that test."""
    return hashlib.sha256(f"{len(input)}:{input}{answer}".encode()).hexdigest()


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
                              language=r.language, verdict=r.verdict) for r in rows]


def numbered(db: Session, user_id: int, page: int) -> SubmissionPages:
    """The `page`th PAGE of somebody's submissions, from 1, the latest first; past the last, the last."""
    total = db.scalar(select(func.count()).select_from(Submission).where(Submission.user_id == user_id)) or 0
    pages = max(1, -(-total // PAGE))
    page = min(page, pages)
    items = _summaries(db, select().select_from(Submission).where(Submission.user_id == user_id)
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
    rows = db.execute(
        select(Submission.id, Problem.code, Problem.title, Submission.at,
               Submission.language, Submission.verdict)
        .join(Problem).where(*scope)
        .order_by(Submission.at.desc(), Submission.id.desc()).limit(PAGE + 1)
    ).all()
    return SubmissionPage(
        items=[SubmissionSummary(id=str(r.id), problem=r.code, title=r.title, at=r.at,
                                 language=r.language, verdict=r.verdict) for r in rows[:PAGE]],
        next=str(rows[PAGE - 1].id) if len(rows) > PAGE else None,
    )


def report(db: Session, sid: int) -> SubmissionReport:
    data = db.scalar(select(Submission.report).where(Submission.id == sid))
    if data is None:
        raise NotFound("there is no such submission")
    return SubmissionReport(**_listed(data))


def unkept(db: Session) -> list[int]:
    """Submissions judged before each case said which test it was: their tests can't be shown
    or downloaded until they are judged again."""
    return list(db.scalars(
        select(Submission.id).where(text(
            "exists (select 1 from jsonb_array_elements(submissions.report->'cases') c where not c ? 'digest')"
        )).order_by(Submission.id)
    ))


def case(db: Session, sid: int, n: int) -> CaseData:
    """The `n`th case of a submission, from 1, as it was judged. A submission keeps what its code
    printed; the test's input and answer are the problem's, shown while it is still that test."""
    row = db.execute(select(Submission.report["cases"][n - 1], Submission.problem_id)
                     .where(Submission.id == sid)).one_or_none()
    if row is None:
        raise NotFound("there is no such submission")
    c, problem_id = row
    if c is None:
        raise NotFound("the submission has no such case")
    test = _judged_on(db, problem_id, c)
    if test is None:
        # an older submission kept its samples' text; a test since changed has none to show
        return CaseData(input=c.get("input"), expected=c.get("expected"), output=c.get("output"),
                        message=c.get("message"), changed="digest" in c, downloadable=False)
    return CaseData(input=clip(test.input), expected=clip(test.answer), output=c.get("output"),
                    message=c.get("message"), downloadable=True)


def _judged_on(db: Session, problem_id: int, c: dict) -> ProblemTest | None:
    """The problem's test this case was judged on, while it is still that test."""
    if "digest" not in c:
        return None
    test = db.scalar(select(ProblemTest).where(ProblemTest.problem_id == problem_id,
                                               ProblemTest.position == int(c["id"])))
    return test if test and digest(test.input, test.answer) == c["digest"] else None


def test_file(db: Session, sid: int, n: int, part: str) -> tuple[str, str]:
    """The whole input or answer of the test the `n`th case was judged on, and a name to save it as."""
    row = db.execute(select(Submission.report, Problem.id, Problem.code)
                     .join(Problem).where(Submission.id == sid)).one_or_none()
    if row is None:
        raise NotFound("there is no such submission")
    report, problem_id, code = row
    cases = report["cases"]
    if n > len(cases):
        raise NotFound("the submission has no such case")
    c = cases[n - 1]
    test = _judged_on(db, problem_id, c)
    if test is None:
        raise Conflict("this test has changed since the submission was judged" if "digest" in c
                       else "this submission was judged before its tests could be downloaded")
    kind = _sample(c)
    k = sum(_sample(x) == kind for x in cases[:n])
    name = f"{code}-{'sample' if kind else 'test'}-{k}-{part}.txt"
    return name, test.input if part == "input" else test.answer


def source(db: Session, sid: int) -> str:
    text = db.scalar(select(Submission.source).where(Submission.id == sid))
    if text is None:
        raise NotFound("there is no such submission")
    return text


def detail(db: Session, *conditions) -> SubmissionOut:
    row = db.execute(select(Submission, Problem.code, Problem.title)
                     .join(Problem).where(*conditions)).one_or_none()
    if row is None:
        raise NotFound("there is no such submission")
    s, code, title = row
    return SubmissionOut(id=str(s.id), problem=code, title=title, at=s.at, language=s.language,
                         verdict=s.verdict, source=s.source, **_listed(s.report))


def request(db: Session, user_id: int, request_id: UUID) -> SubmissionOut:
    return detail(db, Submission.user_id == user_id, Submission.request_id == request_id)


def previous(db: Session, user_id: int, form: SubmitIn, problem: Problem) -> SubmissionOut | None:
    if form.request_id is None:
        raise Unprocessable("Reload the page before submitting public code.")
    try:
        old = request(db, user_id, form.request_id)
    except NotFound:
        return None
    if (old.problem, old.language, old.source) != (problem.code, form.language, form.source):
        raise Conflict("this submission request was already used")
    return old


def save(db: Session, user_id: int, form: SubmitIn,
         problem: Problem, at: datetime, verdict: str, **report) -> SubmissionOut:
    statement = insert(Submission).values(
        user_id=user_id, problem_id=problem.id, request_id=form.request_id,
        language=form.language, source=form.source, at=at, verdict=verdict, report=report,
    ).on_conflict_do_nothing(index_elements=["user_id", "request_id"])
    try:
        db.execute(statement)
        # Also handles a concurrent request that committed while this job ran.
        result = previous(db, user_id, form, problem)
        if result is None:
            raise Unavailable("Submission wasn’t saved.")
        db.commit()
        return result
    except SQLAlchemyError:
        db.rollback()
        raise Unavailable("Submission wasn’t saved.") from None
