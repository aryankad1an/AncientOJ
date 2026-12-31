"""Run explicitly with backend/test-workflow.sh against disposable services."""

import json
import re
import time
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import select, update

from app.core.errors import Conflict
from app.models.tables import User
from app.services import problems, seeded, setters
from tests import piles

DATA = Path(__file__).parents[2] / "frontend/data"
FRAMES = json.loads((DATA / "labs.json").read_text())["frames"]
LIBRARY = json.loads((DATA / "library.json").read_text())
HELP = json.loads((DATA / "help.json").read_text())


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


def patch(gql, client, pid, **parts):
    gql(client, "patchProject", id=pid, revision=gql(client, "project", id=pid)["revision"], patch=parts)


LANGS = pytest.mark.parametrize("lang", ["cpp20", "python3", "java17", "rust"])
# prints its input, or bytes that are no text
ECHO = {"lang": "python3", "code": "import sys\nout = sys.stdin.read()\n"
        "sys.stdout.buffer.write(b'\\xff\\xfe 1' if out.strip() == 'BYTES' else out.encode())"}


@LANGS
def test_what_every_program_starts_as_runs_and_lets_nothing_pass_unwritten(ann, gql, lang):
    project = gql(ann, "createProject", name="Blank")
    pid, blank = project["id"], project["tests"][0]
    patch(gql, ann, pid, solution=ECHO,
          validator={"lang": lang, "code": starter("validator", lang), "reads": "stdin", "on": True},
          checker={**project["checker"], "mode": "custom", "lang": lang, "code": starter("checker", lang), "reads": "answer"},
          tests=[{**blank, "id": "typed", "input": "1\n"},
                 {**blank, "id": "script", "origin": "script", "lang": lang, "code": starter("generator", lang)}])
    typed, script = built(gql, ann, pid)["tests"]
    assert (typed["valid"], typed["verdict"], typed["message"]) == (True, "WA", None)
    assert (script["valid"], script["fault"]) == (False, "the test script printed nothing")


# what checkers have started as before, which still judge the projects they are in: the
# words or the lines of each output against those of the answer beside it
WORDS = [("1  2\n\n3", "1 2 3", "AC"), ("é ü", "é ü", "AC"), ("1 2", "1 2 3", "WA"), ("1 2 3 4", "1 2 3", "WA"),
         ("1 2 4", "1 2 3", "WA"), ("BYTES", "1", "WA")]
LINES = [("1 2 \n3", "1 2\n3", "AC"), ("1 2 3", "1 2\n3", "WA"), ("BYTES", "1", "WA")]


@LANGS
def test_a_checker_kept_from_before_judges_as_it_did(ann, gql, lang):
    project = gql(ann, "createProject", name="Checked")
    for reads, frame, cases in [("answer", "checkerWords", WORDS), ("", "checkerLines", LINES)]:
        patch(gql, ann, project["id"], solution=ECHO,
              checker={**project["checker"], "mode": "custom", "lang": lang, "code": starter(frame, lang), "reads": reads},
              tests=[{**project["tests"][0], "id": str(i), "input": f"{out}\n", "answer": "custom", "expected": answer}
                     for i, (out, answer, _) in enumerate(cases)])
        got = built(gql, ann, project["id"])["tests"]
        assert [(t["verdict"], t["message"]) for t in got] == [(verdict, None) for *_, verdict in cases], reads


@LANGS
def test_every_checker_template_says_of_its_outputs_what_the_help_does(ann, gql, lang):
    project = gql(ann, "createProject", name="Tried")
    for c in LIBRARY["checker"]:
        tries = c["tries"]
        said = [(t["text"], verdict) for key, verdict in (("right", "AC"), ("wrong", "WA")) for t in tries[key]]
        said += [(tries["expected"], "AC"), ("", "WA"), ("BYTES", "WA")]
        # every test has the same input, and one more blank line after it than the last, which says what to print
        tell = f"import sys\ntext = sys.stdin.read()\nout = {[text for text, _ in said]!r}[len(text) - len(text.rstrip()) - 1]\n"
        patch(gql, ann, project["id"],
              solution={"lang": "python3", "code": tell + "sys.stdout.buffer.write(b'\\xff\\xfe 1' if out == 'BYTES' else out.encode())"},
              checker={**project["checker"], "mode": "custom", "lang": lang, "code": c["code"][lang], "reads": "answer"},
              tests=[{**project["tests"][0], "id": str(i), "input": tries["input"] + "\n" * (i + 1),
                      "answer": "custom", "expected": tries["expected"]} for i in range(len(said))])
        got = built(gql, ann, project["id"])["tests"]
        assert [(out, t["verdict"], t["message"]) for (out, _), t in zip(said, got)] == [
            (out, verdict, None) for out, verdict in said], c["id"]


