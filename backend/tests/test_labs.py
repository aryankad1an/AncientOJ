"""Labs through the API: the gateway to the labs service, and publishing."""

import json

import httpx
import pytest
from sqlalchemy import func, select, text, update

from app.core.config import settings
from app.core.errors import Conflict
from app.models.tables import Problem, ProblemTest, User
from app.services import judging, labs, problems, publishing


class FakeLabs:
    """The labs service: answers every call with `reply`, and keeps what it was sent."""

    def __init__(self, reply=None):
        self.sent: list[httpx.Request] = []
        self.reply = reply or (lambda req: httpx.Response(200, json={"ok": True}))

    def __call__(self, req: httpx.Request) -> httpx.Response:
        self.sent.append(req)
        return self.reply(req)


@pytest.fixture
def fake(monkeypatch, db):
    def install(service) -> FakeLabs:
        if isinstance(service, FakeProject):
            service.install(db)
        real = httpx.Client
        monkeypatch.setattr(
            labs.httpx, "Client", lambda **kw: real(transport=httpx.MockTransport(service), **kw)
        )
        labs._client.cache_clear()
        return service

    yield install
    labs._client.cache_clear()


def test_a_member_s_call_reaches_labs_as_the_api_vouches_for_it(ann, fake, db):
    service = fake(FakeLabs(lambda req: httpx.Response(
        201, content=b'{"id":"p1"}',
        headers={"content-type": "application/json", "x-internal": "not passed on"},
    )))
    me = db.scalar(select(User.id).where(User.handle == "ann"))
    r = ann.post("/labs/projects?x=1", json={"name": "hist"})

    assert (r.status_code, r.json()) == (201, {"id": "p1"})
    assert "x-internal" not in r.headers
    [sent] = service.sent
    assert (sent.method, sent.url.path, sent.url.query) == ("POST", "/projects", b"x=1")
    assert sent.content == b'{"name":"hist"}'
    assert sent.headers["x-labs-key"] == settings.labs_key
    assert sent.headers["x-labs-user"] == str(me)
    # the session stays with the API, and labs never hears the member speak for the API
    assert "cookie" not in sent.headers and "x-labs-internal" not in sent.headers


def test_a_picture_comes_back_unable_to_run_anything(ann, fake):
    csp = "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    fake(FakeLabs(lambda req: httpx.Response(
        200, content=b"<svg/>", headers={"content-type": "image/svg+xml", "content-security-policy": csp},
    )))
    r = ann.get("/labs/projects/p1/files/f1")
    assert (r.content, r.headers["content-type"], r.headers["content-security-policy"]) == (b"<svg/>", "image/svg+xml", csp)


def test_a_test_s_file_is_saved_under_the_name_labs_gives_it(ann, fake):
    named = 'attachment; filename="test-2-input.txt"'
    fake(FakeLabs(lambda req: httpx.Response(200, content=b"3", headers={"content-disposition": named})))
    assert ann.get("/labs/projects/p1/build/t2/input").headers["content-disposition"] == named


def test_a_refusal_from_labs_reaches_the_member_as_it_was_said(ann, fake):
    fake(FakeLabs(lambda req: httpx.Response(404, json={"detail": "no project with that id"})))
    r = ann.patch("/labs/projects/p9", json={"name": "x"})
    assert (r.status_code, r.json()) == (404, {"detail": "no project with that id"})


def test_nobody_reaches_labs_signed_out(anon, fake):
    service = fake(FakeLabs())
    assert anon.get("/labs/projects").status_code == 401
    assert service.sent == []


@pytest.mark.parametrize("path", ["projects/p1/package", "projects/p1/published"])
def test_what_publishing_asks_labs_for_is_not_a_member_s_to_ask(ann, fake, path):
    service = fake(FakeLabs())
    assert ann.get(f"/labs/{path}").status_code == 404
    assert ann.put(f"/labs/{path}", json={"code": "AOJ-P001"}).status_code == 404
    assert service.sent == []


def test_labs_not_running_is_said_plainly(ann, fake):
    def down(req):
        raise httpx.ConnectError("refused")

    fake(down)
    r = ann.get("/labs/projects")
    assert (r.status_code, r.json()) == (503, {"detail": labs.DOWN})


