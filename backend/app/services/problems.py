"""The problemset: problems, their tests, and loading them."""

import copy
import json
import re
from collections import defaultdict
from datetime import date, datetime, time, timezone
from pathlib import Path

from sqlalchemy import case, delete, false, func, insert, literal, or_, select, true, update
from sqlalchemy.orm import Session, defer

from app.core.config import BACKEND
from app.core.errors import Conflict, Forbidden, NotFound, Unprocessable
from app.models.schemas import (
    ApprovalOut, AuthorCount, FullProblemOut, LimitsOut, OrgCount, ProblemOut, ProblemPage, ProblemState, SampleOut,
)
from app.models.tables import (
    Problem, ProblemCoauthor, ProblemFile, ProblemTest, ProblemVersion, Submission, User, VersionFile, VersionTest,
)
from app.services import accounts, testgen

SEED = BACKEND / "seed"

# what a problem's page may say the judge compares by, as the judge says it
CHECKERS = {"exact", "tokens", "ints", "yesno", "float"}

# a test `testgen` made, of any version of its makers
MADE = re.compile(r"g[0-9]+-[0-9]+")
MAX_TESTS = 100
MAX_BYTES = 128 << 20


def check_tests(count: int, size: int) -> None:
    if count > MAX_TESTS or size > MAX_BYTES:
        raise Unprocessable("at most 100 tests and 128 MiB of inputs and answers combined")


def code_of(raw: str) -> str:
    """`p001`, `P001` and `AOJ-P001` are one problem."""
    c = raw.strip().upper()
    return c if c.startswith("AOJ-") else f"AOJ-{c}"


def _visible(code: str):
    # Retired seed rows may still be referenced by public submission history.
    return (Problem.code == code_of(code)) & ~((Problem.source == "seed") & Problem.withdrawn)


def seen_by(reader: User | None):
    """Which problems are this reader's to see: the approved ones, and their own that wait."""
    if reader is None:
        return Problem.approved
    if reader.operator:
        return true()
    credited = select(ProblemCoauthor).where(
        ProblemCoauthor.problem_id == Problem.id, ProblemCoauthor.user_id == reader.id
    )
    return or_(Problem.approved, Problem.author_id == reader.id, credited.exists())


def _previewed_by(reader: User | None):
    """Which versions that wait are this reader's to see, beside the problem each is of."""
    if reader is None:
        return false()
    if reader.operator:
        return true()
    return or_(Problem.author_id == reader.id, literal(reader.id) == ProblemVersion.coauthors.any_())


def find(db: Session, code: str, reader: User | None, *, judging: bool = False) -> Problem:
    query = select(Problem).where(_visible(code), seen_by(reader))
    if judging:
        # Keep the checker, limits and tests on the same publication until commit.
        query = query.with_for_update(read=True)
    problem = db.scalar(query)
    if problem is None:
        raise NotFound("there is no such problem")
    return problem


def tests_of(db: Session, problem: Problem, *, samples: bool = False) -> list[ProblemTest]:
    """The samples first, as the page numbers them, wherever their setter put them; then the rest."""
    query = select(ProblemTest).where(ProblemTest.problem_id == problem.id).execution_options(populate_existing=True)
    if samples:
        query = query.where(ProblemTest.sample)
    return list(db.scalars(query.order_by(ProblemTest.sample.desc(), ProblemTest.position)))


def has_tests(db: Session, problem: Problem) -> bool:
    return bool(db.scalar(select(select(ProblemTest).where(ProblemTest.problem_id == problem.id).exists())))


def _coauthors(db: Session, ids: list[int]) -> dict[int, list[str]]:
    """Each problem's coauthors, by their handles as they are now, in the order named."""
    named = defaultdict(list)
    rows = db.execute(
        select(ProblemCoauthor.problem_id, User.handle)
        .join(User, User.id == ProblemCoauthor.user_id)
        .where(ProblemCoauthor.problem_id.in_(ids))
        .order_by(ProblemCoauthor.position)
    )
    for pid, handle in rows:
        named[pid].append(handle)
    return named


