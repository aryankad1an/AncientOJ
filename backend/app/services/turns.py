"""Whose turn it is on the judge. Everything the site has judged goes through here, so no request
waits on the judge, and nobody's work keeps the judge from somebody else's."""

import logging
import threading
from collections import deque
from collections.abc import Callable

log = logging.getLogger(__name__)
Job = Callable[[], None]


class Turns:
    """A line of jobs for each member. The members take turns, and have one job at work each."""

    def __init__(self):
        self._changed = threading.Condition()
        # in the order the members are next
        self._lines: dict[int, deque[tuple[bool, Job]]] = {}
        self._at_work: set[int] = set()

    def add(self, member: int, job: Job, *, first: bool = False) -> None:
        """`first`: before what else this member has waiting, though not before anybody else's."""
        with self._changed:
            line = self._lines.setdefault(member, deque())
            line.insert(sum(f for f, _ in line) if first else len(line), (first, job))
            self._changed.notify()

    def _next(self) -> tuple[int, Job] | None:
        member = next((m for m in self._lines if m not in self._at_work), None)
        if member is None:
            return None
        line = self._lines.pop(member)
        _, job = line.popleft()
        if line:
            # to the back, behind everybody else who is waiting
            self._lines[member] = line
        self._at_work.add(member)
        return member, job

    def _do(self, member: int, job: Job) -> None:
        try:
            job()
        except Exception as e:
            # not what it says, which can quote somebody's code
            log.error("a job for the judge failed: %s", type(e).__name__)
        finally:
            with self._changed:
                self._at_work.discard(member)
                self._changed.notify()

    def work(self, stop: threading.Event) -> None:
        """Does one job after another, until `stop` is set and `wake` called."""
        while True:
            with self._changed:
                while not stop.is_set() and (turn := self._next()) is None:
                    self._changed.wait()
                if stop.is_set():
                    return
            self._do(*turn)

    def wake(self) -> None:
        with self._changed:
            self._changed.notify_all()

    def drain(self) -> None:
        """Does all there is to do, here and now."""
        while True:
            with self._changed:
                turn = self._next()
            if turn is None:
                return
            self._do(*turn)


turns = Turns()
