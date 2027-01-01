"""The site as somebody meets it: its pages, and what they ask for, through the web app. Run with e2e/test.sh."""

import os
import re
import subprocess
import sys
import time
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from graphql import build_schema

ROOT = Path(__file__).parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from scripts.generate_graphql import SCHEMA, operations  # noqa: E402

SITE = os.environ["SITE_URL"]
QUERIES = {name: query for name, _, query in operations(build_schema(SCHEMA.read_text()))}


class Browser(httpx.Client):
    """Keeps its cookies, and says where a write comes from, as a browser does."""

    def __init__(self):
        super().__init__(base_url=SITE, headers={"Origin": SITE}, timeout=60)

    def ask(self, name, /, **variables):
        r = self.post("/api/graphql", json={"query": QUERIES[name], "operationName": name, "variables": variables})
        assert r.status_code == 200, r.text
        assert "errors" not in r.json(), r.text
        return r.json()["data"][name]

    def refused(self, name, /, **variables):
        """The status it is turned down with."""
        r = self.post("/api/graphql", json={"query": QUERIES[name], "operationName": name, "variables": variables})
        return r.json()["errors"][0]["extensions"]["status"]

    def page(self, path):
        r = self.get(path, follow_redirects=True)
        assert r.status_code == 200, (path, r.status_code)
        return r.text


def join(handle):
    browser = Browser()
    r = browser.post("/api/auth/signup", json={"handle": handle, "firstName": handle.title(), "password": "correct horse"})
    assert r.status_code == 201, r.text
    return browser


@pytest.fixture(scope="module")
def ann():
    return join("ann")


@pytest.fixture(scope="module")
def bob():
    return join("bob")


@pytest.fixture
def anon():
    return Browser()


def compose(*args):
    subprocess.run(["docker", "compose", *args], cwd=ROOT, check=True, capture_output=True)


def wait_for(what, seconds=60):
    """What `what` answers, as soon as it is something."""
    until = time.monotonic() + seconds
    while not (got := what()):
        assert time.monotonic() < until, "it took too long"
        time.sleep(0.3)
    return got


def send(who, code, source):
    return who.ask("submit", input={"problem": code, "language": "python3", "requestId": str(uuid4()), "source": source})


def submit(who, code, source):
    """The submission once it is judged."""
    sent = send(who, code, source)
    return wait_for(lambda: (s := who.ask("submission", id=sent["id"]))["verdict"] != "QU" and s)


def publish(who, project, title, text, solution, tests):
    """The project written, built and published. Its code, the statement it went out with and its revision."""
    pid = project["id"]
    revision = who.ask("patchProject", id=pid, revision=project["revision"], patch={
        "meta": {**project["meta"], "title": title}, "doc": {**project["doc"], **text},
        "solution": solution, "tests": tests})["revision"]
    who.ask("buildProject", id=pid)
    build = wait_for(lambda: (b := who.ask("buildProgress", id=pid))["state"] != "running" and b)
    assert build["state"] == "done", build
    assert [(t["verdict"], t["fault"]) for t in who.ask("projectBuild", id=pid)["tests"]] == [("AC", None)] * len(tests)
    doc = {**{k: [{"k": "p", "s": [{"t": v}]}] for k, v in text.items()}, "origin": [], "notes": []}
    return who.ask("publishProject", id=pid, revision=revision, doc=doc)["code"], doc, revision


def approve(who, code):
    compose("exec", "-T", "api", "python", "-m", "app.cli", "operator", who.ask("viewer")["username"])
    who.ask("approveProblem", code=code, approved=True, edition=who.ask("problem", code=code)["edition"])


@pytest.fixture(scope="module")
def problem(ann):
    """The code of a problem in the problemset, which a new site has none in."""
    project = ann.ask("createProject", name="Same again")
    code, _, _ = publish(ann, project, "Same again", {"statement": "Print n.", "input": "One number, n.", "output": "n."},
                         {"lang": "python3", "code": "print(input())"}, [{**project["tests"][0], "sample": True, "input": "3"}])
    approve(ann, code)
    return code


def test_a_new_site_opens_with_an_empty_problemset(anon):
    assert anon.ask("problems") == []
    assert "<h1" in anon.page("/problemset")


def test_every_service_answers(anon):
    assert anon.ask("status") == {"judge": True, "labs": True}


@pytest.mark.parametrize("path, says", [
    ("/", "AncientOJ"),
    ("/problemset", "{code}"),
    ("/problemset/{code}", "<h1"),
    ("/blog", "Blog"),
    ("/edu", "Edu"),
    ("/help", "What each verdict means"),
    ("/help/scripts", "Writing a test script"),
    ("/labs", "Labs"),
    ("/status", "Judge"),
    ("/info", "Licence"),
    ("/signin", "Sign in"),
    ("/inbox/messages/ann", "Sign in to see your messages."),
])
def test_a_page_comes_whole(anon, problem, path, says):
    html = anon.page(path.format(code=problem))
    assert says.format(code=problem) in html
    # its styles and its code are there too
    parts = set(re.findall(r'(?:href|src)="(/_next/static/[^"]+\.(?:css|js))"', html))
    assert any(p.endswith(".css") for p in parts) and any(p.endswith(".js") for p in parts)
    assert {anon.get(p).status_code for p in parts} == {200}