def test_a_project_may_be_larger_than_an_entry(ann, fake):
    fake(FakeLabs())
    big = {"name": "x", "doc": {"statement": "a" * (3 * 1024 * 1024)}}
    assert ann.patch("/labs/projects/p1", json=big).status_code == 200
    assert ann.post("/posts", json={"title": "t", "body": "a" * (3 * 1024 * 1024)}).status_code == 413


# ---------------------------------------------------------------- publishing

PNG = b"\x89PNG\r\n\x1a\nfake"


def page(*pictures):
    """The statement as the browser parses it, placing `pictures` by name."""
    return {
        "origin": [{"t": "Labs"}],
        "statement": [{"k": "p", "s": [{"t": "Add them."}]},
                      *({"k": "img", "name": n, "src": "", "alt": n} for n in pictures)],
        "input": [], "output": [], "notes": [],
    }


class FakeProject:
    """Labs, holding one project owned by `owner` and credited to `coauthors`."""

    def __init__(self, owner, coauthors=(), tests=None, judged_by=None, checker=None):
        self.tests = tests or [
            {"name": "s1", "sample": True, "input": "1 2\n", "answer": "3\n", "note": ""},
            {"name": "t1", "sample": False, "input": "5 5\n", "answer": "10\n", "note": ""},
        ]
        self.package = lambda: {
            "revision": 1, "owner": owner, "coauthors": list(coauthors), "code": self.code, "title": "Sum",
            "at": "2026-12-16T00:00:00.000001Z",
            "limits": {"timeMs": 1000, "memoryMb": 256},
            "checker": checker or {"kind": "tokens"}, "judgedBy": judged_by or {"kind": "ints"},
            "tests": self.tests,
            "files": [{"name": "tree.png", "type": "image/png", "data": "iVBORw0KGgpmYWtl"}],
        }
        self.code, self.calls = None, []

    def install(self, db):
        # Only the columns shared with the API, on the disposable unit test database.
        db.execute(text("CREATE SCHEMA IF NOT EXISTS labs"))
        db.execute(text("""CREATE TABLE IF NOT EXISTS labs.projects (
            id text PRIMARY KEY, owner_id bigint, revision integer, updated_at timestamptz,
            published_at timestamptz, published_code text)"""))
        db.execute(text("""INSERT INTO labs.projects VALUES ('p1', :owner, 1, now(), null, null)
            ON CONFLICT (id) DO UPDATE SET owner_id = excluded.owner_id, revision = 1,
            published_at = null, published_code = null"""), {"owner": self.package()["owner"]})
        db.commit()

    def __call__(self, req: httpx.Request) -> httpx.Response:
        self.calls.append((req.method, req.url.path))
        if req.url.path.endswith("/package"):
            return httpx.Response(200, json=self.package())
        return httpx.Response(204)


def ids(db, *handles):
    return [db.scalar(select(User.id).where(User.handle == h)) for h in handles]


PUBLISH = "/labs/projects/p1/publish"


def approve(db):
    db.execute(update(Problem).values(approved=True))
    db.commit()


def operator(db, handle):
    db.execute(update(User).where(User.handle == handle).values(operator=True))
    db.commit()


