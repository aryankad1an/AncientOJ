"""The problemset: problems, their tests, and loading them."""

import json
import re
from datetime import date
from pathlib import Path

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import BACKEND
from app.core.errors import NotFound, Unprocessable
from app.models.schemas import FullProblemOut, LimitsOut, ProblemOut, SampleOut
from app.models.tables import Problem, ProblemTest

SEED = BACKEND / "seed"


def code_of(raw: str) -> str:
    """`p001`, `P001` and `AOJ-P001` are one problem."""
    c = raw.strip().upper()
    return c if c.startswith("AOJ-") else f"AOJ-{c}"


def find(db: Session, code: str) -> Problem:
    problem = db.scalar(select(Problem).where(Problem.code == code_of(code)))
    if problem is None:
        raise NotFound("there is no such problem")
    return problem


def tests_of(db: Session, problem: Problem) -> list[ProblemTest]:
    return list(
        db.scalars(
            select(ProblemTest)
            .where(ProblemTest.problem_id == problem.id)
            .order_by(ProblemTest.position)
        )
    )


def row(p: Problem) -> ProblemOut:
    return ProblemOut(
        code=p.code,
        title=p.title,
        difficulty=p.difficulty,
        tags=p.tags,
        author=p.author,
        coauthors=p.coauthors,
        org=p.org,
        added=p.added,
        solved=p.solved,
        acceptance=p.acceptance,
    )


def listing(db: Session) -> list[ProblemOut]:
    return [row(p) for p in db.scalars(select(Problem).order_by(Problem.code))]


def full(db: Session, code: str) -> FullProblemOut:
    p = find(db, code)
    samples = [
        SampleOut(id=t.name, input=t.input, output=t.answer, note=t.note)
        for t in tests_of(db, p)
        if t.sample
    ]
    return FullProblemOut(
        **row(p).model_dump(),
        origin=p.doc.get("origin", []),
        limits=LimitsOut(time_ms=p.time_ms, memory_mb=p.memory_mb),
        checker=p.checker,
        statement=p.doc.get("statement", []),
        input=p.doc.get("input", []),
        output=p.doc.get("output", []),
        constraints=p.doc.get("constraints", []),
        samples=samples,
        notes=p.doc.get("notes"),
    )


DOC = ("origin", "statement", "input", "output", "constraints", "notes")


def load_seed(db: Session, seed: Path = SEED) -> int:
    """Puts `seed/problems.json` and `statements.json` in, again if they are there.
    Samples are replaced; tests added by hand stay, after them."""
    rows = json.loads((seed / "problems.json").read_text())
    docs = json.loads((seed / "statements.json").read_text())
    for r in rows:
        d = docs[r["code"]]
        p = db.scalar(select(Problem).where(Problem.code == r["code"]))
        if p is None:
            p = Problem(code=r["code"])
            db.add(p)
        p.title = r["title"]
        p.difficulty = r["difficulty"]
        p.tags = r["tags"]
        p.author = r["author"]
        p.coauthors = r.get("coauthors", [])
        p.org = r["org"]
        p.added = date.fromisoformat(r["added"])
        p.solved = r["solved"]
        p.acceptance = r["acceptance"]
        p.time_ms = d["limits"]["timeMs"]
        p.memory_mb = d["limits"]["memoryMb"]
        p.checker = d["checker"]
        p.doc = {k: d[k] for k in DOC if k in d}
        db.flush()

        kept = [
            (t.name, t.input, t.answer, t.note) for t in tests_of(db, p) if not t.sample
        ]
        db.execute(delete(ProblemTest).where(ProblemTest.problem_id == p.id))
        samples = [(s["id"], s["input"], s["output"], s.get("note")) for s in d["samples"]]
        for i, (name, inp, ans, note) in enumerate(samples + kept, 1):
            db.add(
                ProblemTest(
                    problem_id=p.id,
                    position=i,
                    sample=i <= len(samples),
                    name=name,
                    input=inp,
                    answer=ans,
                    note=note,
                )
            )
    db.commit()
    return len(rows)


def _natural(path: Path) -> list:
    """`2.in` before `10.in`."""
    return [(0, int(x), "") if x.isdigit() else (1, 0, x) for x in re.split(r"(\d+)", path.stem)]


def add_tests(db: Session, code: str, folder: Path) -> int:
    """Each `name.in` with its `name.ans`, in name order, after the problem's tests."""
    p = find(db, code)
    inputs = sorted(folder.glob("*.in"), key=_natural)
    if not inputs:
        raise NotFound(f"there are no .in files in {folder}")
    pairs = []
    for f in inputs:
        ans = f.with_suffix(".ans")
        if not ans.is_file():
            raise Unprocessable(f"{f.name} has no {ans.name} beside it")
        pairs.append((f.stem, f.read_text(), ans.read_text()))
    last = db.scalar(
        select(func.coalesce(func.max(ProblemTest.position), 0)).where(
            ProblemTest.problem_id == p.id
        )
    )
    for i, (name, inp, ans) in enumerate(pairs, last + 1):
        db.add(ProblemTest(problem_id=p.id, position=i, name=name, input=inp, answer=ans))
    db.commit()
    return len(pairs)
