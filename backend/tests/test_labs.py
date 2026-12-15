"""Labs through the API: the gateway to the labs service."""

import httpx
import pytest
from sqlalchemy import select

from app.core.config import settings
from app.models.tables import User
from app.services import labs


class FakeLabs:
    """The labs service: answers every call with `reply`, and keeps what it was sent."""

    def __init__(self, reply=None):
        self.sent: list[httpx.Request] = []
        self.reply = reply or (lambda req: httpx.Response(200, json={"ok": True}))

    def __call__(self, req: httpx.Request) -> httpx.Response:
        self.sent.append(req)
        return self.reply(req)


@pytest.fixture
def fake(monkeypatch):
    def install(service) -> FakeLabs:
        real = httpx.Client
        monkeypatch.setattr(
            labs.httpx, "Client", lambda **kw: real(transport=httpx.MockTransport(service), **kw)
        )
        return service

    return install


def test_a_member_s_call_reaches_labs_as_the_api_vouches_for_it(ann, fake, db):
    service = fake(FakeLabs(lambda req: httpx.Response(
        201, content=b'{"id":"p1"}',
        headers={"content-type": "application/json", "x-internal": "not passed on"},
    )))
    me = db.scalar(select(User.id).where(User.handle == "ann"))
    r = ann.post("/labs/projects?x=1", json={"name": "hist"})

    assert (r.status_code, r.json()) == (201, {"id": "p1"})
    assert "x-internal" not in r.headers
    [sent] = service.sent
    assert (sent.method, sent.url.path, sent.url.query) == ("POST", "/projects", b"x=1")
    assert sent.content == b'{"name":"hist"}'
    assert sent.headers["x-labs-key"] == settings.labs_key
    assert sent.headers["x-labs-user"] == str(me)
    # the session stays with the API, and labs never hears the member speak for the API
    assert "cookie" not in sent.headers and "x-labs-internal" not in sent.headers


def test_a_picture_comes_back_unable_to_run_anything(ann, fake):
    csp = "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    fake(FakeLabs(lambda req: httpx.Response(
        200, content=b"<svg/>", headers={"content-type": "image/svg+xml", "content-security-policy": csp},
    )))
    r = ann.get("/labs/projects/p1/files/f1")
    assert (r.content, r.headers["content-type"], r.headers["content-security-policy"]) == (b"<svg/>", "image/svg+xml", csp)


def test_a_refusal_from_labs_reaches_the_member_as_it_was_said(ann, fake):
    fake(FakeLabs(lambda req: httpx.Response(404, json={"detail": "no project with that id"})))
    r = ann.patch("/labs/projects/p9", json={"name": "x"})
    assert (r.status_code, r.json()) == (404, {"detail": "no project with that id"})


def test_nobody_reaches_labs_signed_out(anon, fake):
    service = fake(FakeLabs())
    assert anon.get("/labs/projects").status_code == 401
    assert service.sent == []


@pytest.mark.parametrize("path", ["projects/p1/package", "projects/p1/published"])
def test_what_publishing_asks_labs_for_is_not_a_member_s_to_ask(ann, fake, path):
    service = fake(FakeLabs())
    assert ann.get(f"/labs/{path}").status_code == 404
    assert ann.put(f"/labs/{path}", json={"code": "AOJ-P001"}).status_code == 404
    assert service.sent == []


def test_labs_not_running_is_said_plainly(ann, fake):
    def down(req):
        raise httpx.ConnectError("refused")

    fake(down)
    r = ann.get("/labs/projects")
    assert (r.status_code, r.json()) == (503, {"detail": labs.DOWN})


def test_a_project_may_be_larger_than_an_entry(ann, fake):
    fake(FakeLabs())
    big = {"name": "x", "doc": {"statement": "a" * (3 * 1024 * 1024)}}
    assert ann.patch("/labs/projects/p1", json=big).status_code == 200
    assert ann.post("/posts", json={"title": "t", "body": "a" * (3 * 1024 * 1024)}).status_code == 413
