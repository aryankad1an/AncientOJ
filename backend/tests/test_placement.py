"""Operators put entries on the home page and pin them there, from the site."""

import pytest
from sqlalchemy import select, text, update

from app.models.tables import Post, User


@pytest.fixture
def op(join, db):
    """Somebody signed in who is an operator."""
    client = join("opal")
    db.execute(update(User).where(User.handle == "opal").values(operator=True))
    db.commit()
    return client


def write(client, title):
    return client.post("/posts", json={"title": title, "body": "words"}).json()["code"]


def place(client, code, home, pinned=False):
    return client.put(f"/posts/{code}/placement", json={"home": home, "pinned": pinned})


def home(client):
    return [(p["title"], p["pinned"]) for p in client.get("/posts?featured=true").json()["items"]]


def test_only_you_learn_that_you_are_an_operator(op, anon):
    assert op.get("/auth/me").json()["operator"] is True
    assert op.patch("/profile", json={"username": "opal", "firstName": "Opal", "lastName": "", "bio": ""}).json()["operator"] is True
    assert "operator" not in anon.get("/profiles/opal").json()
    # nor when they look themselves up the way anybody would
    assert "operator" not in op.get("/profiles/opal").json()


def test_nobody_else_is_one(ann):
    assert ann.get("/auth/me").json()["operator"] is False


def test_an_operator_puts_an_entry_on_the_home_page_and_takes_it_off(op, entry, anon):
    r = place(op, entry["code"], True)
    assert r.status_code == 200
    assert r.json()["featured"] is True and r.json()["pinned"] is False
    assert home(anon) == [("Hello", False)]
    assert place(op, entry["code"], False).json()["featured"] is False
    assert home(anon) == []


def test_pins_head_the_home_page_latest_pin_first(op, ann, anon):
    old, mid, new = (write(ann, t) for t in ("old", "mid", "new"))
    for c in (old, mid, new):
        place(op, c, True)
    assert [t for t, _ in home(anon)] == ["new", "mid", "old"]

    place(op, old, True, pinned=True)
    place(op, mid, True, pinned=True)
    assert home(anon) == [("mid", True), ("old", True), ("new", False)]

    # pinned again, a pin keeps its place
    place(op, old, True, pinned=True)
    assert [t for t, _ in home(anon)] == ["mid", "old", "new"]

    place(op, mid, True)
    assert home(anon) == [("old", True), ("new", False), ("mid", False)]


def test_pins_lead_whatever_the_order(op, ann, anon):
    first, second = write(ann, "first"), write(ann, "second")
    place(op, second, True)
    place(op, first, True, pinned=True)
    for sort in ("newest", "oldest", "top"):
        got = anon.get(f"/posts?featured=true&sort={sort}").json()["items"]
        assert got[0]["title"] == "first", sort


def test_pins_lead_the_first_page_only(op, ann, anon):
    codes = [write(ann, f"e{i}") for i in range(5)]
    for c in codes:
        place(op, c, True)
    place(op, codes[0], True, pinned=True)
    page = lambda n: [p["title"] for p in anon.get(f"/posts?featured=true&per=2&page={n}").json()["items"]]  # noqa: E731
    assert page(1) == ["e0", "e4"]
    assert page(2) == ["e3", "e2"]
    assert page(3) == ["e1"]


def test_pinning_puts_it_on_the_home_page(op, entry, anon):
    r = place(op, entry["code"], False, pinned=True).json()
    assert r["featured"] is True and r["pinned"] is True
    assert home(anon) == [("Hello", True)]


def test_taking_it_off_unpins_it(op, entry, anon, db):
    place(op, entry["code"], True, pinned=True)
    assert place(op, entry["code"], False).json()["pinned"] is False
    assert db.scalar(select(Post.pinned_at)) is None
    # put back, it comes back unpinned
    assert place(op, entry["code"], True).json()["pinned"] is False


def test_the_blog_list_is_not_reordered_by_pins(op, ann, anon):
    first = write(ann, "first")
    write(ann, "second")
    place(op, first, True, pinned=True)
    assert [p["title"] for p in anon.get("/posts").json()["items"]] == ["second", "first"]


def test_an_entry_reads_as_pinned(op, entry, anon):
    place(op, entry["code"], True, pinned=True)
    assert anon.get(f"/posts/{entry['code']}").json()["pinned"] is True


def test_an_author_cannot_feature_their_own(ann, entry, anon):
    r = place(ann, entry["code"], True, pinned=True)
    assert r.status_code == 403 and r.json()["detail"] == "only an operator can do that"
    assert home(anon) == []


def test_a_stranger_cannot(anon, entry):
    assert place(anon, entry["code"], True).status_code == 401


def test_no_such_entry(op):
    assert place(op, "AOJ-B999", True).status_code == 404


def test_a_deleted_entry_cannot_be_placed(op, ann, entry):
    ann.delete(f"/posts/{entry['code']}")
    assert place(op, entry["code"], True).status_code == 404


def test_a_deleted_pin_leaves_the_home_page(op, ann, entry, anon):
    place(op, entry["code"], True, pinned=True)
    ann.delete(f"/posts/{entry['code']}")
    assert home(anon) == []


@pytest.mark.parametrize("bad", [{}, {"home": "maybe"}, {"home": True, "pinned": "x"}])
def test_a_bad_placement(op, entry, bad):
    assert op.put(f"/posts/{entry['code']}/placement", json=bad).status_code == 422


def test_the_database_will_not_hold_a_pin_off_the_home_page(op, entry, db):
    place(op, entry["code"], True, pinned=True)
    with pytest.raises(Exception, match="ck_posts_pinned_featured"):
        db.execute(text("update posts set featured = false"))
        db.commit()
    db.rollback()


def test_the_home_page_reads_its_index(op, entry, db):
    place(op, entry["code"], True, pinned=True)
    db.execute(text("set enable_seqscan = off"))
    plan = "\n".join(
        r[0]
        for r in db.execute(
            text(
                "explain select id from posts where featured and deleted_at is null "
                "order by pinned_at desc nulls last, created_at desc limit 20"
            )
        )
    )
    assert "ix_posts_home" in plan