def test_a_published_project_is_its_setters_alone_until_an_operator_approves_it(ann, bob, anon, join, fake, db, gql, monkeypatch):
    ann_id, bob_id = ids(db, "ann", "bob")
    cat, opal = join("cat"), join("opal")
    operator(db, "opal")
    service = fake(FakeProject(ann_id, [bob_id]))
    got = ann.post(PUBLISH, json={"revision": 1, "doc": page("tree.png")}).json()

    assert (got["code"], got["approved"], got["waiting"], got["withdrawn"]) == ("AOJ-P001", False, False, False)
    assert (got["author"], got["coauthors"]) == ("ann", ["bob"])
    assert got["statement"][1]["src"] == "/api/problems/AOJ-P001/files/tree.png"
    assert [s["id"] for s in got["samples"]] == ["s1"]
    assert service.calls == [("GET", "/projects/p1/package")]
    assert db.execute(text("SELECT published_code, published_at = updated_at FROM labs.projects")).one() == ("AOJ-P001", True)

    # its author tries it out, which nobody else can come across
    monkeypatch.setattr(judging, "judge", lambda body, **kw: {
        "id": "J1", "verdict": "AC", "ms": 1, "memoryKb": 1,
        "cases": [{"id": t["id"], "verdict": "AC", "ms": 1, "memoryKb": 1} for t in body["tests"]]})
    code = {"problem": "p001", "language": "python3", "source": "print(3)"}
    sent = {**code, "requestId": "7f9c24e8-3b12-4fef-91e0-5a1c4f0b6d11"}
    sid = ann.post("/submissions", json=sent).json()["id"]
    run = {**code, "cases": [{"id": "s1", "input": "", "expected": ""}]}
    pages = ["/problems/p001", "/problems/p001/posts", "/problems/p001/files/tree.png", f"/submissions/{sid}",
             *(f"/submissions/{sid}/{part}" for part in ("report", "source", "cases/1", "cases/1/answer"))]

    def seen(reader):
        return {reader.get(path).status_code for path in pages}, len(reader.get("/problems").json()), \
            reader.get("/profiles/ann/submissions").json()["total"]

    def set_by(handle, reader):
        return [p["code"] for p in gql(reader, "problems", author=handle)]

    # on a setter's profile, for whoever may see it
    for reader in (ann, bob, opal):
        assert set_by("Ann", reader) == set_by("bob", reader) == ["AOJ-P001"]
        assert set_by("cat", reader) == set_by("nobody", reader) == []
        assert seen(reader) == ({200}, 1, 1)
        assert reader.post("/run", json=run).status_code == 200
    for reader in (cat, anon):
        assert seen(reader) == ({404}, 0, 0) and set_by("ann", reader) == []
    assert cat.post("/run", json=run).status_code == cat.post("/submissions", json=sent).status_code == 404

    gql(opal, "approveProblem", code="p001", edition=got["edition"], approved=True)
    assert seen(anon) == ({200}, 1, 1)
    pic = anon.get("/problems/p001/files/tree.png")
    assert (pic.content, pic.headers["content-type"]) == (PNG, "image/png")
    assert "sandbox" in pic.headers["content-security-policy"]
    assert anon.get("/problems/p001/files/other.png").status_code == 404
    # whoever has sent to it keeps what they sent, should the approval be taken back
    sid = cat.post("/submissions", json={**sent, "requestId": "7f9c24e8-3b12-4fef-91e0-5a1c4f0b6d12"}).json()["id"]
    gql(opal, "approveProblem", code="p001", edition=got["edition"], approved=False)
    assert cat.get("/problems/p001").status_code == anon.get(f"/submissions/{sid}").status_code == 404
    assert cat.get(f"/submissions/{sid}/source").json() == "print(3)"


def test_what_waits_for_an_operator_is_listed_to_them_as_an_approval_names_it(ann, join, fake, db, gql):
    opal = join("opal")
    operator(db, "opal")
    service = fake(FakeProject(*ids(db, "ann")))

    def waiting():
        got = gql(opal, "approvals")
        assert opal.get("/inbox/unread").json()["approvals"] == len(got)
        return [(a["code"], a["title"], a["author"], a["newer"]) for a in got]

    def approve_it():
        [a] = gql(opal, "approvals")
        gql(opal, "approveProblem", code=a["code"], edition=a["edition"], approved=True)

    assert waiting() == []
    ann.post(PUBLISH, json={"revision": 1, "doc": page()})
    assert waiting() == [("AOJ-P001", "Sum", "ann", False)]
    gql(ann, "approvals", error=403)
    assert ann.get("/inbox/unread").json()["approvals"] == 0
    approve_it()
    assert waiting() == []

    # a new version is listed under the name it will have, and leaves with the problem
    new = {**service.package(), "title": "Sum of two"}
    service.package = lambda: new
    ann.post(PUBLISH, json={"revision": 1, "doc": page()})
    assert waiting() == [("AOJ-P001", "Sum of two", "ann", True)]
    approve_it()
    assert waiting() == [] and ann.get("/problems").json()[0]["title"] == "Sum of two"
    db.execute(update(Problem).values(approved=False, withdrawn=True))
    db.commit()
    assert waiting() == []


