from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text

from app.main import app
from app.models.tables import LoginSession, User
from app.services import accounts

FORM = {
    "handle": "ann",
    "firstName": "Ann",
    "lastName": "Lee",
    "password": "correct horse",
}


def test_sign_up_signs_in(anon, db):
    r = anon.post("/auth/signup", json=FORM)
    assert r.status_code == 201
    assert r.json()["username"] == "ann"
    assert "HttpOnly" in r.headers["set-cookie"] and "SameSite=lax" in r.headers["set-cookie"]
    assert anon.get("/auth/me").json()["username"] == "ann"
    # neither secret is kept as it was given
    user, session = db.scalar(select(User)), db.scalar(select(LoginSession))
    assert FORM["password"] not in user.password_hash
    assert session.token_hash != anon.cookies["aoj_session"]


@pytest.mark.parametrize("handle", ["ann", "ANN"])
def test_a_handle_is_taken_whatever_its_case(anon, db, handle):
    anon.post("/auth/signup", json=FORM)
    r = anon.post("/auth/signup", json={**FORM, "handle": handle, "password": "another horse"})
    assert r.status_code == 409 and r.json()["detail"] == "that handle is taken"
    # and whoever had it still does
    assert len(db.scalars(select(User)).all()) == 1
    assert anon.post("/auth/login", json={"handle": "ann", "password": FORM["password"]}).status_code == 200


def test_the_handle_of_a_sample_account_is_taken(anon, db):
    db.add(User(handle="sample", first_name="Sam"))
    db.commit()
    assert anon.post("/auth/signup", json={**FORM, "handle": "Sample"}).status_code == 409


def test_an_email_is_neither_needed_nor_kept(anon, db):
    assert anon.post("/auth/signup", json={**FORM, "email": "ann@x.test"}).status_code == 201
    assert db.scalar(select(User)).email is None
    r = anon.post("/auth/login", json={"handle": "ann@x.test", "password": FORM["password"]})
    assert r.status_code == 401 and r.json()["detail"] == "wrong handle or password"


def test_an_email_from_before_does_not_sign_in(ann, anon, db):
    db.scalar(select(User)).email = "ann@x.test"
    db.commit()
    r = anon.post("/auth/login", json={"handle": "ann@x.test", "password": FORM["password"]})
    assert r.status_code == 401


def test_two_people_need_only_different_handles(anon):
    for handle in ("ann", "bob"):
        assert anon.post("/auth/signup", json={**FORM, "handle": handle}).status_code == 201


@pytest.mark.parametrize(
    "change",
    [
        {"handle": "a"},
        {"handle": "a/b"},
        {"handle": "dot."},
        {"handle": "x" * 25},
        {"handle": ""},
        {"handle": "ann@example.test"},
        {"password": "short"},
        {"firstName": "  "},
        {"firstName": "nul\x00"},
    ],
)
def test_bad_sign_ups_say_why(anon, change):
    r = anon.post("/auth/signup", json={**FORM, **change})
    assert r.status_code == 422 and isinstance(r.json()["detail"], str)


@pytest.mark.parametrize("handle", ["ann", "ANN", " ann "])
def test_log_in_by_handle(anon, handle):
    anon.post("/auth/signup", json=FORM)
    anon.cookies.clear()
    r = anon.post("/auth/login", json={"handle": handle, "password": FORM["password"]})
    assert r.status_code == 200


def test_wrong_and_missing_accounts_read_the_same(anon):
    anon.post("/auth/signup", json=FORM)
    a = anon.post("/auth/login", json={"handle": "ann", "password": "wrong"})
    b = anon.post("/auth/login", json={"handle": "nobody", "password": "wrong"})
    assert a.status_code == b.status_code == 401 and a.json() == b.json()


def test_an_unclaimed_account_cannot_be_signed_in_to(anon, db):
    db.add(User(handle="sample", first_name="Sam"))
    db.commit()
    r = anon.post("/auth/login", json={"handle": "sample", "password": ""})
    assert r.status_code == 401


