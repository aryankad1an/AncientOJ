import time
from concurrent.futures import ThreadPoolExecutor
from threading import Lock

import pytest

from app.core import security
from app.core.errors import Unavailable
from app.core.security import Throttle, check_password, hash_password


def test_passwords():
    stored = hash_password("correct horse")
    assert "correct" not in stored
    assert stored != hash_password("correct horse")
    assert check_password(stored, "correct horse")
    assert not check_password(stored, "Correct horse")
    assert not check_password(None, "correct horse")
    assert not check_password("not a hash", "correct horse")
    assert not check_password("", "correct horse")


def test_nobody_takes_as_long_as_somebody(monkeypatch):
    checked = []

    class Hasher:
        def verify(self, stored, _):
            checked.append(stored)
            return True

    monkeypatch.setattr(security, "_hasher", Hasher())
    # and even a password that happened to be right is not
    assert check_password(None, "anything") is False
    assert checked == [security._NOBODY]


@pytest.fixture
def clock(monkeypatch):
    class Clock:
        now = 1000.0

    monkeypatch.setattr(security.time, "monotonic", lambda: Clock.now)
    return Clock


class TestThrottle:
    def test_blocks_at_the_limit_and_lets_go_after_the_window(self, clock):
        t = Throttle(limit=3, window=60)
        for _ in range(3):
            assert not t.blocked("ann")
            t.fail("ann")
            clock.now += 10
        assert t.blocked("ann") and not t.blocked("bob")
        clock.now = 1061  # the first of them has aged out
        assert not t.blocked("ann")
        t.fail("ann")
        assert t.blocked("ann")

    def test_asking_remembers_nothing(self):
        t = Throttle()
        for i in range(100):
            t.blocked(str(i))
        assert t._failures == {}

    def test_forgets_whoever_has_been_quiet_longest(self, clock):
        t = Throttle(limit=1, max_keys=2)
        for key in ("ann", "bob", "ann", "cat"):
            t.fail(key)
        assert [t.blocked(k) for k in ("ann", "bob", "cat")] == [True, False, True]

    def test_lets_in_only_its_limit_of_many_at_once(self):
        t = Throttle(limit=500)
        with ThreadPoolExecutor(8) as pool:
            assert sum(pool.map(lambda _: t.take("ann"), range(1000))) == 500
        t.undo("ann")
        assert t.take("ann") and not t.take("ann")


def test_only_a_few_passwords_are_looked_at_at_once(monkeypatch):
    at_once, most, lock = [0], [0], Lock()

    class Slow:
        def verify(self, *_):
            with lock:
                at_once[0] += 1
                most[0] = max(most[0], at_once[0])
            time.sleep(0.02)
            with lock:
                at_once[0] -= 1
            return True

    monkeypatch.setattr(security, "_hasher", Slow())
    with ThreadPoolExecutor(16) as pool:
        assert all(pool.map(lambda _: security.check_password("x", "y"), range(16)))
    assert most == [4]
    monkeypatch.setattr(security, "HASH_WAIT_S", 0.01)
    for _ in range(4):
        security._hashing.acquire()
    try:
        with pytest.raises(Unavailable, match="a lot of people are signing in"):
            security.check_password("x", "y")
    finally:
        for _ in range(4):
            security._hashing.release()


def test_a_weakness_with_no_warning_reads_cleanly():
    # zxcvbn has only a suggestion here, no warning: the empty warning leaves no gap
    said = security.weakness("annabel1990", ["annabel"])
    assert said.startswith("too easy to guess. Add") and "  " not in said