def test_a_statement_placing_a_picture_it_does_not_have_publishes_nothing(ann, fake, db):
    service = fake(FakeProject(*ids(db, "ann")))
    r = ann.post("/labs/projects/p1/publish", json={"revision": 1, "doc": page("map.png")})
    assert (r.status_code, r.json()["detail"]) == (422, "the statement places map.png, which is not in Files")
    assert ann.get("/problems").json() == []
    assert ("PUT", "/projects/p1/published") not in service.calls


@pytest.mark.parametrize(("answer", "doc", "status", "said"), [
    ((409, '{"detail": "the tests have not been run"}'), {}, 409, "the tests have not been run"),
    ((500, "<h1>panic at build.rs</h1>"), {}, 503, labs.DOWN),
    ({"tests": []}, {}, 422, "a problem needs at least one test"),
    ({}, {"origin": "Labs"}, 422, "origin is not a list of spans"),
    ({}, {"origin": [{"t": "here", "a": "javascript:alert(1)"}]}, 422, "origin is not a list of spans"),
    ({}, {"notes": [{"k": "list", "items": [[{"t": "a"}]], "sub": {"0": [
        {"k": "list", "items": [[{"t": "b", "a": "//evil.test"}]]}]}}]}, 422, "notes is not a list of blocks"),
    ({}, {"notes": [{"k": "code", "t": "x" * publishing.MAX_DOC}]}, 413, "the statement is over 2 MB"),
])
def test_what_cannot_be_published_leaves_nothing_behind(ann, fake, db, answer, doc, status, said):
    service = FakeProject(*ids(db, "ann"))
    service.install(db)
    pack = service.package()
    if isinstance(answer, dict):
        service.package = lambda: {**pack, **answer}
        fake(service)
    else:
        fake(lambda req: httpx.Response(answer[0], text=answer[1]))
    r = ann.post(PUBLISH, json={"revision": 1, "doc": {**page(), **doc}})
    assert (r.status_code, r.json()["detail"]) == (status, said)
    assert db.scalar(select(Problem)) is None
    assert db.scalar(text("SELECT published_code FROM labs.projects")) is None


def test_save_during_package_assembly_rolls_back_publication(ann, fake, db):
    fake(FakeProject(*ids(db, "ann")))
    db.execute(text("UPDATE labs.projects SET revision = 2"))
    db.commit()
    r = ann.post("/labs/projects/p1/publish", json={"revision": 1, "doc": page()})
    assert r.status_code == 409
    assert ann.get("/problems").json() == []


def test_failed_commit_rolls_back_both_publication_records(ann, fake, db, monkeypatch):
    fake(FakeProject(*ids(db, "ann")))
    def fail():
        raise RuntimeError("commit failed")
    monkeypatch.setattr(db, "commit", fail)
    with pytest.raises(RuntimeError, match="commit failed"):
        publishing.publish(db, db.scalar(select(User).where(User.handle == "ann")), "p1", page(), 1)
    db.rollback()
    assert db.scalar(select(Problem)) is None
    assert db.scalar(text("SELECT published_code FROM labs.projects")) is None


