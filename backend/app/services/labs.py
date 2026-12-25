"""Labs (docs/labs): the labs service keeps projects; the API checks who is
asking and passes a member's calls on, and asks it for what publishing needs."""

from functools import cache

import httpx

from app.core.config import settings
from app.core.errors import NotFound, Refusal, Unavailable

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
    if len(parts) >= 3 and parts[0] == "projects" and parts[2] in OWN:
        raise NotFound("no such route")
    r = _ask(
        method,
        "/" + "/".join(parts) + (f"?{query}" if query else ""),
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
