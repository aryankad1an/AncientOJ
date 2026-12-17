"""Run explicitly with backend/test-workflow.sh against disposable services."""

import time
from uuid import uuid4

from app.services import problems


def submit(gql, client, code, source, language="python3"):
    return gql(client, "submit", input={
        "problem": code, "language": language, "requestId": str(uuid4()), "source": source,
    })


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
        "bounds": [{**project["bounds"][0], "hi": "100"}],
        "validator": {"on": True, "lang": "python3", "code": "def valid(n):\n    return n > 0"},
        "solution": {"lang": "python3", "code": source},
        "tests": tests,
    }
    assert gql(ann, "patchProject", id=pid, patch=patch)["revision"] > project["revision"]
    gql(ann, "buildProject", id=pid)
    deadline = time.monotonic() + 120
    while time.monotonic() < deadline:
        result = gql(ann, "buildProgress", id=pid)
        assert "tests" not in result
        if result["state"] != "running":
            break
        time.sleep(0.25)
    assert result["state"] == "done", result
    result = gql(ann, "projectBuild", id=pid)
    assert len(result["tests"]) == 60
    assert all(t["verdict"] == "AC" for t in result["tests"]), result
    assert gql(ann, "projectReadiness", id=pid)["ready"]
    doc = {key: [{"k": "p", "s": [{"t": patch["doc"][key]}]}] for key in ("statement", "input", "output")}
    doc.update(origin=[], constraints=[], notes=[])
    public = gql(ann, "publishProject", id=pid, doc=doc)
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
    gql(ann, "patchProject", id=pid, patch={"solution": {"lang": "python3", "code": "print(3)"}})
    gql(ann, "publishProject", id=pid, doc=doc, error=409)
    assert gql(ann, "unpublishProject", id=pid)
    gql(bob, "run", input=sample, error=422)
    assert gql(anon, "submission", id=failure["id"]) == failure