def test_an_approved_problem_stays_as_it_is_until_its_new_version_is_approved(ann, bob, anon, join, fake, db, gql):
    ann_id, bob_id, _ = *ids(db, "ann", "bob"), join("cat")
    opal = join("opal")
    operator(db, "opal")
    service = fake(FakeProject(ann_id))
    first = ann.post(PUBLISH, json={"revision": 1, "doc": page("tree.png")}).json()
    gql(opal, "approveProblem", code="p001", edition=first["edition"], approved=True)
    was = anon.get("/problems/p001").json()

    def again(title, tests, picture, coauthors=()):
        new = {**service.package(), "title": title, "tests": tests, "coauthors": list(coauthors), "judgedBy": {"kind": "exact"},
               "limits": {"timeMs": 3000, "memoryMb": 64}, "files": [{"name": picture, "type": "image/png", "data": "bmV3"}]}
        service.package = lambda: new
        return ann.post(PUBLISH, json={"revision": 1, "doc": page(picture)}).json()

    tests = [{"name": "s1", "sample": True, "input": "7\n", "answer": "8\n", "note": "new"}]
    # the one that waits gives way to a later one, and it is the later one that is looked over
    earlier = again("Sum of three", service.tests, "tree.png")
    got = again("Sum of two", tests, "new.png", [bob_id])
    assert (got["code"], got["title"], got["approved"], got["waiting"]) == ("AOJ-P001", "Sum", True, True)
    assert anon.get("/problems/p001?version=waiting").json() == anon.get("/problems/p001").json() == was
    assert anon.get("/problems/p001/files/new.png?version=waiting").status_code == 404
    assert [(p["title"], p["waiting"]) for p in anon.get("/problems").json()] == [("Sum", False)]
    assert [t.input for t in problems.tests_of(db, problems.find(db, "p001", None))] == ["1 2\n", "5 5\n"]

    for reader in (ann, bob, opal):
        assert [(p["title"], p["waiting"]) for p in reader.get("/problems").json()] == [("Sum", True)]
        new = gql(reader, "problem", code="p001", waiting=True)
        assert (new["title"], new["approved"], new["judgeable"], new["coauthors"]) == ("Sum of two", False, False, ["bob"])
        assert (new["limits"], new["samples"][0]["note"]) == ({"timeMs": 3000, "memoryMb": 64}, "new")
        assert reader.get(new["statement"][1]["src"].removeprefix("/api")).content == b"new"

    gql(ann, "approveProblem", code="p001", edition=new["edition"], approved=True, error=403)
    waiting = gql(ann, "problem", code="p001", waiting=True)["edition"]
    assert waiting not in (earlier["edition"], was["edition"])
    gql(opal, "approveProblem", code="p001", edition=waiting - 1, approved=True, error=409)
    done = gql(opal, "approveProblem", code="p001", edition=waiting, approved=True)
    assert (done["title"], done["approved"], done["waiting"]) == ("Sum of two", True, False)
    shown = anon.get("/problems/p001").json()
    assert (shown["title"], shown["coauthors"], shown["samples"][0]["input"], shown["judgeable"]) == ("Sum of two", ["bob"], "7\n", True)
    assert anon.get(shown["statement"][1]["src"].removeprefix("/api")).content == b"new"
    assert anon.get("/problems/p001/files/tree.png").status_code == 404
    db.expire_all()
    problem = problems.find(db, "p001", None)
    assert ([t.input for t in problems.tests_of(db, problem)], problem.judged_by) == (["7\n"], {"kind": "exact"})
    # what was approved before it is not to be approved by a page still open on it
    gql(opal, "approveProblem", code="p001", edition=was["edition"], approved=False, error=409)


def test_an_unpublished_problem_keeps_its_page_and_is_neither_listed_nor_judged(ann, anon, fake, db):
    fake(FakeProject(*ids(db, "ann")))
    ann.post(PUBLISH, json={"revision": 1, "doc": page()})
    approve(db)
    ann.post(PUBLISH, json={"revision": 1, "doc": page()})
    assert ann.delete(PUBLISH).status_code == 204

    assert ann.get("/problems").json() == []
    shown = anon.get("/problems/p001").json()
    assert (shown["withdrawn"], shown["judgeable"]) == (True, False)
    # and the version of it that waited goes with it
    assert not ann.get("/problems/p001").json()["waiting"]
    r = ann.post("/run", json={"problem": "p001", "language": "python3", "source": "print(3)",
                               "cases": [{"id": "s1", "input": "", "expected": ""}]})
    assert (r.status_code, r.json()["detail"]) == (422, "this problem has been withdrawn")
    # published again, it is back under its own code, once it has been looked over
    got = ann.post(PUBLISH, json={"revision": 1, "doc": page()}).json()
    assert (got["code"], got["withdrawn"], got["approved"], got["waiting"]) == ("AOJ-P001", False, False, False)


