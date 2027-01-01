"""The problemset: problems kept and served, and solutions judged through the API."""

import json
import threading
import time
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError, OperationalError

from app import cli
from app.core.config import settings
from app.core.errors import Refusal
from app.main import app
from app.models.tables import Problem, ProblemTest, ProblemVersion, Submission, User
from app.services import judging, problems, seeded, setters, submissions, testgen
from app.services.runs import runs
from app.services.turns import Turns, turns

PEOPLE = {
    "items": [
        {"handle": "cy", "name": "Cy Twombly", "joined": "2026-01-14", "blurb": "Sets."},
        {"handle": "di", "name": "Di", "joined": "2026-01-15", "blurb": "Also sets.",
         "lastVisit": "2026-02-01"},
    ]
}


def doc(code, checker="tokens", samples=(("1", "1 2", "3"),)):
    return {
        "code": code,
        "origin": [],
        "limits": {"timeMs": 1000, "memoryMb": 64},
        "checker": {"kind": checker} if checker != "float" else {"kind": "float", "eps": "1e-6"},
        "statement": [{"k": "p", "s": [{"t": "Add."}]}],
        "input": [],
        "output": [],
        "samples": [{"id": i, "input": a, "output": b} for i, a, b in samples],
    }


def row(code, **more):
    return {
        "code": code, "title": f"Problem {code}", "tags": ["math"],
        "author": "cy", "coauthors": [], "org": None, "added": "2026-01-20", "solved": 3, "acceptance": 50,
        **more,
    }


@pytest.fixture
def seed(tmp_path, db, monkeypatch):
    """Three problems: two samples on P001, a float checker on P002, no tests on P003.
    Nothing is made for them unless a test gives `testgen` makers of its own."""

    monkeypatch.setattr(testgen, "MAKERS", {})

    (tmp_path / "people.json").write_text(json.dumps(PEOPLE))

    def write(rows=None, **docs):
        rows = rows or [row(c) for c in docs]
        (tmp_path / "problems.json").write_text(json.dumps(rows))
        (tmp_path / "statements.json").write_text(json.dumps(docs))
        return problems.load_seed(db, tmp_path)

    write(
        **{
            "AOJ-P002": doc("AOJ-P002", "float"),
            "AOJ-P001": doc("AOJ-P001", samples=(("1", "1 2", "3"), ("2", "2 2", "4"))),
            "AOJ-P003": doc("AOJ-P003", samples=()),
        }
    )
    return write


def stored(db, code):
    db.expire_all()
    return [
        (t.position, t.sample, t.name, t.input)
        for t in problems.tests_of(db, problems.find(db, code, None))
    ]


def test_samples_become_tests_and_a_reload_keeps_tests_added_by_hand(seed, db, tmp_path):
    hidden = tmp_path / "hidden"
    hidden.mkdir()
    for name, inp in (("10", "9 9"), ("2", "5 5")):
        (hidden / f"{name}.in").write_text(inp)
        (hidden / f"{name}.ans").write_text("x")
    assert problems.add_tests(db, "p001", hidden) == 2
    assert stored(db, "AOJ-P001") == [
        (1, True, "1", "1 2"), (2, True, "2", "2 2"), (3, False, "2", "5 5"), (4, False, "10", "9 9"),
    ]

    seed(**{"AOJ-P001": doc("AOJ-P001", samples=(("1", "7 7", "14"),))})
    assert stored(db, "AOJ-P001") == [
        (1, True, "1", "7 7"), (2, False, "2", "5 5"), (3, False, "10", "9 9"),
    ]


def test_made_tests_follow_the_samples_and_are_made_again_only_for_a_new_version(
    seed, db, tmp_path, monkeypatch
):
    calls = []

    def make(rng):
        calls.append(1)
        yield "4 4", "8"
        yield "6 1", "7"

    monkeypatch.setattr(testgen, "MAKERS", {"AOJ-P001": make})
    hand = tmp_path / "hand"
    hand.mkdir()
    (hand / "h.in").write_text("0 0")
    (hand / "h.ans").write_text("0")
    problems.add_tests(db, "p001", hand)

    again = {"AOJ-P001": doc("AOJ-P001")}
    seed(**again)
    assert stored(db, "AOJ-P001") == [
        (1, True, "1", "1 2"), (2, False, testgen.name(1), "4 4"), (3, False, testgen.name(2), "6 1"), (4, False, "h", "0 0"),
    ]
    seed(**again)
    assert len(calls) == 1 and len(stored(db, "AOJ-P001")) == 4

    monkeypatch.setattr(testgen, "VERSION", 99)
    seed(**again)
    assert len(calls) == 2
    assert [name for _, _, name, _ in stored(db, "AOJ-P001")] == ["1", "g99-01", "g99-02", "h"]


def test_a_problem_the_seed_no_longer_has_goes_with_its_tests(seed, db, anon):
    seed(**{"AOJ-P002": doc("AOJ-P002", "float")})
    assert [p["code"] for p in anon.get("/problems").json()] == ["AOJ-P002"]
    assert db.scalar(select(func.count()).select_from(ProblemTest)) == 1


def test_an_input_without_its_answer_adds_nothing(seed, db, tmp_path):
    (tmp_path / "1.in").write_text("1 1")
    with pytest.raises(problems.Unprocessable, match="1.in has no 1.ans"):
        problems.add_tests(db, "AOJ-P001", tmp_path)
    assert len(stored(db, "AOJ-P001")) == 2


def test_the_list_is_every_problem_in_code_order(seed, anon):
    got = anon.get("/problems").json()
    assert [p["code"] for p in got] == ["AOJ-P001", "AOJ-P002", "AOJ-P003"]
    # what was in the problemset before Labs is approved by being there
    assert got[0] == {**row("AOJ-P001"), "approved": True, "waiting": False, "withdrawn": False}


def test_the_problemset_is_a_page_at_a_time(seed, anon, gql):
    first = gql(anon, "problemset", page=1, per=2)
    assert [p["code"] for p in first["items"]] == ["AOJ-P001", "AOJ-P002"]
    assert (first["page"], first["pages"], first["total"], first["waiting"]) == (1, 2, 3, False)
    assert first["authors"] == [{"handle": "cy", "count": 3}]
    assert first["orgs"] == [{"name": "none", "count": 3}]
    second = gql(anon, "problemset", page=2, per=2)
    assert [p["code"] for p in second["items"]] == ["AOJ-P003"]
    assert gql(anon, "problemset", page=9, per=2)["page"] == 2
    found = gql(anon, "problemset", q="P002", page=1, per=20)
    assert [p["code"] for p in found["items"]] == ["AOJ-P002"]
    titled = gql(anon, "problemset", sort="title", dir="desc", page=1, per=20)
    assert [p["title"] for p in titled["items"]] == ["Problem AOJ-P003", "Problem AOJ-P002", "Problem AOJ-P001"]
    gql(anon, "problemset", per=101, error=422)


def codes(page):
    return [p["code"] for p in page["items"]]


def catalog(seed):
    """Four approved problems: two authors, two orgs, distinct titles, counts and dates."""
    rows = [
        row("AOJ-P001", title="Sum", author="cy", org=None, solved=3, acceptance=50, added="2026-01-20"),
        row("AOJ-P002", title="Three Piles", author="cy", org="first", solved=10, acceptance=80, added="2026-02-01"),
        row("AOJ-P003", title="Even Rearrangement", author="di", org=None, solved=1, acceptance=20, added="2026-01-10"),
        row("AOJ-P004", title="Zebra Paths", author="di", org="first", solved=7, acceptance=40, added="2026-03-01"),
    ]
    seed(rows, **{r["code"]: doc(r["code"]) for r in rows})
    return rows


