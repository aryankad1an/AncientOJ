import pytest
from sqlalchemy import func, select

from app import cli
from app.models.tables import Alert, LoginSession, Post, User


@pytest.fixture
def run(monkeypatch, capsys):
    """Runs a command, answering what it asks, and returns its exit code and what it printed."""

    def go(*args, secret=()):
        hidden = iter(secret)
        monkeypatch.setattr("sys.argv", ["app.cli", *args])
        monkeypatch.setattr(cli, "getpass", lambda _: next(hidden))
        code = cli.main()
        out = capsys.readouterr()
        return code, out.out + out.err

    return go


@pytest.fixture
def sample(db):
    db.add(User(handle="Cy", archive_handle="Cy", first_name="Cy"))
    db.commit()


PW = "correct horse"


def test_a_new_password(run, ann, anon, db):
    code, _ = run("password", "ANN", secret=["another horse", "another horse"])
    assert code == 0
    assert ann.get("/auth/me").json() is None
    assert db.scalars(select(LoginSession)).all() == []
    assert anon.post("/auth/login", json={"handle": "ann", "password": PW}).status_code == 401
    assert anon.post("/auth/login", json={"handle": "ann", "password": "another horse"}).status_code == 200


def test_a_password_for_an_account_nobody_has(run, sample):
    code, said = run("password", "cy")
    assert code == 1 and "has no password and is not meant to have one" in said


def test_an_operator_cannot_set_a_weak_password_either(run, ann, anon):
    code, said = run("password", "ann", secret=[
        "short", "12345678", "another horse", "another house", "another horse", "another horse",
    ])
    assert code == 0 and "8 to 128 characters" in said and "too easy to guess" in said and "those differ" in said
    assert anon.post("/auth/login", json={"handle": "ann", "password": "another horse"}).status_code == 200


def test_nobody(run):
    code, said = run("password", "nobody")
    assert code == 1 and "nobody has that handle" in said


def test_featuring(run, entry, anon):
    featured = lambda: [p["code"] for p in anon.get("/posts?featured=true").json()["items"]]  # noqa: E731
    assert featured() == []
    assert run("feature", "b001")[0] == 0
    assert featured() == [entry["code"]]
    assert run("feature", "AOJ-B001", "--off")[0] == 0
    assert featured() == []
    code, said = run("feature", "b999")
    assert code == 1 and "no such entry" in said


def test_pinning(run, entry, anon):
    home = lambda: [(p["code"], p["pinned"]) for p in anon.get("/posts?featured=true").json()["items"]]  # noqa: E731
    assert run("pin", "b001")[0] == 0
    assert home() == [(entry["code"], True)]
    code, said = run("pin", "b001", "--off")
    assert code == 0 and "unpinned" in said
    # unpinned, it stays on the home page
    assert home() == [(entry["code"], False)]
    run("pin", "b001")
    # taken off, it is unpinned too
    run("feature", "b001", "--off")
    assert home() == []
    run("feature", "b001")
    assert home() == [(entry["code"], False)]


def test_an_unpinned_entry_off_the_home_page_stays_off(run, entry, anon):
    run("pin", "b001", "--off")
    assert anon.get("/posts?featured=true").json()["items"] == []


def test_featuring_keeps_a_pin(run, entry, anon):
    run("pin", "b001")
    run("feature", "b001")
    assert anon.get("/posts?featured=true").json()["items"][0]["pinned"] is True


def test_making_an_operator(run, ann):
    code, said = run("operator", "ANN")
    assert code == 0 and "ann is now an operator" in said
    assert ann.get("/auth/me").json()["operator"] is True
    code, said = run("operator", "ann", "--off")
    assert "no longer" in said
    assert ann.get("/auth/me").json()["operator"] is False
    code, said = run("operator", "nobody")
    assert code == 1 and "nobody has that handle" in said