def test_only_the_owner_or_an_operator_unpublishes(ann, bob, fake, db):
    fake(FakeProject(*ids(db, "ann")))
    ann.post("/labs/projects/p1/publish", json={"revision": 1, "doc": page()})
    r = bob.delete("/labs/projects/p1/publish")
    assert (r.status_code, r.json()["detail"]) == (403, "only the owner or an operator unpublishes a project")

    db.execute(update(User).where(User.handle == "bob").values(operator=True))
    db.commit()
    assert bob.delete("/labs/projects/p1/publish").status_code == 204
    assert ann.get("/problems").json() == []
    # one from the seed has no project, and the next load of it would bring it back
    assert bob.delete("/labs/projects/AOJ-P900/publish").status_code == 409
    # the owner may still put theirs back, to be looked over again
    got = ann.post("/labs/projects/p1/publish", json={"revision": 1, "doc": page()}).json()
    assert (got["withdrawn"], got["approved"]) == (False, False)


def test_a_labs_problem_is_judged_the_way_labs_says(ann, fake, db, monkeypatch):
    custom = {"kind": "custom", "language": "python3", "source": "import sys; sys.exit(0)"}
    special = {"kind": "special"}
    fake(FakeProject(*ids(db, "ann"), judged_by=custom, checker=special))
    got = ann.post("/labs/projects/p1/publish", json={"revision": 1, "doc": page()}).json()
    # the page names a custom checker, and the judge has the setter's program for it
    assert (got["checker"], got["judgeable"]) == (special, True)
    sent = []

    def judge(body, **kwargs):
        sent.append(body)
        return {"id": "J1", "verdict": "AC", "ms": 1, "memoryKb": 1,
                "cases": [{"id": t["id"], "verdict": "AC", "ms": 1, "memoryKb": 1} for t in body["tests"]]}

    monkeypatch.setattr(judging, "judge", judge)
    sample = {"problem": "p001", "language": "python3", "source": "print(3)",
              "cases": [{"id": "s1", "input": "", "expected": ""}]}
    ann.post("/run", json=sample)
    ann.post("/run", json={**sample, "cases": [{"id": "custom", "input": "1 2", "expected": ""}]})
    # own input has no answer for the setter's checker to be asked about
    assert [b["checker"] for b in sent] == [custom, {"kind": "tokens"}]


def test_the_seed_neither_takes_nor_removes_a_labs_problem(ann, fake, db, tmp_path):
    fake(FakeProject(*ids(db, "ann")))
    ann.post("/labs/projects/p1/publish", json={"revision": 1, "doc": page()})
    (tmp_path / "people.json").write_text('{"items": []}')
    (tmp_path / "statements.json").write_text("{}")
    (tmp_path / "problems.json").write_text("[]")
    problems.load_seed(db, tmp_path)
    assert db.scalar(select(Problem.code)) == "AOJ-P001"

    (tmp_path / "problems.json").write_text('[{"code": "AOJ-P001", "author": "ann"}]')
    db.execute(update(User).where(User.handle == "ann").values(archive_handle="ann"))
    with pytest.raises(Conflict, match="AOJ-P001 in seed/ is a problem published from Labs"):
        problems.load_seed(db, tmp_path)


@pytest.mark.parametrize("block", [
    {"k": "p"}, {"k": "list", "items": [None]},
    {"k": "img", "name": []}, {"k": "img", "name": "tree.png", "sized": True, "h": 10**9}, {"k": "table", "rows": [[{}]], "align": ["c"]},
    {"k": "p", "s": [{"t": {"bad": 1}}]}, {"k": "math", "t": "bad\x00text"},
    None, {"k": "script", "t": "alert(1)"}, {"k": "code", "t": "half \ud83d"},
])
def test_malformed_blocks_cannot_break_a_published_page(ann, fake, db, block):
    fake(FakeProject(*ids(db, "ann")))
    path = "/labs/projects/p1/publish"
    assert ann.post(path, json={"revision": 1, "doc": page()}).status_code == 200
    bad = json.dumps({"revision": 1, "doc": {**page(), "statement": [block]}})
    assert ann.post(path, content=bad, headers={"content-type": "application/json"}).status_code == 422
    assert ann.get("/problems/p001").json()["statement"] == page()["statement"]


