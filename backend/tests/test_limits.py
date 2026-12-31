"""How much one member may add. Lengths are tested where each kind of writing is."""

import pytest
from sqlalchemy import func, select, text

from app.core.limits import LIMITS
from app.models.tables import Alert, Problem, SubmissionOutput
from app.services import accounts, submissions

from .test_labs import FakeProject, ids, page
from .test_labs import fake as labs_fake  # noqa: F401
from .test_problems import FakeJudge, fake, seed, submission  # noqa: F401


@pytest.fixture
def pace(monkeypatch):
    """Sets how many of something there may be, so that a test need not make hundreds."""
    return lambda what, **spans: monkeypatch.setitem(LIMITS["pace"], what, spans)


def blog(client):
    return client.post("/posts", json={"title": "t", "body": "b"})


def test_a_day_s_entries_count_even_when_deleted_and_make_room_a_day_later(ann, bob, db, pace):
    pace("entries", day=2)
    code = blog(ann).json()["code"]
    assert ann.delete(f"/posts/{code}").status_code == 204
    assert blog(ann).status_code == 201
    r = blog(ann)
    assert (r.status_code, r.json()["detail"]) == (429, "2 entries a day is the most; try again later")
    # it is each member's own, and changing what is there is not adding to it
    assert blog(bob).status_code == 201
    assert ann.patch("/posts/b2", json={"title": "t", "body": "longer"}).status_code == 200

    db.execute(text("update posts set created_at = now() - interval '25 hours' where id = 1"))
    db.commit()
    assert blog(ann).status_code == 201


def test_who_runs_the_site_is_not_counted(ann, db, pace):
    pace("entries", day=1)
    db.execute(text("update users set operator = true"))
    db.commit()
    assert [blog(ann).status_code for _ in range(2)] == [201, 201]


def test_comments_are_counted_wherever_they_are(ann, bob, pace):
    pace("comments", minute=2)
    for code in ("b1", "b2"):
        blog(ann)
        assert bob.post(f"/posts/{code}/comments", json={"body": "x"}).status_code == 201
    r = bob.post("/posts/b1/comments", json={"body": "x"})
    assert (r.status_code, r.json()["detail"]) == (429, "that is a lot of comments at once; wait a minute")


def test_a_crowd_named_is_not_a_crowd_told(ann, bob, join, db, pace, monkeypatch):
    for handle in ("cat", "dan"):
        join(handle)
    monkeypatch.setitem(LIMITS, "mentions", 2)
    ann.post("/posts", json={"title": "t", "body": "@cat @bob @dan"})
    told = lambda: db.scalar(select(func.count()).select_from(Alert))  # noqa: E731
    assert told() == 2
    # the writing stands once a day's worth have been told, and tells nobody more
    pace("alerts", day=3)
    assert ann.post("/posts", json={"title": "t", "body": "@cat @bob"}).status_code == 201
    assert told() == 3


def test_submissions_are_counted_but_the_same_one_again_is_not_another(seed, ann, db, fake, pace):  # noqa: F811
    pace("submissions", minute=1)
    fake(FakeJudge([{"verdict": "AC"}] * 2, "AC"))
    first = submission()
    assert ann.post("/submissions", json=first).status_code == 200
    assert ann.post("/submissions", json=first).status_code == 200
    # with one a minute, it says how long is left of it
    db.execute(text("update submissions set at = now() - interval '20 seconds'"))
    db.commit()
    r = ann.post("/submissions", json=submission())
    assert r.status_code == 429
    assert r.json()["detail"] in [f"one submission a minute is the most; try again in {n} seconds" for n in (39, 40)]
    db.execute(text("update submissions set at = now() - interval '61 seconds'"))
    db.commit()
    assert ann.post("/submissions", json=submission()).status_code == 200


def test_long_outputs_are_kept_until_a_day_s_room_is_full(seed, ann, anon, db, fake, monkeypatch):  # noqa: F811
    monkeypatch.setitem(LIMITS, "outputBytesADay", 5000)
    seen = []
    for _ in range(2):
        judge = fake(FakeJudge([{"verdict": "WA", "output": "7" * 1024 + "\n…", "outputBytes": 3000}, {"verdict": "WA"}], "WA"))
        judge.outputs = ["7" * 3000, ""]
        seen.append(ann.post("/submissions", json=submission()).json()["id"])
    assert db.scalars(select(SubmissionOutput.submission_id)).all() == [int(seen[0])]
    # judged and shown all the same
    assert anon.get(f"/submissions/{seen[1]}/cases/1").json()["output"] == "7" * submissions.SHOWN


