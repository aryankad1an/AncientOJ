"""Runs and submissions, judged by the judge (docs/judge) and told in the site's shapes."""

import contextlib
import json
import logging
import math
import threading
import time
from collections.abc import Callable, Iterator
from datetime import datetime, timezone
from functools import partial

import httpx
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.core.db import SessionLocal
from app.core.errors import NotFound, Refusal, Unavailable, Unprocessable
from app.models.schemas import CaseOut, Progress, RunIn, RunOut, SubmissionOut, SubmitIn
from app.models.tables import Problem, Submission, User
from app.services import problems, submissions
from app.services.runs import runs
from app.services.turns import turns

LANGUAGES = {"cpp20", "python3", "java17", "rust"}
CUSTOM = "custom"
# a test the judge left out, as one before it had failed
SKIPPED = "SK"
POLL_S = 0.15
# how much of what a program printed the judge sends with its verdict; the rest is asked for
EXCERPT = 1024
# how much of each test's output is kept: of a submission's, to download; of a run's, which goes
# back to the page with it
SUBMITTED_OUTPUT = 16 << 20
RUN_OUTPUT = 1 << 20
# seconds to wait for one output, so that a stuck one leaves time for the rest, and for them all
OUTPUT_S, OUTPUTS_S = 10, 30
# how much of an error a report keeps
MESSAGE = 1024
# a problem's tests may come to 128 MB, and the judge holds a body twice over while it reads one:
# those past this size are sent one at a time, so several at once do not run the server out of memory
LARGE = 8 << 20
_sending_large = threading.Lock()


class JudgeRefused(Refusal):
    """The judge would not take the request; its reason is passed on as it was said."""

    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status


class NoVerdict(Unavailable):
    """The judge took the job and no verdict came of it."""


class JobLost(NoVerdict):
    """The job disappeared or finished without a usable verdict."""


def _encoded(body: dict) -> Iterator[bytes]:
    """`body` as JSON, a test at a time, so that it is never in memory whole."""
    def dump(value) -> bytes:
        return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()

    rest = {k: v for k, v in body.items() if k != "tests"}
    yield dump(rest)[:-1] + b',"tests":['
    for i, test in enumerate(body["tests"]):
        yield (b"," if i else b"") + dump(test)
    yield b"]}"


def _send(c: httpx.Client, body: dict) -> httpx.Response:
    large = sum(len(t["input"]) + len(t["answer"]) for t in body["tests"]) > LARGE
    with _sending_large if large else contextlib.nullcontext():
        return c.post("/submissions", content=_encoded(body), headers={"content-type": "application/json"})


def judge(body: dict, *, resume: str | None = None, accepted: Callable[[str], None] | None = None,
          told: Callable[[Progress], None] | None = None) -> dict:
    """Submit once, then poll the accepted job, including after an API restart. `told` hears how
    far it is each time it is asked after."""
    sid = resume
    try:
        with httpx.Client(base_url=settings.judge_url, timeout=10) as c:
            if sid is None:
                r = _send(c, body)
                if r.status_code in (413, 422):
                    try:
                        data = r.json()
                    except ValueError:
                        data = None
                    detail = data.get("detail") if isinstance(data, dict) else None
                    raise JudgeRefused(422, detail if isinstance(detail, str) and detail else "judge refused this request")
                if r.status_code != 202:
                    raise Unavailable("the judge is busy; try again shortly")
                sid = r.json()["id"]
                if not isinstance(sid, str) or not sid:
                    raise ValueError
                if accepted:
                    accepted(sid)
            deadline = time.monotonic() + settings.judge_wait_s
            while time.monotonic() < deadline:
                r = c.get(f"/submissions/{sid}")
                if r.status_code == 404:
                    raise JobLost("the judge no longer has this job")
                r.raise_for_status()
                got = r.json()
                if got["id"] != sid or got["status"] not in ("queued", "running", "done"):
                    raise ValueError
                if got["status"] == "done":
                    # a finished job never changes, so asking after it again would not help
                    _validate(got, body["tests"])
                    _whole_outputs(c, got)
                    return got
                if told and got["status"] == "running":
                    told(Progress(tests=len(body["tests"]), verdicts=[c["verdict"] for c in got["cases"]]))
                time.sleep(POLL_S)
    except (KeyError, TypeError, ValueError):
        raise NoVerdict("Judge unavailable. Try again shortly.") from None
    except (httpx.TransportError, httpx.HTTPStatusError):
        raise (NoVerdict if sid else Unavailable)("the judge is not running; try again shortly") from None
    raise NoVerdict("the judge took too long; try again shortly")