@LANGS
def test_the_walkthrough_goes_as_the_help_says(ann, gql, lang):
    part = next(s for t in HELP["topics"] for s in t.get("sections", []) if s["id"] == "walkthrough")
    solution, checker = (step["code"][lang] for step in part["steps"] if "code" in step)
    rows = re.findall(r"\| \w\d \| `(\d+)` \| (?:from solution|[^|]*`([\d ]+)`) \|", json.dumps(part))
    project = gql(ann, "createProject", name="Walked")
    pid, blank = project["id"], project["tests"][0]
    assert blank["sample"] and not blank["input"]
    patch(gql, ann, pid, solution={"lang": lang, "code": solution},
          tests=[{**blank, "id": str(i), "sample": i == 0, "input": given,
                  **({"answer": "custom", "expected": typed} if typed else {})} for i, (given, typed) in enumerate(rows)])
    verdicts = lambda: [(t["verdict"], t["message"]) for t in built(gql, ann, pid)["tests"]]  # noqa: E731
    # tokens refuses the right answer that is not the solution's
    assert verdicts() == [("AC", None)] * 3 + [("WA", None)]
    # and a wrong solution passes where the expected output is its own
    wrong = {"lang": "python3", "code": "print(0, int(input()))"}
    patch(gql, ann, pid, solution=wrong)
    assert verdicts() == [("AC", None)] * 3 + [("WA", None)]
    patch(gql, ann, pid, solution={"lang": lang, "code": solution})
    own = {**project["checker"], "mode": "custom", "lang": lang, "code": checker, "reads": "answer"}
    patch(gql, ann, pid, checker=own)
    assert verdicts() == [("AC", None)] * 4
    # 0 and n, then what else a submission may print
    tries = part["tries"]
    said = [(t["text"], verdict) for key, verdict in (("right", "AC"), ("wrong", "WA")) for t in tries[key]]
    said += [("", "WA"), ("x 5", "WA"), ("1", "WA"), ("1 4 1", "WA"), ("-1 6", "WA"), ("9223372036854775807 1", "WA")]
    patch(gql, ann, pid, solution=wrong)
    assert verdicts() == [("WA", None)] * 4
    tell = f"import sys\ntext = sys.stdin.read()\nprint({[text for text, _ in said]!r}[len(text) - len(text.rstrip()) - 1])\n"
    patch(gql, ann, pid, solution={"lang": "python3", "code": tell},
          tests=[{**blank, "id": str(i), "input": tries["input"] + "\n" * (i + 1)} for i in range(len(said))])
    assert verdicts() == [(verdict, None) for _, verdict in said]


@LANGS
def test_every_script_template_prints_what_the_help_shows(ann, gql, lang):
    project = gql(ann, "createProject", name="Printed")
    tests = []
    for g in LIBRARY["generator"]:
        code = g["code"][lang]
        for name, value in re.findall(r"(\w+) = (\d+)", g["prints"]["with"]):
            code, found = re.subn(rf"(?m)^(.*\b{name}\b[^=\n]*= )\d+", rf"\g<1>{value}", code, count=1)
            assert found, (g["id"], name)
        tests.append({**project["tests"][0], "id": g["id"], "origin": "script", "lang": lang, "code": code, "seed": "5"})
    patch(gql, ann, project["id"], solution=ECHO, tests=tests)
    got = built(gql, ann, project["id"])["tests"]
    for g, t in zip(LIBRARY["generator"], got, strict=True):
        assert (t["fault"], t["verdict"]) == (None, "AC"), g["id"]
        shown, file = g["prints"]["text"], t["input"].rstrip("\n")
        # Python has random numbers of its own, so only the shape of the file is the same
        if lang != "python3":
            assert file == shown, g["id"]
        elif g["id"] != "cases":
            assert [len(line.split()) for line in file.split("\n")] == [len(line.split()) for line in shown.split("\n")], g["id"]


@LANGS
def test_every_validator_template_says_of_its_tests_what_the_help_does(ann, gql, lang):
    project = gql(ann, "createProject", name="Validated")
    pid = project["id"]
    for v in LIBRARY["validator"]:
        said = [(t["text"], ok) for ok, key in ((True, "right"), (False, "wrong")) for t in v["reads"][key]]
        said += [("x", False), ("-1", False), ("99999999999999999999", False)]
        patch(gql, ann, pid, solution={"lang": "python3", "code": "print(1)"},
              validator={"lang": lang, "code": v["code"][lang], "reads": "stdin", "on": True},
              tests=[{**project["tests"][0], "id": str(i), "input": f"{text}\n"} for i, (text, _) in enumerate(said)])
        got = built(gql, ann, pid)["tests"]
        assert [(text, t["valid"], t["fault"], t["verdict"]) for (text, _), t in zip(said, got)] == [
            (text, True, None, "AC") if ok else (text, False, "the validator returned false", None) for text, ok in said], v["id"]
    # switched off, it is kept and asked nothing
    patch(gql, ann, pid, validator={"lang": lang, "code": v["code"][lang], "reads": "stdin", "on": False})
    assert {t["fault"] for t in built(gql, ann, pid)["tests"]} == {None}
    assert gql(ann, "project", id=pid)["validator"]["code"] == v["code"][lang]


