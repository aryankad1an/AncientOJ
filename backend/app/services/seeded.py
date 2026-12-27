"""A problem that came with the site, in the shape of the Labs project it never
had, so that an operator looks it over in the same view as any other. It goes by
its code where a project goes by its id. Its solution and its test scripts are its
setter's own (`setters`); where a problem has none, that is said."""

import base64
import re
import time

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import Conflict, Forbidden, NotFound, Unavailable, Unprocessable
from app.models.tables import Problem, ProblemFile, ProblemTest, User
from app.services import labs, problems, setters, testgen

# no project's id has a capital or a dash in it
CODE = re.compile(r"AOJ-P\d{1,9}")
FILE = re.compile(r"/?projects/(AOJ-P\d{1,9})/build/(\w[\w-]*)/(input|answer)")
# as much of a test's file as Labs shows; the whole of it is a download
START = 1024
MADE = "# The site's own generator made this test: backend/app/services/testgen.py."
LONG = "# This test was added by hand, and is too long to be set out here."
UNSOLVED = "none is kept: this problem came with the site, not from Labs"

NAME = re.compile(r"[A-Za-z]\w*(\[\w+\])*")
RANGE = re.compile(r"(\S+) ≤ (.+?) ≤ (\S+)")
NUMBER = re.compile(r"(-?)(?:(\d+)|(?:(\d+)[·×*])?10\^(\d+))")


def _find(db: Session, me: User, code: str) -> Problem:
    if not me.operator:
        raise Forbidden("only an operator can look over a problem")
    return problems.find(db, code)


# ---------------------------------------------------------------- the statement


def _span(s: dict) -> str:
    text = s["t"]
    if s.get("x"):
        return f"${text}$"
    if s.get("c"):
        return f"`` {text} ``" if "`" in text else f"`{text}`"
    if s.get("i"):
        text = f"*{text}*"
    if s.get("b"):
        text = f"**{text}**"
    return f"[{text}]({s['a']})" if s.get("a") else text


def _line(spans: list[dict]) -> str:
    return "".join(map(_span, spans))


def _block(b: dict) -> str:
    match b["k"]:
        case "p":
            return _line(b["s"])
        case "quote":
            return "\n".join(f"> {row}" for row in _line(b["s"]).split("\n"))
        case "h":
            return f"{'#' * max(1, b.get('lvl', 3) - 1)} {b['t']}"
        case "code":
            return f"```\n{b['t']}\n```"
        case "math":
            return f"$$\n{b['t']}\n$$"
        case "list":
            return "\n".join(f"{f'{i}.' if b.get('n') else '-'} {_line(row)}" for i, row in enumerate(b["items"], 1))
        case "table":
            rows = [b.get("head", []), *b["rows"]]
            lines = ["| " + " | ".join(map(_line, row)) + " |" for row in rows]
            rule = {"l": ":--", "c": ":-:", "r": "--:"}
            return "\n".join([lines[0], "| " + " | ".join(rule[a] for a in b["align"]) + " |", *lines[1:]])
        case "img":
            size = f" ={b.get('w') or ''}x{b.get('h') or ''}" if b.get("sized") else ""
            caption = f' "{b["cap"]}"' if b.get("cap") else ""
            return f"![{b.get('alt', '')}]({b['name']}{caption}{size})"
    return ""


def markdown(blocks: list[dict] | None) -> str:
    """The blocks a page is made of, as the Markdown that makes them."""
    return "\n\n".join(filter(None, map(_block, blocks or [])))


# -------------------------------------------------------------- the constraints


def _number(raw: str) -> str | None:
    m = NUMBER.fullmatch(raw)
    if not m:
        return None
    sign, plain, times, power = m.groups()
    return sign + (plain or str(int(times or 1) * 10 ** int(power)))