def test_guessing_is_slowed_down(anon):
    anon.post("/auth/signup", json=FORM)
    for _ in range(10):
        anon.post("/auth/login", json={"handle": "ann", "password": "wrong"})
    r = anon.post("/auth/login", json={"handle": "Ann", "password": FORM["password"]})
    assert r.status_code == 429


def test_log_out_ends_the_session_itself(anon):
    anon.post("/auth/signup", json=FORM)
    token = anon.cookies["aoj_session"]
    assert anon.post("/auth/logout").status_code == 204
    anon.cookies.set("aoj_session", token)
    assert anon.get("/auth/me").json() is None


def test_sessions_run_out(ann, db):
    for s in db.scalars(select(LoginSession)):
        s.expires_at = accounts.now() - timedelta(seconds=1)
    db.commit()
    assert ann.get("/auth/me").json() is None
    assert ann.post("/posts", json={"title": "t", "body": "b"}).status_code == 401


def test_a_new_password_signs_everything_out(ann, db):
    accounts.set_password(db, accounts.by_handle(db, "ann"), "another horse")
    assert ann.get("/auth/me").json() is None
    r = ann.post("/auth/login", json={"handle": "ann", "password": "another horse"})
    assert r.status_code == 200


def test_writes_from_another_site_are_refused(ann):
    post = {"title": "t", "body": "b"}
    bad = ann.post("/posts", json=post, headers={"origin": "https://evil.example"})
    good = ann.post("/posts", json=post, headers={"origin": "http://localhost:3000"})
    assert (bad.status_code, good.status_code) == (403, 201)


def test_getting_it_right_forgives_the_guesses(ann):
    tries = lambda n: [  # noqa: E731
        ann.post("/auth/login", json={"handle": "ann", "password": p}).status_code
        for p in ["wrong"] * n + ["correct horse"]
    ]
    for _ in range(3):
        assert tries(9)[-1] == 200


# ------------------------------------------------------------- strong passwords


@pytest.mark.parametrize(
    "password, said",
    [
        ("12345678", "top-10 common password"),
        ("password1", "common password"),
        ("asdfghjkl;", "rows of keys"),
        # the person's own handle and name are the first things tried
        ("leeann12", "names and surnames"),
    ],
)
def test_a_weak_password_is_refused_and_told_why(anon, db, password, said):
    r = anon.post("/auth/signup", json={**FORM, "password": password})
    assert r.status_code == 422
    assert r.json()["detail"].startswith("password: too easy to guess.")
    assert said in r.json()["detail"]
    assert db.scalar(select(User)) is None


def test_the_rest_of_a_long_password_is_not_read_but_counts(anon):
    long = "violin quarry plum " * 6
    assert anon.post("/auth/signup", json={**FORM, "password": long}).status_code == 201


# ----------------------------------------------------------------- handle check


def check(client, handle):
    r = client.get("/auth/handles", params={"handle": handle})
    assert r.status_code == 200
    return r.json()


def test_a_free_handle_is_available(anon):
    assert check(anon, "newcomer") == {"handle": "newcomer", "available": True, "reason": None}


@pytest.mark.parametrize("handle", ["ann", "ANN", " Ann "])
def test_a_handle_somebody_has_is_not(anon, ann, handle):
    found = check(anon, handle)
    assert found["available"] is False and found["reason"] == "that handle is taken"


def test_a_sample_persons_handle_is_not(anon, db):
    db.add(User(handle="Sample", first_name="Sam"))
    db.commit()
    assert check(anon, "sample")["available"] is False


@pytest.mark.parametrize("handle", ["a", "a b", "dot.", "x" * 25, "", "a\x00b"])
def test_a_handle_that_could_never_be_had_says_why(anon, handle):
    found = check(anon, handle)
    assert found["available"] is False and found["reason"].startswith("2 to 24 letters")


