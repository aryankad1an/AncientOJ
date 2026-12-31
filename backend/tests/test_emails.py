"""A confirmed email, and the way back in when the password is forgotten."""

import logging
from datetime import timedelta

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import select, update

from app.core.config import settings
from app.models.tables import MailLink, User
from app.services import accounts, emails, mail

PASSWORD, NEW = "correct horse", "plum violin quarry"
MAIL = "ann@x.test"


@pytest.fixture
def post(monkeypatch):
    """What was mailed: to whom, and the token in its link."""
    sent = []

    def send(to, subject, before, link, after):
        page, token = link.split("#")
        sent.append((to, page.rsplit("/", 1)[1], token))

    monkeypatch.setattr(mail, "send", send)
    return sent


def give(client, email, password=PASSWORD):
    return client.put("/auth/email", json={"email": email, "password": password})


def confirm(client, token):
    return client.post("/auth/email/confirm", json={"token": token}).status_code


def forgot(client, who, **headers):
    r = client.post("/auth/forgot", json={"who": who}, headers=headers)
    return r.status_code, r.text


def reset(client, token, new=NEW):
    return client.post("/auth/reset", json={"token": token, "new": new})


def ban(db):
    db.execute(update(User).where(User.handle == "ann").values(banned_at=accounts.now()))
    db.commit()


def sign_in(client, password):
    return client.post("/auth/login", json={"handle": "ann", "password": password}).status_code


@pytest.fixture
def known(ann, post):
    """ann, with an email that is confirmed."""
    assert give(ann, MAIL).status_code == 200
    assert confirm(ann, post.pop()[2]) == 204
    return ann


def mine(client):
    me = client.get("/auth/me").json()
    return me["email"], me["newEmail"]


def test_an_email_counts_once_its_link_is_opened_wherever_that_is(anon, stranger, post, db):
    r = anon.post("/auth/signup", json={"handle": "ann", "firstName": "Ann", "password": PASSWORD, "email": MAIL})
    assert r.status_code == 201 and mine(anon) == (None, MAIL)
    [(to, page, token)] = post
    assert (to, page) == (MAIL, "confirm")
    assert db.scalar(select(MailLink)).token_hash != token
    assert stranger.post("/auth/link", json={"token": token}).json() == {
        "kind": "confirm", "handle": "ann", "email": MAIL}
    # not confirmed, it is no way in
    forgot(stranger, "ann")
    assert len(post) == 1
    assert confirm(stranger, token) == 204
    assert mine(anon) == (MAIL, None)
    # good for one use, and never for the other kind
    assert confirm(stranger, token) == 404


@pytest.fixture
def stranger(anon):
    """A browser nobody has signed in with."""
    return type(anon)(anon.app)


def test_an_account_is_made_though_no_more_mail_can_be_sent(anon, post, monkeypatch):
    monkeypatch.setattr(emails.confirmations, "limit", 0)
    r = anon.post("/auth/signup", json={"handle": "ann", "firstName": "Ann", "password": PASSWORD, "email": MAIL})
    assert r.status_code == 201 and not post
    assert anon.post("/auth/email/link").status_code == 429
    monkeypatch.setattr(emails.confirmations, "limit", 1)
    assert anon.post("/auth/email/link").status_code == 204 and post[0][0] == MAIL


@pytest.mark.parametrize("email", ["ann", "ann@x", "a b@x.test", "Ann <ann@x.test>", "ann@x.test,bob@x.test"])
def test_what_is_no_address_is_refused(ann, post, email):
    assert give(ann, email).status_code == 422 and not post


def test_changing_the_email_takes_the_password_and_keeps_the_old_one_until_the_new_is_confirmed(known, post):
    assert give(known, "thief@x.test", "a guess").status_code == 403
    assert mine(known) == (MAIL, None) and not post
    assert give(known, "new@x.test").status_code == 200
    assert give(known, "newer@x.test").status_code == 200
    assert mine(known) == (MAIL, "newer@x.test")
    forgot(known, "ann")
    first, second, way_back = post
    assert way_back[:2] == (MAIL, "reset")
    # only the latest address given can still be confirmed, and then the old one has no way in left
    assert confirm(known, first[2]) == 404
    assert confirm(known, second[2]) == 204
    assert mine(known) == ("newer@x.test", None)
    assert reset(known, way_back[2]).status_code == 404


def test_an_email_can_be_taken_off(known, post):
    forgot(known, "ann")
    assert give(known, "").status_code == 200
    assert mine(known) == (None, None)
    assert reset(known, post.pop()[2]).status_code == 404
    forgot(known, "ann")
    assert not post


def test_an_email_is_one_account_s_and_only_its_reader_learns_so(known, bob, post):
    r = give(bob, MAIL.upper())
    assert r.status_code == 200 and post[0][0] == MAIL.upper()
    assert confirm(bob, post[0][2]) == 409
    assert mine(bob) == (None, MAIL.upper()) and mine(known) == (MAIL, None)


def test_nobody_else_is_shown_an_email(known, anon, bob):
    for client in (anon, bob):
        assert "mail" not in client.get("/profiles/ann").text.lower()


# ---------------------------------------------------------- a forgotten password


