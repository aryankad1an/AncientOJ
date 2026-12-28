"""Run explicitly with backend/test-workflow.sh against disposable services."""

import json
import time
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import select, update

from app.core.errors import Conflict
from app.models.tables import User
from app.services import problems, seeded, setters

DATA = Path(__file__).parents[2] / "frontend/data"
FRAMES = json.loads((DATA / "labs.json").read_text())["frames"]
VALIDATORS = json.loads((DATA / "library.json").read_text())["validator"]


def submit(gql, client, code, source, language="python3"):
    return gql(client, "submit", input={
        "problem": code, "language": language, "requestId": str(uuid4()), "source": source,
    })


def built(gql, client, pid):
    """The project's build, run to its end."""
    gql(client, "buildProject", id=pid)
    deadline = time.monotonic() + 120
    while time.monotonic() < deadline:
        result = gql(client, "buildProgress", id=pid)
        assert "tests" not in result
        if result["state"] != "running":
            break
        time.sleep(0.25)
    assert result["state"] == "done", result
    return gql(client, "projectBuild", id=pid)


def starter(frame, lang):
    return "\n".join(filter(None, (FRAMES[frame][lang][part] for part in ("head", "body", "tail"))))


# what a checker starts out as, by what it reads: its frame, and what each of
# these outputs comes to against the answer beside it
TOKENS = [("1  2\n\n3", "1 2 3", "AC"), ("é ü", "é ü", "AC"), ("1 2", "1 2 3", "WA"), ("1 2 3 4", "1 2 3", "WA"),
          ("1 2 4", "1 2 3", "WA"), ("BYTES", "1", "WA")]
LINES = [("1 2 \n3", "1 2\n3", "AC"), ("1 2 3", "1 2\n3", "WA"), ("BYTES", "1", "WA")]


@pytest.mark.parametrize("lang", ["cpp20", "python3", "java17", "rust"])
def test_a_checker_judges_as_it_starts_out_in_every_language(ann, gql, lang):
    project = gql(ann, "createProject", name="Checked")
    # prints its input, or bytes that are no text
    echo = ("import sys\nout = sys.stdin.read()\n"
            "sys.stdout.buffer.write(b'\\xff\\xfe 1' if out.strip() == 'BYTES' else out.encode())")
    for reads, frame, cases in [("answer", "checker", TOKENS), ("", "checkerLines", LINES)]:
        code = starter(frame, lang)
        gql(ann, "patchProject", id=project["id"], revision=gql(ann, "project", id=project["id"])["revision"], patch={
            "solution": {"lang": "python3", "code": echo},
            "checker": {**project["checker"], "mode": "custom", "lang": lang, "code": code, "reads": reads},
            "tests": [{**project["tests"][0], "id": str(i), "input": f"{out}\n", "answer": "custom", "expected": answer}
                      for i, (out, answer, _) in enumerate(cases)],
        })
        got = built(gql, ann, project["id"])["tests"]
        assert [(t["verdict"], t["message"]) for t in got] == [(verdict, None) for *_, verdict in cases], reads


@pytest.mark.parametrize("lang", ["cpp20", "python3", "java17", "rust"])
def test_every_shipped_validator_says_of_its_tests_what_the_help_does(ann, gql, lang):
    project = gql(ann, "createProject", name="Validated")
    pid = project["id"]
    # what the editor starts with is run as it stands once it is switched on
    starting = {"id": "starter", "code": {lang: starter("validator", lang)},
                "reads": {"right": [{"text": "3\n4 9 2"}],
                          "wrong": [{"text": t} for t in ("0", "3\n4 9", "3\n4 9 2 7", "2\n5 0", "2\n5 x")]}}
    for v in [starting, *VALIDATORS]:
        said = [(t["text"], ok) for ok, key in ((True, "right"), (False, "wrong")) for t in v["reads"][key]]
        gql(ann, "patchProject", id=pid, revision=gql(ann, "project", id=pid)["revision"], patch={
            "solution": {"lang": "python3", "code": "print(1)"},
            "validator": {"lang": lang, "code": v["code"][lang], "reads": "stdin", "on": True},
            "tests": [{**project["tests"][0], "id": str(i), "input": f"{text}\n"} for i, (text, _) in enumerate(said)],
        })
        got = built(gql, ann, pid)["tests"]
        assert [(t["valid"], t["fault"], t["verdict"]) for t in got] == [
            (True, None, "AC") if ok else (False, "the validator returned false", None) for _, ok in said], v["id"]
    # switched off, it is kept and asked nothing
    gql(ann, "patchProject", id=pid, revision=gql(ann, "project", id=pid)["revision"],
        patch={"validator": {"lang": lang, "code": v["code"][lang], "reads": "stdin", "on": False}})
    assert {t["fault"] for t in built(gql, ann, pid)["tests"]} == {None}
    assert gql(ann, "project", id=pid)["validator"]["code"] == v["code"][lang]
    # a crash is not taken for a no
    crash = {"cpp20": "bool valid() { throw 1; }", "python3": "def valid():\n    return 1 // 0",
             "java17": "boolean valid() { return new int[0][0] == null || new int[0].length / 0 == 1; }",
             "rust": "fn valid() -> bool { panic!(\"no\") }"}[lang]
    gql(ann, "patchProject", id=pid, revision=gql(ann, "project", id=pid)["revision"],
        patch={"validator": {"lang": lang, "code": crash, "reads": "stdin"}})
    faults = {t["fault"].split(":")[0].split(" with ")[0] for t in built(gql, ann, pid)["tests"]}
    assert faults <= {"the validator exited", "the validator crashed"}, faults


