"""Every test starts from empty tables in a database of its own, never the real one."""

import os
from types import SimpleNamespace

# backend/test.sh starts a throwaway Postgres and says where it is
if "TEST_DATABASE_URL" not in os.environ:
    raise SystemExit("run the tests with backend/test.sh, which gives them a database of their own")
os.environ["DATABASE_URL"] = os.environ["TEST_DATABASE_URL"]
# no test sends mail, nor a picture to be looked over
os.environ["RESEND_API_KEY"] = os.environ["OPENAI_API_KEY"] = ""

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.core.config import BACKEND
from app.core.db import Base, SessionLocal, engine
from app.core.limits import LIMITS
from app.main import app
from app.models import tables  # noqa: F401
from app.services import accounts, blog, emails, judging, mail, pictures, problems, setters, testgen
from app.services.runs import runs
from app.services.turns import turns
from tests import piles

assert (engine.url.database or "").endswith("_test"), "tests wipe the database they run on"


ALEMBIC = Config(BACKEND / "alembic.ini")


@pytest.fixture(scope="session", autouse=True)
def schema():
    """The tables as the migrations make them, which is how the real ones are made."""
    with engine.begin() as c:
        c.execute(text("drop schema public cascade"))
        c.execute(text("create schema public"))
    command.upgrade(ALEMBIC, "head")


@pytest.fixture(autouse=True)
def clean(schema, monkeypatch):
    # tests submit faster than a member may
    monkeypatch.setitem(LIMITS["pace"], "submissions", {"minute": 1000, "day": 1000})
    # mail is sent there and then, not a moment later
    monkeypatch.setattr(mail, "outbox", SimpleNamespace(submit=lambda job, *given: job(*given)))
    for throttle in (accounts.logins, accounts.hunted, accounts.networks, accounts.joins, accounts.changes,
                     emails.letters, emails.askers, emails.confirmations, pictures.asked):
        throttle._failures.clear()
    accounts.members._counts.clear()
    accounts.visitors._counts.clear()
    blog.forget_authors()
    judging.queue.__init__()
    judging.queue.AWAY_S = 0
    turns.__init__()
    runs.__init__()
    names = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with engine.begin() as c:
        c.execute(text(f"truncate {names} restart identity cascade"))


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


class Page(TestClient):
    """A browser's page: having asked for something to be judged, it waits for what comes of it."""

    waits = True

    def request(self, method, url, **kwargs):
        r = super().request(method, url, **kwargs)
        if not self.waits or method != "POST":
            return r
        turns.drain()
        again = {"/run": "/runs/", "/submissions": "/submissions/"}.get(url)
        return self.get(again + r.json()["id"]) if again and r.status_code == 200 else r


@pytest.fixture
def anon():
    return Page(app)


@pytest.fixture
def join():
    """Signs somebody up and returns a client that is signed in as them."""

    def make(handle: str) -> TestClient:
        client = Page(app)
        r = client.post(
            "/auth/signup",
            json={
                "handle": handle,
                "firstName": handle.title(),
                "password": "correct horse",
            },
        )
        assert r.status_code == 201, r.text
        return client

    return make


@pytest.fixture
def ann(join):
    return join("ann")


@pytest.fixture
def bob(join):
    return join("bob")


@pytest.fixture
def entry(ann):
    return ann.post("/posts", json={"title": "Hello", "body": "First **entry**."}).json()


@pytest.fixture
def came_with_the_site(db, monkeypatch):
    """The code of a problem loaded as one the site comes with, its solution and its makers beside it."""
    monkeypatch.setattr(setters, "ROOT", piles.FOLDER)
    monkeypatch.setitem(testgen.MAKERS, piles.CODE, piles.make)
    kept = setters.solution, setters.tests
    for read in kept:
        read.cache_clear()
    problems.load_seed(db, piles.FOLDER)
    yield piles.CODE
    for read in kept:
        read.cache_clear()


@pytest.fixture(scope="session")
def gql():
    """Send the same named operations as the browser."""
    from app.graph.resolvers import schema
    from scripts.generate_graphql import operations

    queries = {name: query for name, _, query in operations(schema)}

    def call(client, name, /, *, error=None, **variables):
        result = client.post("/graphql", json={
            "query": queries[name], "operationName": name, "variables": variables,
        })
        assert result.status_code == 200, result.text
        body = result.json()
        if error:
            first = body["errors"][0]
            assert first["extensions"]["status"] == error, body
            return first["message"]
        assert "errors" not in body, body
        again = {"run": "runResult", "submit": "submission"}.get(name) if client.waits else None
        return call(client, again, id=body["data"][name]["id"]) if again else body["data"][name]

    return call