# throws in its function, and, where the language lets it, in what stands outside
CRASHES = [("cpp20", "bool {f} {{ throw 1; }}"), ("rust", 'fn {f} -> bool {{ panic!("no") }}'),
           ("python3", "def {f}:\n    return 1 // 0"), ("python3", "LIMIT = 1 // 0\ndef {f}:\n    return True"),
           ("java17", "boolean {f} {{ return 1 / (int) 0L == 1; }}"), ("java17", "static int limit = 1 / (int) 0L;\nboolean {f} {{ return true; }}")]


@pytest.mark.parametrize("lang, code", CRASHES)
def test_a_crash_is_not_taken_for_a_no(ann, gql, lang, code):
    project = gql(ann, "createProject", name="Crashes")
    pid = project["id"]
    takes = {"cpp20": "istream& inp, istream& ans", "python3": "inp, ans", "java17": "Scanner inp, Scanner ans",
             "rust": "inp: &str, ans: &str"}[lang]
    patch(gql, ann, pid, solution={"lang": "python3", "code": "print(1)"}, tests=[{**project["tests"][0], "input": "1\n"}],
          checker={**project["checker"], "mode": "custom", "lang": lang, "code": code.format(f=f"check({takes})"), "reads": "answer"})
    [test] = built(gql, ann, pid)["tests"]
    assert test["verdict"] == "RE" and test["message"].startswith("the checker failed"), test
    patch(gql, ann, pid, validator={"lang": lang, "code": code.format(f="valid()"), "reads": "stdin", "on": True})
    [test] = built(gql, ann, pid)["tests"]
    assert test["valid"] is False and re.match("the validator (exited|crashed)", test["fault"]), test


def test_piles_on_all_generated_cases(came_with_the_site, ann, anon, gql):
    problem = gql(anon, "problem", code="p002")
    assert problem["code"] == came_with_the_site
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


def test_what_is_shown_of_a_seeded_problem_makes_its_tests_and_solves_them(came_with_the_site, db, ann, gql):
    code = came_with_the_site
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


def test_a_seeded_problem_becomes_its_author_s_project_and_stays_theirs(came_with_the_site, db, ann, gql):
    code = came_with_the_site
    before = gql(ann, "problem", code=code)
    # its author, who signs in as ann here
    problem = problems.find(db, code, None)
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
    problems.load_seed(db, piles.FOLDER)
    # the problemset has it as it was, and its new version waits
    assert gql(ann, "problem", code=code)["title"] == before["title"]
    standing = gql(ann, "projectStanding", id=pid)["published"]
    assert (standing["approved"], standing["waiting"], standing["edited"]) == (True, True, False)
    new = gql(ann, "problem", code=code, waiting=True)
    problems.approve(db, User(operator=True), code, True, new["edition"])
    assert not gql(ann, "projectStanding", id=pid)["published"]["waiting"]
    after = gql(ann, "problem", code=code)
    assert (after["title"], after["tags"], after["org"]) == ("Three Heaps", before["tags"], before["org"])
    assert submit(gql, ann, code, setters.solution(code), "cpp20")["verdict"] == "AC"


def test_a_seeded_problem_labs_makes_other_tests_of_is_left_as_it_was(came_with_the_site, db, ann, gql):
    code = came_with_the_site
    problem = problems.find(db, code, None)
    problem.author_id = db.scalar(select(User.id).where(User.handle == "ann"))
    problems.tests_of(db, problem)[0].answer = "not what the solution prints"
    db.commit()
    had = gql(ann, "projects")
    with pytest.raises(Conflict, match="other tests"):
        seeded.adopt(db, code)
    db.expire_all()
    left = problems.find(db, code, None)
    assert (left.source, left.project_id) == ("seed", None)
    # and the project made to find that out is gone
    assert gql(ann, "projects") == had


def test_labs_to_public_history(ann, anon, bob, gql, db):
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
    assert gql(ann, "projectStanding", id=pid)["published"]["code"] == public["code"]
    assert len(public["samples"]) == 1 and not public["approved"]
    code = public["code"]
    sample = {"problem": code, "source": "print(2)", "language": "python3",
              "cases": [{"id": "1", "input": "", "expected": ""}]}
    # until it is approved it is there for its setters alone
    gql(bob, "run", input=sample, error=404)
    problems.approve(db, User(operator=True), code, True, gql(ann, "problem", code=code)["edition"])
    db.rollback()  # the page it answers with holds the problem's row until then
    assert gql(bob, "run", input=sample)["verdict"] == "AC"
    assert gql(anon, "profileSubmissions", handle="bob")["items"] == []
    failure = submit(gql, bob, code, "print(2)")
    assert (failure["verdict"], failure["failedOn"]) == ("WA", 2)
    assert [t["verdict"] for t in failure["cases"]] == ["AC", "WA", *["SK"] * 58]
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
