"""What an operator can do about somebody: delete their writing, ban them, or both at once."""

import pytest
from sqlalchemy import func, select, update

from app.models.tables import Problem, User


@pytest.fixture
def op(join, db):
    client = join("opal")
    db.execute(update(User).where(User.handle == "opal").values(operator=True))
    db.commit()
    return client


def ban(client, handle="ann", erase=False):
    return client.put(f"/profiles/{handle}/ban", json={"erase": erase})


def sign_in(client, password="correct horse"):
    r = client.post("/auth/login", json={"handle": "ann", "password": password})
    return r.status_code, r.json().get("detail")


def write(client, title="Hello"):
    return client.post("/posts", json={"title": title, "body": "Words."}).json()["code"]


def say(client, code, body="A remark."):
    return client.post(f"/posts/{code}/comments", json={"body": body, "parent": None}).json()["id"]


def test_an_operator_deletes_what_somebody_wrote_and_changes_none_of_it(op, ann, bob, anon):
    code = write(ann)
    remark = say(ann, code)
    assert bob.delete(f"/comments/{remark}").status_code == bob.delete(f"/posts/{code}").status_code == 403
    assert op.patch(f"/comments/{remark}", json={"body": "Mine."}).status_code == 403
    assert op.patch(f"/posts/{code}", json={"title": "Mine", "body": "Mine."}).status_code == 403
    assert op.delete(f"/comments/{remark}").status_code == op.delete(f"/posts/{code}").status_code == 204
    assert anon.get(f"/posts/{code}").status_code == 404


def test_a_ban_signs_somebody_out_and_keeps_them_out_until_it_is_lifted(op, ann, anon, gql):
    code = write(ann)
    assert gql(op, "banUser", handle="Ann", erase=False)["banned"] is True
    assert ann.get("/auth/me").json() is None
    assert sign_in(anon) == (403, "this account is banned")
    # whoever does not have the password is told what they would be of any account
    assert sign_in(anon, "wrong horse")[0] == 401
    # what they wrote stays, and they are no longer offered to be written to
    assert anon.get(f"/posts/{code}").status_code == 200
    assert anon.get("/profiles/ann").json()["banned"] is True
    assert op.get("/users", params={"q": "ann"}).json() == []
    assert gql(op, "liftBan", handle="ann")["banned"] is False
    assert sign_in(anon)[0] == 200


def test_only_an_operator_bans_and_no_operator_is_banned(op, ann, bob, anon):
    assert ban(anon, "bob").status_code == 401
    assert ban(ann, "bob").status_code == ann.delete("/profiles/bob/ban").status_code == 403
    assert ban(op, "nobody").status_code == 404
    assert ban(op, "opal").status_code == 409
    assert op.get("/auth/me").json()["username"] == "opal" and bob.get("/auth/me").json()["username"] == "bob"


def test_erasing_takes_down_what_others_could_see_and_nothing_of_theirs(op, ann, bob, anon):
    mine, his = write(ann), write(bob)
    say(ann, his)
    kept = say(bob, his, "His own.")
    ann.put(f"/posts/{his}/vote", json={"value": 1})
    ann.patch("/profile", json={"username": "ann", "firstName": "Ann", "lastName": "", "bio": "buy this"})
    ann.post("/messages/bob", json={"body": "spam"})
    bob.post("/messages/ann", json={"body": "stop"})
    ann.post("/messages/bob", json={"body": "more spam"})
    ann.post("/messages/opal", json={"body": "spam"})
    # banned first, then erased: the second works on somebody who is out already
    assert ban(op).status_code == ban(op, erase=True).status_code == 200

    assert anon.get(f"/posts/{mine}").status_code == 404
    assert [c["id"] for c in anon.get(f"/posts/{his}/comments").json() if not c["deleted"]] == [kept]
    assert anon.get(f"/posts/{his}").json()["up"] == 0
    assert anon.get("/profiles/ann").json()["bio"] == ""
    assert bob.get("/inbox").json()["items"] == []
    assert [(c["last"]["body"], c["unread"]) for c in bob.get("/messages").json()] == [("stop", 0)]
    assert [m["body"] for m in bob.get("/messages/ann").json()["items"]] == ["stop"]
    assert op.get("/messages").json() == []
    assert bob.get("/inbox/unread").json()["messages"] == 0


def test_erasing_takes_out_the_problems_they_made_and_leaves_the_site_s_own(op, ann, db, anon):
    whose = db.scalar(select(User.id).where(User.handle == "ann"))
    for n, source in ((1, "labs"), (2, "seed")):
        db.add(Problem(id=n, code=f"AOJ-P00{n}", title="Sum", author_id=whose, source=source, approved=True, added=func.current_date(),
                       time_ms=1000, memory_mb=256, checker={"kind": "tokens"}, doc={}))
    db.commit()
    ban(op, erase=True)
    assert [p["code"] for p in anon.get("/problems").json()] == ["AOJ-P002"]
