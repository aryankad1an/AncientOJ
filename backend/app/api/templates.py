from typing import Annotated

from fastapi import APIRouter, Path

from app.api.deps import Db, Member
from app.models.schemas import TemplateIn, TemplateOut
from app.services import templates

router = APIRouter(tags=["templates"])


@router.get("/templates")
def listing(db: Db, me: Member, labs: bool = False) -> list[TemplateOut]:
    return templates.listing(db, me, labs)


@router.post("/templates", status_code=201)
def add(form: TemplateIn, db: Db, me: Member) -> TemplateOut:
    return templates.add(db, me, form)


@router.delete("/templates/{template_id}", status_code=204)
def remove(template_id: Annotated[int, Path(ge=1, lt=2**63)], db: Db, me: Member) -> None:
    templates.remove(db, me, template_id)
