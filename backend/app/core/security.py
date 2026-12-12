"""Passwords, session tokens, and slowing down whoever keeps guessing."""

import hashlib
import secrets
import time
from collections import deque
from threading import Lock

from argon2 import PasswordHasher
from argon2.exceptions import Argon2Error, InvalidHashError
from zxcvbn import zxcvbn

_hasher = PasswordHasher()
# checked when there is no account, so a missing one takes as long as a wrong password
_NOBODY = _hasher.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def check_password(stored: str | None, password: str) -> bool:
    try:
        return _hasher.verify(stored or _NOBODY, password) and stored is not None
    except (Argon2Error, InvalidHashError):
        return False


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

    def fail(self, key: str) -> None:
        with self._lock:
            times = self._recent(key)
            times.append(time.monotonic())
            # refreshed to the end, so the first key out is the one quiet longest
            self._failures.pop(key, None)
            self._failures[key] = times
            while len(self._failures) > self.max_keys:
                self._failures.pop(next(iter(self._failures)))

    def clear(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)
