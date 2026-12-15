"""Runs and submissions, judged by the judge (docs/judge) and told in the site's shapes."""

import time
from datetime import datetime, timezone

import httpx

from app.core.config import settings
from app.core.errors import Refusal, Unavailable, Unprocessable
from app.models.schemas import CaseOut, RunIn, RunOut, SubmissionOut, SubmitIn
from app.services import problems

LANGUAGES = {"cpp20", "python3", "java17", "rust"}
CHECKERS = {"exact", "tokens"}
CUSTOM = "custom"
# what a checker the judge does not have yet is called on the page
CHECKER_NAMES = {"float": "real numbers", "special": "a custom checker"}
POLL_S = 0.15
# how much of a test's text a submission shows: enough to see where it went wrong
SHOWN = 1024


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
                detail = r.json().get("detail") if r.is_error else None
                if r.status_code in (413, 422) and detail:
                    raise JudgeRefused(422, detail)
                raise Unavailable("the judge is busy; try again shortly")
            sid = r.json()["id"]
            deadline = time.monotonic() + settings.judge_wait_s
            while time.monotonic() < deadline:
                r = c.get(f"/submissions/{sid}")
                r.raise_for_status()
                got = r.json()
                if got["status"] == "done":
                    return got
                time.sleep(POLL_S)
    except (httpx.TransportError, httpx.HTTPStatusError):
        raise Unavailable("the judge is not running; try again shortly") from None
    raise Unavailable("the judge took too long; try again shortly")


def _terms(db, problem_code: str, language: str):
    if language not in LANGUAGES:
        raise Unprocessable(f"the judge does not run {language} yet")
    p = problems.find(db, problem_code)
    kind = p.checker.get("kind")
    if kind not in CHECKERS:
        name = CHECKER_NAMES.get(kind, kind)
        raise Unprocessable(f"this problem's checker ({name}) is not on the judge yet")
    return p, {"language": language, "timeMs": p.time_ms, "memoryMb": p.memory_mb,
               "checker": {"kind": kind}}


def _clip(text: str | None) -> str | None:
    """The start of `text`, cut at a line where it can be, with an ellipsis line if anything is left out."""
    if text is None or len(text) <= SHOWN:
        return text
    cut = text.rfind("\n", 0, SHOWN)
    return text[: cut if cut > 0 else SHOWN] + "\n…"


def _case(c: dict, **shown) -> CaseOut:
    return CaseOut(
        id=c["id"], verdict=c["verdict"], ms=c["ms"], memory_kb=c["memoryKb"],
        **shown,
    )


def _tested(c: dict, test) -> CaseOut:
    # the judge sends only the start of what was printed, and marks the cut the same way
    return _case(c, input=_clip(test.input), expected=_clip(test.answer),
                 output=c.get("output"), message=c.get("message"))


def run(db, form: RunIn) -> RunOut:
    """The source on the cases sent: the samples, or the solver's own input."""
    _, terms = _terms(db, form.problem, form.language)
    if not form.cases:
        raise Unprocessable("there is nothing to run it on")
    sent = {c.id: c for c in form.cases}
    if len(sent) != len(form.cases):
        raise Unprocessable("two cases have the same id")
    got = judge(
        {**terms, "source": form.source,
         "tests": [{"id": c.id, "input": c.input, "answer": c.expected} for c in form.cases]}
    )
    cases = []
    for c in got["cases"]:
        s = sent[c["id"]]
        case = _case(c, input=s.input, expected=None if s.id == CUSTOM else s.expected,
                     output=c.get("output"), message=c.get("message"))
        if c["id"] == CUSTOM and case.verdict in ("AC", "WA"):
            case.verdict = "EX"
            case.message = "custom input: nothing to compare against"
        cases.append(case)
    verdict = got["verdict"]
    if verdict in ("AC", "WA") and all(c.verdict in ("AC", "EX") for c in cases):
        verdict = "EX" if any(c.verdict == "EX" for c in cases) else "AC"
    return RunOut(id=got["id"], verdict=verdict, cases=cases, message=got.get("message"))


def submit(db, form: SubmitIn) -> SubmissionOut:
    """The source on every test the problem has, the samples first."""
    p, terms = _terms(db, form.problem, form.language)
    tests = problems.tests_of(db, p)
    if not tests:
        raise Unprocessable("this problem has no tests yet")
    by_id = {str(t.position): t for t in tests}
    got = judge(
        {**terms, "source": form.source,
         "tests": [{"id": str(t.position), "input": t.input, "answer": t.answer} for t in tests]}
    )
    return SubmissionOut(
        id=got["id"],
        problem=p.code,
        language=form.language,
        verdict=got["verdict"],
        failed_on=got.get("failedOn"),
        ms=got["ms"],
        memory_kb=got["memoryKb"],
        at=datetime.now(timezone.utc),
        # every test shows its input, its answer and what was printed, as the samples do
        cases=[_tested(c, by_id[c["id"]]) for c in got["cases"]],
        message=got.get("message"),
    )
