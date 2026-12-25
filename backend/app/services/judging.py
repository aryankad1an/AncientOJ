"""Runs and submissions, judged by the judge (docs/judge) and told in the site's shapes."""

import math
import time
from datetime import datetime, timezone

import httpx

from app.core.config import settings
from app.core.errors import NotFound, Refusal, Unavailable, Unprocessable
from app.models.schemas import CaseOut, RunIn, RunOut, SubmissionOut, SubmitIn
from app.models.tables import Problem, Submission
from app.services import problems, submissions

LANGUAGES = {"cpp20", "python3", "java17", "rust"}
CUSTOM = "custom"
POLL_S = 0.15
# how much of what a program printed the judge sends with its verdict; the rest is asked for
EXCERPT = 1024
# how much of each test's output is kept: of a submission's, to download; of a run's, which goes
# back to the page with it
SUBMITTED_OUTPUT = 16 << 20
RUN_OUTPUT = 1 << 20
# how much of an error a report keeps
MESSAGE = 1024


class JudgeRefused(Refusal):
    """The judge would not take the request; its reason is passed on as it was said."""

    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status


def judge(body: dict) -> dict:
    """Queues `body` on the judge and waits until it is judged."""
    try:
        with httpx.Client(base_url=settings.judge_url, timeout=10) as c:
            r = c.post("/submissions", json=body)
            if r.status_code != 202:
                data = r.json() if r.is_error else None
                detail = data.get("detail") if isinstance(data, dict) else None
                if r.status_code in (413, 422) and isinstance(detail, str) and detail:
                    raise JudgeRefused(422, detail)
                raise Unavailable("the judge is busy; try again shortly")
            sid = r.json()["id"]
            if not isinstance(sid, str) or not sid:
                raise ValueError
            deadline = time.monotonic() + settings.judge_wait_s
            while time.monotonic() < deadline:
                r = c.get(f"/submissions/{sid}")
                r.raise_for_status()
                got = r.json()
                if got["id"] != sid or got["status"] not in ("queued", "running", "done"):
                    raise ValueError
                if got["status"] == "done":
                    _validate(got, body["tests"])
                    _whole_outputs(c, got)
                    return got
                time.sleep(POLL_S)
    except (KeyError, TypeError, ValueError):
        raise Unavailable("Judge unavailable. Try again shortly.") from None
    except (httpx.TransportError, httpx.HTTPStatusError):
        raise Unavailable("the judge is not running; try again shortly") from None
    raise Unavailable("the judge took too long; try again shortly")


def _whole_outputs(c: httpx.Client, result: dict) -> None:
    """Puts in each case all the judge kept of what it printed, where that is more than the start.
    Without it a verdict still stands, so a judge that no longer has it is no failure."""
    path = f"/submissions/{result['id']}/outputs"
    try:
        for n, case in enumerate(result["cases"], 1):
            if case.get("outputBytes", 0) > EXCERPT:
                r = c.get(f"{path}/{n}", timeout=30)
                r.raise_for_status()
                # nothing of it is kept once the submission's others have filled the room: the start is all there is
                start = (case.get("output") or "").removesuffix(submissions.CUT)
                case["output"] = max(r.content.decode(), start, key=len)
        # they can be large, so the judge need not hold them any longer
        c.delete(path)
    except (httpx.HTTPError, ValueError):
        pass


def _validate(result: dict, tests: list[dict]) -> None:
    """Only complete, matching jobs are eligible for a verdict."""
    cases = result.get("cases")
    error = Unavailable("Judge unavailable. Try again shortly.")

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
    severity = ["AC", "WA", "TLE", "MLE", "RE"]
    if not cases or len(cases) != len(tests):
        raise error
    for case, test in zip(cases, tests):
        if not valid_fields(case) or case.get("id") != test["id"] or case.get("verdict") not in severity:
            raise error
    if max((c["verdict"] for c in cases), key=severity.index) != result.get("verdict"):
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


def _terms(db, problem_code: str, language: str):
    if language not in LANGUAGES:
        raise Unprocessable(f"the judge does not run {language} yet")
    p = problems.find(db, problem_code, judging=True)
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
    return {**kept.model_dump(by_alias=True), "sample": test.sample,
            "digest": submissions.digest(test.input, test.answer)}


def _judged(terms: dict, source: str, tests: list) -> tuple[str, dict, dict[int, str]]:
    """`source` judged on `tests`: its verdict, the report a submission keeps, and the outputs
    too long for the report, by case from 1."""
    got = judge(
        {**terms, "source": source, "keepOutput": SUBMITTED_OUTPUT,
         "tests": [{"id": str(t.position), "input": t.input, "answer": t.answer} for t in tests]}
    )
    return got["verdict"], {
        "failedOn": next((i for i, c in enumerate(got["cases"], 1) if c["verdict"] != "AC"), None),
        "ms": got["ms"], "memoryKb": got["memoryKb"],
        "cases": [_tested(c, t) for c, t in zip(got["cases"], tests)],
        "message": _said(got.get("message")) if got["verdict"] == "CE" else None,
    }, {n: output for n, c in enumerate(got["cases"], 1)
        if (output := _storable(c.get("output"))) and submissions.start(output) != output}


def run(db, form: RunIn) -> RunOut:
    """Use the published samples or just the supplied custom input."""
    problem, terms = _terms(db, form.problem, form.language)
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
    got = judge({**terms, "source": form.source, "keepOutput": RUN_OUTPUT, "tests": tests})
    cases = []
    for c, test in zip(got["cases"], tests):
        case = _case(c, input=test["input"], expected=None if c["id"] == CUSTOM else test["answer"],
                     output=c.get("output"), output_bytes=c.get("outputBytes"), message=c.get("message"))
        if c["id"] == CUSTOM and case.verdict in ("AC", "WA"):
            case.verdict = "EX"
            case.message = "custom input: nothing to compare against"
        cases.append(case)
    verdict = got["verdict"]
    if verdict in ("AC", "WA") and all(c.verdict in ("AC", "EX") for c in cases):
        verdict = "EX" if any(c.verdict == "EX" for c in cases) else "AC"
    return RunOut(id=got["id"], verdict=verdict, cases=cases, message=got.get("message"))


def submit(db, user_id: int, form: SubmitIn) -> SubmissionOut:
    """The source on every test the problem has, the samples first."""
    at = datetime.now(timezone.utc)
    p, terms = _terms(db, form.problem, form.language)
    tests = problems.tests_of(db, p)
    if not tests:
        raise Unprocessable("this problem has no tests yet")
    old = submissions.previous(db, user_id, form, p)
    if old is not None:
        return old
    db.commit()
    verdict, report, outputs = _judged(terms, form.source, tests)
    return submissions.save(db, user_id, form, p, at, verdict, report, outputs)


def rejudge(db, sid: int) -> tuple[str, str]:
    """A submission judged again, its code on its problem's tests as they are now, withdrawn or
    not: its verdict before and after. It keeps its time, language and code."""
    s = db.get(Submission, sid)
    if s is None:
        raise NotFound("there is no such submission")
    p = db.get(Problem, s.problem_id)
    tests = problems.tests_of(db, p)
    if not tests:
        raise Unprocessable(f"{p.code} has no tests to judge it on")
    terms = {"language": s.language, "timeMs": p.time_ms, "memoryMb": p.memory_mb, "checker": checker_of(p)}
    was = s.verdict
    s.verdict, s.report, outputs = _judged(terms, s.source, tests)
    submissions.keep_outputs(db, sid, outputs)
    db.commit()
    return was, s.verdict
