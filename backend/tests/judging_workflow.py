"""Run explicitly with backend/test-workflow.sh against disposable services."""

import time
from uuid import uuid4

from app.services import problems


def submit(client, code, source, language="python3"):
    r = client.post("/submissions", json={
        "problem": code, "language": language, "requestId": str(uuid4()), "source": source,
    })
    assert r.status_code == 200, r.text
    return r.json()


def test_piles_on_all_generated_cases(db, ann, anon):
    problems.load_seed(db)
    problem = anon.get("/problems/p002").json()
    assert problem["code"] == "AOJ-P002"
    # Independently compute the minimum via half the total absolute deviation.
    source = """for _ in range(int(input())):
    piles = list(map(int, input().split()))
    mean, rem = divmod(sum(piles), 3)
    print(-1 if rem else sum(abs(x - mean) for x in piles) // 2)
"""
    result = submit(ann, "p002", source)
    assert result["verdict"] == "AC", result
    assert len(result["cases"]) > len(problem["samples"])
    sample_only = submit(ann, "p002", f"print({problem['samples'][0]['output']!r})")
    assert (sample_only["verdict"], sample_only["failedOn"]) == ("WA", 2)


def test_labs_to_public_history(ann, anon, bob):
    project = ann.post("/labs/projects", json={"name": "Double"}).json()
    path = "/labs/projects/" + project["id"]
    assert bob.get(path).status_code == 404
    source = "print(2 * int(input()))"
    tests = [{**project["tests"][0], "id": str(i), "sample": i == 1, "input": str(i)}
             for i in range(1, 61)]
    tests[-1].update(origin="script", lang="python3", code="def generate(rng):\n    print(100)")
    patch = {
        "meta": {**project["meta"], "title": "Double", "tags": "math"},
        "doc": {**project["doc"], "statement": "Double n.", "input": "n", "output": "2n"},
        "bounds": [{**project["bounds"][0], "hi": "100"}],
        "validator": {"on": True, "lang": "python3", "code": "def valid(n):\n    return n > 0"},
        "solution": {"lang": "python3", "code": source},
        "tests": tests,
    }
    assert ann.patch(path, json=patch).status_code == 200
    assert ann.post(path + "/build", json={}).status_code == 202
    deadline = time.monotonic() + 120
    while time.monotonic() < deadline:
        result = ann.get(path + "/build").json()
        if result["state"] != "running":
            break
        time.sleep(0.25)
    assert result["state"] == "done", result
    assert len(result["tests"]) == 60
    assert all(t["verdict"] == "AC" for t in result["tests"]), result
    assert ann.get(path + "/readiness").json()["ready"]
    doc = {key: [{"k": "p", "s": [{"t": patch["doc"][key]}]}] for key in ("statement", "input", "output")}
    public = ann.post(path + "/publish", json={"doc": doc}).json()
    assert len(public["samples"]) == 1 and not public["approved"]
    code = public["code"]
    sample = {"problem": code, "source": "print(2)", "language": "python3",
              "cases": [{"id": "1", "input": "", "expected": ""}]}
    assert bob.post("/run", json=sample).json()["verdict"] == "AC"
    assert anon.get("/profiles/bob/submissions").json()["items"] == []
    failure = submit(bob, code, "print(2)")
    assert (failure["verdict"], failure["failedOn"]) == ("WA", 2)
    # a report carries no test data: a case's input and answer are read when it is opened
    assert all(set(t) == {"id", "ms", "memoryKb", "verdict", "sample"} and not t["sample"]
               for t in failure["cases"][1:])
    assert submit(bob, code, source)["verdict"] == "AC"
    assert submit(bob, code, "print(")["verdict"] == "CE"
    assert submit(bob, code, source)["verdict"] == "AC"
    listed = next(p for p in anon.get("/problems").json() if p["code"] == code)
    assert (listed["solved"], listed["acceptance"]) == (1, 50)
    assert ann.patch(path, json={"solution": {"lang": "python3", "code": "print(3)"}}).status_code == 200
    assert ann.post(path + "/publish", json={"doc": doc}).status_code == 409
    assert ann.delete(path + "/publish").status_code == 204
    assert bob.post("/run", json=sample).status_code == 422
    assert anon.get("/submissions/" + failure["id"]).json() == failure
