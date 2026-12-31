"""Publishing a Labs project as a problem (docs/labs). Labs supplies the tests,
the pictures and the rules they are judged by; the browser supplies the
statement as the problem page shows it, since only it parses what a setter
writes. A problem is in the problemset once an operator approves it. One that is
there stays as it is while a new version of it waits for the same, and taking it
down withdraws it rather than deleting it: its submissions keep their problem."""

import base64
import json
import re
from datetime import date
from urllib.parse import quote

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.errors import Conflict, Forbidden, NotFound, TooLarge, Unprocessable
from app.models.schemas import FullProblemOut
from app.models.tables import (
    Problem, ProblemCoauthor, ProblemFile, ProblemTest, ProblemVersion, User, VersionFile, VersionTest,
)
from app.services import labs, pace, problems, seeded

PROSE = ("statement", "input", "output", "notes")
# the statement as the browser parsed it; its tests and pictures come from labs
MAX_DOC = 2 * 1024 * 1024


def _list_of(items, valid) -> bool:
    return isinstance(items, list) and all(valid(item) for item in items)


# where a link may point, as `safeHref` in frontend/lib/markdown.ts has it: never a script
SAFE_HREF = re.compile(r"https?://|mailto:|/(?![/\\])|#", re.IGNORECASE)


def _spans(items) -> bool:
    return _list_of(items, lambda s: (
        isinstance(s, dict) and isinstance(s.get("t"), str)
        and all(isinstance(s.get(k, ""), str) for k in ("a", "m"))
        and all(isinstance(s.get(k, False), bool) for k in ("b", "i", "c", "hl", "x"))
        and (not s.get("a") or SAFE_HREF.match(s["a"]) is not None)
    ))


def _block(b) -> bool:
    """Validate nested content before RichText renders it on the public page."""
    if not isinstance(b, dict):
        return False
    match b.get("k"):
        case "p" | "quote":
            return _spans(b.get("s"))
        case "h" | "code" | "math":
            return (
                isinstance(b.get("t"), str)
                and type(b.get("lvl", 3)) is int
                and isinstance(b.get("lang", ""), str)
            )
        case "list":
            sub = b.get("sub", {})
            return (
                _list_of(b.get("items"), _spans)
                and all(isinstance(b.get(k, False), bool) for k in ("n", "in"))
                and isinstance(sub, dict)
                # the lists inside its items
                and all(_list_of(inner, lambda x: _block(x) and x["k"] == "list") for inner in sub.values())
            )
        case "table":
            return (
                _list_of(b.get("align"), lambda a: a in ("l", "c", "r"))
                and _list_of(b.get("head", []), _spans)
                and _list_of(b.get("rows"), lambda row: _list_of(row, _spans))
            )
        case "img" | "art":
            return (
                isinstance(b.get("name"), str)
                and all(isinstance(b.get(k, ""), str) for k in ("alt", "cap"))
                and all(type(b.get(k, 0)) is int for k in ("w", "h"))
                and isinstance(b.get("sized", False), bool)
                # a size the writer gave is one the page is laid out by
                and (not b.get("sized") or all(1 <= b.get(k, 1) <= 9999 for k in ("w", "h")))
            )
    return False


def _blocks(doc: dict, key: str) -> list[dict]:
    got = doc.get(key, [])
    try:
        right = _list_of(got, _block)
    except RecursionError:
        right = False
    if not right:
        raise Unprocessable(f"{key} is not a list of blocks")
    return got


def _contains_nul(value) -> bool:
    if isinstance(value, str):
        return "\x00" in value
    if isinstance(value, list):
        return any(map(_contains_nul, value))
    if isinstance(value, dict):
        return any(map(_contains_nul, value)) or any(map(_contains_nul, value.values()))
    return False


def _page(doc: dict, code: str, files: set[str]) -> dict:
    """The page's own parts, checked, with each picture pointed at where the problem serves it."""
    if not isinstance(doc, dict):
        raise Unprocessable("the statement is not in the shape a problem keeps")
    try:
        encoded = json.dumps(doc, ensure_ascii=False, allow_nan=False).encode()
    except (ValueError, RecursionError):
        raise Unprocessable("the statement contains invalid data") from None
    if b"\\u0000" in encoded and _contains_nul(doc):
        raise Unprocessable("the statement contains a NUL character")
    if len(encoded) > MAX_DOC:
        raise TooLarge("the statement is over 2 MB")
    page = {key: _blocks(doc, key) for key in PROSE}
    origin = doc.get("origin", [])
    if not _spans(origin):
        raise Unprocessable("origin is not a list of spans")

    for key in PROSE:
        for b in page[key]:
            if b["k"] != "img":
                continue
            name = b.get("name")
            if name not in files:
                raise Unprocessable(f"the statement places {name}, which is not in Files")
            b["src"] = f"/api/problems/{code}/files/{quote(name, safe='')}"
    page["origin"] = origin
    if not page["notes"]:
        page["notes"] = None
    return page


