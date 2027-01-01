"""Mentions offered as you type, alerts for what happens to you, and messages."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier, Event

import pytest
from sqlalchemy import func, select, text

from app.models.tables import Alert, Chat, Message
from app.core.db import SessionLocal
from app.services import inbox, profiles


def write(client, body, title="Hello"):
    r = client.post("/posts", json={"title": title, "body": body})
    assert r.status_code == 201, r.text
    return r.json()["code"]


def say(client, code, body, parent=None):
    r = client.post(f"/posts/{code}/comments", json={"body": body, "parent": parent})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def alerts(client):
    return [(a["kind"], a["actor"]["handle"]) for a in client.get("/inbox").json()["items"]]


def count(client):
    return client.get("/inbox/unread").json()


# ------------------------------------------------------------------- mentions


def test_handles_are_offered_as_they_are_typed(join, anon):
    for h in ("aryan", "arya", "ar.x", "ar_y", "bob"):
        join(h)
    assert [w["handle"] for w in anon.get("/users?q=ar").json()] == ["ar.x", "ar_y", "arya", "aryan"]
    assert [w["handle"] for w in anon.get("/users?q=ARYA").json()] == ["arya", "aryan"]
    # the exact one first
    assert anon.get("/users?q=arya").json()[0]["handle"] == "arya"


def test_user_search_can_request_more_than_mentions(join, anon, gql):
    for i in range(21):
        join(f"search{i:02}")
    assert len(gql(anon, "users", q="search")) == inbox.SUGGESTED
    assert len(gql(anon, "users", q="search", limit=20)) == 20
    for limit in (0, 21):
        gql(anon, "users", q="search", limit=limit, error=422)


def test_a_suggestion_says_who(join, anon):
    join("aryan")
    assert anon.get("/users?q=ary").json() == [
        {"handle": "aryan", "firstName": "Aryan", "lastName": "", "avatar": None}
    ]


def test_an_underscore_is_an_underscore(join, anon):
    join("a_b")
    join("axb")
    assert [w["handle"] for w in anon.get("/users?q=a_").json()] == ["a_b"]


def test_you_are_not_offered_to_yourself(join):
    me = join("aryan")
    join("arya")
    assert [w["handle"] for w in me.get("/users?q=ar").json()] == ["arya"]


def test_eight_at_most(join, anon):
    for i in range(10):
        join(f"user{i}")
    assert len(anon.get("/users?q=user").json()) == inbox.SUGGESTED


def test_an_at_alone_offers_the_first_few(join, anon):
    for h in ("zed", "bo", "al", "cy"):
        join(h)
    me = join("ann")
    assert [w["handle"] for w in anon.get("/users?q=").json()] == ["al", "ann", "bo", "cy", "zed"]
    assert [w["handle"] for w in anon.get("/users").json()] == ["al", "ann", "bo", "cy", "zed"]
    assert [w["handle"] for w in me.get("/users?q=").json()] == ["al", "bo", "cy", "zed"]


@pytest.mark.parametrize("q", ["a b", "a%", "x" * 25, "@ann"])
def test_a_bad_prefix(anon, q):
    assert anon.get("/users", params={"q": q}).status_code == 422


def test_suggestions_read_the_handle_index(ann, db):
    db.execute(text("set enable_seqscan = off"))
    plan = "\n".join(
        r[0]
        for r in db.execute(
            text("explain select id from users where lower(handle) like 'an%' order by lower(handle) limit 8")
        )
    )
    assert "uq_users_handle" in plan and "Sort" not in plan


# --------------------------------------------------------------------- alerts


def test_a_mention_in_an_entry(ann, bob, join):
    join("cy")
    write(ann, "Thanks @bob and @Cy, and @nobody, and @ann.")
    assert alerts(bob) == [("mention", "ann")]
    a = bob.get("/inbox").json()["items"][0]
    assert a["title"] == "Hello" and a["comment"] is None and a["read"] is False
    assert a["excerpt"].startswith("Thanks @bob")
    # nobody is alerted about their own words
    assert alerts(ann) == []


def test_an_edit_alerts_only_whoever_is_newly_named(ann, bob, join):
    cy = join("cy")
    code = write(ann, "Hi @bob")
    ann.patch(f"/posts/{code}", json={"title": "Hello", "body": "Hi @bob and @cy"})
    ann.patch(f"/posts/{code}", json={"title": "Hello", "body": "Hi @BOB and @cy!"})
    assert alerts(bob) == [("mention", "ann")]
    assert alerts(cy) == [("mention", "ann")]


def test_a_comment_on_your_entry(ann, bob):
    code = write(ann, "words")
    say(bob, code, "Nice.")
    a = ann.get("/inbox").json()["items"][0]
    assert (a["kind"], a["actor"]["handle"], a["excerpt"]) == ("comment", "bob", "Nice.")
    assert a["comment"] is not None and a["post"] == code
    # on your own entry, your own comment tells nobody
    say(ann, code, "Thanks.")
    assert len(alerts(ann)) == 1


def test_a_reply_to_you(ann, bob, join):
    cy = join("cy")
    code = write(ann, "words")
    first = say(bob, code, "First.")
    say(cy, code, "Agreed.", parent=first)
    assert alerts(bob) == [("reply", "cy")]
    # the entry's author hears of every comment under it
    assert alerts(ann) == [("comment", "cy"), ("comment", "bob")]


def test_one_alert_each_the_closest_reason(ann, bob):
    code = write(ann, "words")
    first = say(ann, code, "A note.")
    say(bob, code, "@ann yes.", parent=first)
    assert alerts(ann) == [("reply", "bob")]


def test_a_mention_in_a_comment(ann, bob, join):
    cy = join("cy")
    code = write(ann, "words")
    say(bob, code, "Ask @cy.")
    assert alerts(cy) == [("mention", "bob")]


def test_a_deep_reply_still_tells_the_one_answered(ann, bob, join, db):
    cy = join("cy")
    code = write(ann, "words")
    parent = say(bob, code, "0")
    for i in range(1, 13):
        parent = say(cy if i % 2 else bob, code, str(i), parent=parent)
    last_bob = parent  # the 12th, by bob
    say(cy, code, "deepest", parent=last_bob)
    assert alerts(bob)[0] == ("reply", "cy")
    assert bob.get("/inbox").json()["items"][0]["excerpt"] == "deepest"


def test_an_edited_comment_alerts_the_newly_named(ann, bob, join):
    cy = join("cy")
    code = write(ann, "words")
    c = bob.post(f"/posts/{code}/comments", json={"body": "hm"}).json()["id"]
    bob.patch(f"/comments/{c}", json={"body": "hm @cy"})
    bob.patch(f"/comments/{c}", json={"body": "hm @cy!"})
    assert alerts(cy) == [("mention", "bob")]


def test_deleted_writing_takes_its_alerts(ann, bob):
    code = write(ann, "@bob hi")
    c = say(bob, code, "hello")
    assert count(ann)["alerts"] == 1 and count(bob)["alerts"] == 1
    bob.delete(f"/comments/{c}")
    assert alerts(ann) == [] and count(ann)["alerts"] == 0
    ann.delete(f"/posts/{code}")
    assert alerts(bob) == [] and count(bob)["alerts"] == 0


def test_reading_up_to_what_was_shown(ann, bob):
    code = write(ann, "words")
    say(bob, code, "one")
    say(bob, code, "two")
    shown = ann.get("/inbox").json()["items"]
    say(bob, code, "three, after the reader looked")
    assert ann.post("/inbox/read", json={"upTo": shown[0]["id"]}).status_code == 204
    assert count(ann) == {"alerts": 1, "messages": 0, "approvals": 0}
    assert [a["read"] for a in ann.get("/inbox").json()["items"]] == [False, True, True]


def test_you_cannot_read_somebody_else_s(ann, bob):
    code = write(ann, "words")
    say(bob, code, "one")
    top = ann.get("/inbox").json()["items"][0]["id"]
    bob.post("/inbox/read", json={"upTo": top})
    assert count(ann)["alerts"] == 1


@pytest.mark.parametrize("bad", [{}, {"upTo": "x"}, {"upTo": "1" * 19}, {"upTo": -1}])
def test_a_bad_read(ann, bad):
    assert ann.post("/inbox/read", json=bad).status_code == 422


def test_alerts_come_a_page_at_a_time(ann, bob, monkeypatch):
    monkeypatch.setattr(inbox, "ALERTS_PER", 3)
    code = write(ann, "words")
    for i in range(7):
        say(bob, code, str(i))
    first = ann.get("/inbox").json()
    assert [a["excerpt"] for a in first["items"]] == ["6", "5", "4"] and first["more"]
    second = ann.get(f"/inbox?before={first['items'][-1]['id']}").json()
    assert [a["excerpt"] for a in second["items"]] == ["3", "2", "1"] and second["more"]
    third = ann.get(f"/inbox?before={second['items'][-1]['id']}").json()
    assert [a["excerpt"] for a in third["items"]] == ["0"] and not third["more"]


def test_the_count_stops_at_a_hundred(ann, bob, db):
    code = write(ann, "words")
    say(bob, code, "one")
    one = db.scalars(select(Alert)).one()
    db.execute(
        text(
            "insert into alerts (user_id, kind, actor_id, post_id, comment_id) "
            "select :u, 'comment', :a, :p, :c from generate_series(1, 150)"
        ),
        {"u": one.user_id, "a": one.actor_id, "p": one.post_id, "c": one.comment_id},
    )
    db.commit()
    assert count(ann)["alerts"] == inbox.COUNT_CAP


def test_a_long_excerpt_is_cut_at_a_word(ann, bob):
    code = write(ann, "words")
    say(bob, code, "word " * 200)
    e = ann.get("/inbox").json()["items"][0]["excerpt"]
    assert len(e) <= inbox.EXCERPT and e.endswith("word…")


def test_a_mention_quotes_the_paragraph_naming_you_as_written(ann, bob):
    write(ann, "An opening with $x^2$.\n\nThen *thanks* to @Bob,\nwho found it.\n\nThe end.")
    assert bob.get("/inbox").json()["items"][0]["excerpt"] == "Then *thanks* to @Bob,\nwho found it."


def test_strangers_have_no_inbox(anon):
    for path in ("/inbox", "/inbox/unread", "/messages", "/messages/ann"):
        assert anon.get(path).status_code == 401
    assert anon.post("/inbox/read", json={"upTo": "1"}).status_code == 401
    assert anon.post("/messages/ann", json={"body": "hi"}).status_code == 401


def test_the_inbox_reads_its_index(ann, db):
    db.execute(text("set enable_seqscan = off"))
    plan = "\n".join(
        r[0] for r in db.execute(text("explain select id from alerts where user_id = 1 order by id desc limit 31"))
    )
    assert "ix_alerts_user" in plan


# ------------------------------------------------------------------- messages


def test_a_conversation(ann, bob):
    r = ann.post("/messages/BOB", json={"body": "  hello  "})
    assert r.status_code == 201
    assert r.json()["mine"] is True and r.json()["body"] == "hello"
    bob.post("/messages/ann", json={"body": "hi back"})
    ann.post("/messages/bob", json={"body": "how are you"})

    page = bob.get("/messages/ann").json()
    assert page["peer"]["handle"] == "ann" and page["more"] is False
    assert [(m["body"], m["mine"]) for m in page["items"]] == [
        ("hello", False), ("hi back", True), ("how are you", False),
    ]


def test_the_list_of_conversations(ann, bob, join):
    cy = join("cy")
    ann.post("/messages/bob", json={"body": "one"})
    cy.post("/messages/ann", json={"body": "two"})
    got = ann.get("/messages").json()
    assert [(c["peer"]["handle"], c["last"]["body"], c["last"]["mine"], c["unread"]) for c in got] == [
        ("cy", "two", False, 1),
        ("bob", "one", True, 0),
    ]
    # written in again, it rises to the top
    ann.post("/messages/bob", json={"body": "three"})
    assert [c["peer"]["handle"] for c in ann.get("/messages").json()] == ["bob", "cy"]


def test_conversations_come_a_page_at_a_time(ann, bob, join, gql, monkeypatch):
    monkeypatch.setattr(inbox, "CHATS_PER", 2)
    for who in (bob, join("cat"), join("dan")):
        gql(who, "sendMessage", handle="ann", body="hi")
    first = gql(ann, "chats")
    second = gql(ann, "chats", before=first[-1]["last"]["id"])
    assert [[c["peer"]["handle"] for c in page] for page in (first, second)] == [["dan", "cat"], ["bob"]]


def test_unread_messages_count_until_opened(ann, bob):
    for body in ("a", "b", "c"):
        ann.post("/messages/bob", json={"body": body})
    assert count(bob) == {"alerts": 0, "messages": 3, "approvals": 0}
    assert count(ann) == {"alerts": 0, "messages": 0, "approvals": 0}
    bob.get("/messages/ann")
    assert count(bob)["messages"] == 0
    # answering does not make the other side's unread
    bob.post("/messages/ann", json={"body": "ok"})
    assert count(ann)["messages"] == 1


def test_an_older_page_does_not_read_the_conversation(ann, bob, monkeypatch):
    monkeypatch.setattr(inbox, "MESSAGES_PER", 2)
    for body in "abcde":
        ann.post("/messages/bob", json={"body": body})
    first = bob.get("/messages/ann").json()
    assert [m["body"] for m in first["items"]] == ["d", "e"] and first["more"]
    ann.post("/messages/bob", json={"body": "f"})
    older = bob.get(f"/messages/ann?before={first['items'][0]['id']}").json()
    assert [m["body"] for m in older["items"]] == ["b", "c"] and older["more"]
    assert count(bob)["messages"] == 1


def test_nobody_else_reads_a_conversation(ann, bob, join, db):
    cy = join("cy")
    ann.post("/messages/bob", json={"body": "secret"})
    assert cy.get("/messages/ann").json()["items"] == []
    assert cy.get("/messages").json() == []


def test_not_to_yourself(ann):
    r = ann.post("/messages/ann", json={"body": "hi"})
    assert r.status_code == 422 and r.json()["detail"] == "that is you"
    assert ann.get("/messages/ann").status_code == 422


def test_not_to_nobody(ann):
    assert ann.post("/messages/nobody", json={"body": "hi"}).status_code == 404
    assert ann.get("/messages/nobody").status_code == 404


@pytest.mark.parametrize("body", ["", "   ", "x" * 4001])
def test_a_bad_message(ann, bob, body):
    assert ann.post("/messages/bob", json={"body": body}).status_code == 422


def test_thirty_a_minute(ann, bob, join):
    cy = join("cy")
    for i in range(30):
        assert ann.post("/messages/bob" if i % 2 else "/messages/cy", json={"body": str(i)}).status_code == 201
    r = ann.post("/messages/bob", json={"body": "one more"})
    assert r.status_code == 429 and "wait a minute" in r.json()["detail"]
    # it is per sender
    assert bob.post("/messages/ann", json={"body": "hi"}).status_code == 201


def test_one_row_each_side(ann, bob, db):
    for _ in range(3):
        ann.post("/messages/bob", json={"body": "x"})
        bob.post("/messages/ann", json={"body": "y"})
    assert db.scalar(select(func.count()).select_from(Chat)) == 2
    assert db.scalar(select(func.count()).select_from(Message)) == 6


def test_a_conversation_reads_its_index(ann, db):
    db.execute(text("set enable_seqscan = off"))
    plan = "\n".join(
        r[0]
        for r in db.execute(
            text(
                "explain select id from messages where least(sender_id, recipient_id) = 1 "
                "and greatest(sender_id, recipient_id) = 2 order by id desc limit 51"
            )
        )
    )
    assert "ix_messages_pair" in plan and "Sort" not in plan


@pytest.mark.parametrize("opposite", [True, False])
def test_concurrent_sends_keep_both_messages_and_the_latest_preview(ann, bob, db, opposite):
    barrier = Barrier(2, timeout=60)

    def deliver(sender, recipient, body):
        with SessionLocal() as session:
            user = profiles.get(session, sender)
            barrier.wait()
            return inbox.send(session, user, recipient, body)

    with ThreadPoolExecutor(2) as workers:
        first = workers.submit(deliver, "ann", "bob", "a")
        sender, recipient = ("bob", "ann") if opposite else ("ann", "bob")
        second = workers.submit(deliver, sender, recipient, "b")
        messages = [first.result(), second.result()]
    for handle, unread in (("ann", int(opposite)), ("bob", 2 - int(opposite))):
        [chat] = inbox.chats(db, profiles.get(db, handle), None)
        assert int(chat.last.id) == max(int(m.id) for m in messages)
        assert chat.unread == unread


def test_arrival_during_first_read_remains_unread(ann, bob, db, monkeypatch):
    started = Event()
    lock = inbox._lock_pair

    def entering(session, left, right):
        if session is not db:
            started.set()
        lock(session, left, right)

    def incoming():
        with SessionLocal() as other:
            inbox.send(other, profiles.get(other, "bob"), "ann", "after opening")

    monkeypatch.setattr(inbox, "_lock_pair", entering)
    user = profiles.get(db, "ann")
    execute = db.execute
    with ThreadPoolExecutor(1) as pool:
        def before_clear(statement, *args, **kwargs):
            if getattr(statement, "is_update", False):
                pool.submit(incoming)
                assert started.wait(60)
            return execute(statement, *args, **kwargs)

        monkeypatch.setattr(db, "execute", before_clear)
        assert inbox.thread(db, user, "bob", None).items == []
    assert inbox.unread(db, user).messages == 1