def constraints(lines: list[str]) -> tuple[list[dict], list[dict]]:
    """The lines a page prints, as ranges where they are ranges, and as facts where they are not."""
    bounds, facts = [], []
    for line in lines:
        m = RANGE.fullmatch(line.strip())
        lo, hi = (_number(m[1]), _number(m[3])) if m else (None, None)
        names = re.split(r",\s*", m[2]) if m else []
        if lo is None or hi is None or not all(NAME.fullmatch(n) for n in names):
            facts.append({"id": f"f{len(facts) + 1}", "text": line})
            continue
        bounds += [{"id": f"b{len(bounds) + i}", "name": n, "lo": lo, "hi": hi, "note": ""}
                   for i, n in enumerate(names, 1)]
    return bounds, facts


# ------------------------------------------------------------------ the project


def _tests(db: Session, p: Problem) -> list:
    t = ProblemTest
    return db.execute(
        select(t.id, t.sample, t.name, t.note,
               func.left(t.input, START).label("input"), func.octet_length(t.input).label("input_bytes"),
               func.left(t.answer, START).label("answer"), func.octet_length(t.answer).label("answer_bytes"))
        .where(t.problem_id == p.id).order_by(t.sample.desc(), t.position)
    ).all()


def _written(code: str, name: str) -> setters.Written | None:
    """The test as its setter wrote it, where this one was made from it."""
    written = setters.tests(code)
    return next((w for i, w in enumerate(written, 1) if name == testgen.name(i)), None)


def _test(code: str, t) -> dict:
    written = _written(code, t.name)
    typed = not (written and written.code) and max(t.input_bytes, t.answer_bytes) <= START
    solved = bool(setters.solution(code))
    if typed:
        script = ""
    elif written and written.code:
        script = written.code
    else:
        script = MADE if problems.MADE.fullmatch(t.name) else LONG
    return {
        "id": f"t{t.id}", "sample": t.sample, "note": t.note or "", "seed": written.seed if written else "",
        "origin": "manual" if typed else "script", "input": t.input if typed else "",
        "answer": "custom" if typed and not solved else "solution", "expected": t.answer if typed and not solved else "",
        "lang": "python3", "code": script,
    }


def project(db: Session, me: User, code: str) -> dict:
    return _shape(db, _find(db, me, code))


def _shape(db: Session, p: Problem) -> dict:
    owner = db.scalar(select(User.handle).where(User.id == p.author_id))
    bounds, facts = constraints(p.doc.get("constraints", []))
    kind = p.checker.get("kind")
    added = f"{p.added.isoformat()}T12:00:00+00:00"
    files = db.execute(select(ProblemFile.name, ProblemFile.type, func.octet_length(ProblemFile.data))
                       .where(ProblemFile.problem_id == p.id).order_by(ProblemFile.name))
    blank = {"lang": "cpp20", "code": ""}
    solution = setters.solution(p.code)
    return {
        "id": p.code, "name": p.title, "kind": "problem", "created": added, "updated": added,
        "title": p.title, "owner": owner, "role": "viewer", "done": 7 if solution else 6, "of": 7, "revision": 1,
        "published": {"code": p.code, "approved": p.approved, "withdrawn": p.withdrawn, "edited": False},
        "meta": {"title": p.title, "origin": _line(p.doc.get("origin", [])), "timeMs": p.time_ms,
                 "memoryMb": p.memory_mb, "coauthors": problems._coauthors(db, [p.id]).get(p.id, [])},
        "doc": {key: markdown(p.doc.get(key)) for key in ("statement", "input", "output", "notes")},
        "files": [{"id": name, "name": name, "type": type_, "bytes": size, "w": 0, "h": 0,
                   "added": p.added.isoformat(), "url": f"/api/problems/{p.code}/files/{name}"}
                  for name, type_, size in files],
        "bounds": bounds, "facts": facts, "sums": [], "format": [],
        "validator": {**blank, "on": False}, "solution": {"lang": "cpp20", "code": solution},
        "tests": [_test(p.code, t) for t in _tests(db, p)],
        "checker": {**blank, "mode": "builtin", "builtin": "rcmp" if kind == "float" else "wcmp",
                    "eps": str(p.checker.get("eps", "1e-6")), "reads": "answer"},
    }