@pytest.mark.parametrize(
    ("asked", "found"),
    [
        ({"q": "piles"}, ["AOJ-P002"]),
        ({"q": "P003"}, ["AOJ-P003"]),
        ({"q": "three piles"}, ["AOJ-P002"]),
        ({"q": "ZEBRA"}, ["AOJ-P004"]),
        ({"q": "missing"}, []),
        ({"org": "none"}, ["AOJ-P001", "AOJ-P003"]),
        ({"org": "first"}, ["AOJ-P002", "AOJ-P004"]),
        ({"org": "gone"}, []),
        ({"author": "cy"}, ["AOJ-P001", "AOJ-P002"]),
        ({"author": "di"}, ["AOJ-P003", "AOJ-P004"]),
        ({"author": "nobody"}, []),
        ({"q": "piles", "org": "first"}, ["AOJ-P002"]),
        ({"author": "di", "org": "none"}, ["AOJ-P003"]),
        ({"q": "piles", "author": "cy", "org": "first"}, ["AOJ-P002"]),
        ({"q": "sum", "author": "di"}, []),
        ({"org": "first", "sort": "title"}, ["AOJ-P002", "AOJ-P004"]),
        ({"author": "di", "sort": "solved"}, ["AOJ-P004", "AOJ-P003"]),
        ({"q": "a", "org": "none", "author": "cy", "sort": "added", "dir": "asc"}, ["AOJ-P001"]),
    ],
)
def test_the_problemset_answers_each_filter_the_list_offers(seed, anon, gql, asked, found):
    catalog(seed)
    page = gql(anon, "problemset", page=1, per=20, **asked)
    assert codes(page) == found
    assert page["total"] == len(found)
    # facets stay those of every problem the reader can see, not of this page
    assert page["authors"] == [{"handle": "cy", "count": 2}, {"handle": "di", "count": 2}]
    assert page["orgs"] == [{"name": "first", "count": 2}, {"name": "none", "count": 2}]


@pytest.mark.parametrize(
    ("sort", "direction", "found"),
    [
        ("code", "asc", ["AOJ-P001", "AOJ-P002", "AOJ-P003", "AOJ-P004"]),
        ("code", "desc", ["AOJ-P004", "AOJ-P003", "AOJ-P002", "AOJ-P001"]),
        ("title", "asc", ["AOJ-P003", "AOJ-P001", "AOJ-P002", "AOJ-P004"]),
        ("title", "desc", ["AOJ-P004", "AOJ-P002", "AOJ-P001", "AOJ-P003"]),
        ("author", "asc", ["AOJ-P001", "AOJ-P002", "AOJ-P003", "AOJ-P004"]),
        ("author", "desc", ["AOJ-P003", "AOJ-P004", "AOJ-P001", "AOJ-P002"]),
        ("solved", "desc", ["AOJ-P002", "AOJ-P004", "AOJ-P001", "AOJ-P003"]),
        ("solved", "asc", ["AOJ-P003", "AOJ-P001", "AOJ-P004", "AOJ-P002"]),
        ("ac", "desc", ["AOJ-P002", "AOJ-P001", "AOJ-P004", "AOJ-P003"]),
        ("ac", "asc", ["AOJ-P003", "AOJ-P004", "AOJ-P001", "AOJ-P002"]),
        ("added", "desc", ["AOJ-P004", "AOJ-P002", "AOJ-P001", "AOJ-P003"]),
        ("added", "asc", ["AOJ-P003", "AOJ-P001", "AOJ-P002", "AOJ-P004"]),
    ],
)
def test_the_problemset_sorts_by_each_column(seed, anon, gql, sort, direction, found):
    catalog(seed)
    assert codes(gql(anon, "problemset", sort=sort, dir=direction, page=1, per=20)) == found


def test_a_filtered_problemset_is_still_a_page_at_a_time(seed, anon, gql):
    catalog(seed)
    first = gql(anon, "problemset", org="first", page=1, per=1)
    second = gql(anon, "problemset", org="first", page=2, per=1)
    assert (codes(first), first["pages"], first["total"]) == (["AOJ-P002"], 2, 2)
    assert codes(second) == ["AOJ-P004"]
    both = gql(anon, "problemset", author="cy", org="first", q="piles", page=1, per=1)
    assert (codes(both), both["total"], both["pages"]) == (["AOJ-P002"], 1, 1)


def test_the_problemset_author_filter_is_the_setter_not_a_coauthor(seed, anon, gql):
    seed(
        [
            row("AOJ-P001", author="cy"),
            row("AOJ-P002", author="di", coauthors=["cy"]),
            row("AOJ-P003", author="di"),
        ],
        **{"AOJ-P001": doc("AOJ-P001"), "AOJ-P002": doc("AOJ-P002"), "AOJ-P003": doc("AOJ-P003")},
    )
    assert codes(gql(anon, "problemset", author="cy")) == ["AOJ-P001"]
    assert [p["code"] for p in gql(anon, "problems", author="cy")] == ["AOJ-P001", "AOJ-P002"]
    assert [p["code"] for p in gql(anon, "problems", author="di")] == ["AOJ-P002", "AOJ-P003"]


def test_waiting_problems_are_listed_apart_for_those_who_may_see_them(seed, db, anon, join, gql):
    catalog(seed)
    ann = join("ann")
    opal = join("opal")
    db.execute(update(User).where(User.handle == "opal").values(operator=True))
    setter = db.scalar(select(User).where(User.handle == "ann"))
    db.execute(update(Problem).where(Problem.code == "AOJ-P002").values(approved=False, author_id=setter.id, org="first"))
    held = db.scalar(select(Problem).where(Problem.code == "AOJ-P004"))
    db.add(ProblemVersion(
        problem_id=held.id, edition=held.edition + 1, title="Newer",
        time_ms=held.time_ms, memory_mb=held.memory_mb, checker=held.checker, doc=held.doc,
    ))
    db.commit()

    visitor = gql(anon, "problemset")
    assert codes(visitor) == ["AOJ-P001", "AOJ-P003", "AOJ-P004"]
    assert visitor["waiting"] is False
    assert codes(gql(anon, "problemset", show="waiting")) == ["AOJ-P001", "AOJ-P003", "AOJ-P004"]

    mine = gql(ann, "problemset")
    assert codes(mine) == ["AOJ-P001", "AOJ-P003", "AOJ-P004"]
    assert mine["waiting"] is True
    assert codes(gql(ann, "problemset", show="waiting")) == ["AOJ-P002"]
    assert codes(gql(ann, "problemset", show="waiting", org="first")) == ["AOJ-P002"]
    assert codes(gql(ann, "problemset", show="waiting", q="piles")) == ["AOJ-P002"]
    assert codes(gql(ann, "problemset", show="waiting", author="di")) == []

    seen = gql(opal, "problemset")
    assert seen["waiting"] is True
    assert codes(gql(opal, "problemset", show="waiting")) == ["AOJ-P002", "AOJ-P004"]
    assert codes(gql(opal, "problemset", show="waiting", org="first", author="di")) == ["AOJ-P004"]
    assert codes(gql(opal, "problemset", show="approved")) == ["AOJ-P001", "AOJ-P003", "AOJ-P004"]


@pytest.mark.parametrize(
    "asked",
    [
        {"q": "x" * 121},
        {"org": ""},
        {"org": "x" * 65},
        {"author": "../x"},
        {"page": 0},
        {"per": 0},
        {"per": 101},
    ],
)
def test_the_problemset_refuses_a_filter_it_cannot_use(anon, gql, asked):
    gql(anon, "problemset", error=422, **asked)


def setter(db, handle):
    db.expire_all()
    return db.scalar(select(User).where(User.archive_handle == handle))


def test_whoever_sets_a_problem_has_an_account_made_once_and_no_password(seed, db, anon):
    seed([row("AOJ-P001", coauthors=["di"])], **{"AOJ-P001": doc("AOJ-P001")})
    seed([row("AOJ-P001", coauthors=["di"])], **{"AOJ-P001": doc("AOJ-P001")})
    assert db.scalars(select(User.handle).order_by(User.handle)).all() == ["cy", "di"]
    di = setter(db, "di")
    assert (di.first_name, di.last_name, di.bio, di.password_hash) == ("Di", "", "Also sets.", None)
    assert di.last_seen_at.date().isoformat() == "2026-02-01"
    assert anon.get("/profiles/di").status_code == 200


def test_a_setter_goes_by_the_handle_they_have_now(seed, db, anon):
    seed([row("AOJ-P001", coauthors=["di"])], **{"AOJ-P001": doc("AOJ-P001")})
    cy, di = setter(db, "cy"), setter(db, "di")
    cy.handle, di.handle = "cy2", "di2"
    db.commit()
    seed([row("AOJ-P001", coauthors=["di"])], **{"AOJ-P001": doc("AOJ-P001")})
    got = anon.get("/problems/p001").json()
    assert (got["author"], got["coauthors"]) == ("cy2", ["di2"])


def test_a_setter_cannot_be_deleted_from_under_their_problems(seed, db):
    seed([row("AOJ-P001", coauthors=["di"])], **{"AOJ-P001": doc("AOJ-P001")})
    for who in ("cy", "di"):
        with pytest.raises(IntegrityError):
            db.execute(delete(User).where(User.archive_handle == who))
        db.rollback()


