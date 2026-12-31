"""Passwords, session tokens, and slowing down whoever keeps guessing."""

import hashlib
import hmac
import secrets
import time
from collections import deque
from contextlib import contextmanager
from threading import BoundedSemaphore, Lock

from argon2 import PasswordHasher
from argon2.exceptions import Argon2Error, InvalidHashError
from zxcvbn import zxcvbn

from app.core.errors import Unavailable

_hasher = PasswordHasher()
# checked when there is no account, so a missing one takes as long as a wrong password
_NOBODY = _hasher.hash(secrets.token_urlsafe(16))
# each takes 64 MB and a processor for as long as it lasts: this many at once, and the rest wait
_hashing = BoundedSemaphore(4)
HASH_WAIT_S = 10


@contextmanager
def _room_to_hash():
    if not _hashing.acquire(timeout=HASH_WAIT_S):
        raise Unavailable("a lot of people are signing in right now; try again in a moment")
    try:
        yield
    finally:
        _hashing.release()


def hash_password(password: str) -> str:
    with _room_to_hash():
        return _hasher.hash(password)


def check_password(stored: str | None, password: str) -> bool:
    try:
        with _room_to_hash():
            return _hasher.verify(stored or _NOBODY, password) and stored is not None
    except (Argon2Error, InvalidHashError):
        return False


def device_mark(stored: str) -> str:
    """What a browser that has signed in keeps, to be known by the next time. Only somebody with the
    stored hash could make it, and a new password makes another."""
    return hmac.new(stored.encode(), b"device", hashlib.sha256).hexdigest()


def knows_device(stored: str, mark: str | None) -> bool:
    return bool(mark) and hmac.compare_digest(device_mark(stored).encode(), mark.encode())


# zxcvbn's score out of 4: 3 is "safely unguessable", about 10^8 guesses or more
STRONG = 3
# all zxcvbn will read; what follows can only make a password harder to guess
CHECKED = 72
_ANYWAY = "Add another word or two. Uncommon words are better."


def weakness(password: str, about: list[str]) -> str | None:
    """Why a password is too easy to guess, or None. `about` is what an attacker
    would try first: the person's handle and names."""
    found = zxcvbn(password[:CHECKED], user_inputs=[a for a in about if a])
    if found["score"] >= STRONG:
        return None
    said = [found["feedback"]["warning"], *found["feedback"]["suggestions"]]
    return "too easy to guess. " + (" ".join(s for s in said if s) or _ANYWAY)


def new_token() -> str:
    return secrets.token_urlsafe(32)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Throttle:
    """Counts recent failures per key. In memory: it holds for one process, until a restart."""

    def __init__(self, limit: int = 10, window: float = 15 * 60, max_keys: int = 10_000):
        self.limit, self.window, self.max_keys = limit, window, max_keys
        self._failures: dict[str, deque[float]] = {}
        self._lock = Lock()

    def _recent(self, key: str) -> deque[float]:
        times = self._failures.get(key, deque())
        cutoff = time.monotonic() - self.window
        while times and times[0] < cutoff:
            times.popleft()
        return times

    def blocked(self, key: str) -> bool:
        with self._lock:
            return len(self._recent(key)) >= self.limit

    def _add(self, key: str) -> None:
        times = self._recent(key)
        times.append(time.monotonic())
        # refreshed to the end, so the first key out is the one quiet longest
        self._failures.pop(key, None)
        self._failures[key] = times
        while len(self._failures) > self.max_keys:
            self._failures.pop(next(iter(self._failures)))

    def fail(self, key: str) -> None:
        with self._lock:
            self._add(key)

    def take(self, key: str) -> bool:
        """Counts one more, unless there have been too many: many at once cannot all get in."""
        with self._lock:
            if len(self._recent(key)) >= self.limit:
                return False
            self._add(key)
            return True

    def undo(self, key: str) -> None:
        """Takes the latest back."""
        with self._lock:
            if times := self._failures.get(key):
                times.pop()

    def clear(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)


class Meter:
    """Counts what each key asks for, afresh every `window` seconds. For what is far too frequent
    to keep the time of each."""

    def __init__(self, limit: int, window: float = 60):
        self.limit, self.window = limit, window
        self._counts: dict[str, int] = {}
        self._until = 0.0
        self._lock = Lock()

    def take(self, key: str, n: int = 1) -> bool:
        with self._lock:
            now = time.monotonic()
            if now >= self._until:
                self._counts.clear()
                self._until = now + self.window
            count = self._counts[key] = self._counts.get(key, 0) + n
            return count <= self.limit