def test_what_is_not_there_says_so(anon):
    assert anon.get("/no-such-page").status_code == 404
    assert anon.get("/problemset/p999").status_code == 404
    assert anon.get("/blog/b999999999").status_code == 404
    assert anon.get("/profile/no-such-member").status_code == 404
    assert anon.get("/help/nothing").status_code == 404


def test_an_account_is_made_kept_and_left():
    cat = join("cat")
    cookie = next(c for c in cat.cookies.jar if c.name == "aoj_session")
    assert cookie.has_nonstandard_attr("HttpOnly")
    # the page made on the server knows who asked for it
    assert "cat" in cat.page("/profile")
    # a page of another site cannot write as them
    refused = cat.post("/api/graphql", headers={"Origin": "http://elsewhere.test"},
                       json={"query": QUERIES["createProject"], "variables": {"name": "Theirs"}})
    assert refused.status_code == 403 or "errors" in refused.json()
    assert cat.ask("projects") == []

    old = cookie.value
    assert cat.post("/api/auth/logout").status_code == 204
    again = Browser()
    again.cookies.set("aoj_session", old)
    assert again.ask("viewer") is None
    wrong = again.post("/api/auth/login", json={"handle": "cat", "password": "not it at all"})
    assert wrong.status_code == 401
    assert again.post("/api/auth/login", json={"handle": "cat", "password": "correct horse"}).status_code == 200
    assert again.ask("viewer")["username"] == "cat"


def test_an_entry_is_read_by_all_and_told_to_whoever_it_names(ann, bob, anon):
    entry = ann.ask("publishPost", input={"title": "On sweeping lines", "body": "Ask @bob about **events**."})
    html = anon.page(f"/blog?read={entry['code'].removeprefix('AOJ-').lower()}")
    assert "On sweeping lines" in html and "<strong>events</strong>" in html
    assert "On sweeping lines" in anon.page("/blog")
    assert bob.ask("unread")["alerts"] == 1


def test_two_members_meet_in_the_inbox():
    """One mentions, comments on and writes to the other, who sees each alert, the count and the conversation."""
    dee, eli = join("dee"), join("eli")
    about = eli.ask("publishPost", input={"title": "Prefix sums", "body": "How they work."})["code"]
    dee.ask("publishPost", input={"title": "A question", "body": "What does @eli think?"})
    # it comments on their entry and names them too, which is one alert, for the closer reason
    said = dee.ask("addComment", code=about, body="Thank you, @eli.")
    dee.ask("sendMessage", handle="eli", body="Hello.")
    assert eli.ask("unread") == {"alerts": 2, "messages": 1, "approvals": 0}
    alerts = eli.ask("alerts")["items"]
    assert [(a["kind"], a["title"]) for a in alerts] == [("comment", "Prefix sums"), ("mention", "A question")]
    assert "Prefix sums" in eli.page("/inbox")

    eli.ask("readAlerts", upTo=alerts[0]["id"])
    assert [(c["peer"]["handle"], c["unread"]) for c in eli.ask("chats")] == [("dee", 1)]
    assert [m["body"] for m in eli.ask("openChat", handle="dee")["items"]] == ["Hello."]
    assert eli.ask("unread") == {"alerts": 0, "messages": 0, "approvals": 0}

    eli.ask("sendMessage", handle="dee", body="Hello to you.")
    eli.ask("addComment", code=about, body="Any time.", parent=said["id"])
    assert dee.ask("unread") == {"alerts": 1, "messages": 1, "approvals": 0}
    assert [a["kind"] for a in dee.ask("alerts")["items"]] == ["reply"]


