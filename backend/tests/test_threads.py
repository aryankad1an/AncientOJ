"""Mentions, deep threads, and who may do what to whose."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.main import app
from app.models.tables import User
from app.services import blog
from app.services.importing import _moment


def say(client, entry, body="x", parent=None):
    r = client.post(f"/posts/{entry['code']}/comments", json={"body": body, "parent": parent})
    assert r.status_code == 201, r.text
    return r.json()


def thread(client, entry):
    return client.get(f"/posts/{entry['code']}/comments").json()


def depth(items):
    return 1 + max(depth(c["replies"]) for c in items) if items else 0


# ------------------------------------------------------------------ mentions


@pytest.mark.parametrize(
    "text, found",
    [
        ("@ann", ["ann"]), ("hi @ann, @bob.", ["ann", "bob"]), ("@ann-", ["ann"]), ("(@a.b-c)", ["a.b-c"]),
        ("me@ann.test", []), ("@@ann", []), ("@", []), ("@-ann", []), ("é@ann", ["ann"]), ("@ann's", ["ann"]),
    ],
)
def test_what_a_mention_is(text, found):
    assert blog.MENTION.findall(text) == found


def test_mentions_are_of_somebody(ann, bob, entry):
    assert say(ann, entry, "@BOB @bob @ghost")["mentions"] == ["BOB", "bob"]


def test_mentions_follow_who_there_is(anon, join, entry, ann):
    say(ann, entry, "@cat")
    assert thread(anon, entry)[0]["mentions"] == []
    cat = join("cat")
    assert thread(anon, entry)[0]["mentions"] == ["cat"]
    cat.patch("/profile", json={"username": "dog", "firstName": "C", "lastName": "", "bio": ""})
    assert thread(anon, entry)[0]["mentions"] == []


def test_any_number_of_mentions(ann, anon):
    """More than Postgres takes parameters; it used to take the whole list down."""
    for k in range(7):
        body = " ".join(f"@{k}{i:05d}" for i in range(12_000))
        assert ann.post("/posts", json={"title": "t", "body": body}).status_code == 201
    assert anon.get("/posts").status_code == 200


# ------------------------------------------------------------------ threads


def test_a_thread_goes_only_so_deep(ann, anon, entry):
    made, parent = [], None
    for _ in range(blog.MAX_DEPTH + 10):
        made.append(say(ann, entry, parent=parent))
        parent = made[-1]["id"]
    items = thread(anon, entry)
    assert depth(items) == blog.MAX_DEPTH
    # each says what it ended up under, so a page can put it there too
    where = {}

    def walk(cs, parent=None):
        for c in cs:
            where[c["id"]] = parent
            walk(c["replies"], c["id"])

    walk(items)
    assert where == {c["id"]: c["parent"] for c in made}


def test_order(ann, anon, entry):
    a, b = say(ann, entry, "a"), say(ann, entry, "b")
    say(ann, entry, "a1", a["id"]), say(ann, entry, "a2", a["id"])
    got = thread(anon, entry)
    assert [c["body"] for c in got] == ["b", "a"]
    assert [c["body"] for c in got[1]["replies"]] == ["a1", "a2"]
    assert b["parent"] is None


def test_a_line_of_deleted_comments_goes_altogether(ann, bob, anon, entry):
    a = say(ann, entry)
    b = say(bob, entry, parent=a["id"])
    c = say(ann, entry, parent=b["id"])
    ann.delete(f"/comments/{a['id']}"), bob.delete(f"/comments/{b['id']}")
    (gap,) = thread(anon, entry)
    assert (gap["deleted"], gap["author"], gap["body"], gap["mentions"]) == (True, None, "", [])
    assert gap["replies"][0]["replies"][0]["id"] == c["id"]
    assert anon.get(f"/posts/{entry['code']}").json()["comments"] == 1
    ann.delete(f"/comments/{c['id']}")
    assert thread(anon, entry) == []


def test_a_deleted_comment_is_done_with(ann, bob, entry):
    c = say(ann, entry)
    ann.delete(f"/comments/{c['id']}")
    url = f"/comments/{c['id']}"
    assert ann.delete(url).status_code == 404
    assert ann.patch(url, json={"body": "x"}).status_code == 404
    assert bob.put(f"{url}/vote", json={"value": 1}).status_code == 404
    r = bob.post(f"/posts/{entry['code']}/comments", json={"body": "x", "parent": c["id"]})
    assert r.status_code == 404


def test_comments_are_their_authors(ann, bob, anon, entry):
    c = say(ann, entry)
    url = f"/comments/{c['id']}"
    for who, code in ((bob, 403), (anon, 401)):
        assert who.patch(url, json={"body": "mine now"}).status_code == code
        assert who.delete(url).status_code == code
    # and the entry's author is nobody special under somebody else's comment
    d = say(bob, entry)
    assert ann.delete(f"/comments/{d['id']}").status_code == 403
    assert ann.put(f"{url}/vote", json={"value": 1}).status_code == 403
    assert anon.put(f"{url}/vote", json={"value": 1}).status_code == 401


def test_everything_under_a_deleted_entry_is_gone(ann, bob, anon, entry):
    c = say(bob, entry)
    ann.delete(f"/posts/{entry['code']}")
    code = entry["code"]
    assert anon.get(f"/posts/{code}").status_code == 404
    assert anon.get(f"/posts/{code}/comments").status_code == 404
    assert bob.put(f"/posts/{code}/vote", json={"value": 1}).status_code == 404
    assert bob.put(f"/comments/{c['id']}/vote", json={"value": 0}).status_code == 404
    assert ann.patch(f"/posts/{code}", json={"title": "t", "body": "b"}).status_code == 404
    assert anon.get("/posts").json() == {"items": [], "page": 1, "pages": 1, "total": 0, "authors": []}


def test_a_vote_is_only_seen_by_whoever_cast_it(ann, bob, anon, entry):
    c = say(ann, entry)
    bob.put(f"/comments/{c['id']}/vote", json={"value": -1})
    seen = lambda who: {k: thread(who, entry)[0][k] for k in ("up", "down", "vote")}  # noqa: E731
    assert seen(bob) == {"up": 0, "down": 1, "vote": -1}
    assert seen(ann) == seen(anon) == {"up": 0, "down": 1, "vote": 0}


def test_taking_back_a_vote_that_was_not_cast(bob, entry):
    r = bob.put(f"/posts/{entry['code']}/vote", json={"value": 0})
    assert r.json() == {"up": 0, "down": 0, "vote": 0}


def test_votes_count_on_top_of_what_an_entry_came_with(ann, bob, entry, db):
    post = blog.find_post(db, entry["code"])
    post.up_base, post.down_base = 15, 3
    db.commit()
    r = bob.put(f"/posts/{entry['code']}/vote", json={"value": 1})
    assert r.json() == {"up": 16, "down": 3, "vote": 1}


def test_editing_keeps_the_date_and_says_so(ann, entry):
    r = ann.patch(f"/posts/{entry['code']}", json={"title": "New", "body": "new"}).json()
    assert (r["date"], r["code"]) == (entry["date"], entry["code"])
    assert entry["edited"] is None and r["edited"] is not None
    c = say(ann, entry)
    e = ann.patch(f"/comments/{c['id']}", json={"body": "y"}).json()
    assert (e["id"], e["body"]) == (c["id"], "y") and e["edited"]


@pytest.mark.parametrize("code", ["b1", "B1", "b001", "aoj-b001", "AOJ-B000001"])
def test_a_code_however_it_is_written(anon, entry, code):
    assert anon.get(f"/posts/{code}").json()["code"] == "AOJ-B001"


def test_numbers_are_not_used_again(ann, entry):
    ann.delete(f"/posts/{entry['code']}")
    r = ann.post("/posts", json={"title": "t", "body": "b"})
    assert r.json()["code"] == "AOJ-B002"


def test_pages_add_up(ann, anon):
    for i in range(7):
        ann.post("/posts", json={"title": f"t{i}", "body": "b"})
    get = lambda **q: anon.get("/posts", params={"per": 3, **q}).json()  # noqa: E731
    for sort in ("newest", "oldest", "top"):
        codes = [p["code"] for n in (1, 2, 3) for p in get(sort=sort, page=n)["items"]]
        assert len(codes) == len(set(codes)) == 7
    last = get(page=99)
    assert (last["page"], last["pages"], last["total"], len(last["items"])) == (3, 3, 7, 1)
    assert last["authors"] == [{"handle": "ann", "count": 7}]
    assert get(author="ANN")["total"] == 7
    assert get(author="nobody")["items"] == []


# ------------------------------------------------------------------ profiles


def test_a_new_handle_goes_everywhere(ann, anon, entry):
    say(ann, entry)
    form = {"username": "anna", "firstName": "A", "lastName": "", "bio": ""}
    assert ann.patch("/profile", json=form).status_code == 200
    assert anon.get(f"/posts/{entry['code']}").json()["author"] == "anna"
    assert thread(anon, entry)[0]["author"] == "anna"
    assert anon.get("/profiles/ann").status_code == 404
    assert ann.get("/auth/me").json()["username"] == "anna"


def test_a_handle_in_another_case_is_still_yours(ann, bob):
    form = {"username": "ANN", "firstName": "A", "lastName": "", "bio": ""}
    assert ann.patch("/profile", json=form).json()["username"] == "ANN"
    assert bob.patch("/profile", json=form).status_code == 409
    # a refusal changes nothing
    assert bob.get("/auth/me").json()["username"] == "bob"


def test_nothing_private_in_a_profile(ann, anon):
    assert set(anon.get("/profiles/ann").json()) == {
        "username", "firstName", "lastName", "joined", "lastVisit", "avatar", "bio", "archive",
    }


@pytest.mark.parametrize(
    "data, kind",
    [
        (b"\x89PNG\r\n\x1a\nx", "image/png"), (b"\xff\xd8\xffx", "image/jpeg"), (b"GIF87ax", "image/gif"),
        (b"GIF89ax", "image/gif"), (b"RIFF\0\0\0\0WEBPx", "image/webp"), (b"", None), (b"RIFF\0\0\0\0WAVE", None),
        (b"<svg/>", None), (b"<!doctype html>", None), (b" \x89PNG\r\n\x1a\n", None),
    ],
)
def test_pictures_are_what_their_bytes_say(ann, anon, data, kind):
    r = ann.put("/profile/avatar", content=data, headers={"content-type": "image/png"})
    assert r.status_code == (200 if kind else 415)
    if kind:
        got = anon.get(r.json()["avatar"].removeprefix("/api"))
        assert (got.headers["content-type"], got.headers["x-content-type-options"]) == (kind, "nosniff")
        assert got.content == data


def test_a_new_picture_is_a_new_address(ann, anon):
    put = lambda data: ann.put("/profile/avatar", content=data).json()["avatar"].removeprefix("/api")  # noqa: E731
    first = put(b"GIF89a1")
    second = put(b"GIF89a2")
    assert first != second and anon.get(first).status_code == 404
    assert ann.delete("/profile/avatar").json()["avatar"] is None
    assert anon.get(second).status_code == 404
    # and one put back later is not mistaken for either
    assert put(b"GIF89a3") not in (first, second)


def test_an_account_nobody_has_claimed_is_shut(anon, db):
    db.add(User(handle="cy", first_name="Cy"))
    db.commit()
    for password in ("", "None", "correct horse"):
        assert anon.post("/auth/login", json={"handle": "cy", "password": password}).status_code == 401
    assert anon.get("/profiles/cy").status_code == 200


# ------------------------------------------------------------------ importing


def test_dates_in_the_samples():
    assert _moment("2026-09-26T07:44:00Z").isoformat() == "2026-09-26T07:44:00+00:00"
    assert _moment("2026-09-26").isoformat() == "2026-09-26T12:00:00+00:00"


def test_everything_in_the_samples_can_be_read(anon, db):
    from app.services import importing

    importing.run(db)
    page = anon.get("/posts?per=100").json()
    assert page["total"] == len(page["items"]) > 0
    for p in page["items"]:
        items = thread(anon, p)
        n = lambda cs: sum(1 + n(c["replies"]) for c in cs)  # noqa: E731
        assert n(items) == p["comments"]
        assert depth(items) <= blog.MAX_DEPTH
    for u in db.scalars(select(User)):
        assert TestClient(app).get(f"/profiles/{u.handle}").json()["archive"] == u.handle