def test_piles_on_all_generated_cases(db, ann, anon, gql):
    problems.load_seed(db)
    problem = gql(anon, "problem", code="p002")
    assert problem["code"] == "AOJ-P002"
    # Independently compute the minimum via half the total absolute deviation.
    source = """for _ in range(int(input())):
    piles = list(map(int, input().split()))
    mean, rem = divmod(sum(piles), 3)
    print(-1 if rem else sum(abs(x - mean) for x in piles) // 2)
"""
    result = submit(gql, ann, "p002", source)
    assert result["verdict"] == "AC", result
    assert len(result["cases"]) > len(problem["samples"])
    sample_only = submit(gql, ann, "p002", f"print({problem['samples'][0]['output']!r})")
    assert (sample_only["verdict"], sample_only["failedOn"]) == ("WA", 2)


def test_what_is_shown_of_a_seeded_problem_makes_its_tests_and_solves_them(db, ann, gql):
    problems.load_seed(db)
    code = "AOJ-P002"
    result = submit(gql, ann, code, setters.solution(code), "cpp20")
    assert result["verdict"] == "AC", result

    db.execute(update(User).where(User.handle == "ann").values(operator=True))
    db.commit()
    shown, kept = gql(ann, "project", id=code), gql(ann, "projectBuild", id=code)["tests"]
    mine = gql(ann, "createProject", name="Again")["id"]
    gql(ann, "patchProject", id=mine, revision=gql(ann, "project", id=mine)["revision"], patch={key: shown[key] for key in ("solution", "tests")})
    made = {t["id"]: t for t in built(gql, ann, mine)["tests"]}
    assert len(made) == len(kept)
    for t in kept:
        again = made[t["id"]]
        assert again["verdict"] == "AC", again
        for part in ("input", "answer"):
            whole = [ann.get(f"/labs/projects/{of}/build/{t['id']}/{part}").text.split() for of in (mine, code)]
            assert whole[0] == whole[1], (t["id"], part)


def test_a_seeded_problem_becomes_its_author_s_project_and_stays_theirs(db, ann, gql):
    problems.load_seed(db)
    code = "AOJ-P002"
    before = gql(ann, "problem", code=code)
    # its author, who signs in as ann here
    problem = problems.find(db, code)
    problem.author_id = db.scalar(select(User.id).where(User.handle == "ann"))
    db.commit()
    pid = seeded.adopt(db, code)
    mine = next(p for p in gql(ann, "projects") if p["id"] == pid)
    assert (mine["role"], mine["published"]["code"]) == ("owner", code)
    assert (mine["done"], mine["published"]["edited"], mine["published"]["approved"]) == (mine["of"], False, True)
    with pytest.raises(Conflict, match="already"):
        seeded.adopt(db, code)

    meta = gql(ann, "project", id=pid)["meta"]
    gql(ann, "patchProject", id=pid, revision=gql(ann, "project", id=pid)["revision"], patch={"meta": {**meta, "title": "Three Heaps"}})
    page = {k: before[k] for k in ("origin", "statement", "input", "output", "notes")}
    gql(ann, "publishProject", id=pid, revision=gql(ann, "project", id=pid)["revision"], doc=page)
    db.expire_all()
    problems.load_seed(db)
    after = gql(ann, "problem", code=code)
    assert (after["title"], after["tags"], after["org"]) == ("Three Heaps", before["tags"], before["org"])
    assert submit(gql, ann, code, setters.solution(code), "cpp20")["verdict"] == "AC"


