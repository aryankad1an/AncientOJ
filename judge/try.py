#!/usr/bin/env python3
"""Sends solutions to a running judge and prints what it says, test by test.

    python3 judge/try.py                       every example in judge/examples
    python3 judge/try.py my.cpp [problem dir]  one file, against examples/sum by default

The judge is at $JUDGE_URL, by default http://127.0.0.1:8090 (see compose.yaml).
An example's file name is the verdict it is written to get: tle.cpp, wa.py.
"""

import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

URL = os.environ.get("JUDGE_URL", "http://127.0.0.1:8090").rstrip("/")
HERE = Path(__file__).resolve().parent
LANGUAGES = {".cpp": "cpp20", ".py": "python3", ".java": "java17", ".rs": "rust"}


def call(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        URL + path, data=data, method=method, headers={"Content-Type": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return json.load(res)
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {path}: {e.code} {json.load(e).get('detail')}")
    except urllib.error.URLError as e:
        sys.exit(
            f"no judge at {URL} ({e.reason}). Start it with\n"
            "  docker compose --profile judge up --build -d judge"
        )


def submit(problem_dir, file):
    problem = json.loads((problem_dir / "problem.json").read_text())
    body = {**problem, "language": LANGUAGES[file.suffix], "source": file.read_text()}
    return call("POST", "/submissions", body)["id"]


def case_line(c):
    return f"{c['id']}:{c['verdict']} {c['ms']}ms {c['memoryKb'] / 1024:.1f}MB"


def wait(ids):
    """Polls until every id is done, yielding each as it finishes."""
    left = dict(ids)
    while left:
        for sid in list(left):
            s = call("GET", f"/submissions/{sid}")
            if s["status"] == "done":
                yield left.pop(sid), s
        time.sleep(0.2)


def every_example():
    files = sorted(
        (d, f)
        for d in HERE.joinpath("examples").iterdir()
        if d.is_dir()
        for f in d.iterdir()
        if f.suffix in LANGUAGES
    )
    # all queued at once: the judge takes them in order, a few at a time
    ids = {submit(d, f): (d, f) for d, f in files}
    print(f"queued {len(ids)} solutions at {URL}\n")
    wrong = 0
    for (d, f), s in wait(ids):
        named = f.stem.upper()
        mark = "ok" if s["verdict"] == named else f"WRONG, named {named}"
        cases = "  ".join(case_line(c) for c in s["cases"]) or (s.get("message") or "").splitlines()[0]
        print(f"{d.name}/{f.name:<8} {s['verdict']:<4} {mark:<4}  {cases}")
        wrong += s["verdict"] != named
    print(f"\n{len(ids) - wrong} of {len(ids)} got the verdict they are named after")
    return 1 if wrong else 0


def one(file, problem_dir):
    sid = submit(problem_dir, file)
    print(f"{file.name} against {problem_dir.name}: submission {sid}")
    (_, s), = wait({sid: None})
    print(f"verdict {s['verdict']}", f"(first failed on test {s['failedOn']})" if s["failedOn"] else "")
    if s.get("message"):
        print(s["message"])
    for c in s["cases"]:
        print(" ", case_line(c))
        for key in ("message", "output"):
            if c.get(key):
                print("    " + key + ": " + c[key].rstrip().replace("\n", "\n    "))
    return 0


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args:
        sys.exit(every_example())
    file = Path(args[0])
    if file.suffix not in LANGUAGES:
        sys.exit(f"{file}: a .cpp, .py, .java or .rs file")
    sys.exit(one(file, Path(args[1]) if len(args) > 1 else HERE / "examples" / "sum"))