@pytest.mark.parametrize("who", ["ann", "ANN", " Ann@X.test "])
def test_a_forgotten_password_is_replaced_through_the_mail(known, stranger, post, who):
    assert forgot(stranger, who) == (204, "")
    [(to, page, token)] = post
    assert (to, page) == (MAIL, "reset")
    assert confirm(stranger, token) == 404
    # one too easy to guess is refused, and the link is still good
    assert reset(stranger, token, "12345678").status_code == 422
    r = reset(stranger, token)
    assert r.status_code == 200 and r.json()["username"] == "ann"
    # signed in here, and out everywhere else
    assert stranger.get("/auth/me").json()["username"] == "ann"
    assert known.get("/auth/me").json() is None
    assert sign_in(known, PASSWORD) == 401 and sign_in(known, NEW) == 200
    assert reset(stranger, token, "another horse entirely").status_code == 404


def test_the_answer_never_says_who_there_is(known, bob, stranger, post):
    # bob has no email, and nobody the last two
    answers = {forgot(stranger, who) for who in ("ann", MAIL, "bob", "nobody", "nobody@x.test")}
    assert answers == {(204, "")}
    assert [to for to, *_ in post] == [MAIL, MAIL]


@pytest.mark.parametrize(("kind", "lasts"), [("reset", timedelta(minutes=30)), ("confirm", timedelta(days=1))])
def test_a_link_runs_out(known, stranger, post, db, kind, lasts):
    forgot(stranger, "ann") if kind == "reset" else give(known, "new@x.test")
    token = post.pop()[2]
    use = (lambda: reset(stranger, token).status_code) if kind == "reset" else (lambda: confirm(stranger, token))
    left = db.scalar(select(MailLink.expires_at)) - accounts.now()
    assert lasts - timedelta(minutes=1) < left <= lasts
    db.execute(update(MailLink).values(expires_at=accounts.now() - timedelta(seconds=1)))
    db.commit()
    assert use() == 404


def test_a_new_password_ends_the_links_mailed_before_it(known, stranger, post):
    forgot(stranger, "ann")
    known.put("/auth/password", json={"current": PASSWORD, "new": NEW})
    assert reset(stranger, post.pop()[2], "another horse entirely").status_code == 404


def test_one_account_is_mailed_a_few_links_an_hour_and_every_one_works(known, stranger, post):
    # asking again and again for somebody else does not end the link they have
    assert {forgot(stranger, "ann") for _ in range(5)} == {(204, "")}
    assert len(post) == 3
    assert reset(stranger, post[0][2]).status_code == 200


def test_one_network_asks_for_only_so_much_mail(known, stranger, post, monkeypatch):
    monkeypatch.setattr(emails.askers, "limit", 2)
    asked = [forgot(stranger, f"nobody{n}", **{"X-Forwarded-For": "1.1.1.1"})[0] for n in range(3)]
    assert asked == [204, 204, 429]
    assert forgot(stranger, "ann", **{"X-Forwarded-For": "2.2.2.2"})[0] == 204 and post


def test_a_person_who_cannot_sign_in_is_mailed_no_way_to(anon, post, db):
    db.add(User(handle="sample", first_name="Sam", email="sam@x.test"))
    db.commit()
    forgot(anon, "sample")
    assert not post


def test_guessing_before_the_reset_does_not_keep_you_out_after_it(known, post):
    for _ in range(10):
        sign_in(known, "wrong")
    assert sign_in(known, PASSWORD) == 429
    forgot(known, "ann")
    reset(known, post.pop()[2])
    assert sign_in(known, NEW) == 200


# ------------------------------------------------------------------- sending it


def test_mail_goes_to_resend_and_a_failure_is_logged_without_the_address(monkeypatch, caplog):
    asked = []

    def answer(url, *, headers, json, timeout):
        asked.append((url, headers, json))
        return httpx.Response(403, json={"message": f"{MAIL} is no good"})

    monkeypatch.setattr(httpx, "post", answer)
    monkeypatch.setattr(settings, "resend_api_key", SecretStr("re_test"))
    mail.send(MAIL, "Subject", "Before <b>", "http://site/reset#token", "After")
    [(url, headers, said)] = asked
    assert url == mail.RESEND and headers == {"Authorization": "Bearer re_test"}
    assert said["to"] == [MAIL] and "http://site/reset#token" in said["text"]
    assert 'href="http://site/reset#token"' in said["html"] and "<b>" not in said["html"]
    assert "403" in caplog.text and MAIL not in caplog.text and "token" not in caplog.text


@pytest.mark.parametrize("live", [False, True])
def test_with_no_key_a_link_is_logged_except_on_a_live_site(monkeypatch, caplog, live):
    monkeypatch.setattr(settings, "cookie_secure", live)
    with caplog.at_level(logging.WARNING):
        mail.send(MAIL, "Subject", "Before", "http://site/reset#token", "After")
    assert ("reset#token" in caplog.text) is not live
    assert ("RESEND_API_KEY is not set" in caplog.text) is live


def test_a_banned_account_is_mailed_no_way_back_in(known, anon, post, db):
    ban(db)
    assert forgot(anon, "ann")[0] == 204
    assert post == []