def _rows(db: Session, problems: list[tuple[Problem, str]], reader: User | None) -> list[ProblemOut]:
    """The list's lines. Setters go by their handle now: a rename follows them here."""
    newer = set(db.scalars(
        select(ProblemVersion.problem_id).join(Problem)
        .where(ProblemVersion.problem_id.in_([p.id for p, _ in problems]), _previewed_by(reader))
    )) if reader else set()
    co = _coauthors(db, [p.id for p, _ in problems])
    # Imported counts include archive activity. Labs has a complete local history.
    ids = [p.id for p, _ in problems if p.source == "labs"]
    stats = {}
    if ids:
        accepted = Submission.verdict == "AC"
        totals = db.execute(
            select(Submission.problem_id, func.count(Submission.user_id.distinct()).filter(accepted),
                   func.count().filter(accepted), func.count())
            .where(Submission.problem_id.in_(ids), Submission.verdict.not_in(("QU", "RJ")))
            .group_by(Submission.problem_id)
        )
        stats = {pid: (solved, (100 * ac + total // 2) // total) for pid, solved, ac, total in totals}
    return [
        ProblemOut(
            code=p.code,
            title=p.title,
            tags=p.tags,
            author=author,
            coauthors=co[p.id],
            org=p.org,
            added=p.added,
            solved=stats[p.id][0] if p.id in stats else p.solved,
            acceptance=stats[p.id][1] if p.id in stats else p.acceptance,
            approved=p.approved,
            waiting=p.id in newer,
            withdrawn=p.withdrawn,
        )
        for p, author in problems
    ]


def _with_author(query):
    return query.add_columns(User.handle).join(User, User.id == Problem.author_id)


def listing(db: Session, reader: User | None, author: str | None = None, *, page: int | None = None, per: int = 20):
    """The problemset, with the reader's own that wait for approval, and all of those for an operator.
    With `author`, only what that member set, alone or as a coauthor."""
    rows = select(Problem).options(defer(Problem.doc), defer(Problem.checker), defer(Problem.judged_by))
    query = _with_author(rows).where(Problem.withdrawn.is_(False), seen_by(reader))
    if author is not None:
        setter = accounts.by_handle(db, author)
        if setter is None:
            return [] if page is None else {"items": [], "page": 1, "pages": 1, "total": 0}
        shared = select(ProblemCoauthor).where(
            ProblemCoauthor.problem_id == Problem.id, ProblemCoauthor.user_id == setter.id
        )
        query = query.where(or_(Problem.author_id == setter.id, shared.exists()))
    query = query.order_by(func.length(Problem.code), Problem.code)
    if page is None:
        return _rows(db, list(db.execute(query)), reader)
    total = db.scalar(select(func.count()).select_from(query.order_by(None).subquery())) or 0
    pages = max(1, -(-total // per))
    page = min(page, pages)
    return {"items": _rows(db, list(db.execute(query.limit(per).offset((page - 1) * per))), reader),
            "page": page, "pages": pages, "total": total}


# a column of words opens A→Z; a column of numbers opens with the largest
_WORDS = {"code", "title", "author"}


def _newer(reader: User | None):
    """A version of this problem that waits, which this reader may see."""
    return (
        select(ProblemVersion.problem_id)
        .where(ProblemVersion.problem_id == Problem.id, _previewed_by(reader))
        .correlate(Problem)
        .exists()
    )


def _labs_stats():
    """Solve counts for Labs problems, from the submissions the site itself has judged."""
    accepted = Submission.verdict == "AC"
    return (
        select(
            Submission.problem_id.label("problem_id"),
            func.count(Submission.user_id.distinct()).filter(accepted).label("solved"),
            func.count().filter(accepted).label("ac"),
            func.count().label("n"),
        )
        .where(Submission.verdict.not_in(("QU", "RJ")))
        .group_by(Submission.problem_id)
        .subquery()
    )


def _shown_solved(stats):
    labs = Problem.source == "labs"
    return case((labs, func.coalesce(stats.c.solved, Problem.solved)), else_=Problem.solved)


def _shown_acceptance(stats):
    # the same rounding `_rows` uses: (100 * ac + n // 2) // n
    rate = (100 * stats.c.ac + stats.c.n.op("/")(2)).op("/")(stats.c.n)
    labs = Problem.source == "labs"
    return case((labs, func.coalesce(rate, Problem.acceptance)), else_=Problem.acceptance)


FACET_LIMIT = 50


def facets(db: Session, reader: User | None, kind: str, q: str = "", selected: str | None = None):
    """A bounded menu, searchable over the entire visible catalog; keep a valid selected value."""
    name = User.handle if kind == "author" else func.coalesce(Problem.org, "none")
    query = select(name, func.count()).select_from(Problem)
    if kind == "author":
        query = query.join(User, User.id == Problem.author_id)
    query = query.where(Problem.withdrawn.is_(False), seen_by(reader))
    searchable = case((name == "none", "none no organisation"), else_=name) if kind == "org" else name
    for word in q.lower().split():
        query = query.where(func.lower(searchable).contains(word, autoescape=True))
    query = query.group_by(name).order_by(
        case((name == selected, 0), (func.lower(name) == q.lower(), 1), else_=2), name
    ).limit(FACET_LIMIT)
    rows = sorted(db.execute(query), key=lambda row: row[0])
    return [(AuthorCount(handle=n, count=c) if kind == "author" else OrgCount(name=n, count=c))
            for n, c in rows]


def page_of(
    db: Session,
    reader: User | None,
    *,
    q: str | None = None,
    org: str | None = None,
    author: str | None = None,
    show: str = "approved",
    sort: str = "code",
    direction: str | None = None,
    page: int = 1,
    per: int = 20,
) -> ProblemPage:
    """The problemset a page at a time, after the same search, filters and sort the list has always used."""
    visible = (Problem.withdrawn.is_(False), seen_by(reader))
    newer = _newer(reader)
    waiting = db.scalar(
        select(Problem.id).where(*visible, or_(Problem.approved.is_(False), newer)).limit(1)
    ) is not None
    authors = facets(db, reader, "author", selected=author)
    orgs = facets(db, reader, "org", selected=org)

    stats = _labs_stats()
    said = func.lower(Problem.title + " " + Problem.code)
    listed = [
        *visible,
        or_(Problem.approved.is_(False), newer) if waiting and show == "waiting" else Problem.approved.is_(True),
    ]
    if q:
        listed.extend(said.contains(word, autoescape=True) for word in q.lower().split())
    if org == "none":
        listed.append(Problem.org.is_(None))
    elif org:
        listed.append(Problem.org == org)
    if author:
        listed.append(User.handle == author)

    counted = (
        select(func.count())
        .select_from(Problem)
        .join(User, User.id == Problem.author_id)
        .where(*listed)
    )
    total = db.scalar(counted) or 0
    pages = max(1, -(-total // per))
    page = min(page, pages)

    reverse = (direction or ("asc" if sort in _WORDS else "desc")) == "desc"
    solved, acceptance = _shown_solved(stats), _shown_acceptance(stats)
    order = {
        "code": (func.length(Problem.code), Problem.code),
        "title": (Problem.title, func.length(Problem.code), Problem.code),
        "author": (User.handle, func.length(Problem.code), Problem.code),
        "solved": (solved, func.length(Problem.code), Problem.code),
        "ac": (acceptance, func.length(Problem.code), Problem.code),
        "added": (Problem.added, func.length(Problem.code), Problem.code),
    }[sort]
    if reverse:
        # ties keep code order, as a stable sort of the old list did
        order = tuple(key.desc() for key in order) if sort == "code" else (order[0].desc(), *order[1:])

    rows = select(Problem).options(defer(Problem.doc), defer(Problem.checker), defer(Problem.judged_by))
    page_rows = db.execute(
        _with_author(rows)
        .outerjoin(stats, stats.c.problem_id == Problem.id)
        .where(*listed)
        .order_by(*order)
        .limit(per)
        .offset((page - 1) * per)
    )
    return ProblemPage(
        items=_rows(db, list(page_rows), reader),
        page=page,
        pages=pages,
        total=total,
        authors=authors,
        orgs=orgs,
        waiting=waiting,
    )


def _waits():
    """Whether there is anything of a problem for an operator to look over, `ProblemVersion` joined where it has one."""
    return Problem.withdrawn.is_(False) & (Problem.approved.is_(False) | ProblemVersion.problem_id.is_not(None))


def approvals(db: Session, me: User, *, page: int | None = None, per: int = 20):
    """What waits for an operator, the longest waiting first."""
    if not me.operator:
        raise Forbidden("only an operator can approve problems")
    since = func.coalesce(func.date(ProblemVersion.made_at), Problem.added)
    query = (
        select(
            Problem.code,
            func.coalesce(ProblemVersion.title, Problem.title).label("title"),
            User.handle.label("author"),
            func.coalesce(ProblemVersion.edition, Problem.edition).label("edition"),
            ProblemVersion.problem_id.is_not(None).label("newer"),
            since.label("date"),
        )
        .join(User, User.id == Problem.author_id)
        .outerjoin(ProblemVersion, ProblemVersion.problem_id == Problem.id)
        .where(_waits())
        .order_by(since, Problem.id)
    )
    if page is None:
        return [ApprovalOut(**r._mapping) for r in db.execute(query)]
    total = to_approve(db, me)
    pages = max(1, -(-total // per))
    page = min(page, pages)
    return {"items": [ApprovalOut(**r._mapping) for r in db.execute(query.limit(per).offset((page - 1) * per))],
            "page": page, "pages": pages, "total": total}


def to_approve(db: Session, me: User) -> int:
    """How many `approvals` there are for this member."""
    if not me.operator:
        return 0
    return db.scalar(select(func.count(Problem.id)).outerjoin(ProblemVersion).where(_waits())) or 0


def next_edition(db: Session, p: Problem) -> int:
    """A number neither the problem nor a version of it that waits has had, for a change to be known by."""
    waiting = db.scalar(select(ProblemVersion.edition).where(ProblemVersion.problem_id == p.id))
    return max(p.edition, waiting or 0) + 1


def approve(db: Session, me: User, code: str, approved: bool, edition: int) -> FullProblemOut:
    if not me.operator:
        raise Forbidden("only an operator can approve problems")
    p = db.scalar(select(Problem).where(_visible(code)).with_for_update().execution_options(populate_existing=True))
    if p is None:
        raise NotFound("there is no such problem")
    waiting = db.get(ProblemVersion, p.id)
    if waiting and approved and waiting.edition == edition:
        _put_in_place(db, p, waiting)
    elif p.edition == edition:
        p.approved = approved
    else:
        raise Conflict("the problem changed. Reload the new version before approving it")
    db.commit()
    return full(db, p.code, me)


def _put_in_place(db: Session, p: Problem, v: ProblemVersion) -> None:
    """The version that waited is the problem from now on; the one it replaces is not kept."""
    p.edition = next_edition(db, p)
    p.approved = True
    for part in ("title", "time_ms", "memory_mb", "checker", "judged_by", "doc"):
        setattr(p, part, getattr(v, part))
    for table in (ProblemCoauthor, ProblemTest, ProblemFile):
        db.execute(delete(table).where(table.problem_id == p.id))
    # an account can be gone since it was named
    there = set(db.scalars(select(User.id).where(User.id.in_(v.coauthors))))
    db.add_all(ProblemCoauthor(problem_id=p.id, user_id=u, position=i)
               for i, u in enumerate(v.coauthors) if u in there)
    for kept, held in ((ProblemTest, VersionTest), (ProblemFile, VersionFile)):
        columns = [c.name for c in held.__table__.columns]
        db.execute(insert(kept).from_select(
            columns, select(*(held.__table__.c[c] for c in columns)).where(held.problem_id == p.id)
        ))
    db.delete(v)
    db.flush()


def states(db: Session, me: User, codes: list[str] | None = None) -> list[ProblemState]:
    """What the member has had judged. One still waiting, or refused by the judge, says nothing yet."""
    query = (
        select(Problem.code, func.bool_or(Submission.verdict == "AC"))
        .join(Problem, Problem.id == Submission.problem_id)
        .where(Submission.user_id == me.id, Submission.verdict.not_in(("QU", "RJ")))
        .group_by(Problem.code)
    )
    if codes is not None:
        query = query.where(Problem.code.in_(codes))
    return [ProblemState(code=code, solved=solved) for code, solved in db.execute(query)]


def home_summary(db: Session, me: User) -> dict:
    shared = select(ProblemCoauthor.problem_id).where(
        ProblemCoauthor.problem_id == Problem.id, ProblemCoauthor.user_id == me.id
    ).exists()
    authored = (Problem.withdrawn.is_(False), or_(Problem.author_id == me.id, shared))
    any_authored = db.scalar(select(select(Problem.id).where(*authored).exists()))
    pending = db.scalar(select(select(Problem.id).where(
        *authored, or_(Problem.approved.is_(False), _newer(me))
    ).exists()))
    unsolved = db.scalar(
        select(Problem.code).join(Submission, Submission.problem_id == Problem.id)
        .where(Submission.user_id == me.id, Submission.verdict.not_in(("QU", "RJ")),
               Problem.withdrawn.is_(False), seen_by(me))
        .group_by(Problem.code).having(~func.bool_or(Submission.verdict == "AC"))
        .order_by(Problem.code).limit(1)
    )
    return {"authored": bool(any_authored), "pending": bool(pending), "unsolved": unsolved}


def project_of(db: Session, me: User, code: str) -> str:
    """The Labs project behind a problem, for an operator to look over: one that came
    with the site has none, and goes by its own code (`seeded`)."""
    if not me.operator:
        raise Forbidden("only an operator can look over a problem")
    p = find(db, code, me)
    return p.project_id or p.code


def file(db: Session, code: str, name: str, reader: User | None, waiting: bool = False) -> ProblemFile | VersionFile:
    """A picture of the problem's statement, or of the version of it that waits. A withdrawn
    problem keeps its page, so its pictures too."""
    if waiting:
        query = (select(VersionFile).join(ProblemVersion).join(Problem, Problem.id == ProblemVersion.problem_id)
                 .where(VersionFile.name == name, _previewed_by(reader)))
    else:
        query = select(ProblemFile).join(Problem).where(ProblemFile.name == name, seen_by(reader))
    f = db.scalar(query.where(Problem.code == code_of(code)))
    if f is None:
        raise NotFound("there is no such file")
    return f


# where a page finds the pictures of a version that waits
OF_WAITING = "?version=waiting"


def _waiting_page(db: Session, page: FullProblemOut, v: ProblemVersion) -> FullProblemOut:
    """The problem's page as it will be once `v` is approved."""
    doc = copy.deepcopy(v.doc)
    for blocks in doc.values():
        for b in blocks or []:
            if b.get("k") == "img":
                b["src"] += OF_WAITING
    handles = {u.id: u.handle for u in db.execute(select(User.id, User.handle).where(User.id.in_(v.coauthors)))}
    samples = db.scalars(select(VersionTest).where(VersionTest.problem_id == v.problem_id, VersionTest.sample)
                         .order_by(VersionTest.position))
    return page.model_copy(update={
        **{key: doc.get(key, []) for key in ("origin", "statement", "input", "output")},
        "notes": doc.get("notes"),
        "edition": v.edition, "title": v.title, "checker": v.checker,
        "limits": LimitsOut(time_ms=v.time_ms, memory_mb=v.memory_mb),
        "coauthors": [handles[u] for u in v.coauthors if u in handles],
        "samples": [SampleOut(id=t.name, input=t.input, output=t.answer, note=t.note) for t in samples],
        "approved": False, "judgeable": False,
    })


def full(db: Session, code: str, reader: User | None, waiting: bool = False) -> FullProblemOut:
    """The problem's page; `waiting`, that of the version of it that waits, where there is one the reader may see."""
    query = _with_author(select(Problem)).where(_visible(code), seen_by(reader)).with_for_update(read=True, of=Problem)
    got = db.execute(query).first()
    if got is None:
        raise NotFound("there is no such problem")
    p = got[0]
    samples = [
        SampleOut(id=t.name, input=t.input, output=t.answer, note=t.note)
        for t in tests_of(db, p, samples=True)
    ]
    page = FullProblemOut(
        **_rows(db, [tuple(got)], reader)[0].model_dump(),
        edition=p.edition,
        origin=p.doc.get("origin", []),
        limits=LimitsOut(time_ms=p.time_ms, memory_mb=p.memory_mb),
        checker=p.checker,
        statement=p.doc.get("statement", []),
        input=p.doc.get("input", []),
        output=p.doc.get("output", []),
        samples=samples,
        notes=p.doc.get("notes"),
        judgeable=not p.withdrawn and bool(p.judged_by or p.checker.get("kind") in CHECKERS),
    )
    return _waiting_page(db, page, db.get_one(ProblemVersion, p.id)) if waiting and page.waiting else page


DOC = ("origin", "statement", "input", "output", "notes")


def _day(s: str) -> datetime:
    return datetime.combine(date.fromisoformat(s), time(12), timezone.utc)


def setters(db: Session, handles: set[str], seed: Path = SEED) -> dict[str, User]:
    """The account of each person the seed names as a setter, made if it is not there yet.
    A made one has no password: it is somebody to credit and to link to, not to sign in as."""
    people = {p["handle"]: p for p in json.loads((seed / "people.json").read_text())["items"]}
    found = {
        u.archive_handle: u
        for u in db.scalars(select(User).where(User.archive_handle.in_(handles)))
    }
    for h in sorted(handles - found.keys()):
        if h not in people:
            raise Unprocessable(f"{h} sets problems in seed/ but is not in seed/people.json")
        if accounts.by_handle(db, h) is not None:
            raise Conflict(
                f"{h} sets problems in seed/, but somebody else's account has that handle"
            )
        p = people[h]
        first, _, last = p["name"].partition(" ")
        joined = _day(p["joined"])
        found[h] = User(
            handle=h,
            archive_handle=h,
            first_name=first,
            last_name=last,
            bio=p["blurb"],
            joined_at=joined,
            last_seen_at=_day(p["lastVisit"]) if p.get("lastVisit") else joined,
        )
        db.add(found[h])
    db.flush()
    return found


def load_seed(db: Session, seed: Path = SEED) -> int:
    """Makes the problemset what `seed/problems.json` and `statements.json` say, and
    whoever set them an account. Samples are replaced, then come the tests `testgen`
    makes, then tests added by hand. Made tests are made again only when the makers'
    version moves. Retired problems with history stay hidden for their submissions."""
    rows = json.loads((seed / "problems.json").read_text())
    docs = json.loads((seed / "statements.json").read_text())
    who = setters(db, {h for r in rows for h in [r["author"], *r.get("coauthors", [])]}, seed)
    codes = [r["code"] for r in rows]
    # Labs' problems are the setters', whatever the seed says
    held = db.scalars(select(Problem.code).where(Problem.code.in_(codes), Problem.source == "labs")).all()
    if held:
        raise Conflict(f"{', '.join(sorted(held))} in seed/ is a problem published from Labs")
    retired = (Problem.source == "seed") & Problem.code.not_in(codes)
    db.execute(update(Problem).where(retired).values(withdrawn=True))
    referenced = select(Submission.id).where(Submission.problem_id == Problem.id).exists()
    db.execute(delete(Problem).where(retired, ~referenced))
    # one that has become its author's project (`seeded.adopt`) is changed there, not here
    adopted = set(db.scalars(select(Problem.code).where(Problem.source == "adopted")))
    for r in rows:
        if r["code"] in adopted:
            continue
        d = docs[r["code"]]
        p = db.scalar(select(Problem).where(Problem.code == r["code"]).with_for_update())
        if p is None:
            p = Problem(code=r["code"])
            db.add(p)
        else:
            p.edition += 1
        p.withdrawn = False
        p.title = r["title"]
        p.tags = r["tags"]
        p.author_id = who[r["author"]].id
        p.org = r["org"]
        p.added = date.fromisoformat(r["added"])
        p.solved = r["solved"]
        p.acceptance = r["acceptance"]
        p.time_ms = d["limits"]["timeMs"]
        p.memory_mb = d["limits"]["memoryMb"]
        p.checker = d["checker"]
        p.doc = {k: d[k] for k in DOC if k in d}
        db.flush()
        db.execute(delete(ProblemCoauthor).where(ProblemCoauthor.problem_id == p.id))
        for i, h in enumerate(r.get("coauthors", []), 1):
            db.add(ProblemCoauthor(problem_id=p.id, user_id=who[h].id, position=i))

        old = [t for t in tests_of(db, p) if not t.sample]
        makes = p.code in testgen.MAKERS
        made = [(t.name, t.input, t.answer, None) for t in old if makes and t.generated]
        kept = [(t.name, t.input, t.answer, t.note) for t in old if not (makes and t.generated)]
        if makes and (not made or any(n != testgen.name(i) for i, (n, *_) in enumerate(made, 1))):
            fresh = [(n, inp, ans, None) for n, inp, ans in testgen.tests(p.code)]
            # Before 0014, generated batches came first. Only adopt an exact match.
            if not made and kept[:len(fresh)] == fresh:
                kept = kept[len(fresh):]
            made = fresh
        db.execute(delete(ProblemTest).where(ProblemTest.problem_id == p.id))
        samples = [(s["id"], s["input"], s["output"], s.get("note")) for s in d["samples"]]
        merged = samples + made + kept
        check_tests(len(merged), sum(len(x.encode()) + len(y.encode()) for _, x, y, _ in merged))
        for i, (name, inp, ans, note) in enumerate(merged, 1):
            db.add(
                ProblemTest(
                    problem_id=p.id,
                    position=i,
                    sample=i <= len(samples),
                    generated=len(samples) < i <= len(samples) + len(made),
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
    p = db.scalar(select(Problem).where(_visible(code)).with_for_update())
    if p is None:
        raise NotFound("there is no such problem")
    inputs = sorted(folder.glob("*.in"), key=_natural)
    if not inputs:
        raise NotFound(f"there are no .in files in {folder}")
    last, count, size = db.execute(
        select(func.coalesce(func.max(ProblemTest.position), 0), func.count(),
               func.coalesce(func.sum(func.octet_length(ProblemTest.input) + func.octet_length(ProblemTest.answer)), 0))
        .where(ProblemTest.problem_id == p.id)
    ).one()
    check_tests(count + len(inputs), size)
    pairs = []
    for f in inputs:
        if MADE.fullmatch(f.stem):
            raise Unprocessable(f"{f.name} is reserved for generated tests")
        ans = f.with_suffix(".ans")
        if not ans.is_file():
            raise Unprocessable(f"{f.name} has no {ans.name} beside it")
        inp, answer = f.read_text(), ans.read_text()
        size += len(inp.encode()) + len(answer.encode())
        check_tests(count + len(inputs), size)
        pairs.append((f.stem, inp, answer))
    p.edition = next_edition(db, p)
    for i, (name, inp, ans) in enumerate(pairs, last + 1):
        db.add(ProblemTest(problem_id=p.id, position=i, name=name, input=inp, answer=ans))
    db.commit()
    return len(pairs)
