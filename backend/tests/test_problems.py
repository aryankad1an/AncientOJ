"""The problemset: problems kept and served, and solutions judged through the API."""

import json

import httpx
import pytest
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.core.errors import Refusal
from app.models.tables import ProblemTest, User
from app.services import judging, problems, testgen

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
        "constraints": ["1 ≤ a, b ≤ 10^9"],
        "samples": [{"id": i, "input": a, "output": b} for i, a, b in samples],
    }


def row(code, **more):
    return {
        "code": code, "title": f"Problem {code}", "difficulty": "easy", "tags": ["math"],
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
        for t in problems.tests_of(db, problems.find(db, code))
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
        (1, True, "1", "1 2"), (2, False, "g1-01", "4 4"), (3, False, "g1-02", "6 1"), (4, False, "h", "0 0"),
    ]
    seed(**again)
    assert len(calls) == 1 and len(stored(db, "AOJ-P001")) == 4

    monkeypatch.setattr(testgen, "VERSION", 2)
    seed(**again)
    assert len(calls) == 2
    assert [name for _, _, name, _ in stored(db, "AOJ-P001")] == ["1", "g2-01", "g2-02", "h"]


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
    assert got[0] == row("AOJ-P001")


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
    assert problems.listing(db)[-1].code == "AOJ-P003"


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

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            if self.refuse:
                return httpx.Response(self.refuse[0], json={"detail": self.refuse[1]})
            self.sent = json.loads(request.content)
            return httpx.Response(202, json={"id": "J1", "status": "queued"})
        self.polls += 1
        if self.polls < 3:
            return httpx.Response(200, json={"id": "J1", "status": "running", "cases": []})
        cases = [
            {"id": t["id"], "ms": 5, "memoryKb": 900, "output": "out", **c}
            for t, c in zip(self.sent["tests"], self.cases)
        ]
        return httpx.Response(
            200,
            json={"id": "J1", "status": "done", "verdict": self.verdict, "cases": cases,
                  "ms": 5, "memoryKb": 900, **self.more},
        )


@pytest.fixture
def fake(monkeypatch):
    monkeypatch.setattr(judging, "POLL_S", 0)

    def install(judge: FakeJudge) -> FakeJudge:
        real = httpx.Client
        monkeypatch.setattr(
            judging.httpx, "Client",
            lambda **kw: real(transport=httpx.MockTransport(judge), **kw),
        )
        return judge

    return install


SRC = "print(sum(map(int, input().split())))"


def run_body(*cases, problem="p001", language="python3"):
    return {"problem": problem, "language": language, "source": SRC,
            "cases": [{"id": i, "input": a, "expected": b} for i, a, b in cases]}


def test_judging_is_for_members(seed, anon):
    assert anon.post("/run", json=run_body(("1", "1 2", "3"))).status_code == 401
    assert anon.post("/submissions", json={"problem": "p001", "language": "python3",
                                           "source": SRC}).status_code == 401


@pytest.mark.parametrize("language", ["python3", "java17", "rust"])
def test_a_run_is_judged_on_the_cases_sent_under_the_problems_terms(seed, ann, fake, language):
    judge = fake(FakeJudge([{"verdict": "AC"}, {"verdict": "WA"}], "WA"))
    got = ann.post("/run", json=run_body(("1", "1 2", "3"), ("2", "2 2", "5"), language=language)).json()
    assert judge.sent == {
        "language": language, "timeMs": 1000, "memoryMb": 64, "checker": {"kind": "tokens"},
        "source": SRC,
        "tests": [{"id": "1", "input": "1 2", "answer": "3"}, {"id": "2", "input": "2 2", "answer": "5"}],
    }
    assert judge.polls == 3
    assert got == {
        "id": "J1", "verdict": "WA",
        "cases": [
            {"id": "1", "verdict": "AC", "ms": 5, "memoryKb": 900, "input": "1 2", "expected": "3", "output": "out"},
            {"id": "2", "verdict": "WA", "ms": 5, "memoryKb": 900, "input": "2 2", "expected": "5", "output": "out"},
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


def test_a_submission_is_judged_on_every_test_and_shows_each_one(seed, ann, db, fake, tmp_path):
    (tmp_path / "h.in").write_text("8 8")
    (tmp_path / "h.ans").write_text("16")
    problems.add_tests(db, "p001", tmp_path)
    judge = fake(FakeJudge([{"verdict": "AC"}, {"verdict": "AC"},
                            {"verdict": "RE", "message": "stderr: 8 8"}], "RE", failedOn=3))
    got = ann.post("/submissions", json={"problem": "p001", "language": "cpp20", "source": SRC}).json()
    assert [(t["id"], t["input"]) for t in judge.sent["tests"]] == [("1", "1 2"), ("2", "2 2"), ("3", "8 8")]
    assert got["problem"] == "AOJ-P001"
    assert (got["verdict"], got["failedOn"], got["ms"], got["memoryKb"]) == ("RE", 3, 5, 900)
    assert got["cases"][2] == {"id": "3", "verdict": "RE", "ms": 5, "memoryKb": 900, "input": "8 8",
                               "expected": "16", "output": "out", "message": "stderr: 8 8"}


def test_a_long_test_shows_its_start_cut_at_a_line(seed, ann, db, fake, tmp_path):
    big = "\n".join("9" * 9 for _ in range(judging.SHOWN))
    (tmp_path / "big.in").write_text(big)
    (tmp_path / "big.ans").write_text("0")
    problems.add_tests(db, "p001", tmp_path)
    fake(FakeJudge([{"verdict": "AC"}] * 3, "AC"))
    shown = ann.post("/submissions", json={"problem": "p001", "language": "cpp20",
                                            "source": SRC}).json()["cases"][2]["input"]
    head, more = shown.rsplit("\n", 1)
    assert more == "…"
    assert len(head) <= judging.SHOWN and big.startswith(head + "\n")


def test_a_compile_error_says_what_the_compiler_said(seed, ann, fake):
    fake(FakeJudge([], "CE", message="main.cpp:1: error"))
    got = ann.post("/submissions", json={"problem": "p001", "language": "cpp20", "source": "x"}).json()
    assert (got["verdict"], got["message"], got["cases"]) == ("CE", "main.cpp:1: error", [])


@pytest.mark.parametrize(
    ("body", "said"),
    [
        (run_body(("1", "", ""), language="unknown"), "the judge does not run unknown yet"),
        (run_body(("1", "", ""), problem="p002"), "this problem's checker (real numbers) is not on the judge yet"),
        (run_body(), "there is nothing to run it on"),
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