def test_a_long_picture_name_with_url_punctuation_survives_publish(ann, fake, db):
    service = fake(FakeProject(*ids(db, "ann")))
    pack = service.package()
    name = "x" * 88 + "#1?%.png"
    pack["files"][0]["name"] = name
    service.package = lambda: pack
    res = ann.post("/labs/projects/p1/publish", json={"revision": 1, "doc": page(name)})
    assert res.status_code == 200
    src = res.json()["statement"][1]["src"]
    assert src.endswith("%231%3F%25.png")
    assert ann.get(src.removeprefix("/api")).content == PNG


def test_concurrent_first_publishes_keep_one_code(ann, db, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    wait = Barrier(6, timeout=60)
    project = FakeProject(*ids(db, "ann"))
    project.install(db)

    def internal(method, *args):
        if method == "GET":
            wait.wait()
            return project.package()

    monkeypatch.setattr(labs, "internal", internal)
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda _: ann.post("/labs/projects/p1/publish", json={"revision": 1, "doc": page()}), range(6)))
    assert all(r.status_code == 200 for r in results)
    assert {r.json()["code"] for r in results} == {"AOJ-P001"}
    assert db.scalar(select(func.count()).select_from(ProblemTest)) == 2


def test_graphql_labs(gql, fake, ann, anon):
    service = fake(FakeLabs(lambda req: httpx.Response(200, json={"revision": 4, "updated": "now"})))
    gql(anon, "projects", error=401)
    gql(ann, "project", id="p1/package", error=422)
    gql(ann, "dropProjectFile", id="p1", file="../published", error=422)
    assert not service.sent
    patch = {"name": "renamed", "tests": []}
    assert gql(ann, "patchProject", id="p1", revision=3, patch=patch)["revision"] == 4
    [sent] = service.sent
    assert sent.method == "PATCH" and sent.url.path == "/projects/p1"
    assert json.loads(sent.content) == {**patch, "revision": 3}
    assert sent.headers["x-labs-user"] and "x-labs-internal" not in sent.headers
    service.reply = lambda req: httpx.Response(409, json={"detail": "conflict"})
    assert gql(ann, "buildProject", id="p1", error=409) == "conflict"


def test_graphql_publishing_and_approval(gql, fake, ann, bob, db):
    service = fake(FakeProject(*ids(db, "ann")))
    published = gql(ann, "publishProject", id="p1", revision=1, doc=page("tree.png"))
    code = published["code"]
    assert published["statement"][1]["src"] == f"/api/problems/{code}/files/tree.png"
    assert service.calls[-1] == ("GET", "/projects/p1/package")
    gql(ann, "approveProblem", code=code, edition=published["edition"], approved=True, error=403)
    # nobody else is told which project it came from, its own setter included
    gql(ann, "problemProject", code=code, error=403)
    db.execute(update(User).where(User.handle == "bob").values(operator=True))
    db.commit()
    assert gql(bob, "approveProblem", code=code, edition=published["edition"], approved=True)["approved"]
    assert gql(bob, "problemProject", code=code) == "p1"

    assert gql(ann, "unpublishProject", id="p1")
    assert gql(ann, "problem", code=code)["withdrawn"]