@pytest.mark.parametrize(
    ("handle", "said"),
    [
        ("zed", "zed sets problems in seed/ but is not in seed/people.json"),
        ("di", "di sets problems in seed/, but somebody else's account has that handle"),
    ],
)
def test_problems_are_not_loaded_without_their_setter(seed, db, join, handle, said):
    join("Di")
    with pytest.raises(Refusal, match=said):
        seed([row("AOJ-P009", author=handle)], **{"AOJ-P009": doc("AOJ-P009")})
    db.rollback()
    assert problems.listing(db, None)[-1].code == "AOJ-P003"


def test_a_problem_is_its_statement_limits_checker_and_samples_by_either_code(seed, anon):
    page = anon.get("/problems/p001").json()
    assert anon.get("/problems/AOJ-P001").json() == page
    assert page["limits"] == {"timeMs": 1000, "memoryMb": 64}
    assert page["checker"] == {"kind": "tokens"}
    assert page["statement"] == [{"k": "p", "s": [{"t": "Add."}]}]
    assert [(s["id"], s["input"], s["output"]) for s in page["samples"]] == [
        ("1", "1 2", "3"), ("2", "2 2", "4"),
    ]
    assert anon.get("/problems/p999").status_code == 404


# ------------------------------------------------------------------ judging


class FakeJudge:
    """Answers like the judge: queued, then running, then `result` (with the tests' ids)."""

    def __init__(self, cases, verdict, **more):
        self.cases, self.verdict, self.more = cases, verdict, more
        self.sent, self.polls = None, 0
        self.refuse = None
        # what the judge kept of each case, where that is more than it sends with the verdict
        self.outputs = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            if self.refuse:
                return httpx.Response(self.refuse[0], json={"detail": self.refuse[1]})
            self.sent = json.loads(request.content)
            return httpx.Response(202, json={"id": "J1", "status": "queued"})
        if "/outputs/" in request.url.path:
            return httpx.Response(200, text=self.outputs[int(request.url.path.rsplit("/", 1)[1]) - 1])
        if request.method == "DELETE":
            self.outputs = []
            return httpx.Response(204)
        self.polls += 1
        cases = [
            {"id": t["id"], "ms": 5, "memoryKb": 900, "output": "out", **c}
            for t, c in zip(self.sent["tests"], self.cases)
        ]
        if self.polls < 3:
            return httpx.Response(200, json={"id": "J1", "status": "running", "cases": cases[:self.polls - 1]})
        return httpx.Response(
            200,
            json={"id": "J1", "status": "done", "verdict": self.verdict, "cases": cases,
                  "ms": 5, "memoryKb": 900, **self.more},
        )


@pytest.fixture
def fake(monkeypatch):
    monkeypatch.setattr(judging, "POLL_S", 0)
    real = httpx.Client

    # installed again, the judge is replaced rather than wrapped
    def install(judge: FakeJudge) -> FakeJudge:
        monkeypatch.setattr(
            judging.httpx, "Client",
            lambda **kw: real(transport=httpx.MockTransport(judge), **kw),
        )
        return judge

    return install


SRC = "print(sum(map(int, input().split())))"


def catch_up(db):
    """What `keep_up` and the judging threads do for submissions left waiting."""
    judging.judge_waiting(db)
    turns.drain()


def run_body(*cases, problem="p001", language="python3"):
    return {"problem": problem, "language": language, "source": SRC,
            "cases": [{"id": i, "input": a, "expected": b} for i, a, b in cases]}


def test_judging_is_for_members(seed, anon):
    assert anon.post("/run", json=run_body(("1", "1 2", "3"))).status_code == 401
    assert anon.post("/submissions", json={"problem": "p001", "language": "python3",
                                           "source": SRC}).status_code == 401


@pytest.mark.parametrize("language", ["python3", "java17", "rust"])
def test_a_run_uses_the_stored_samples_even_if_the_client_changes_an_answer(seed, ann, fake, language):
    judge = fake(FakeJudge([{"verdict": "AC"}, {"verdict": "WA"}], "WA"))
    got = ann.post("/run", json=run_body(("1", "1 2", "3"), ("2", "2 2", "5"), language=language)).json()
    assert judge.sent == {
        "language": language, "timeMs": 1000, "memoryMb": 64, "checker": {"kind": "tokens"},
        "source": SRC, "keepOutput": judging.RUN_OUTPUT,
        "tests": [{"id": "1", "input": "1 2", "answer": "3"}, {"id": "2", "input": "2 2", "answer": "4"}],
    }
    assert judge.polls == 3
    assert got == {
        "id": got["id"], "verdict": "WA",
        "cases": [
            {"id": "1", "verdict": "AC", "ms": 5, "memoryKb": 900, "input": "1 2", "expected": "3", "output": "out"},
            {"id": "2", "verdict": "WA", "ms": 5, "memoryKb": 900, "input": "2 2", "expected": "4", "output": "out"},
        ],
    }


@pytest.mark.parametrize(("judged", "shown"), [("WA", "EX"), ("TLE", "TLE")])
def test_own_input_shows_what_it_printed_unless_it_failed(seed, ann, fake, judged, shown):
    fake(FakeJudge([{"verdict": judged}], judged))
    got = ann.post("/run", json=run_body(("custom", "5 5", ""))).json()
    assert got["verdict"] == shown
    assert got["cases"][0]["verdict"] == shown
    assert "expected" not in got["cases"][0]
    assert got["cases"][0]["output"] == "out"


def submission(source=SRC):
    return {"problem": "p001", "language": "cpp20", "source": source, "requestId": str(uuid4())}


def test_a_report_lists_its_cases_and_each_is_read_when_opened(seed, ann, anon, db, fake, tmp_path):
    (tmp_path / "h.in").write_text("8 8")
    (tmp_path / "h.ans").write_text("16")
    problems.add_tests(db, "p001", tmp_path)
    judge = fake(FakeJudge([{"verdict": "AC"}, {"verdict": "AC"},
                            {"verdict": "RE", "message": "stderr: 8 8"}], "RE", failedOn=3))
    got = ann.post("/submissions", json=submission()).json()
    assert [(t["id"], t["input"]) for t in judge.sent["tests"]] == [("1", "1 2"), ("2", "2 2"), ("3", "8 8")]
    assert got["problem"] == "AOJ-P001"
    assert (got["verdict"], got["failedOn"], got["ms"], got["memoryKb"]) == ("RE", 3, 5, 900)
    assert anon.get("/submissions/" + got["id"]).json() == got
    report = anon.get(f"/submissions/{got['id']}/report").json()
    assert report == {k: got[k] for k in ("cases", "failedOn", "ms", "memoryKb", "message")}
    # the list carries no test data, a hidden test's included: each case is its own request
    assert report["cases"][2] == {"id": "3", "verdict": "RE", "ms": 5, "memoryKb": 900, "sample": False}
    assert [c["sample"] for c in report["cases"]] == [True, True, False]
    assert anon.get(f"/submissions/{got['id']}/cases/3").json() == {
        "input": "8 8", "inputBytes": 3, "expected": "16", "expectedBytes": 2, "output": "out", "outputBytes": 3,
        "message": "stderr: 8 8", "downloads": ["input", "answer", "output"], "changed": False}
    assert anon.get(f"/submissions/{got['id']}/cases/4").status_code == 404
    answer = anon.get(f"/submissions/{got['id']}/cases/3/answer")
    assert answer.text == "16"
    assert answer.headers["content-disposition"] == 'attachment; filename="AOJ-P001-test-1-answer.txt"'


def test_a_submission_lists_the_samples_first_wherever_their_setter_put_them(seed, ann, anon, db, fake):
    problem = problems.find(db, "p001", None)
    db.add_all(ProblemTest(problem_id=problem.id, position=n, sample=sample, name=f"x{n}", input=text, answer="1", note=None)
               for n, sample, text in ((3, False, "hidden"), (4, True, "last")))
    db.commit()
    judge = fake(FakeJudge([{"verdict": "AC"}] * 4, "AC"))
    sid = ann.post("/submissions", json=submission()).json()["id"]
    assert [t["input"] for t in judge.sent["tests"]] == ["1 2", "2 2", "last", "hidden"]
    assert [c["sample"] for c in anon.get(f"/submissions/{sid}/report").json()["cases"]] == [True, True, True, False]
    # and each still opens onto the test it was judged on
    assert [anon.get(f"/submissions/{sid}/cases/{n}").json()["input"] for n in (3, 4)] == ["last", "hidden"]


