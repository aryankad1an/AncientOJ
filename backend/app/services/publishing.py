"""Publishing a Labs project as a problem (docs/labs). Labs supplies the tests,
the pictures and the rules they are judged by; the browser supplies the
statement as the problem page shows it, since only it parses what a setter
writes. A problem goes up at once, unreviewed until an operator approves it,
and taking it down withdraws it rather than deleting it: its submissions keep
their problem."""

import base64
import json
from datetime import date

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.errors import Forbidden, NotFound, TooLarge, Unprocessable
from app.models.schemas import FullProblemOut
from app.models.tables import Problem, ProblemCoauthor, ProblemFile, ProblemTest, User
from app.services import labs, problems

PROSE = ("statement", "input", "output", "notes")
# the statement as the browser parsed it; its tests and pictures come from labs
MAX_DOC = 2 * 1024 * 1024


def _blocks(doc: dict, key: str) -> list[dict]:
    got = doc.get(key, [])
    if not isinstance(got, list) or not all(isinstance(b, dict) and isinstance(b.get("k"), str) for b in got):
        raise Unprocessable(f"{key} is not a list of blocks")
    return got


def _page(doc: dict, code: str, files: set[str]) -> dict:
    """The page's own parts, checked, with each picture pointed at where the problem serves it."""
    if not isinstance(doc, dict):
        raise Unprocessable("the statement is not in the shape a problem keeps")
    if len(json.dumps(doc)) > MAX_DOC:
        raise TooLarge("the statement is over 2 MB")
    page = {key: _blocks(doc, key) for key in PROSE}
    origin = doc.get("origin", [])
    if not isinstance(origin, list) or not all(isinstance(s, dict) for s in origin):
        raise Unprocessable("origin is not a list of spans")
    constraints = doc.get("constraints", [])
    if not isinstance(constraints, list) or not all(isinstance(c, str) for c in constraints):
        raise Unprocessable("constraints are not a list of lines")

    for key in PROSE:
        for b in page[key]:
            if b["k"] != "img":
                continue
            name = b.get("name")
            if name not in files:
                raise Unprocessable(f"the statement places {name}, which is not in Files")
            b["src"] = f"/api/problems/{code}/files/{name}"
    page["origin"] = origin
    page["constraints"] = constraints
    if not page["notes"]:
        page["notes"] = None
    return page


def _next_code(db: Session) -> str:
    """The next free `AOJ-P…` code: the highest number in use, plus one."""
    taken = db.scalars(select(Problem.code).where(Problem.code.like("AOJ-P%"))).all()
    numbers = [int(c[5:]) for c in taken if c[5:].isdecimal()]
    return f"AOJ-P{max(numbers, default=0) + 1:03}"


def publish(db: Session, member: User, project_id: str, doc: dict) -> FullProblemOut:
    pkg = labs.internal("GET", f"/projects/{project_id}/package", member.id)
    if not pkg["tests"]:
        raise Unprocessable("a problem needs at least one test")
    problem = db.scalar(select(Problem).where(Problem.project_id == project_id))
    if problem is None:
        # a code is never handed out twice: two at once take one each
        db.execute(select(func.pg_advisory_xact_lock(7311)))
        problem = Problem(
            code=_next_code(db), project_id=project_id, source="labs", added=date.today()
        )
        db.add(problem)

    files = {f["name"]: f for f in pkg["files"]}
    page = _page(doc, problem.code, set(files))
    problem.title = pkg["title"][:120]
    problem.difficulty = pkg["difficulty"]
    problem.tags = pkg["tags"]
    problem.author_id = pkg["owner"]
    problem.org = pkg["org"] or None
    problem.time_ms = pkg["limits"]["timeMs"]
    problem.memory_mb = pkg["limits"]["memoryMb"]
    problem.checker = pkg["checker"]
    problem.judged_by = pkg["judgedBy"]
    problem.doc = page
    problem.approved = False
    problem.withdrawn = False
    db.flush()

    for table in (ProblemCoauthor, ProblemTest, ProblemFile):
        db.execute(delete(table).where(table.problem_id == problem.id))
    db.add_all(
        ProblemCoauthor(problem_id=problem.id, user_id=u, position=i)
        for i, u in enumerate(pkg["coauthors"])
    )
    db.add_all(
        ProblemTest(
            problem_id=problem.id, position=i + 1, sample=t["sample"], name=t["name"][:64],
            input=t["input"], answer=t["answer"], note=t["note"].strip() or None,
        )
        for i, t in enumerate(pkg["tests"])
    )
    db.add_all(
        ProblemFile(problem_id=problem.id, name=f["name"], type=f["type"], data=base64.b64decode(f["data"]))
        for f in files.values()
    )
    db.flush()
    # labs hears of it last, so a refusal there leaves the problem as it was
    labs.internal("PUT", f"/projects/{project_id}/published", member.id, {"code": problem.code})
    db.commit()
    return problems.full(db, problem.code)


def unpublish(db: Session, member: User, project_id: str) -> None:
    """Takes the problem out of the problemset; its page and submissions stay."""
    problem = db.scalar(select(Problem).where(Problem.project_id == project_id))
    if problem is None:
        raise NotFound("that project is not published")
    if problem.author_id != member.id:
        raise Forbidden("only the owner unpublishes a project")
    # labs keeps the code, which publishing again brings back, and reads the
    # withdrawal from the problem itself
    problem.withdrawn = True
    db.commit()
