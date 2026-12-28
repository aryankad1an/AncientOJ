"""Code a member keeps to start solutions from: a few each, one name once per language."""

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import Conflict, NotFound, Unprocessable
from app.core.limits import LIMITS
from app.models.schemas import TemplateIn, TemplateOut
from app.models.tables import CodeTemplate, User
from app.services.judging import LANGUAGES

MOST = LIMITS["template"]["most"]


def _out(t: CodeTemplate) -> TemplateOut:
    return TemplateOut(id=str(t.id), language=t.language, name=t.name, source=t.source,
                       made=t.made_at)


def listing(db: Session, owner: User) -> list[TemplateOut]:
    """Every language's, oldest first: the order they were made in is the order they are shown."""
    rows = db.scalars(
        select(CodeTemplate).where(CodeTemplate.user_id == owner.id).order_by(CodeTemplate.id)
    )
    return [_out(t) for t in rows]


def add(db: Session, owner: User, form: TemplateIn) -> TemplateOut:
    if form.language not in LANGUAGES:
        raise Unprocessable(f"the judge does not run {form.language}")
    # two tabs saving at once would both count nine; the owner's row makes them take turns
    db.execute(select(User.id).where(User.id == owner.id).with_for_update())
    kept = db.scalar(
        select(func.count()).select_from(CodeTemplate).where(CodeTemplate.user_id == owner.id)
    )
    if kept >= MOST:
        db.rollback()
        raise Conflict(f"you can keep {MOST} templates; delete one to save another")
    made = CodeTemplate(user_id=owner.id, language=form.language, name=form.name,
                        source=form.source)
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