def test_graphql_project_lifecycle(gql, ann, fake):
    summary = {
        "id": "p1", "name": "Sum", "kind": "problem", "owner": "ann", "role": "owner",
        "title": "Sum", "done": 1, "of": 5, "created": "now", "updated": "now", "published": None,
    }
    program = {"lang": "python3", "code": ""}
    project = {
        **summary, "revision": 1, "savedBy": "ann", "files": [], "tests": [], "format": [],
        "meta": {"title": "Sum", "origin": "", "timeMs": 1000, "memoryMb": 64, "coauthors": []},
        "doc": {"statement": "Add", "input": "", "output": "", "notes": ""},
        "validator": {**program, "reads": "stdin", "on": True}, "solution": program,
        "checker": {**program, "mode": "builtin", "builtin": "ints", "eps": "", "reads": "answer"},
    }
    upload = {"name": "tree.png", "type": "image/png", "w": 1, "h": 1}
    picture = {**upload, "revision": 2, "id": "f1", "bytes": 12, "added": "now", "url": "/api/labs/projects/p1/files/f1"}
    build = {"state": "idle", "step": "", "done": 0, "of": 0, "tests": [], "message": None}
    responses = {
        ("POST", "/projects"): project, ("GET", "/projects"): [summary],
        ("GET", "/projects/p1"): project, ("POST", "/projects/p1/duplicate"): {**project, "id": "p2"},
        ("POST", "/projects/p1/files"): picture, ("DELETE", "/projects/p1/files/f1"): {"revision": 3},
        ("GET", "/projects/p1/build"): build, ("POST", "/projects/p1/build"): {**build, "state": "running"},
        ("GET", "/projects/p1/readiness"): {"ready": True, "issues": []},
        ("DELETE", "/projects/p2"): None,
    }

    def reply(req):
        data = responses[(req.method, req.url.path)]
        return httpx.Response(200, json=data) if data is not None else httpx.Response(204)

    service = fake(FakeLabs(reply))
    assert gql(ann, "createProject", name="Sum") == project
    assert gql(ann, "projects") == [summary]
    assert gql(ann, "project", id="p1") == project
    assert gql(ann, "duplicateProject", id="p1")["id"] == "p2"
    assert gql(ann, "uploadProjectFile", id="p1", input={**upload, "data": "iVBORw0KGgpmYWtl"}) == picture
    assert gql(ann, "dropProjectFile", id="p1", file="f1") == 3
    assert gql(ann, "projectBuild", id="p1") == build
    assert gql(ann, "buildProject", id="p1", tests=["t1"])["state"] == "running"
    assert json.loads(service.sent[-1].content) == {"tests": ["t1"]}
    assert gql(ann, "projectReadiness", id="p1")["ready"]
    assert gql(ann, "removeProject", id="p2")


def test_graphql_build_projection_honours_aliases_fragments_and_directives(ann, fake, gql):
    progress = {"state": "running", "step": "judge", "done": 2, "of": 3, "message": None}
    service = fake(FakeLabs(lambda req: httpx.Response(
        200, json=progress if req.url.query else {**progress, "tests": [{"id": "t1"}]},
    )))
    assert gql(ann, "buildProgress", id="p1") == progress
    assert service.sent[-1].url.query == b"progress=true"
    query = """
        query Status($full: Boolean!) {
            projectBuild(id: "p1") { state ...Details }
        }
        fragment Details on Build { cases: tests @include(if: $full) { id } }
    """
    for full in (True, False):
        result = ann.post("/graphql", json={"query": query, "variables": {"full": full}}).json()
        assert service.sent[-1].url.query == (b"" if full else b"progress=true")
        assert result["data"]["projectBuild"].get("cases") == ([{"id": "t1"}] if full else None)


def test_stale_publication_and_approval_are_rejected(ann, bob, db, fake, gql):
    fake(FakeProject(*ids(db, "ann")))
    db.execute(update(User).where(User.handle == "bob").values(operator=True))
    db.commit()
    gql(ann, "publishProject", id="p1", revision=0, doc=page(), error=409)
    first = gql(ann, "publishProject", id="p1", revision=1, doc=page())
    latest = gql(ann, "publishProject", id="p1", revision=1, doc=page())
    code = first["code"]
    gql(bob, "approveProblem", code=code, edition=first["edition"], approved=True, error=409)
    assert not gql(bob, "problem", code=code)["approved"]
    assert gql(bob, "approveProblem", code=code, edition=latest["edition"], approved=True)["approved"]


def test_a_project_the_judge_would_refuse_is_not_published(ann, fake, db, monkeypatch):
    fake(FakeProject(*ids(db, "ann")))
    monkeypatch.setattr(problems, "MAX_TESTS", 0)
    assert ann.post("/labs/projects/p1/publish", json={"revision": 1, "doc": page()}).status_code == 422
    assert db.scalar(select(Problem)) is None
