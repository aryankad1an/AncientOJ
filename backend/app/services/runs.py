"""Runs on the samples or a member's own input. They are never saved: each is kept in memory from
when it is asked for until a little after it is done, for the page to ask after."""

import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from secrets import token_urlsafe

from app.core.errors import NotFound, Refusal, TooMany, Unavailable
from app.core.limits import LIMITS
from app.models.schemas import Progress, RunOut
from app.services.turns import turns

WAITING = "QU"
# seconds a finished one is kept
KEPT_S = 120


@dataclass(eq=False)
class Run:
    member: int
    id: str = field(default_factory=lambda: token_urlsafe(12))
    started: bool = False
    # how far the judge is with it
    progress: Progress | None = None
    # when it was done, and what came of it
    ended: float | None = None
    result: RunOut | Refusal | None = None


class Runs:
    def __init__(self):
        self._lock = threading.Lock()
        self._runs: dict[str, Run] = {}

    def start(self, member: int, work: Callable[[str, Callable[[Progress], None]], RunOut]) -> RunOut:
        """Lines up `work`, which is given the run's id and says how far it is, unless too many are
        waiting already."""
        most = LIMITS["runs"]
        with self._lock:
            self._sweep()
            waiting = [r for r in self._runs.values() if r.ended is None]
            if sum(r.member == member for r in waiting) >= most["each"]:
                raise TooMany(f"you have {most['each']} runs going already; wait for one to finish")
            if len(waiting) >= most["all"]:
                raise Unavailable("a lot of people are running code right now; try again shortly")
            # what each run printed can be long: only the latest finished ones are worth keeping
            mine = [r for r in self._runs.values() if r.member == member and r.ended is not None]
            for old in mine[: -most["each"]]:
                del self._runs[old.id]
            run = Run(member)
            self._runs[run.id] = run

        def told(progress: Progress) -> None:
            run.progress = progress

        def job() -> None:
            run.started = True
            try:
                result = work(run.id, told)
            except Refusal as e:
                result = e
            except Exception:
                result = Unavailable("that run could not be finished; try again")
                raise
            finally:
                run.result = result
                run.ended = time.monotonic()

        turns.add(member, job, first=True)
        return self.read(member, run.id)

    def read(self, member: int, id: str) -> RunOut:
        result = self._whole(member, id)
        cases = []
        for n, c in enumerate(result.cases, 1):
            patch = {}
            links = {}
            for field, part in (("input", "input"), ("expected", "answer"), ("output", "output")):
                content = getattr(c, field)
                if content is None:
                    continue
                data = content.encode()
                if len(data) > 1024:
                    patch[field] = data[:1024].decode(errors="ignore")
                    patch[field + "_bytes"] = max(len(data), getattr(c, field + "_bytes") or 0)
                    links[part] = f"/api/runs/{id}/cases/{n}/{part}"
            if links:
                patch["downloads"] = links
            cases.append(c.model_copy(update=patch))
        return result.model_copy(update={"cases": cases})

    def file(self, member: int, id: str, n: int, part: str) -> str:
        result = self._whole(member, id)
        field = {"input": "input", "answer": "expected", "output": "output"}.get(part)
        if field is None or not 1 <= n <= len(result.cases):
            raise NotFound("no such run file")
        text = getattr(result.cases[n - 1], field)
        if text is None:
            raise NotFound("no such run file")
        return text

    def _whole(self, member: int, id: str) -> RunOut:
        """What came of a run, or that it is still to come and how many are before it."""
        with self._lock:
            self._sweep()
            run = self._runs.get(id)
            if run is None or run.member != member:
                raise NotFound("that run is gone; run it again")
            if run.ended is None:
                # the members take turns, so it is about how many asked before
                ahead = 0
                for other in self._runs.values():
                    if other is run:
                        break
                    ahead += not other.started
                return RunOut(id=run.id, verdict=WAITING, cases=[], ahead=0 if run.started else ahead,
                              progress=run.progress)
        if isinstance(run.result, Refusal):
            raise run.result
        return run.result

    def _sweep(self) -> None:
        gone = time.monotonic() - KEPT_S
        for run in [r for r in self._runs.values() if r.ended is not None and r.ended < gone]:
            del self._runs[run.id]


runs = Runs()
