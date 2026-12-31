"""Labs (docs/labs): the labs service keeps projects; the API checks who is
asking and passes a member's calls on, and asks it for what publishing needs."""

from functools import cache
from urllib.parse import quote

import httpx
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import Conflict, NotFound, Refusal, Unavailable
from app.services import pictures

DOWN = "the labs service is not running; try again shortly"
# what only the API asks for, on its own behalf, when it publishes
OWN = {"package", "published"}
# what a member's call carries back besides its body
KEPT = ("content-type", "content-disposition", "cache-control", "content-security-policy", "x-content-type-options")


@cache
def _client() -> httpx.Client:
    """One for every call: its connections stay open, and starting one takes longer than labs does to answer."""
    return httpx.Client(base_url=settings.labs_url, timeout=30)


def _ask(method: str, path: str, member: int, *, internal: bool = False, **kw) -> httpx.Response:
    headers = {"X-Labs-Key": settings.labs_key, "X-Labs-User": str(member)}
    if internal:
        headers["X-Labs-Internal"] = "1"
    headers.update(kw.pop("headers", {}))
    try:
        return _client().request(method, path, headers=headers, **kw)
    except httpx.TransportError as e:
        raise Unavailable(DOWN) from e


def forward(method: str, path: str, query: str, body: bytes, content_type: str | None, member: int):
    """A member's call, as labs answers it: status, body and the headers in `KEPT`."""
    parts = path.strip("/").split("/")
    # what is checked here is the address labs is asked for: no dots to walk elsewhere, and the
    # rest quoted, so that a ? or a # in a part does not end it early
    if {".", ".."} & set(parts) or (len(parts) >= 3 and parts[0] == "projects" and parts[2] in OWN):
        raise NotFound("no such route")
    if method == "POST" and len(parts) == 3 and parts[0] == "projects" and parts[2] == "files":
        pictures.look_over_upload(member, body)
    r = _ask(
        method,
        "/" + "/".join(quote(p, safe="") for p in parts) + (f"?{query}" if query else ""),
        member,
        content=body or None,
        headers={"content-type": content_type} if content_type and body else {},
    )
    return r.status_code, r.content, {k: r.headers[k] for k in KEPT if k in r.headers}


def _refused(r: httpx.Response) -> Refusal:
    try:
        detail = r.json().get("detail")
    except ValueError:
        detail = None
    e = Refusal(detail if isinstance(detail, str) else DOWN)
    e.status = r.status_code if r.status_code < 500 else 503
    return e


def internal(method: str, path: str, member: int, json: dict | None = None) -> dict | None:
    """The API's own call, for `member`: what labs answers, or its refusal raised."""
    r = _ask(method, path, member, internal=True, json=json)
    if r.status_code >= 400:
        raise _refused(r)
    return r.json() if r.content else None


def record_publication(db: Session, project: str, owner: int, code: str, revision: int) -> None:
    """Commit the Labs marker with the public rows in their shared PostgreSQL database.

    The compare-and-set also covers edits made during package assembly, including file
    and coauthor changes. A stale package rolls the entire publication back.
    """
    changed = db.execute(text("""
        UPDATE labs.projects
        SET published_code = :code, published_at = updated_at
        WHERE id = :project AND owner_id = :owner AND revision = :revision
    """), dict(code=code, project=project, owner=owner, revision=revision))
    if changed.rowcount != 1:
        raise Conflict("the project changed during publication. Reload and review it before publishing")
