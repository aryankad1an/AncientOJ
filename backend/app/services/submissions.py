"""One public snapshot per deliberate submit. Never look up current tests for history."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import select, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.errors import Conflict, NotFound, Unavailable, Unprocessable
from app.models.schemas import SubmissionOut, SubmissionPage, SubmissionReport, SubmissionSummary, SubmitIn
from app.models.tables import Problem, Submission

PAGE = 20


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
    return SubmissionReport(**data)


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
                         verdict=s.verdict, source=s.source, **s.report)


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