def test_an_operator_looks_over_a_seeded_problem_as_the_project_it_never_had(seed, ann, bob, anon, db, gql):
    big = "7 " * seeded.START
    problem = problems.find(db, "p001", None)
    db.add(ProblemTest(problem_id=problem.id, position=3, name="g1-01", input=big, answer="é", generated=True))
    db.add(ProblemTest(problem_id=problem.id, position=4, name="g1-02", input=big, answer="é"))
    db.execute(update(User).where(User.handle == "bob").values(operator=True))
    db.commit()
    code = gql(bob, "problemProject", code="p001")
    assert code == "AOJ-P001"
    for ask in ("project", "projectBuild", "projectReadiness"):
        gql(ann, ask, id=code, error=403)
        gql(anon, ask, id=code, error=401)

    got = gql(bob, "project", id=code)
    assert (got["role"], got["published"]["code"], got["solution"]["code"]) == ("viewer", code, "")
    # a sample is typed out; a made test says who made it, and is as long as it is only in the build
    first, _, made, manual = got["tests"]
    assert manual["code"] == seeded.LONG
    assert (first["origin"], first["input"], first["expected"], first["sample"]) == ("manual", "1 2", "3", True)
    assert (made["origin"], made["code"], made["sample"]) == ("script", seeded.MADE, False)
    built = gql(bob, "projectBuild", id=code)["tests"][2]
    assert (built["input"], built["inputBytes"], built["answerBytes"]) == (big[:seeded.START], len(big), 2)
    assert [i["section"] for i in gql(bob, "projectReadiness", id=code)["issues"]] == ["solution"]

    path = f"/labs/projects/{code}/build/{made['id']}/input"
    assert [c.get(path).status_code for c in (anon, ann)] == [401, 403]
    assert bob.get(path).text == big
    assert bob.get(f"/labs/projects/{code}/build/t0/input").status_code == 404


def test_three_piles_is_shown_with_the_solution_and_the_scripts_its_tests_were_made_by(came_with_the_site):
    code = came_with_the_site
    made = testgen.tests(code)
    written = setters.tests(code)
    assert len(made) == len(written) and "int main()" in setters.solution(code)
    assert {bool(w.code) for w in written} == {True, False}
    for (_, given, answer), w in zip(made, written):
        rows = [list(map(int, row.split())) for row in given.splitlines()]
        # as the statement has it: t, then t lines of three piles, each within its range
        assert rows[0] == [len(rows) - 1] and 1 <= rows[0][0] <= 10**4
        assert all(len(r) == 3 and 0 <= min(r) and max(r) <= 10**9 for r in rows[1:])
        assert len(answer.splitlines()) == rows[0][0]
        # the same every time, from what is shown
        assert w.input() == given


def test_a_statement_goes_back_to_the_markdown_that_made_it():
    x = {"t": "n", "x": True}
    assert seeded.markdown([
        {"k": "p", "s": [{"t": "Given "}, x, {"t": ", "}, {"t": "all", "b": True}, {"t": " of "}, {"t": "it", "c": True}]},
        {"k": "h", "t": "Then", "lvl": 3},
        {"k": "list", "items": [[{"t": "one"}], [{"t": "two", "a": "/x"}]], "n": True},
        {"k": "table", "align": ["l", "r"], "head": [[x], [{"t": "t"}]], "rows": [[[{"t": "1"}], [{"t": "2"}]]]},
        {"k": "math", "t": "a+b"}, {"k": "code", "t": "x;"}, {"k": "code", "t": "y", "lang": "py"},
        {"k": "img", "name": "a.png", "alt": "a", "cap": "c", "w": 30, "h": 20, "sized": True},
    ]) == (
        "Given $n$, **all** of `it`\n\n## Then\n\n1. one\n2. [two](/x)\n\n| $n$ | t |\n| :-- | --: |\n| 1 | 2 |"
        "\n\n$$\na+b\n$$\n\n```\nx;\n```\n\n```py\ny\n```\n\n![a](a.png \"c\" =30x20)"
    )


def test_a_case_shows_and_downloads_its_test_only_while_the_problem_still_has_it(seed, ann, anon, db, fake, gql):
    big = "1 2\n" * submissions.SHOWN
    seed(**{"AOJ-P001": doc("AOJ-P001", samples=(("1", big, "3"),))})
    fake(FakeJudge([{"verdict": "AC", "output": "3"}], "AC"))
    sid = ann.post("/submissions", json=submission()).json()["id"]
    links = gql(anon, "submissionCase", id=sid, n=1)["downloads"]
    assert links == {part: f"/api/submissions/{sid}/cases/1/{part}" for part in ("input", "answer", "output")}
    got = anon.get(f"/submissions/{sid}/cases/1/input")
    assert got.text == big
    assert got.headers["content-disposition"] == 'attachment; filename="AOJ-P001-sample-1-input.txt"'
    kept = db.get(Submission, int(sid)).report["cases"][0]
    assert "input" not in kept and "expected" not in kept
    seed(**{"AOJ-P001": doc("AOJ-P001", samples=(("1", big, "4"),))})
    assert anon.get(f"/submissions/{sid}/cases/1").json() == {
        "output": "3", "outputBytes": 1, "downloads": ["output"], "changed": True}
    # what the code printed is its own, so it outlives the test
    assert anon.get(f"/submissions/{sid}/cases/1/output").text == "3"
    changed = anon.get(f"/submissions/{sid}/cases/1/answer")
    assert (changed.status_code, changed.json()["detail"]) == (
        409, "this test has changed since the submission was judged")


def test_a_submission_judged_before_cases_were_kept_opens_until_it_is_judged_again(seed, ann, anon, db, fake):
    fake(FakeJudge([{"verdict": "AC"}, {"verdict": "AC"}], "AC"))
    sid = ann.post("/submissions", json=submission()).json()["id"]
    saved = db.get(Submission, int(sid))
    saved.report = {"failedOn": None, "ms": 5, "memoryKb": 900, "cases": [
        {"id": "1", "verdict": "AC", "ms": 5, "memoryKb": 900, "input": "1 2", "expected": "3", "output": "3"},
        {"id": "2", "verdict": "AC", "ms": 5, "memoryKb": 900},
    ]}
    db.commit()
    assert [c["sample"] for c in anon.get(f"/submissions/{sid}/report").json()["cases"]] == [True, False]
    assert anon.get(f"/submissions/{sid}/cases/1").json() == {
        "input": "1 2", "expected": "3", "output": "3", "downloads": ["output"], "changed": False}
    assert anon.get(f"/submissions/{sid}/cases/2").json() == {"downloads": [], "changed": False}
    assert anon.get(f"/submissions/{sid}/cases/1/input").status_code == 409
    assert submissions.unkept(db) == [int(sid)]

    fake(FakeJudge([{"verdict": "AC", "output": "3"}, {"verdict": "WA", "output": "15"}], "WA"))
    assert judging.rejudge(db, int(sid)) == ("AC", "WA")
    assert submissions.unkept(db) == []
    assert anon.get(f"/submissions/{sid}/report").json()["failedOn"] == 2
    assert anon.get(f"/submissions/{sid}/cases/2").json() == {
        "input": "2 2", "inputBytes": 3, "expected": "4", "expectedBytes": 1, "output": "15", "outputBytes": 2,
        "downloads": ["input", "answer", "output"], "changed": False}


def test_a_case_shows_the_first_bytes_of_a_long_file_whatever_its_lines(seed, ann, fake):
    # a short first line, then one that runs past what is shown
    big = "é\n" + "9" * 5000
    seed(**{"AOJ-P001": doc("AOJ-P001", samples=(("1", big, "0"),))})
    fake(FakeJudge([{"verdict": "AC", "output": "abc\x00def"}], "AC"))
    sid = ann.post("/submissions", json=submission("x")).json()["id"]
    case = ann.get(f"/submissions/{sid}/cases/1").json()
    assert case["output"] == "abc␀def"
    assert case["input"] == "é\n" + "9" * (submissions.SHOWN - 3)
    assert case["inputBytes"] == 5003