def test_new_problems_are_counted_and_publishing_one_again_is_not(ann, labs_fake, db, pace):  # noqa: F811
    pace("problems", day=1)
    project = labs_fake(FakeProject(*ids(db, "ann")))
    publish = lambda: ann.post("/labs/projects/p1/publish", json={"doc": page("tree.png"), "revision": 1})  # noqa: E731
    assert [publish().status_code for _ in range(2)] == [200, 200]
    db.execute(text("update problems set project_id = 'another'"))
    db.commit()
    project.install(db)
    assert publish().status_code == 429
    assert db.scalar(select(func.count()).select_from(Problem)) == 1


def test_changes_of_every_kind_are_counted_over_both_ways_in(ann, gql, monkeypatch):
    monkeypatch.setattr(accounts.changes, "limit", 2)
    assert ann.put("/posts/draft", json={"title": "", "body": "x"}).status_code == 200
    gql(ann, "saveDraft", input={"title": "", "body": "y"})
    assert ann.put("/posts/draft", json={"title": "", "body": "z"}).status_code == 429
    r = ann.post("/graphql", json={"query": "mutation { dropDraft }"})
    assert (r.status_code, r.json()["errors"][0]["extensions"]["status"]) == (429, 429)
    # reading goes on
    assert ann.get("/posts/draft").json()["body"] == "y"


def test_a_length_refused_is_said_in_plain_words_both_ways_in(ann, gql):
    title = "x" * (LIMITS["entry"]["title"] + 1)
    said = "title: at most 120 characters"
    assert ann.post("/posts", json={"title": title, "body": "b"}).json()["detail"] == said
    assert gql(ann, "publishPost", input={"title": title, "body": "b"}, error=422) == said


def test_accounts_from_one_address_are_counted_by_the_last_server_to_name_it(anon, monkeypatch):
    monkeypatch.setattr(accounts.joins, "limit", 1)

    def join(handle, address):
        form = {"handle": handle, "firstName": "A", "password": "correct horse"}
        return anon.post("/auth/signup", json=form, headers={"X-Forwarded-For": address} if address else {}).status_code

    assert join("a1", "9.9.9.9, 1.1.1.1") == 201
    # what a client says of itself comes first in the list, and is not believed
    assert join("a2", "8.8.8.8, 1.1.1.1") == 429
    assert join("a2", "2.2.2.2") == 201
    # with nothing in front, everybody would seem to be the web app
    assert [join("a3", ""), join("a4", "")] == [201, 201]


def test_everything_asked_for_is_counted_by_member_or_else_by_address(ann, bob, anon, gql, monkeypatch):
    monkeypatch.setattr(accounts.members, "limit", 3)
    monkeypatch.setattr(accounts.visitors, "limit", 3)
    accounts.members._counts.clear()
    at = lambda client, address="1.1.1.1": client.get("/problems", headers={"X-Forwarded-For": address})  # noqa: E731
    # both ways in are one count, and a member's is theirs wherever they are
    assert at(ann).status_code == 200
    r = ann.post("/graphql", json={"query": "{ problems { code } unread { alerts } }"})
    assert "errors" not in r.json()
    r = at(ann, "2.2.2.2")
    assert (r.status_code, r.json()["detail"]) == (
        429, "you have asked for a lot in the last minute; wait a minute, then try again")
    # members on the same network are not each other's
    assert at(bob).status_code == 200

    assert [at(anon).status_code for _ in range(4)] == [200, 200, 200, 429]
    assert at(anon).json()["detail"] == "a lot has been read from your network in the last minute; sign in, or wait a minute"
    assert at(anon, "2.2.2.2").status_code == 200
    # as it says, there is a way in from there
    form = {"handle": "ann", "password": "correct horse"}
    assert anon.post("/auth/login", json=form, headers={"X-Forwarded-For": "1.1.1.1"}).status_code == 200
    accounts.visitors._until = 0
    anon.cookies.clear()
    assert at(anon).status_code == 200