def _next_code(db: Session) -> str:
    """The next free `AOJ-P…` code: the highest number in use, plus one."""
    taken = db.scalars(select(Problem.code).where(Problem.code.like("AOJ-P%"))).all()
    numbers = [int(c[5:]) for c in taken if c[5:].isdecimal()]
    return f"AOJ-P{max(numbers, default=0) + 1:03}"


def publish(db: Session, member: User, project_id: str, doc: dict, revision: int) -> FullProblemOut:
    pkg = labs.internal("GET", f"/projects/{project_id}/package", member.id)
    if pkg["revision"] != revision:
        raise Conflict("the project changed. Reload and review it before publishing")
    if not pkg["tests"]:
        raise Unprocessable("a problem needs at least one test")
    problems.check_tests(len(pkg["tests"]), sum(len(t[k].encode()) for t in pkg["tests"] for k in ("input", "answer")))
    # Serialize first publication before looking up the project. A concurrent
    # request for this same project must see the first request's code.
    db.execute(select(func.pg_advisory_xact_lock(7311)))
    problem = db.scalar(select(Problem).where(Problem.project_id == project_id).with_for_update())
    if problem is None:
        pace.allow(db, member, "problems", Problem.author_id, Problem.added)
        problem = Problem(code=_next_code(db), project_id=project_id, source="labs", added=date.today())
        db.add(problem)

    files = {f["name"]: f for f in pkg["files"]}
    page = _page(doc, problem.code, set(files))
    problem.author_id = pkg["owner"]
    version = dict(
        title=pkg["title"][:120], time_ms=pkg["limits"]["timeMs"], memory_mb=pkg["limits"]["memoryMb"],
        checker=pkg["checker"], judged_by=pkg["judgedBy"], doc=page,
    )
    # what the problemset shows stays there until an operator approves what takes its place
    waits = bool(problem.approved and not problem.withdrawn and problem.id)
    edition = problems.next_edition(db, problem) if problem.id else 1
    if problem.id:
        db.execute(delete(ProblemVersion).where(ProblemVersion.problem_id == problem.id))
    if waits:
        db.add(ProblemVersion(problem_id=problem.id, edition=edition, coauthors=pkg["coauthors"], **version))
        tests, pictures = VersionTest, VersionFile
    else:
        for part, value in version.items():
            setattr(problem, part, value)
        problem.edition, problem.approved, problem.withdrawn = edition, False, False
        tests, pictures = ProblemTest, ProblemFile
    db.flush()

    if not waits:
        for table in (ProblemCoauthor, ProblemTest, ProblemFile):
            db.execute(delete(table).where(table.problem_id == problem.id))
        db.add_all(
            ProblemCoauthor(problem_id=problem.id, user_id=u, position=i)
            for i, u in enumerate(pkg["coauthors"])
        )
    db.add_all(
        tests(
            problem_id=problem.id, position=i + 1, sample=t["sample"], name=t["name"][:64],
            input=t["input"], answer=t["answer"], note=t["note"].strip() or None,
        )
        for i, t in enumerate(pkg["tests"])
    )
    db.add_all(
        pictures(problem_id=problem.id, name=f["name"], type=f["type"], data=base64.b64decode(f["data"]))
        for f in files.values()
    )
    db.flush()
    labs.record_publication(db, project_id, member.id, problem.code, revision)
    db.commit()
    return problems.full(db, problem.code, member)


def unpublish(db: Session, member: User, project_id: str) -> None:
    """Takes the problem out of the problemset; its page and submissions stay. Its owner does it, or an operator."""
    if member.operator and seeded.CODE.fullmatch(project_id):
        raise Conflict("this problem came with the site: it goes when it is taken out of the seed")
    problem = db.scalar(select(Problem).where(Problem.project_id == project_id).with_for_update())
    if problem is None:
        raise NotFound("that project is not published")
    if problem.author_id != member.id and not member.operator:
        raise Forbidden("only the owner or an operator unpublishes a project")
    # labs keeps the code, which publishing again brings back, and reads the
    # withdrawal from the problem itself
    problem.withdrawn = True
    # nothing of it waits any longer: published again, it is looked over anew
    db.execute(delete(ProblemVersion).where(ProblemVersion.problem_id == problem.id))
    db.commit()
