from concurrent.futures import ThreadPoolExecutor

import pytest

from app.core import security
from app.core.security import Throttle, check_password, hash_password, new_token, token_hash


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


def test_tokens():
    tokens = {new_token() for _ in range(100)}
    assert len(tokens) == 100 and min(map(len, tokens)) >= 43
    assert token_hash("a") == token_hash("a") != token_hash("b")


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

    def test_getting_it_right_starts_over(self, clock):
        t = Throttle(limit=1)
        t.fail("ann")
        t.clear("ann")
        t.clear("nobody")
        assert not t.blocked("ann")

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

    def test_counts_every_one_of_many_at_once(self):
        t = Throttle(limit=1000)
        with ThreadPoolExecutor(8) as pool:
            list(pool.map(lambda _: t.fail("ann"), range(1000)))
        assert t.blocked("ann")


def test_weakness():
    assert security.weakness("plum violin quarry", []) is None
    assert security.weakness("12345678", []).startswith("too easy to guess. This is a top-10")
    # what is said about the person counts against them
    assert security.weakness("annabel1990", ["annabel"]) is not None
    # past what zxcvbn reads is not an error
    assert security.weakness("plum violin quarry " * 10, []) is None