def test_a_long_output_is_kept_to_download_until_it_is_judged_again(seed, ann, anon, db, fake):
    seed(**{"AOJ-P001": doc("AOJ-P001", samples=(("1", "1 2", "3"), ("2", "2 2", "4"), ("3", "3 3", "6")))})
    whole = "7" * 3000
    judge = fake(FakeJudge([{"verdict": "WA", "output": whole[:1024] + "\n…", "outputBytes": 3000},
                            {"verdict": "WA", "output": "8" * 1024 + "\n…", "outputBytes": 9000},
                            {"verdict": "WA", "output": "5" * 1024 + "\n…", "outputBytes": 9000}], "WA"))
    # the last had no room left, so only the start sent with the verdict is there
    judge.outputs = [whole, "8" * 2000, ""]
    sid = ann.post("/submissions", json=submission()).json()["id"]
    case = anon.get(f"/submissions/{sid}/cases/1").json()
    assert (case["output"], case["outputBytes"]) == ("7" * submissions.SHOWN, 3000)
    # taken, so the judge holds it no longer
    assert judge.outputs == []
    assert anon.get(f"/submissions/{sid}/cases/1/output").text == whole
    # longer than the judge keeps: what there is of it, and a name that says so
    cut = anon.get(f"/submissions/{sid}/cases/2/output")
    assert cut.text == "8" * 2000
    assert 'filename="AOJ-P001-sample-2-output-first-2000-bytes.txt"' in cut.headers["content-disposition"]

    assert anon.get(f"/submissions/{sid}/cases/3/output").text == "5" * 1024

    fake(FakeJudge([{"verdict": "WA", "output": "9"}, {"verdict": "AC"}, {"verdict": "AC"}], "WA"))
    judging.rejudge(db, int(sid))
    assert anon.get(f"/submissions/{sid}/cases/1/output").text == "9"