def _whole_outputs(c: httpx.Client, result: dict) -> None:
    """Puts in each case all the judge kept of what it printed, where that is more than the start.
    Without it a verdict still stands, so a judge that no longer has it is no failure."""
    path = f"/submissions/{result['id']}/outputs"
    deadline = time.monotonic() + OUTPUTS_S
    for n, case in enumerate(result["cases"], 1):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break
        if case.get("outputBytes", 0) <= EXCERPT:
            continue
        try:
            r = c.get(f"{path}/{n}", timeout=min(OUTPUT_S, remaining))
            r.raise_for_status()
            start = (case.get("output") or "").removesuffix(submissions.CUT)
            case["output"] = max(r.content.decode(), start, key=len)
        except (httpx.HTTPError, ValueError):
            continue
    with contextlib.suppress(httpx.HTTPError):
        c.delete(path)


def _validate(result: dict, tests: list[dict]) -> None:
    """Only complete, matching jobs are eligible for a verdict."""
    cases = result.get("cases")
    error = JobLost("Judge unavailable. Try again shortly.")

    def valid_fields(row):
        return (
            isinstance(row, dict)
            and all(type(row.get(k)) is int and row[k] >= 0 for k in ("ms", "memoryKb"))
            and type(row.get("outputBytes", 0)) is int
            and all(row.get(k) is None or isinstance(row[k], str) for k in ("message", "output"))
        )

    if result.get("broken") or not isinstance(cases, list) or not valid_fields(result):
        raise error
    if result.get("verdict") == "CE" and not cases:
        return
    severity = [SKIPPED, "AC", "WA", "TLE", "MLE", "RE"]
    if not cases or len(cases) != len(tests):
        raise error
    for case, test in zip(cases, tests):
        if not valid_fields(case) or case.get("id") != test["id"] or case.get("verdict") not in severity:
            raise error
    if max((c["verdict"] for c in cases), key=severity.index) != result.get("verdict"):
        raise error
    # a test is only left out after one that failed
    skipped = [c["verdict"] == SKIPPED for c in cases]
    if any(skipped) and (skipped != sorted(skipped) or cases[skipped.index(True) - 1]["verdict"] == "AC"):
        raise error


def checker_of(p) -> dict:
    """What the judge compares by: Labs says so outright; otherwise the page's checker."""
    if p.judged_by:
        return p.judged_by
    kind = p.checker.get("kind")
    if kind not in problems.CHECKERS:
        raise Unprocessable("this problem's checker is not on the judge")
    if kind == "float":
        try:
            eps = float(p.checker.get("eps", "1e-6"))
            if not math.isfinite(eps) or eps <= 0:
                raise ValueError
            return {"kind": kind, "eps": eps}
        except (TypeError, ValueError):
            raise Unprocessable("this problem's checker has no usable eps") from None
    return {"kind": kind}


def _terms(db, member: User, problem_code: str, language: str):
    if language not in LANGUAGES:
        raise Unprocessable(f"the judge does not run {language} yet")
    p = problems.find(db, problem_code, member, judging=True)
    if p.withdrawn:
        raise Unprocessable("this problem has been withdrawn")
    return p, {"language": language, "timeMs": p.time_ms, "memoryMb": p.memory_mb,
               "checker": checker_of(p)}


def _case(c: dict, **shown) -> CaseOut:
    return CaseOut(
        id=c["id"], verdict=c["verdict"], ms=c["ms"], memory_kb=c["memoryKb"],
        **shown,
    )


def _storable(value: str | None) -> str | None:
    # Program output may contain NUL. Postgres cannot store that character.
    return value.replace("\x00", "␀") if value is not None else None


def _said(value: str | None) -> str | None:
    """An error as a report keeps it, cut at a line where it can be."""
    value = _storable(value)
    if value is None or len(value) <= MESSAGE:
        return value
    cut = value.rfind("\n", 0, MESSAGE)
    return value[: cut if cut > 0 else MESSAGE] + "\n…"


def _tested(c: dict, test) -> dict:
    """A case as its submission keeps it: what the report lists, the start of what the program
    printed, and which test it was. The test itself stays the problem's, read when the case is opened."""
    output = _storable(c.get("output"))
    # what stands in for a byte that is not text can be longer than it
    size = None if output is None else max(c.get("outputBytes", 0), len(output.encode()))
    kept = _case(c, output=submissions.start(output), output_bytes=size, message=_said(c.get("message")))
    return {**kept.model_dump(by_alias=True), "sample": test["sample"], "digest": test["digest"]}