def test_a_seeded_problem_labs_makes_other_tests_of_is_left_as_it_was(db, ann, gql):
    problems.load_seed(db)
    code = "AOJ-P002"
    problem = problems.find(db, code)
    problem.author_id = db.scalar(select(User.id).where(User.handle == "ann"))
    problems.tests_of(db, problem)[0].answer = "not what the solution prints"
    db.commit()
    had = gql(ann, "projects")
    with pytest.raises(Conflict, match="other tests"):
        seeded.adopt(db, code)
    db.expire_all()
    left = problems.find(db, code)
    assert (left.source, left.project_id) == ("seed", None)
    # and the project made to find that out is gone
    assert gql(ann, "projects") == had


def test_labs_to_public_history(ann, anon, bob, gql):
    project = gql(ann, "createProject", name="Double")
    pid = project["id"]
    gql(bob, "project", id=pid, error=404)
    gql(bob, "buildProgress", id=pid, error=404)
    source = "print(2 * int(input()))"
    tests = [{**project["tests"][0], "id": str(i), "sample": i == 1, "input": str(i)}
             for i in range(1, 61)]
    tests[-1].update(origin="script", lang="python3", code="def generate(rng):\n    print(100)")
    patch = {
        "meta": {**project["meta"], "title": "Double"},
        "doc": {**project["doc"], "statement": "Double n.", "input": "n", "output": "2n"},
        "validator": {"lang": "python3", "code": "def valid():\n    return int(input()) > 0", "reads": "stdin"},
        "solution": {"lang": "python3", "code": source},
        "tests": tests,
    }
    assert gql(ann, "patchProject", id=pid, revision=gql(ann, "project", id=pid)["revision"], patch=patch)["revision"] > project["revision"]
    gql(ann, "patchProject", id=pid, revision=project["revision"], patch={"doc": project["doc"]}, error=409)
    assert gql(ann, "project", id=pid)["doc"]["statement"] == "Double n."
    result = built(gql, ann, pid)
    assert len(result["tests"]) == 60
    assert all(t["verdict"] == "AC" for t in result["tests"]), result
    assert gql(ann, "projectReadiness", id=pid)["ready"]
    doc = {key: [{"k": "p", "s": [{"t": patch["doc"][key]}]}] for key in ("statement", "input", "output")}
    doc.update(origin=[], notes=[])
    public = gql(ann, "publishProject", id=pid, revision=gql(ann, "project", id=pid)["revision"], doc=doc)
    assert gql(ann, "projectStanding", id=pid)["code"] == public["code"]
    assert len(public["samples"]) == 1 and not public["approved"]
    code = public["code"]
    sample = {"problem": code, "source": "print(2)", "language": "python3",
              "cases": [{"id": "1", "input": "", "expected": ""}]}
    assert gql(bob, "run", input=sample)["verdict"] == "AC"
    assert gql(anon, "profileSubmissions", handle="bob")["items"] == []
    failure = submit(gql, bob, code, "print(2)")
    assert (failure["verdict"], failure["failedOn"]) == ("WA", 2)
    # a report carries no test data: a case's input and answer are read when it is opened
    for t in failure["cases"][1:]:
        assert not t["sample"] and t["input"] is None and t["expected"] is None and t["output"] is None
    case = gql(anon, "submissionCase", id=failure["id"], n=2)
    assert case["input"].strip() == "2" and case["expected"].strip() == "4"
    answer = anon.get(case["downloads"]["answer"].removeprefix("/api"))
    assert answer.status_code == 200 and answer.text.strip() == "4"
    assert submit(gql, bob, code, source)["verdict"] == "AC"
    assert submit(gql, bob, code, "print(")["verdict"] == "CE"
    assert submit(gql, bob, code, source)["verdict"] == "AC"
    listed = next(p for p in gql(anon, "problems") if p["code"] == code)
    assert (listed["solved"], listed["acceptance"]) == (1, 50)
    gql(ann, "patchProject", id=pid, revision=gql(ann, "project", id=pid)["revision"], patch={"solution": {"lang": "python3", "code": "print(3)"}})
    gql(ann, "publishProject", id=pid, revision=gql(ann, "project", id=pid)["revision"], doc=doc, error=409)
    assert gql(ann, "unpublishProject", id=pid)
    gql(bob, "run", input=sample, error=422)
    assert gql(anon, "submission", id=failure["id"]) == failure
