"""Odd requests, and several at once. None of them may be a 500."""

import asyncio
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core import db as core_db
from app.core.config import Settings, settings
from app.main import MAX_BODY, app
from app.models.tables import PostVote, User

JSON = {"content-type": "application/json"}


def at_once(n, fn):
    with ThreadPoolExecutor(n) as pool:
        return list(pool.map(fn, range(n)))


def as_(client) -> TestClient:
    """The same reader in a client of their own: one is not for sharing between threads."""
    return TestClient(app, cookies=dict(client.cookies))


# ----------------------------------------------------------------- malformed


@pytest.mark.parametrize(
    "body",
    [
        b"", b"{", b"null", b"\xff\xfe", b"[" * 100_000, b'{"title":' + b"9" * 5000 + b"}",
        b'{"title":"t","body":"\\ud800"}', b'{"title":"t","body":"a\\u0000b"}',
    ],
)
def test_bodies_that_make_no_sense(ann, body):
    r = ann.post("/posts", content=body, headers=JSON)
    assert r.status_code in (400, 422), r.text
    assert isinstance(r.json()["detail"], str)


@pytest.mark.parametrize("value", ["2", "0.5", '"1"', "null", "1e400", "99999999999999999999"])
def test_votes_that_make_no_sense(entry, bob, value):
    r = bob.put(f"/posts/{entry['code']}/vote", content=f'{{"value":{value}}}', headers=JSON)
    assert r.status_code in (400, 422), r.text


@pytest.mark.parametrize(
    "path",
    [
        "/posts/AOJ-B999", "/posts/B2147483648", "/posts/B%00", "/posts/B٣", "/posts/B1%0A",
        "/posts/%FF", "/profiles/%00", "/profiles/%FF", "/profiles/" + "x" * 5000, "/posts/b001/comments",
        "/avatars/1/0", "/avatars/1/99999999999999999999",
    ],
)
def test_addresses_of_nothing(anon, path):
    assert anon.get(path).status_code == 404


@pytest.mark.parametrize(
    "path",
    [
        "/avatars/0/0", "/avatars/9223372036854775808/0", "/avatars/1/-1", "/posts?page=0",
        "/posts?page=1000001", "/posts?per=101", "/posts?sort=x", "/posts?author=a%00b",
        "/posts?featured=maybe",
    ],
)
def test_addresses_that_make_no_sense(anon, path):
    assert anon.get(path).status_code == 422


@pytest.mark.parametrize("id", ["0", "9223372036854775808"])
def test_comment_numbers_that_make_no_sense(ann, id):
    assert ann.patch(f"/comments/{id}", json={"body": "x"}).status_code == 422


@pytest.mark.parametrize("id", ["", "0", "9" * 30, "\x00", "٣"])
def test_answering_nothing(ann, entry, id):
    r = ann.post(f"/posts/{entry['code']}/comments", json={"body": "x", "parent": id})
    assert r.status_code == 404


@pytest.mark.parametrize("token", ["", "x" * 5000, "é", '"'])
def test_cookies_that_make_no_sense(anon, token):
    r = anon.get("/auth/me", headers={"cookie": f"aoj_session={token}".encode("latin-1")})
    assert (r.status_code, r.json()) == (200, None)


# --------------------------------------------------------------------- sizes


def test_a_body_too_long_to_read(ann):
    r = ann.post("/posts", content=b"x" * (MAX_BODY + 1), headers=JSON)
    assert (r.status_code, r.json()) == (413, {"detail": "that is too long"})