def test_making_testers(run, db, ann, anon):
    code, said = run("testers", "12")
    assert code == 0 and "12 testers made" in said and "tester_012" in said
    made = db.scalars(select(User).where(User.handle.like("tester\\_%")).order_by(User.handle)).all()
    assert [u.handle for u in made] == [f"tester_{n:03d}" for n in range(1, 13)]
    # nobody can sign in as one, and each has a name of its own
    assert all(u.password_hash is None for u in made)
    assert len({(u.first_name, u.last_name) for u in made}) == 12
    assert anon.post("/auth/login", json={"handle": "tester_001", "password": PW}).status_code == 401

    # asked again, only the new ones are made
    code, said = run("testers", "15")
    assert code == 0 and "3 testers made" in said

    # and they come up when somebody starts typing a mention
    found = ann.get("/users", params={"q": "tester_00"}).json()
    assert [w["handle"] for w in found] == [f"tester_{n:03d}" for n in range(1, 9)]


def test_three_hundred_by_default_with_names_that_differ(run, db):
    code, said = run("testers")
    assert code == 0 and "300 testers made" in said
    names = db.execute(select(User.first_name, User.last_name).where(User.handle.like("tester\\_%"))).all()
    assert len(names) == 300 and len(set(names)) == 300


def test_removing_testers(run, db, ann, anon):
    run("testers", "5")
    # mentioned, so there are alerts for them; those go too
    ann.post("/posts", json={"title": "Hello", "body": "hi @tester_001 and @tester_002"})
    assert db.scalar(select(func.count()).select_from(Alert)) == 2
    code, said = run("testers", "--off")
    assert code == 0 and "5 testers removed" in said
    assert db.scalar(select(User).where(User.handle.like("tester\\_%"))) is None
    assert db.scalar(select(User).where(User.handle == "ann")) is not None
    assert db.scalar(select(Post).where(Post.title == "Hello")) is not None
    assert db.scalar(select(func.count()).select_from(Alert)) == 0


def test_a_tester_that_wrote_something_is_not_removed(run, db):
    run("testers", "2")
    t = db.scalar(select(User).where(User.handle == "tester_002"))
    db.add(Post(author_id=t.id, title="Mine", body="words"))
    db.commit()
    code, said = run("testers", "--off")
    assert code == 1 and "tester_002 has written on the blog" in said
    assert db.scalar(select(User).where(User.handle == "tester_001")) is not None


def test_making_a_sensible_number_of_testers(run):
    for bad in ("0", "1000"):
        code, said = run("testers", bad)
        assert code == 1 and "between 1 and 999" in said


def test_testers_leave_others_alone(run, db):
    db.add(User(handle="tester", first_name="Not one"))
    db.add(User(handle="testerx_1", first_name="Nor this"))
    db.commit()
    run("testers", "3")
    code, said = run("testers", "--off")
    assert "3 testers removed" in said
    assert {u.handle for u in db.scalars(select(User))} >= {"tester", "testerx_1"}


def test_adding_tests_to_a_problem_and_loading_a_problemset_without_it(run, came_with_the_site, db, tmp_path):
    from app.models.tables import Problem, ProblemTest

    (tmp_path / "a.in").write_text("1")
    (tmp_path / "a.ans").write_text("1")
    before = db.scalar(select(func.count()).select_from(ProblemTest))
    assert run("tests", "p002", str(tmp_path)) == (0, "1 tests added to AOJ-P002\n")
    assert db.scalar(select(func.count()).select_from(ProblemTest)) == before + 1
    code, said = run("tests", "p999", str(tmp_path))
    assert code == 1 and "there is no such problem" in said
    # the site comes with no problems, so one it used to come with goes
    assert run("problems") == (0, "0 problems loaded\n")
    assert db.scalar(select(func.count()).select_from(Problem)) == 0


def test_cleanup_uses_creation_provenance_and_skips_member_names(run, db, join):
    join("tester_real")
    join("Tester_001")
    assert run("testers", "2")[0] == 0
    assert run("testers", "--preview")[1].strip() == "tester_002"
    assert "1 testers removed" in run("testers", "--off")[1]
    assert "0 testers removed" in run("testers", "--off")[1]
    assert set(db.scalars(select(User.handle))) >= {"tester_real", "Tester_001"}