def build(db: Session, me: User, code: str) -> dict:
    """The stored tests as a build would have left them. Their answers are the right ones by definition,
    so each stands as accepted, with no time: nothing was run."""
    rows = _tests(db, _find(db, me, code))
    return {
        "state": "done", "step": "judge", "done": len(rows), "of": len(rows), "message": None,
        "tests": [{
            "id": f"t{t.id}", "stale": False, "input": t.input, "inputBytes": t.input_bytes,
            "answer": t.answer, "answerBytes": t.answer_bytes, "output": None, "outputBytes": 0,
            "valid": True, "fault": None, "verdict": "AC", "message": None, "ms": 0, "memoryKb": 0,
        } for t in rows],
    }


def readiness(db: Session, me: User, code: str) -> dict:
    if setters.solution(_find(db, me, code).code):
        return {"ready": True, "issues": []}
    return {"ready": False, "issues": [{"section": "solution", "where": "Solution", "text": UNSOLVED}]}


def test_file(db: Session, me: User, code: str, test: str, part: str) -> tuple[str, str]:
    """The whole input or answer of a test, and a name to save it as."""
    p = _find(db, me, code)
    column = ProblemTest.input if part == "input" else ProblemTest.answer
    text = db.scalar(select(column).where(ProblemTest.problem_id == p.id, ProblemTest.id == int(test[1:]))) \
        if re.fullmatch(r"t\d{1,9}", test) else None
    if text is None:
        raise NotFound("the problem has no such test")
    return f"{p.code}-{test}-{part}.txt", text


# ------------------------------------------------------------- into Labs for good

# what a project keeps that its setter writes
KEYS = ("meta", "doc", "bounds", "sums", "facts", "format", "validator", "solution", "tests", "checker")
# far longer than any build of it takes
PATIENCE_S = 180


def adopt(db: Session, code: str) -> str:
    """Makes a seeded problem its author's own project in Labs, and answers the project's id. It is
    built there, and only taken if that comes to the very tests the problem has. From then on it is
    the project's to change: the seed no longer writes over it."""
    p = problems.find(db, code)
    if p.source != "seed":
        raise Conflict(f"{p.code} is a project in Labs already")
    if not setters.solution(p.code):
        raise Unprocessable(f"no solution is kept for {p.code}, and a project needs one")
    owner = p.author_id
    shape = _shape(db, p)
    stored = [(t.input.split(), t.answer.split()) for t in problems.tests_of(db, p)]
    pictures = db.scalars(select(ProblemFile).where(ProblemFile.problem_id == p.id)).all()

    pid = labs.internal("POST", "/projects", owner, {"name": p.title})["id"]
    at = f"/projects/{pid}"
    try:
        labs.internal("PATCH", at, owner, {key: shape[key] for key in KEYS})
        for f in pictures:
            data = base64.b64encode(f.data).decode()
            labs.internal("POST", f"{at}/files", owner, {"name": f.name, "type": f.type, "data": data})
        labs.internal("POST", f"{at}/build", owner, {})
        until = time.monotonic() + PATIENCE_S
        while labs.internal("GET", f"{at}/build?progress=true", owner)["state"] == "running":
            if time.monotonic() > until:
                raise Unavailable("its tests are still being run; try again later")
            time.sleep(0.3)
        package = labs.internal("GET", f"{at}/package", owner)
        if [(t["input"].split(), t["answer"].split()) for t in package["tests"]] != stored:
            raise Conflict("Labs makes other tests of it than it has, so it was left as it is")
        p.project_id, p.source = pid, "adopted"
        db.flush()
        labs.internal("PUT", f"{at}/published", owner, {"code": p.code, "at": package["at"]})
        db.commit()
    except Exception:
        db.rollback()
        labs.internal("DELETE", at, owner)
        raise
    return pid
