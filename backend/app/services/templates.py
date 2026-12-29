"""Code a member keeps to start from: solutions on one shelf, and on another the scripts,
validators and checkers of their Labs projects. A few on each, one name once per kind and language."""

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import Conflict, NotFound, Unprocessable
from app.core.limits import LIMITS
from app.models.schemas import TemplateIn, TemplateOut
from app.models.tables import CodeTemplate, User
from app.services.judging import LANGUAGES

MOST = LIMITS["template"]["most"]
MOST_FOR_LABS = LIMITS["template"]["mostForLabs"]


def _shelf(owner: User, labs: bool):
    of_solutions = CodeTemplate.kind == "solution"
    return CodeTemplate.user_id == owner.id, ~of_solutions if labs else of_solutions


def _out(t: CodeTemplate) -> TemplateOut:
    return TemplateOut(id=str(t.id), kind=t.kind, about=t.about, language=t.language, name=t.name, source=t.source,
                       made=t.made_at)


def listing(db: Session, owner: User, labs: bool = False) -> list[TemplateOut]:
    """Every language's, oldest first: the order they were made in is the order they are shown."""
    rows = db.scalars(select(CodeTemplate).where(*_shelf(owner, labs)).order_by(CodeTemplate.id))
    return [_out(t) for t in rows]


def add(db: Session, owner: User, form: TemplateIn) -> TemplateOut:
    if form.language not in LANGUAGES:
        raise Unprocessable(f"the judge does not run {form.language}")
    # two tabs saving at once would both count one short of the most; the owner's row makes them take turns
    db.execute(select(User.id).where(User.id == owner.id).with_for_update())
    labs = form.kind != "solution"
    most = MOST_FOR_LABS if labs else MOST
    kept = db.scalar(select(func.count()).select_from(CodeTemplate).where(*_shelf(owner, labs)))
    if kept >= most:
        db.rollback()
        raise Conflict(f"you can keep {most} templates; delete one to save another")
    made = CodeTemplate(user_id=owner.id, kind=form.kind, language=form.language, name=form.name,
                        about=form.about, source=form.source)
    db.add(made)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise Conflict("that name is already in use") from None
    return _out(made)


def remove(db: Session, owner: User, template_id: int) -> None:
    gone = db.execute(
        delete(CodeTemplate)
        .where(CodeTemplate.id == template_id, CodeTemplate.user_id == owner.id)
        .returning(CodeTemplate.id)
    ).first()
    if gone is None:
        # somebody else's is as good as none: it is not said to exist
        db.rollback()
        raise NotFound("no such template")
    db.commit()
