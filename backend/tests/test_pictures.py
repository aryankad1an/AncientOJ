"""The look OpenAI takes at a picture before it is kept. None of these reaches OpenAI."""

import json
from base64 import b64encode

import httpx
import pytest
from pydantic import SecretStr

from app.core.config import settings
from app.core.errors import NotFound, Unavailable
from app.services import labs, pictures

PNG = b"\x89PNG\r\n\x1a\nfake"
FILES = "/labs/projects/p1/files"


def upload(data=PNG, kind="image/png"):
    return {"name": "a", "type": kind, "data": b64encode(data).decode()}


@pytest.fixture
def openai(monkeypatch):
    """OpenAI as it answers here: `shows` is what it finds in a picture, `answer` stands in for all of it."""
    class OpenAI:
        shows: set = set()
        answer = None

        def __init__(self):
            self.asked = []

        def post(self, url, *, headers, json, timeout):
            self.asked.append((url, headers, json))
            if self.answer:
                return self.answer()
            names = {*pictures.REFUSED, "violence"}
            return httpx.Response(200, json={"results": [
                {"flagged": bool(self.shows), "categories": {n: n in self.shows for n in names}}
            ]})

    service = OpenAI()
    monkeypatch.setattr(httpx, "post", service.post)
    monkeypatch.setattr(settings, "openai_api_key", SecretStr("sk-test"))
    return service


@pytest.fixture
def kept(monkeypatch):
    """What reaches labs."""
    sent = []

    def ask(method, path, member, **kw):
        sent.append(path)
        return httpx.Response(201, json={"id": "f1"})

    monkeypatch.setattr(labs, "_ask", ask)
    return sent


def test_openai_is_sent_the_picture_and_nothing_about_whose_it_is(ann, openai):
    assert ann.put("/profile/avatar", content=PNG).status_code == 200
    [(url, headers, said)] = openai.asked
    assert url == pictures.OPENAI and headers == {"Authorization": "Bearer sk-test"}
    assert said == {"model": pictures.MODEL, "input": [
        {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64encode(PNG).decode()}"}}
    ]}


@pytest.mark.parametrize("shows", pictures.REFUSED)
def test_an_explicit_picture_is_kept_nowhere(ann, openai, kept, shows):
    before = ann.put("/profile/avatar", content=PNG).json()["avatar"]
    openai.shows = {shows}
    assert ann.put("/profile/avatar", content=PNG + b"2").status_code == 422
    assert ann.get("/profiles/ann").json()["avatar"] == before
    assert ann.post(FILES, json=upload()).status_code == 422
    assert kept == []


def test_a_sword_is_not_gore(ann, openai):
    openai.shows = {"violence"}
    assert ann.put("/profile/avatar", content=PNG).status_code == 200


def unreachable():
    raise httpx.ConnectTimeout("slow")


@pytest.mark.parametrize("answer, status", [
    (unreachable, 503),
    (lambda: httpx.Response(429, json={"error": {}}), 503),
    (lambda: httpx.Response(200, text="<html>"), 503),
    (lambda: httpx.Response(200, json={"results": []}), 503),
    (lambda: httpx.Response(200, json={"results": [{"categories": {"sexual": False}}]}), 503),
    # not a picture it can read
    (lambda: httpx.Response(400, json={"error": {}}), 422),
])
def test_a_picture_nobody_could_check_is_not_kept(ann, openai, answer, status):
    openai.answer = answer
    assert ann.put("/profile/avatar", content=PNG).status_code == status
    assert ann.get("/profiles/ann").json()["avatar"] is None


def test_with_no_key_pictures_go_unchecked_except_on_a_live_site(monkeypatch, caplog):
    pictures.look_over(1, PNG, "image/png")
    monkeypatch.setattr(settings, "cookie_secure", True)
    with pytest.raises(Unavailable):
        pictures.look_over(1, PNG, "image/png")
    assert "OPENAI_API_KEY is not set" in caplog.text


def test_a_picture_for_labs_is_told_by_its_bytes_not_by_what_it_says_it_is(ann, openai, kept):
    assert ann.post(FILES, json=upload(kind="image/svg+xml")).status_code == 201
    assert len(openai.asked) == 1
    # a drawing goes on unasked about: OpenAI reads none
    assert ann.post(FILES, json=upload(b"<svg/>", "image/svg+xml")).status_code == 201
    assert len(openai.asked) == 1 and len(kept) == 2
    # one that is neither would be shown without having been looked at
    assert ann.post(FILES, json=upload(b"BM....", "image/png")).status_code == 415
    for body in (b"", b"[]", b"{}", b'{"type":"image/png","data":"?"}', b'{"type":"image/png","data":1}'):
        assert ann.post(FILES, content=body).status_code == 422
    assert len(kept) == 2


@pytest.mark.parametrize("path", ["projects/p1/files?x", "projects/p1/files#x", "projects/p1/%66iles"])
def test_no_spelling_of_the_address_goes_round_the_check(kept, path):
    # labs has no such address once it is quoted, rather than taking it for Files
    labs.forward("POST", path, "", json.dumps(upload()).encode(), "application/json", 1)
    assert kept[0].rsplit("/", 1)[1] in ("files%3Fx", "files%23x", "%2566iles")
    with pytest.raises(NotFound):
        labs.forward("POST", "projects/p1/./files", "", b"", None, 1)
    assert len(kept) == 1


def test_one_member_cannot_use_up_the_checks(ann, bob, openai, monkeypatch):
    monkeypatch.setattr(pictures.asked, "limit", 2)
    put = lambda who: who.put("/profile/avatar", content=PNG).status_code  # noqa: E731
    assert [put(ann) for _ in range(3)] == [200, 200, 429]
    assert put(bob) == 200 and len(openai.asked) == 3