def _judged(db, s: Submission, terms: dict, tests: list, job: dict | None,
            told: Callable[[Progress], None]) -> tuple[str, dict, dict[int, str]]:
    """Persist just the IDs, sample flags and digests needed to interpret a late verdict."""
    if job:
        snapshot = job["tests"]
        got = judge({"tests": snapshot}, resume=job["id"], told=told)
    else:
        snapshot = [{"id": str(t.position), "sample": t.sample, "digest": submissions.digest(t.input, t.answer)}
                    for t in tests]

        def accepted(sid: str) -> None:
            s.judge_job = {"id": sid, "tests": snapshot}
            db.commit()

        got = judge(
            {**terms, "source": s.source, "keepOutput": SUBMITTED_OUTPUT, "stopAtFailure": True,
             "tests": [{"id": str(t.position), "input": t.input, "answer": t.answer} for t in tests]},
            accepted=accepted, told=told,
        )
    return got["verdict"], {
        "failedOn": next((i for i, c in enumerate(got["cases"], 1) if c["verdict"] != "AC"), None),
        "ms": got["ms"], "memoryKb": got["memoryKb"],
        "cases": [_tested(c, t) for c, t in zip(got["cases"], snapshot)],
        "message": _said(got.get("message")) if got["verdict"] == "CE" else None,
    }, {n: output for n, c in enumerate(got["cases"], 1)
        if (output := _storable(c.get("output"))) and submissions.start(output) != output}


def _sized(form) -> None:
    if len(form.source.encode()) > 65536:
        raise Unprocessable("source: at most 65536 bytes")


def run(db, member: User, form: RunIn) -> RunOut:
    """Lines up a run on the published samples, or on just the supplied custom input. It comes
    back waiting; `runs.read` says what came of it."""
    problem, terms = _terms(db, member, form.problem, form.language)
    _sized(form)
    if not form.cases:
        raise Unprocessable("there is nothing to run it on")
    sent = {c.id: c for c in form.cases}
    if len(sent) != len(form.cases):
        raise Unprocessable("two cases have the same id")
    if CUSTOM in sent:
        if len(sent) != 1:
            raise Unprocessable("run custom input separately")
        tests = [{"id": CUSTOM, "input": sent[CUSTOM].input, "answer": ""}]
        # nothing is compared, so a setter's checker is not asked about an answer it never had
        terms["checker"] = {"kind": "tokens"}
    else:
        tests = [{"id": t.name, "input": t.input, "answer": t.answer}
                 for t in problems.tests_of(db, problem, samples=True)]
        if not tests:
            raise Unprocessable("this problem has no samples")
    db.commit()
    body = {**terms, "source": form.source, "keepOutput": RUN_OUTPUT, "tests": tests}
    return runs.start(member.id, partial(_ran, body))


def _ran(body: dict, id: str, told: Callable[[Progress], None]) -> RunOut:
    """What the judge makes of a run, as the page shows it."""
    got = judge(body, told=told)
    cases = []
    for c, test in zip(got["cases"], body["tests"]):
        case = _case(c, input=test["input"], expected=None if c["id"] == CUSTOM else test["answer"],
                     output=c.get("output"), output_bytes=c.get("outputBytes"), message=c.get("message"))
        if c["id"] == CUSTOM and case.verdict in ("AC", "WA"):
            case.verdict = "EX"
            case.message = "custom input: nothing to compare against"
        cases.append(case)
    verdict = got["verdict"]
    if verdict in ("AC", "WA") and all(c.verdict in ("AC", "EX") for c in cases):
        verdict = "EX" if any(c.verdict == "EX" for c in cases) else "AC"
    return RunOut(id=id, verdict=verdict, cases=cases, message=got.get("message"))


def submit(db, member: User, form: SubmitIn) -> SubmissionOut:
    """The source, to be judged on the problem's tests, the samples first, up to one it fails. It is saved and
    given back waiting for its turn, so nothing that stops the judging loses it: `keep_up` lines it
    up again."""
    at = datetime.now(timezone.utc)
    user_id = member.id
    p, _ = _terms(db, member, form.problem, form.language)
    _sized(form)
    if form.request_id is not None:
        old = submissions.previous(db, member, form, p)
        if old is not None:
            return old
    if not problems.has_tests(db, p):
        raise Unprocessable("this problem has no tests yet")
    if form.request_id is None:
        raise Unprocessable("Reload the page before submitting public code.")
    try:
        sid = submissions.receive(db, user_id, form, p, at)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise Unavailable("Submission wasn’t saved.") from None
    if sid is None:
        return submissions.previous(db, member, form, p)
    line_up(sid, user_id)
    return submissions.detail(db, member, Submission.id == sid)


def _settle(db, s: Submission, terms: dict, tests: list) -> None:
    """Judges a saved submission and writes down what came of it."""
    # Read the job before releasing the connection for the duration of judging.
    job, sid = s.judge_job, s.id
    db.commit()
    try:
        try:
            s.verdict, s.report, outputs = _judged(db, s, terms, tests, job,
                                                     partial(submissions.at_work.__setitem__, sid))
        except JobLost:
            s.judge_job = None
            db.commit()
            raise
        s.judge_job = None
        submissions.keep_outputs(db, s.id, outputs)
        db.commit()
    finally:
        # not before the verdict is there to be read, or it would seem to be waiting again
        submissions.at_work.pop(sid, None)