def test_a_problem_goes_from_labs_to_the_problemset_and_is_solved(ann, bob, anon):
    """Every service has a part in this one: the web app, the API, Labs, the judge and the database."""
    project = ann.ask("createProject", name="Double")
    pid = project["id"]
    typed = {**project["tests"][0], "id": "s", "sample": True, "input": "3"}
    made = {**project["tests"][0], "id": "t", "sample": False, "origin": "script", "lang": "python3",
            "code": "def generate(rnd):\n    print(rnd.randint(10, 99))"}
    text = {"statement": "Double n.", "input": "One number, n.", "output": "Twice n."}
    solution = {"lang": "cpp20", "code": "#include <iostream>\nint main() { long long n; std::cin >> n; std::cout << 2 * n; }"}
    code, doc, revision = publish(ann, project, "Twice as much", text, solution, [typed, made])
    approve(ann, code)
    short = code.removeprefix("AOJ-")
    assert "Twice as much" in anon.page("/problemset")
    assert "Double n." in anon.page(f"/problemset/{short.lower()}")

    assert submit(bob, code, "print(6)")["verdict"] == "WA"
    # once a minute each: the rest are other members'
    assert bob.refused("submit", input={"problem": code, "language": "python3", "requestId": str(uuid4()),
                                        "source": "print(6)"}) == 429
    fay = join("fay")
    right = submit(fay, code, "print(2 * int(input()))")
    assert right["verdict"] == "AC"
    mine = next(p for p in fay.ask("problems") if p["code"] == code)
    assert mine["solved"] == 1
    # a stranger reads the submission, and a hidden test's file through it
    case = anon.ask("submissionCase", id=right["id"], n=2)
    assert int(anon.get(case["downloads"]["answer"]).text) == 2 * int(case["input"])

    # edited and published again, the problemset keeps it as it is until the new version is approved
    revision = ann.ask("patchProject", id=pid, revision=revision, patch={
        "meta": {**project["meta"], "title": "Two times"}, "doc": {**project["doc"], **text, "statement": "Add n to n."}})["revision"]
    ann.ask("buildProject", id=pid)
    wait_for(lambda: ann.ask("buildProgress", id=pid)["state"] == "done")
    ann.ask("publishProject", id=pid, revision=revision,
            doc={**doc, "statement": [{"k": "p", "s": [{"t": "Add n to n."}]}]})
    place = f"/problemset/{short.lower()}"
    assert "Double n." in anon.page(place) and "Double n." in anon.page(f"{place}?version=waiting")
    assert "Two times" not in anon.page("/problemset")
    assert submit(join("gus"), code, "print(2 * int(input()))")["verdict"] == "AC"
    assert "Add n to n." in ann.page(f"{place}?version=waiting")
    assert ann.ask("projectStanding", id=pid)["published"] == {
        "code": code, "approved": True, "waiting": True, "withdrawn": False, "edited": False}
    ann.ask("approveProblem", code=code, approved=True, edition=ann.ask("problem", code=code, waiting=True)["edition"])
    assert "Add n to n." in anon.page(place) and "Two times" in anon.page("/problemset")


def test_two_authors_of_one_project_never_undo_each_others_saves(ann, bob):
    project = ann.ask("createProject", name="Shared")
    pid, first = project["id"], project["revision"]
    assert bob.refused("project", id=pid) == 404
    credited = {**project["meta"], "coauthors": ["bob"]}
    revision = ann.ask("patchProject", id=pid, revision=first, patch={"meta": credited})["revision"]

    theirs = bob.ask("project", id=pid)
    assert (theirs["role"], theirs["savedBy"], [p["id"] for p in bob.ask("projects")]) == ("coauthor", "ann", [pid])
    saved = bob.ask("patchProject", id=pid, revision=revision, patch={"name": "Bob's"})["revision"]
    assert ann.ask("projectStanding", id=pid)["revision"] == saved
    # Ann's page is a save behind: nothing of it is taken before she has read Bob's
    assert ann.refused("patchProject", id=pid, revision=revision, patch={"name": "Ann's"}) == 409
    now = ann.ask("project", id=pid)
    assert (now["name"], now["savedBy"]) == ("Bob's", "bob")
    # the publication and the authors are the owner's
    assert bob.refused("publishProject", id=pid, revision=saved, doc={"statement": [], "input": [], "output": [], "origin": [], "notes": []}) == 403
    assert bob.refused("removeProject", id=pid) == 403

    ann.ask("patchProject", id=pid, revision=saved, patch={"meta": {**credited, "coauthors": []}})
    assert bob.refused("patchProject", id=pid, revision=saved, patch={"name": "Bob's again"}) == 404
    assert bob.ask("projects") == []


def test_a_submission_outlives_the_judge_going_down(anon, problem):
    eve = join("eve")
    compose("stop", "--timeout", "2", "judge")
    try:
        wait_for(lambda: anon.ask("status") == {"judge": False, "labs": True})
        assert problem in anon.page(f"/problemset/{problem.removeprefix('AOJ-').lower()}")
        held = send(eve, problem, "print(0)")
        assert held["verdict"] == "QU"
    finally:
        compose("up", "-d", "--no-build", "--wait", "judge")

    def judged():
        mine = eve.ask("mySubmissions", code=problem)["items"]
        assert [s["id"] for s in mine] == [held["id"]]
        return mine[0]["verdict"] == "WA"

    wait_for(judged)


def test_the_api_is_told_where_a_visitor_is(ann):
    """Its limits for one address are worth nothing if every visitor seems to be the web app."""
    def sign_in(address, password):
        return Browser().post("/api/auth/login", json={"handle": "ann", "password": password},
                              headers={"X-Forwarded-For": address}).status_code

    assert [sign_in("192.0.2.1", "wrong") for _ in range(11)] == [401] * 10 + [429]
    assert sign_in("192.0.2.2", "correct horse") == 200


def test_there_is_no_image_resizer_to_keep_busy(anon):
    assert anon.get("/_next/image", params={"url": "/icon.svg", "w": 640, "q": 75}).status_code == 404