def test_a_body_that_does_not_say_how_long_it_is(ann):
    """It would be read to the end, however long, before anything looked at it."""

    def chunks():
        for _ in range(MAX_BODY // 65536 + 2):
            yield b" " * 65536

    assert ann.post("/posts", content=chunks(), headers=JSON).status_code == 411


@pytest.mark.parametrize("length", ["-1", "x", "9" * 30])
def test_a_length_that_makes_no_sense(ann, length):
    r = ann.post("/posts", content=b"{}", headers={**JSON, "content-length": length})
    assert r.status_code in (400, 413)


def test_the_longest_entry_there_can_be(ann):
    # every character six bytes on the way here
    body = "\x01" * 100_000
    r = ann.post("/posts", json={"title": "t", "body": "a" + body[2:] + "a"})
    assert r.status_code == 201
    assert len(r.json()["body"]) == 100_000


def test_a_picture_that_is_too_big(ann):
    png = b"\x89PNG\r\n\x1a\n"
    put = lambda n: ann.put("/profile/avatar", content=png + b"x" * (n - len(png)))  # noqa: E731
    assert put(512 * 1024).status_code == 200
    assert put(512 * 1024 + 1).status_code == 413


# ----------------------------------------------------------------------- at once


def test_one_handle_two_people(db):
    def sign_up(i):
        return TestClient(app).post(
            "/auth/signup",
            json={"handle": "Ann" if i % 2 else "aNN", "firstName": "A", "password": "correct horse"},
        )

    codes = sorted(r.status_code for r in at_once(6, sign_up))
    assert codes == [201, 409, 409, 409, 409, 409]
    assert db.scalar(select(func.count()).select_from(User)) == 1


def test_many_votes_by_one_reader_are_one(entry, bob, db):
    rs = at_once(8, lambda i: as_(bob).put(f"/posts/{entry['code']}/vote", json={"value": 1 if i % 2 else -1}))
    assert {r.status_code for r in rs} == {200}
    assert db.scalar(select(func.count()).select_from(PostVote)) == 1


def test_votes_by_many_readers_all_count(entry, join, anon):
    readers = [join(f"reader{i}") for i in range(6)]
    at_once(6, lambda i: readers[i].put(f"/posts/{entry['code']}/vote", json={"value": 1}))
    assert anon.get(f"/posts/{entry['code']}").json()["up"] == 6


def test_one_handle_renamed_to_twice(ann, bob):
    form = {"username": "cat", "firstName": "C", "lastName": "", "bio": ""}
    codes = sorted(r.status_code for r in at_once(2, lambda i: [ann, bob][i].patch("/profile", json=form)))
    assert codes == [200, 409]


def test_entries_written_at_once_have_numbers_of_their_own(ann):
    rs = at_once(6, lambda i: as_(ann).post("/posts", json={"title": f"t{i}", "body": "b"}))
    assert len({r.json()["code"] for r in rs}) == 6


# -------------------------------------------------------------------- session


def test_the_cookie_is_out_of_reach(anon, join):
    join("ann")
    r = anon.post("/auth/login", json={"handle": "ann", "password": "correct horse"})
    cookie, device = (c.lower() for c in r.headers.get_list("set-cookie"))
    for one in (cookie, device):
        assert "httponly" in one and "samesite=lax" in one and "path=/" in one
    assert f"max-age={settings.session_days * 86400}" in cookie
    assert "secure" not in cookie
    assert "password" not in r.text


def test_the_cookie_is_only_for_https_where_there_is_some(anon, join, monkeypatch):
    join("ann")
    monkeypatch.setattr(settings, "cookie_secure", True)
    r = anon.post("/auth/login", json={"handle": "ann", "password": "correct horse"})
    assert "secure" in r.headers["set-cookie"].lower()


def test_signing_out_is_for_this_browser_only(ann, anon):
    other = TestClient(app)
    other.post("/auth/login", json={"handle": "ann", "password": "correct horse"})
    token = ann.cookies["aoj_session"]
    assert ann.post("/auth/logout").status_code == 204
    # the token is over, not only forgotten
    assert anon.get("/auth/me", headers={"cookie": f"aoj_session={token}"}).json() is None
    assert other.get("/auth/me").json()["username"] == "ann"
    assert anon.post("/auth/logout").status_code == 204


# ------------------------------------------------------------------ other sites


@pytest.mark.parametrize("origin", ["https://evil.test", "null", "http://localhost:3000.evil.test", "http://localhost:3001"])
def test_writes_from_elsewhere(ann, entry, origin):
    for method, path in (("post", "/posts"), ("delete", f"/posts/{entry['code']}"), ("post", "/auth/logout")):
        assert getattr(ann, method)(path, headers={"origin": origin}).status_code == 403
    assert ann.get("/auth/me", headers={"origin": origin}).json()["username"] == "ann"


@pytest.mark.parametrize("origin", ["http://localhost:3000", "http://127.0.0.1:3000"])
def test_writes_from_here(ann, origin):
    r = ann.post("/posts", json={"title": "t", "body": "b"}, headers={"origin": origin})
    assert r.status_code == 201


def test_health(anon):
    assert anon.get("/health").json() == {"status": "ok"}


def test_a_crowd_is_answered_and_not_left_waiting_on_itself(ann, monkeypatch):
    monkeypatch.setattr(core_db, "room", asyncio.Semaphore(core_db.AT_ONCE))
    # were they to wait on each other, it would be for this long
    monkeypatch.setattr(core_db.engine.pool, "_timeout", 1)

    async def crowd():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://testserver",
                                     cookies=dict(ann.cookies)) as c, asyncio.timeout(20):
            return await asyncio.gather(*(c.get("/auth/me") for _ in range(200)))

    assert {r.status_code for r in asyncio.run(crowd())} == {200}


def test_a_request_whose_turn_does_not_come_is_told_so_while_health_still_answers(anon, monkeypatch):
    monkeypatch.setattr(core_db, "room", asyncio.Semaphore(0))
    monkeypatch.setattr(core_db, "TURN_S", 0.01)
    r = anon.get("/posts")
    assert (r.status_code, r.json()["detail"]) == (503, "a lot of people are here right now; try again shortly")
    assert anon.get("/health").status_code == 200


def test_what_the_api_can_do_is_not_listed_for_whoever_asks(anon):
    assert {anon.get(path).status_code for path in ("/docs", "/redoc", "/openapi.json")} == {404}


@pytest.mark.parametrize("live", [{"cookie_secure": True}, {"site_origins": "https://a.example"}])
def test_a_live_site_does_not_start_on_the_secrets_everybody_knows(live):
    url = "postgresql+psycopg://ancientoj:{}@db/ancientoj"
    ours = {"database_url": url.format("ancientoj"), "labs_key": "dev-labs-key"}
    real = {"database_url": url.format("s3cret"), "labs_key": "another"}
    assert Settings(_env_file=None, **{"site_origins": "http://localhost:3000", "cookie_secure": False, **ours})
    assert Settings(_env_file=None, **real, **live)
    for name, setting in (("LABS_KEY", "labs_key"), ("POSTGRES_PASSWORD", "database_url")):
        with pytest.raises(SystemExit, match=f"set {name} in"):
            Settings(_env_file=None, **{**real, setting: ours[setting]}, **live)