class Queue:
    """Which waiting submissions are lined up or being judged, and when one that got no verdict is
    due again."""

    FIRST_S, MOST_S = 5, 600
    # seconds a judge that was down or full is left alone
    AWAY_S = 3

    def __init__(self):
        self._lock = threading.Lock()
        self._held: set[int] = set()
        self._tries: dict[int, int] = {}
        self._due: dict[int, float] = {}
        self._away_until = 0.0

    def hold(self, sid: int) -> bool:
        with self._lock:
            if sid in self._held or time.monotonic() < self._due.get(sid, 0):
                return False
            self._held.add(sid)
            return True

    def release(self, sid: int) -> None:
        with self._lock:
            self._held.discard(sid)

    def put_off(self, sid: int) -> None:
        """Twice as long each time, so one that never gets a verdict does not keep the judge busy."""
        with self._lock:
            tries = self._tries[sid] = self._tries.get(sid, 0) + 1
            self._due[sid] = time.monotonic() + min(self.MOST_S, self.FIRST_S * 2 ** min(tries - 1, 10))

    def forget(self, sid: int) -> None:
        with self._lock:
            self._tries.pop(sid, None)
            self._due.pop(sid, None)

    def away(self) -> None:
        self._away_until = time.monotonic() + self.AWAY_S

    def is_away(self) -> bool:
        return time.monotonic() < self._away_until


queue = Queue()
log = logging.getLogger(__name__)


def line_up(sid: int, member: int) -> None:
    """Has a saved submission judged once it is its member's turn, unless it is lined up already."""
    if queue.hold(sid):
        turns.add(member, partial(_judge_saved, sid))


def _judge_saved(sid: int) -> None:
    try:
        # the judge was down or full a moment ago: `keep_up` lines it up again
        if not queue.is_away():
            with SessionLocal() as db:
                _finish(db, sid)
    finally:
        queue.release(sid)


def _finish(db, sid: int) -> None:
    try:
        # it may have been judged since it was lined up
        if submissions.is_waiting(db, sid):
            rejudge(db, sid)
        queue.forget(sid)
    except JudgeRefused as error:
        saved = db.get(Submission, sid)
        saved.verdict = "RJ"
        saved.report = {**submissions.UNJUDGED, "message": _said(str(error))}
        saved.judge_job = None
        db.commit()
        queue.forget(sid)
    except NoVerdict:
        queue.put_off(sid)
    except Unavailable:
        queue.away()
    except Exception as e:
        db.rollback()
        queue.put_off(sid)
        # not what it says, which can quote somebody's code
        log.error("submission %s was not judged: %s", sid, type(e).__name__)


def judge_waiting(db) -> None:
    """Lines up the saved submissions nobody is judging: ones the judge was not there for, or was
    stopped in the middle of, or that the API itself was."""
    if queue.is_away():
        return
    waiting = submissions.waiting(db)
    db.commit()
    for sid, member in waiting.items():
        line_up(sid, member)


def keep_up(stop: threading.Event, every_s: float = 3) -> None:
    """Runs for as long as the API does, finishing what was left waiting."""
    while not stop.is_set():
        try:
            with SessionLocal() as db:
                judge_waiting(db)
        except Exception as e:
            log.error("waiting submissions were not read: %s", type(e).__name__)
        stop.wait(every_s)


def start(stop: threading.Event) -> None:
    """The threads that keep the judge busy for as long as the API runs."""
    for i in range(settings.judge_at_once):
        threading.Thread(target=turns.work, args=(stop,), daemon=True, name=f"judging-{i}").start()
    threading.Thread(target=keep_up, args=(stop,), daemon=True, name="keep-up").start()


def rejudge(db, sid: int) -> tuple[str, str]:
    """A submission judged again, its code on its problem's tests as they are now, withdrawn or
    not: its verdict before and after. It keeps its time, language and code."""
    s = db.get(Submission, sid)
    if s is None:
        raise NotFound("there is no such submission")
    was = s.verdict
    if s.judge_job:
        _settle(db, s, {}, [])
        return was, s.verdict
    p = db.get(Problem, s.problem_id, with_for_update={"read": True}, populate_existing=True)
    tests = problems.tests_of(db, p)
    if not tests:
        raise Unprocessable(f"{p.code} has no tests to judge it on")
    terms = {"language": s.language, "timeMs": p.time_ms, "memoryMb": p.memory_mb, "checker": checker_of(p)}
    _settle(db, s, terms, tests)
    return was, s.verdict
