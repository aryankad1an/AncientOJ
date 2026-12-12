import pytest
from sqlalchemy import select

from app import cli
from app.models.tables import LoginSession, Post, User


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


def test_claiming(run, sample, anon):
    login = {"handle": "cy", "password": PW}
    assert anon.post("/auth/login", json=login).status_code == 401
    code, said = run("claim", "cy", secret=["short", PW, "other one", PW, PW])
    assert code == 0 and "Cy can sign in" in said
    assert "8 to 128" in said and "differ" in said
    assert PW not in said
    assert anon.post("/auth/login", json=login).json()["archive"] == "Cy"

    code, said = run("claim", "cy")
    assert code == 1 and "already claimed" in said


def test_a_new_password(run, ann, anon, db):
    code, _ = run("password", "ANN", secret=["another horse", "another horse"])
    assert code == 0
    assert ann.get("/auth/me").json() is None
    assert db.scalars(select(LoginSession)).all() == []
    assert anon.post("/auth/login", json={"handle": "ann", "password": PW}).status_code == 401
    assert anon.post("/auth/login", json={"handle": "ann", "password": "another horse"}).status_code == 200


def test_a_password_for_an_account_nobody_has(run, sample):
    code, said = run("password", "cy")
    assert code == 1 and "use `claim`" in said


@pytest.mark.parametrize("what", ["claim", "password"])
def test_nobody(run, what):
    code, said = run(what, "nobody")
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


def test_importing(run, db):
    assert "imported" in run("import")[1]
    n = len(db.scalars(select(Post)).all())
    code, said = run("import")
    assert code == 0 and "already there" in said
    assert len(db.scalars(select(Post)).all()) == n > 0


def test_an_operator_cannot_set_a_weak_password_either(run, sample, anon):
    code, said = run("claim", "cy", secret=["12345678", PW, PW])
    assert code == 0 and "too easy to guess" in said
    assert anon.post("/auth/login", json={"handle": "cy", "password": PW}).status_code == 200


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