def test_a_compile_error_says_what_the_compiler_said(seed, ann, fake):
    fake(FakeJudge([], "CE", message="main.cpp:1: error"))
    got = ann.post("/submissions", json=submission("x")).json()
    assert (got["verdict"], got["message"], got["cases"]) == ("CE", "main.cpp:1: error", [])
    # a template's pages of them are cut at the end of a line
    line = "main.cpp:1: error: no match for operator<<\n"
    fake(FakeJudge([], "CE", message=line * 5000))
    said = ann.post("/submissions", json=submission("y")).json()["message"]
    assert said == line * (judging.MESSAGE // len(line)) + "…"


@pytest.mark.parametrize(
    ("body", "said"),
    [
        (run_body(("1", "", ""), language="unknown"), "the judge does not run unknown yet"),
        (run_body(), "there is nothing to run it on"),
        (run_body(("custom", "", ""), ("1", "", "")), "run custom input separately"),
        ({"problem": "p001", "language": "cpp20", "source": SRC},
         "Reload the page before submitting public code."),
        (run_body(("1", "", ""), ("1", "", "")), "two cases have the same id"),
        ({"problem": "p003", "language": "cpp20", "source": SRC}, "this problem has no tests yet"),
    ],
)
def test_what_cannot_be_judged_is_refused_before_the_judge_is_asked(seed, ann, fake, body, said):
    judge = fake(FakeJudge([], "AC"))
    path = "/run" if "cases" in body else "/submissions"
    r = ann.post(path, json=body)
    assert (r.status_code, r.json()["detail"]) == (422, said)
    assert judge.sent is None


def test_a_float_checker_goes_to_the_judge_with_its_eps_as_a_number(seed, ann, fake):
    judge = fake(FakeJudge([{"verdict": "AC"}], "AC"))
    ann.post("/run", json=run_body(("1", "1 2", "3"), problem="p002"))
    assert judge.sent["checker"] == {"kind": "float", "eps": 1e-6}


def test_members_take_turns_with_one_job_each_and_their_own_runs_first():
    line, done, seen = Turns(), [], []
    job = lambda name: lambda: done.append(name)  # noqa: E731

    def first():
        # while one of ann's is at work the next in line is bob's
        done.append("a1")
        member, _ = line._next()
        seen.append(member)

    line.add(1, first)
    for n in (2, 3):
        line.add(1, job(f"a{n}"))
    line.add(1, job("run 1"), first=True)
    line.add(1, job("run 2"), first=True)
    line.add(2, job("b1"))
    line.add(3, job("c1"))
    line.add(3, job("c2"))
    line.drain()
    assert done == ["run 1", "b1", "c1", "run 2", "c2", "a1", "a2", "a3"] and seen == []


def test_a_job_that_fails_does_not_end_the_judging_and_its_words_are_not_logged(caplog):
    line, stop, done = Turns(), threading.Event(), threading.Event()

    def fails():
        raise RuntimeError(SRC)

    line.add(1, fails)
    line.add(1, done.set)
    worker = threading.Thread(target=line.work, args=(stop,))
    worker.start()
    assert done.wait(10)
    stop.set()
    line.wake()
    worker.join(10)
    assert not worker.is_alive()
    assert "RuntimeError" in caplog.text and SRC not in caplog.text


def test_a_run_waits_its_turn_and_only_its_member_may_ask_after_it(seed, ann, bob, fake, monkeypatch):
    fake(FakeJudge([{"verdict": "AC"}] * 2, "AC"))
    ann.waits = bob.waits = False
    body = run_body(("1", "1 2", "3"))
    mine = [ann.post("/run", json=body).json() for _ in range(3)]
    assert [(r["verdict"], r["cases"], r["ahead"]) for r in mine] == [("QU", [], n) for n in range(3)]
    r = ann.post("/run", json=body)
    assert (r.status_code, r.json()["detail"]) == (429, "you have 3 runs going already; wait for one to finish")
    # nobody else is kept from theirs
    monkeypatch.setitem(submissions.LIMITS["runs"], "all", 4)
    other = bob.post("/run", json=body)
    assert other.status_code == 200
    assert bob.post("/run", json=body).status_code == 503

    turns.drain()
    path = "/runs/" + mine[0]["id"]
    assert (ann.get(path).json()["verdict"], ann.get(path).json()["cases"][0]["expected"]) == ("AC", "3")
    assert bob.get(path).status_code == 404
    assert ann.post("/run", json=body).status_code == 200
    # what is done is forgotten in a while
    monkeypatch.setattr("app.services.runs.KEPT_S", -1)
    r = ann.get(path)
    assert (r.status_code, r.json()["detail"]) == (404, "that run is gone; run it again")
    assert len(runs._runs) == 1


def test_what_the_judge_is_at_work_on_says_how_far_it_is_until_it_is_done(seed, ann, fake, monkeypatch):
    ann.waits = False
    run = "/runs/" + ann.post("/run", json=run_body(("1", "1 2", "3"))).json()["id"]
    ann.post("/submissions", json=submission())

    def row():
        return ann.get("/problems/p001/submissions").json()["items"][0]

    def seen(ask) -> list:
        """What `ask` answers each time the judge is waited for, over the next job."""
        said = []
        fake(FakeJudge([{"verdict": "AC"}, {"verdict": "WA"}], "WA"))
        monkeypatch.setattr(judging.time, "sleep", lambda _: said.append(ask().get("progress")))
        turns._do(*turns._next())
        return said

    so_far = [{"tests": 2, "verdicts": []}, {"tests": 2, "verdicts": ["AC"]}]
    assert row()["progress"] is None
    assert seen(lambda: ann.get(run).json()) == so_far
    keep, saving = submissions.keep_outputs, []
    monkeypatch.setattr(submissions, "keep_outputs", lambda *a: (saving.extend(submissions.at_work), keep(*a)))
    assert seen(row) == so_far
    assert saving, "said to be waiting again while its verdict is saved"
    assert "progress" not in ann.get(run).json()
    assert row()["verdict"] == "WA" and row()["progress"] is None


def test_a_submission_is_saved_and_given_back_before_it_is_judged(seed, ann, fake):
    judge = fake(FakeJudge([{"verdict": "AC"}] * 2, "AC"))
    ann.waits = False
    saved = ann.post("/submissions", json=submission()).json()
    assert saved["verdict"] == "QU" and judge.sent is None
    turns.drain()
    assert ann.get("/submissions/" + saved["id"]).json()["verdict"] == "AC"


def test_a_judge_that_is_down_is_left_alone_for_a_moment(seed, ann, db, fake, monkeypatch):
    judge = fake(FakeJudge([], "CE"))
    judge.refuse = (503, "the queue is full")
    monkeypatch.setattr(judging.queue, "AWAY_S", 60)
    ann.post("/submissions", json=submission())
    judge.refuse = None
    catch_up(db)
    assert submissions.waiting(db) and judge.sent is None
    judging.queue._away_until = 0
    catch_up(db)
    assert not submissions.waiting(db)


def test_the_judges_own_refusal_is_passed_on(seed, ann, fake):
    judge = fake(FakeJudge([], "AC"))
    judge.refuse = (422, "source: at most 65536 bytes")
    r = ann.post("/run", json=run_body(("1", "1 2", "3")))
    assert (r.status_code, r.json()["detail"]) == (422, "source: at most 65536 bytes")


@pytest.mark.parametrize("busy", [True, False])
def test_no_judge_or_a_full_queue_is_a_503(seed, ann, fake, monkeypatch, busy):
    if busy:
        fake(FakeJudge([], "AC")).refuse = (503, "the queue is full")
    else:
        monkeypatch.setattr(settings, "judge_url", "http://127.0.0.1:1")
    r = ann.post("/run", json=run_body(("1", "1 2", "3")))
    assert r.status_code == 503
    assert r.json()["detail"] == (
        "the judge is busy; try again shortly" if busy else "the judge is not running; try again shortly"
    )


def test_a_judgement_that_never_ends_is_given_up_on(seed, ann, fake, monkeypatch):
    judge = fake(FakeJudge([], "AC"))
    judge.polls = -10**9
    monkeypatch.setattr(settings, "judge_wait_s", 0.05)
    r = ann.post("/run", json=run_body(("1", "1 2", "3")))
    assert (r.status_code, r.json()["detail"]) == (503, "the judge took too long; try again shortly")


def test_public_history_follows_the_member_and_keeps_exact_source(seed, ann, anon, bob, fake):
    fake(FakeJudge([], "CE", message="error"))
    body = submission("   int x;\n\n")
    saved = ann.post("/submissions", json=body).json()
    assert saved["source"] == body["source"]
    assert ann.patch("/profile", json={"username": "renamed", "firstName": "A",
                                       "lastName": "", "bio": ""}).status_code == 200
    seed(**{"AOJ-P001": doc("AOJ-P001")})
    history = anon.get("/profiles/renamed/submissions").json()
    assert history["items"] == ann.get("/problems/p001/submissions").json()["items"]
    assert history["items"] == [{k: saved[k] for k in ("id", "title", "problem", "at", "language", "verdict", "progress")}]
    assert anon.get("/submissions/" + saved["id"]).json() == saved
    assert anon.get(f"/submissions/{saved['id']}/source").json() == body["source"]
    assert anon.get("/problems/p001/submissions").status_code == 401
    assert bob.get("/problems/p001/submissions").json()["items"] == []
    lookup = "/submissions/requests/" + body["requestId"]
    assert ann.get(lookup).json() == saved
    assert bob.get(lookup).status_code == 404


def test_replay_is_distinct_from_another_intentional_submission(seed, ann, fake):
    judge = fake(FakeJudge([{"verdict": "AC"}] * 2, "AC"))
    body = submission()
    saved = ann.post("/submissions", json=body).json()
    judge.refuse = (503, "busy")
    assert ann.post("/submissions", json=body).json() == saved
    assert ann.post("/submissions", json={**body, "source": "different"}).status_code == 409
    judge.refuse = None
    assert ann.post("/submissions", json=submission()).json()["id"] != saved["id"]


def test_new_submissions_do_not_shift_the_next_page(seed, ann, fake, monkeypatch):
    monkeypatch.setattr("app.services.submissions.PAGE", 2)
    fake(FakeJudge([], "CE"))
    path = "/problems/p001/submissions"
    ids = [ann.post("/submissions", json=submission()).json()["id"] for _ in range(3)]
    page = ann.get(path).json()
    assert [r["id"] for r in page["items"]] == ids[:0:-1]
    ann.post("/submissions", json=submission())
    rest = ann.get(path, params={"before": page["next"]}).json()
    assert [r["id"] for r in rest["items"]] == ids[:1]
    assert rest["next"] is None


def test_a_profile_pages_its_submissions_by_number_the_latest_first(seed, ann, anon, fake, monkeypatch):
    monkeypatch.setattr("app.services.submissions.PAGE", 2)
    fake(FakeJudge([], "CE"))
    ids = [ann.post("/submissions", json=submission()).json()["id"] for _ in range(5)]
    path = "/profiles/ann/submissions"
    pages = [anon.get(path, params={"page": n}).json() for n in (1, 2, 3)]
    assert [[r["id"] for r in p["items"]] for p in pages] == [ids[:2:-1], ids[2:0:-1], ids[:1]]
    assert [(p["page"], p["pages"], p["total"]) for p in pages] == [(1, 3, 5), (2, 3, 5), (3, 3, 5)]
    assert anon.get(path, params={"page": 9}).json()["page"] == 3
    assert anon.get(path, params={"page": 0}).status_code == 422


def test_practice_and_code_too_long_to_judge_are_never_saved(seed, ann, fake):
    fake(FakeJudge([{"verdict": "AC"}] * 2, "AC"))
    assert ann.post("/run", json=run_body(("1", "", ""))).status_code == 200
    long = "é" * 32769
    for path, body in (("/submissions", submission(long)), ("/run", {**run_body(("1", "", "")), "source": long})):
        r = ann.post(path, json=body)
        assert (r.status_code, r.json()["detail"]) == (422, "source: at most 65536 bytes")
    assert ann.get("/profiles/ann/submissions").json()["items"] == []


def test_a_submission_outlives_a_judge_that_is_down_and_is_judged_once_it_is_back(seed, ann, anon, db, fake):
    judge = fake(FakeJudge([{"verdict": "AC"}, {"verdict": "WA", "output": "7" * 3000}], "WA"))
    judge.refuse = (503, "the queue is full")
    judge.outputs = ["", "7" * 3000]
    body = submission()
    saved = ann.post("/submissions", json=body).json()
    assert (saved["verdict"], saved["cases"], saved["source"]) == ("QU", [], body["source"])
    assert anon.get("/profiles/ann/submissions").json()["items"][0]["verdict"] == "QU"
    # still down, it goes on waiting, and asking again does not make another
    catch_up(db)
    assert ann.post("/submissions", json=body).json() == saved

    judge.refuse = None
    catch_up(db)
    now = anon.get("/submissions/" + saved["id"]).json()
    assert (now["verdict"], now["failedOn"], now["at"]) == ("WA", 2, saved["at"])
    assert anon.get(f"/submissions/{saved['id']}/cases/2/output").text == "7" * 3000
    assert not submissions.waiting(db)


def test_one_still_waiting_does_not_count_against_acceptance(seed, ann, anon, db, fake):
    problems.find(db, "p001", None).source = "labs"
    db.commit()
    judge = fake(FakeJudge([{"verdict": "AC"}] * 2, "AC"))
    ann.post("/submissions", json=submission())
    judge.refuse = (503, "the queue is full")
    ann.post("/submissions", json=submission())
    row = next(p for p in anon.get("/problems").json() if p["code"] == "AOJ-P001")
    assert (row["solved"], row["acceptance"]) == (1, 100)


def test_a_submission_left_by_a_stopped_api_is_judged_but_one_in_hand_is_left_alone(seed, ann, db, fake, monkeypatch):
    fake(FakeJudge([], "CE"))
    during = []

    def stopped(body, **kwargs):
        with judging.SessionLocal() as other:
            # what `keep_up` would do while it is still being judged
            judging.judge_waiting(other)
            assert not turns._lines, "lined up a second time"
            during.extend(submissions.waiting(other))
        raise KeyboardInterrupt

    real = judging.judge
    monkeypatch.setattr(judging, "judge", stopped)
    with pytest.raises(KeyboardInterrupt):
        ann.post("/submissions", json=submission())
    assert len(during) == 1
    monkeypatch.setattr(judging, "judge", real)
    catch_up(db)
    assert [r["verdict"] for r in ann.get("/profiles/ann/submissions").json()["items"]] == ["CE"]


def test_one_that_gets_no_verdict_is_put_off_and_does_not_hold_up_the_rest(seed, ann, db, fake, monkeypatch):
    judge = fake(FakeJudge([{"verdict": "AC"}] * 2, "AC", broken=True))
    stuck = ann.post("/submissions", json=submission()).json()["id"]
    judge.refuse = (503, "the queue is full")
    after = ann.post("/submissions", json=submission()).json()["id"]
    judge.refuse, judge.more = None, {}
    catch_up(db)
    assert list(submissions.waiting(db)) == [int(stuck)]
    assert ann.get("/submissions/" + after).json()["verdict"] == "AC"
    monkeypatch.setattr(judging.queue, "_due", {})
    catch_up(db)
    assert not submissions.waiting(db)


def test_the_api_finishes_what_waits_even_after_the_database_was_away(seed, ann, db, fake, monkeypatch):
    judge = fake(FakeJudge([], "CE"))
    judge.refuse = (503, "the queue is full")
    ann.post("/submissions", json=submission())
    judge.refuse = None
    keep_up, connect, asked, ended = judging.keep_up, judging.SessionLocal, [], threading.Event()

    def away_at_first():
        asked.append(1)
        if len(asked) == 1:
            raise OperationalError("select", {}, Exception("the database is starting"))
        return connect()

    def often(stop):
        keep_up(stop, every_s=0.01)
        ended.set()

    monkeypatch.setattr(judging, "SessionLocal", away_at_first)
    monkeypatch.setattr(judging, "keep_up", often)
    until = time.monotonic() + 30
    with TestClient(app):
        while submissions.waiting(db) and time.monotonic() < until:
            db.commit()
            time.sleep(0.01)
    assert not submissions.waiting(db)
    assert ended.wait(30), "it went on after the API had stopped"


def test_one_that_breaks_the_judging_waits_its_turn_and_its_code_is_not_logged(seed, ann, db, fake, monkeypatch, caplog):
    judge = fake(FakeJudge([], "CE"))
    judge.refuse = (503, "the queue is full")
    broken, after = (int(ann.post("/submissions", json=submission()).json()["id"]) for _ in range(2))
    judge.refuse = None
    rejudge, tried = judging.rejudge, []

    def fails(session, sid):
        tried.append(sid)
        if sid == broken:
            raise RuntimeError(SRC)
        return rejudge(session, sid)

    monkeypatch.setattr(judging, "rejudge", fails)
    catch_up(db)
    catch_up(db)
    assert list(submissions.waiting(db)) == [broken]
    assert sorted(tried) == [broken, after]
    assert f"submission {broken} was not judged: RuntimeError" in caplog.text and SRC not in caplog.text


def test_an_operator_has_a_submission_judged_again_and_is_told_what_changed(seed, ann, fake, monkeypatch, capsys):
    fake(FakeJudge([{"verdict": "AC"}] * 2, "AC"))
    sid = ann.post("/submissions", json=submission()).json()["id"]
    fake(FakeJudge([{"verdict": "AC"}, {"verdict": "WA"}], "WA"))

    def again(sid):
        monkeypatch.setattr("sys.argv", ["app.cli", "rejudge", sid])
        return cli.main(), capsys.readouterr()

    code, said = again(sid)
    assert code == 0 and f"{sid}: AC → WA" in said.out
    assert ann.get(f"/submissions/{sid}").json()["verdict"] == "WA"
    code, said = again("999")
    assert code == 1 and "there is no such submission" in said.err


def test_an_output_past_the_day_s_room_is_not_kept_and_its_download_says_so(seed, ann, anon, fake, monkeypatch):
    monkeypatch.setitem(submissions.LIMITS, "outputBytesADay", 100)
    judge = fake(FakeJudge([{"verdict": "WA", "output": "7" * 1024 + "\n…", "outputBytes": 3000}, {"verdict": "AC"}], "WA"))
    judge.outputs = ["7" * 3000, ""]
    sid = ann.post("/submissions", json=submission()).json()["id"]
    r = anon.get(f"/submissions/{sid}/cases/1/output")
    assert (r.status_code, r.json()["detail"]) == (409, "only the start of this output was kept")
    assert anon.get(f"/submissions/{sid}/cases/3/output").status_code == 404


def test_failed_commit_never_confirms_a_save(seed, ann, fake, monkeypatch):
    from sqlalchemy.orm import Session
    original = Session.commit

    def reject(self):
        if self.scalar(select(Submission.id)):
            raise IntegrityError("write", {}, Exception())
        original(self)

    fake(FakeJudge([], "CE"))
    monkeypatch.setattr(Session, "commit", reject)
    assert ann.post("/submissions", json=submission()).status_code == 503
    assert ann.get("/profiles/ann/submissions").json()["items"] == []


def test_retiring_a_seed_with_history_keeps_only_the_submission(seed, ann, anon, fake):
    fake(FakeJudge([{"verdict": "AC"}] * 2, "AC"))
    saved = ann.post("/submissions", json=submission()).json()
    seed(**{"AOJ-P002": doc("AOJ-P002")})
    assert anon.get("/problems/p001").status_code == 404
    assert ann.post("/submissions", json=submission()).status_code == 404
    assert [p["code"] for p in anon.get("/problems").json()] == ["AOJ-P002"]
    assert anon.get("/submissions/" + saved["id"]).json() == saved
    seed(**{"AOJ-P001": doc("AOJ-P001")})
    assert anon.get("/problems/p001").json()["judgeable"] is True


def test_a_submission_stops_at_its_first_failure_and_a_run_does_not(seed, ann, fake):
    judge = fake(FakeJudge([{"verdict": "WA"}, {"verdict": "SK", "ms": 0, "memoryKb": 0, "output": None}], "WA"))
    got = ann.post("/submissions", json=submission()).json()
    assert judge.sent["stopAtFailure"] is True
    assert (got["verdict"], got["failedOn"], [c["verdict"] for c in got["cases"]]) == ("WA", 1, ["WA", "SK"])
    judge = fake(FakeJudge([{"verdict": "WA"}] * 2, "WA"))
    ann.post("/run", json=run_body(("s1", "", "")))
    assert "stopAtFailure" not in judge.sent


@pytest.mark.parametrize("bad", [
    {"id": "wrong-job"}, {"ms": -1}, {"memoryKb": None}, {"message": {}},
    {"cases": [{}]}, {"cases": [None, None]}, {"verdict": "WA"},
    # nothing is left out but after a failure
    {"cases": [{"id": "1", "verdict": "AC", "ms": 1, "memoryKb": 1}, {"id": "2", "verdict": "SK", "ms": 0, "memoryKb": 0}]},
])
def test_a_malformed_judgement_is_no_verdict(seed, ann, fake, bad):
    judge = fake(FakeJudge([{"verdict": "AC"}] * 2, "AC"))
    judge.more.update(bad)
    saved = ann.post("/submissions", json=submission()).json()
    assert (saved["verdict"], saved["cases"], saved["message"]) == ("QU", [], None)


def test_concurrent_retries_only_result_in_one_public_record(seed, ann, db, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor

    judged = []

    def judge(body, **kwargs):
        judged.append(body)
        time.sleep(0.1)
        return {"id": "J1", "verdict": "CE", "ms": 0, "memoryKb": 0, "cases": []}

    monkeypatch.setattr(judging, "judge", judge)
    body = submission()
    with ThreadPoolExecutor(max_workers=6) as pool:
        responses = list(pool.map(lambda _: ann.post("/submissions", json=body), range(6)))
    assert all(r.status_code == 200 for r in responses)
    assert len({r.json()["id"] for r in responses}) == 1
    assert db.scalar(select(func.count()).select_from(Submission)) == 1
    assert len(judged) == 1


def test_graphql_judging(seed, ann, bob, gql, fake):
    fake(FakeJudge([{"verdict": "AC"}, {"verdict": "AC"}], "AC"))
    assert len(gql(ann, "problems")) == 3
    assert gql(ann, "problem", code="p001")["samples"][0]["input"] == "1 2"
    body = run_body(("1", "", ""), ("2", "", ""))
    assert gql(ann, "run", input=body)["verdict"] == "AC"
    del body["cases"]
    key = str(uuid4())
    row = gql(ann, "submit", input={**body, "requestId": key})
    sid = row["id"]
    assert row == gql(ann, "submissionByRequest", requestId=key) == gql(ann, "submission", id=sid)
    gql(bob, "submissionByRequest", requestId=key, error=404)
    assert gql(ann, "submissionSource", id=sid) == SRC
    assert gql(ann, "submissionCase", id=sid, n=1)["input"] == "1 2"
    assert gql(ann, "submissionReport", id=sid)["cases"] == row["cases"]
    assert gql(ann, "mySubmissions", code="p001")["items"][0]["id"] == sid
    assert gql(bob, "profileSubmissions", handle="ann")["total"] == 1


def test_seed_preserves_manual_files_with_a_generator_prefix(seed, db, tmp_path, monkeypatch):
    monkeypatch.setattr(testgen, "MAKERS", {"AOJ-P001": lambda rng: [("2 2", "4")]})
    data = {"AOJ-P001": doc("AOJ-P001")}
    seed(**data)
    (tmp_path / "g1-02-extra.in").write_text("1 4")
    (tmp_path / "g1-02-extra.ans").write_text("5")
    problems.add_tests(db, "p001", tmp_path)
    before = stored(db, "p001")
    seed(**data)
    seed(**data)
    assert stored(db, "p001") == before
    (tmp_path / "g1-02.in").write_text("1 4")
    with pytest.raises(problems.Unprocessable, match="reserved"):
        problems.add_tests(db, "p001", tmp_path)


def test_import_validates_the_merged_count_and_bytes(seed, db, tmp_path, monkeypatch):
    for i in range(98):
        (tmp_path / f"{i}.in").write_text("1")
        (tmp_path / f"{i}.ans").write_text("1")
    assert problems.add_tests(db, "p001", tmp_path) == 98
    more = tmp_path / "more"
    more.mkdir()
    (more / "x.in").write_text("é")
    (more / "x.ans").write_text("1")
    with pytest.raises(problems.Unprocessable, match="100 tests"):
        problems.add_tests(db, "p001", more)
    assert len(stored(db, "p001")) == 100
    monkeypatch.setattr(problems, "MAX_BYTES", 6)
    with pytest.raises(problems.Unprocessable, match="128 MiB"):
        problems.add_tests(db, "p002", more)
    assert len(stored(db, "p002")) == 1
    monkeypatch.setattr(problems, "MAX_BYTES", 7)
    assert problems.add_tests(db, "p002", more) == 1


def test_resume_accepted_job_after_timeout_uses_original_test_snapshot(seed, ann, db, fake, monkeypatch):
    judge = FakeJudge([{"verdict": "AC"}] * 2, "AC")
    calls = []

    def answer(request):
        calls.append(request.method)
        return judge(request)

    fake(answer)
    with monkeypatch.context() as m:
        m.setattr(settings, "judge_wait_s", 0)
        sid = ann.post("/submissions", json=submission()).json()["id"]
    assert calls == ["POST"]
    db.execute(update(ProblemTest).values(input="updated"))
    db.commit()
    judging.queue.__init__()  # simulate a fresh worker
    catch_up(db)
    assert calls.count("POST") == 1
    saved = db.get(Submission, int(sid))
    assert saved.verdict == "AC" and saved.judge_job is None
    assert saved.report["cases"][0]["digest"] == submissions.digest("1 2", "3")


def test_permanent_refusal_stops_recovery(seed, ann, db, fake):
    judge = fake(FakeJudge([], "AC"))
    judge.refuse = (503, "busy")
    sid = ann.post("/submissions", json=submission()).json()["id"]
    judge.refuse = (422, "invalid tests")
    catch_up(db)
    assert not submissions.waiting(db)
    saved = ann.get(f"/submissions/{sid}").json()
    assert saved["verdict"] == "RJ" and "invalid tests" in saved["message"]


def test_output_failure_does_not_skip_other_cases_or_cleanup():
    calls = []

    def reply(req):
        calls.append(req.method)
        if req.url.path.endswith("/1") or req.method == "DELETE":
            raise httpx.ReadTimeout("offline", request=req)
        return httpx.Response(200, text="x" * 2000)

    result = {"id": "J1", "cases": [{"output": "short", "outputBytes": 2000} for _ in range(2)]}
    with httpx.Client(transport=httpx.MockTransport(reply), base_url="http://judge") as client:
        judging._whole_outputs(client, result)
    assert calls == ["GET", "GET", "DELETE"]
    assert [len(c["output"]) for c in result["cases"]] == [5, 2000]


def test_request_replay_does_not_reload_test_bodies(seed, ann, fake, monkeypatch):
    fake(FakeJudge([], "CE"))
    body = submission()
    saved = ann.post("/submissions", json=body).json()
    monkeypatch.setattr(problems, "tests_of", lambda *a, **kw: pytest.fail("unexpected read"))
    assert ann.post("/submissions", json=body).json() == saved
    assert ann.post("/submissions", json={**body, "source": "changed"}).status_code == 409


def test_rejudge_reads_one_locked_edition_and_releases_it_before_judging(seed, ann, db, fake, monkeypatch):
    from sqlalchemy.exc import OperationalError
    from app.core.db import SessionLocal
    from app.models.tables import Problem

    fake(FakeJudge([], "CE"))
    sid = int(ann.post("/submissions", json=submission()).json()["id"])
    original = problems.tests_of
    observed = []

    def between_reads(session, problem):
        with SessionLocal() as other, pytest.raises(OperationalError) as failure:
            other.get(Problem, problem.id, with_for_update={"nowait": True})
        assert failure.value.orig.sqlstate == "55P03"
        return original(session, problem)

    def judge(body, **kwargs):
        with SessionLocal() as other:
            other.scalar(select(Problem).where(Problem.code == "AOJ-P001").with_for_update(nowait=True))
        observed.append((body["timeMs"], body["tests"][0]["input"]))
        return {"verdict": "CE", "ms": 0, "memoryKb": 0, "cases": []}

    monkeypatch.setattr(problems, "tests_of", between_reads)
    monkeypatch.setattr(judging, "judge", judge)
    judging.rejudge(db, sid)
    assert observed == [(1000, "1 2")]


def test_seed_adopts_only_verified_legacy_batches(seed, db, monkeypatch):
    monkeypatch.setattr(testgen, "MAKERS", {"AOJ-P001": lambda rng: [("1 2", "3")]})
    again = {"AOJ-P001": doc("AOJ-P001")}
    seed(**again)
    db.execute(update(ProblemTest).values(generated=False))
    db.commit()
    seed(**again)
    assert len(stored(db, "p001")) == 2
    db.execute(update(ProblemTest).where(ProblemTest.generated).values(generated=False, input="manual"))
    db.commit()
    seed(**again)
    assert [t[-1] for t in stored(db, "p001")] == ["1 2", "1 2", "manual"]


def test_lost_job_is_replaced_only_after_confirmation(seed, ann, db, fake, monkeypatch):
    calls = []
    judge = FakeJudge([], "CE")

    def answer(request):
        calls.append(request.method)
        if request.method == "GET" and calls.count("POST") == 1:
            return httpx.Response(404, json={"detail": "no such submission"})
        return judge(request)

    fake(answer)
    monkeypatch.setattr(judging.queue, "FIRST_S", 0)
    sid = int(ann.post("/submissions", json=submission()).json()["id"])
    assert calls == ["POST", "GET"]
    catch_up(db)
    assert db.get(Submission, sid).verdict == "CE"
    assert calls.count("POST") == 2


def test_a_verdict_that_makes_no_sense_is_not_asked_after_again(seed, ann, db, fake):
    # every case accepted, and the whole not
    fake(FakeJudge([{"verdict": "AC"}] * 2, "WA"))
    sid = int(ann.post("/submissions", json=submission()).json()["id"])
    saved = db.get(Submission, sid)
    assert saved.verdict == "QU" and saved.judge_job is None


def test_one_stuck_output_leaves_time_for_the_rest(monkeypatch):
    clock = [0.0]
    monkeypatch.setattr(judging.time, "monotonic", lambda: clock[0])

    def reply(req):
        if req.url.path.endswith("/1"):
            clock[0] += req.extensions["timeout"]["read"]
            raise httpx.ReadTimeout("stuck", request=req)
        return httpx.Response(200, text="x" * 2000)

    result = {"id": "J1", "cases": [{"output": "short", "outputBytes": 2000} for _ in range(2)]}
    with httpx.Client(transport=httpx.MockTransport(reply), base_url="http://judge") as client:
        judging._whole_outputs(client, result)
    assert len(result["cases"][1]["output"]) == 2000


def test_a_member_sees_what_they_solved_and_what_they_only_tried(seed, ann, bob, anon, fake, gql):
    seed(**{c: doc(c) for c in ("AOJ-P001", "AOJ-P002", "AOJ-P003")})

    def send(who, problem, verdict):
        fake(FakeJudge([{"verdict": verdict}], verdict))
        assert who.post("/submissions", json={**submission(), "problem": problem}).status_code == 200

    send(ann, "p001", "AC")
    send(ann, "p001", "WA")  # solved once is solved
    send(ann, "p002", "WA")
    send(bob, "p003", "AC")
    assert {s["code"]: s["solved"] for s in gql(ann, "myProblems")} == {"AOJ-P001": True, "AOJ-P002": False}
    gql(anon, "myProblems", error=401)


def test_a_problem_lists_the_entries_that_link_to_it(seed, ann, bob, anon, gql):
    seed(**{c: doc(c) for c in ("AOJ-P001", "AOJ-P002")})

    def write(who, title, body):
        return who.post("/posts", json={"title": title, "body": body}).json()["code"]

    write(ann, "plain", "see [it](/problemset/p001)")
    liked = write(ann, "liked", "https://example.org/problemset/AOJ-P001?x=1")
    write(ann, "another problem", "/problemset/p0011 and /problemset/p002")
    write(ann, "no link", "P001 is hard")
    gone = write(ann, "gone", "/problemset/p001")
    ann.delete(f"/posts/{gone}")
    gql(bob, "votePost", code=liked, value=1)
    assert [p["title"] for p in gql(anon, "problemPosts", code="p001")] == ["liked", "plain"]
    gql(anon, "problemPosts", code="p009", error=404)