def test_your_own_handle_is_yours_to_keep(ann, anon):
    assert check(ann, "ANN")["available"] is True
    assert check(anon, "ann")["available"] is False


def test_the_check_is_a_look_up_the_index(db):
    plan = db.execute(
        text("explain select * from users where lower(handle) = 'ann'")
    ).scalars().all()
    assert any("uq_users_handle" in line for line in plan), plan


# ------------------------------------------------------------ changing password


NEW = "plum violin quarry"


def change(client, current, new):
    return client.put("/auth/password", json={"current": current, "new": new})


def test_changing_password(ann, join, anon):
    elsewhere = TestClient(app)
    assert elsewhere.post("/auth/login", json={"handle": "ann", "password": FORM["password"]}).status_code == 200
    r = change(ann, FORM["password"], NEW)
    assert r.status_code == 204
    # signed in here still, under a new token; signed out everywhere else
    assert ann.get("/auth/me").json()["username"] == "ann"
    assert elsewhere.get("/auth/me").json() is None
    assert anon.post("/auth/login", json={"handle": "ann", "password": FORM["password"]}).status_code == 401
    assert anon.post("/auth/login", json={"handle": "ann", "password": NEW}).status_code == 200


def test_a_wrong_current_password_changes_nothing(ann, anon):
    r = change(ann, "not it", NEW)
    assert r.status_code == 403 and r.json()["detail"] == "that is not your current password"
    assert ann.get("/auth/me").json()["username"] == "ann"
    assert anon.post("/auth/login", json={"handle": "ann", "password": FORM["password"]}).status_code == 200


def test_the_new_password_has_to_be_strong_and_new(ann):
    weak = change(ann, FORM["password"], "12345678")
    assert weak.status_code == 422 and weak.json()["detail"].startswith("password: too easy to guess.")
    same = change(ann, FORM["password"], FORM["password"])
    assert same.status_code == 422 and same.json()["detail"] == "new: that is the password you have"


def test_guessing_the_current_password_is_slowed_down(ann):
    for _ in range(10):
        change(ann, "wrong", NEW)
    assert change(ann, FORM["password"], NEW).status_code == 429


def test_changing_password_needs_somebody(anon):
    assert change(anon, "a", NEW).status_code == 401


# ------------------------------------------------------------------- last visit


def test_a_visit_is_written_down_once_in_a_while(ann, db):
    user = db.scalar(select(User))
    long_ago = accounts.now() - timedelta(hours=1)
    user.last_seen_at = long_ago
    db.commit()
    ann.get("/auth/me")
    db.expire_all()
    seen = db.scalar(select(User)).last_seen_at
    assert seen > long_ago + timedelta(minutes=59)
    # and not again for a while: no write for every request
    ann.get("/auth/me")
    db.expire_all()
    assert db.scalar(select(User)).last_seen_at == seen


def test_a_password_made_of_your_handle_is_weak_for_you_only(anon):
    form = {**FORM, "handle": "quarrytoad", "password": "quarrytoad7"}
    assert anon.post("/auth/signup", json=form).status_code == 422
    other = {**FORM, "handle": "someone", "password": "quarrytoad7"}
    assert anon.post("/auth/signup", json=other).status_code == 201


def test_signing_in_clears_some_of_the_expired_sessions_not_all(ann, anon, db, monkeypatch):
    monkeypatch.setattr(accounts, "SWEEP", 3)
    user = db.scalar(select(User))
    gone = accounts.now() - timedelta(days=1)
    db.add_all(LoginSession(token_hash=f"{i:064}", user_id=user.id, expires_at=gone) for i in range(5))
    db.commit()
    anon.post("/auth/login", json={"handle": "ann", "password": FORM["password"]})
    expired = select(func.count()).select_from(LoginSession).where(LoginSession.expires_at < accounts.now())
    assert db.scalar(expired) == 2
    anon.post("/auth/login", json={"handle": "ann", "password": FORM["password"]})
    assert db.scalar(expired) == 0
