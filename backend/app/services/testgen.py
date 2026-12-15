"""The sample problems' tests, made rather than stored: each problem's edge cases,
random cases of growing size, and full-size cases that a slow or overflowing
solution fails. Drawn from a fixed seed, so every run makes the same files, and
answered by a reference solution written out here beside its generator.

Bump `VERSION` whenever a generator or a reference changes: the loader keys the
stored tests on it, and makes them again when it moves."""

import random
from collections.abc import Callable, Iterator

VERSION = 1

Test = tuple[str, str]  # input, answer


def _lines(*rows) -> str:
    return "\n".join(" ".join(map(str, r)) if isinstance(r, (list, tuple)) else str(r) for r in rows) + "\n"


# ------------------------------------------------------------- P001: primes

LIMIT = 10**7
_sieve: bytearray | None = None


def _primes() -> bytearray:
    """1 at every prime up to LIMIT, made once."""
    global _sieve
    if _sieve is None:
        s = bytearray([1]) * (LIMIT + 1)
        s[0] = s[1] = 0
        for i in range(2, int(LIMIT**0.5) + 1):
            if s[i]:
                s[i * i :: i] = bytes(len(range(i * i, LIMIT + 1, i)))
        _sieve = s
    return _sieve


def _p001(qs: list[tuple[int, int]]) -> Test:
    s = _primes()
    # primes up to x, at every x a question needs, counted between neighbours
    upto: dict[int, int] = {}
    seen, last = 0, 0
    for x in sorted({x for l, r in qs for x in (l - 1, r)}):
        seen += s.count(1, last + 1, x + 1) if x > last else 0
        last = max(last, x)
        upto[x] = seen
    return _lines(len(qs), *qs), _lines(*(upto[r] - upto[l - 1] for l, r in qs))


def p001(rng: random.Random) -> Iterator[Test]:
    yield _p001([(1, 1), (2, 2), (1, 2), (4, 4), (LIMIT, LIMIT), (9999991, LIMIT), (1, LIMIT)])
    for hi, q in ((30, 50), (1000, 500), (10**4, 1000), (10**5, 2000), (10**6, 5000), (LIMIT, 5000)):
        yield _p001([tuple(sorted((rng.randint(1, hi), rng.randint(1, hi)))) for _ in range(q)])
    # every question the whole range: a solution that walks [l, r] each time is far too slow
    yield _p001([(1, LIMIT)] * 200_000)
    # short ranges near the top, where trial division is at its slowest
    near = []
    for _ in range(200_000):
        l = rng.randint(LIMIT - 10**6, LIMIT)
        near.append((l, min(LIMIT, l + rng.randint(0, 100))))
    yield _p001(near)
    yield _p001([tuple(sorted((rng.randint(1, LIMIT), rng.randint(1, LIMIT)))) for _ in range(200_000)])


# -------------------------------------------------------- P002: three piles

def _piles(a: int, b: int, c: int) -> int:
    s = a + b + c
    if s % 3:
        return -1
    m = s // 3
    return sum(x - m for x in (a, b, c) if x > m)


def _p002(cases: list[tuple[int, int, int]]) -> Test:
    return _lines(len(cases), *cases), _lines(*(_piles(*c) for c in cases))


def p002(rng: random.Random) -> Iterator[Test]:
    big = 10**9
    yield _p002([(0, 0, 0), (0, 0, 3), (3, 0, 0), (1, 1, 1), (0, 0, 1), (2, 2, 0), (5, 5, 5)])
    # sums past 2^31: an int answer or an int sum goes wrong here
    yield _p002([(big, big, big), (big, big, big - 3), (big, 0, 2), (big, big, 1), (0, big, big - 1),
                 (big - 1, big - 1, big - 1), (big, 0, 0), (999999999, 999999999, 0)])
    for hi, t in ((3, 64), (10, 100), (100, 1000), (1000, 1000), (10**6, 5000), (big, 10_000), (big, 10_000)):
        yield _p002([(rng.randint(0, hi), rng.randint(0, hi), rng.randint(0, hi)) for _ in range(t)])
    # every case solvable, so the answers are large and nothing hides behind -1
    fair = []
    for _ in range(10_000):
        a, b = rng.randint(0, big), rng.randint(0, big)
        c = rng.choice([x for x in range(big - 2, big + 1) if (a + b + x) % 3 == 0])
        fair.append((a, b, c))
    yield _p002(fair)


# ------------------------------------------------------------- P003: tiles

def _swaps(s: str) -> int:
    ones = moves = 0
    for ch in s:
        if ch == "1":
            ones += 1
        else:
            moves += ones
    return moves


def _p003(walls: list[str]) -> Test:
    return _lines(len(walls), *(f"{len(w)}\n{w}" for w in walls)), _lines(*map(_swaps, walls))


def _bits(rng: random.Random, n: int, ones: float = 0.5) -> str:
    return "".join("1" if rng.random() < ones else "0" for _ in range(n))


def p003(rng: random.Random) -> Iterator[Test]:
    yield _p003(["0", "1", "01", "10", "000", "111", "0101", "1010", "110", "100"])
    yield _p003([_bits(rng, rng.randint(1, 12)) for _ in range(1000)])
    yield _p003([_bits(rng, 20, rng.random()) for _ in range(10_000)])
    yield _p003([_bits(rng, rng.randint(1, 2000), rng.random()) for _ in range(100)])
    half = 100_000
    # 10^10 swaps: past what an int holds
    yield _p003(["1" * half + "0" * half])
    yield _p003(["0" * half + "1" * half])
    yield _p003(["10" * half])
    yield _p003([_bits(rng, 2 * half)])
    yield _p003([_bits(rng, 2 * half, 0.9)])


# ------------------------------------------------------------- P004: queue

def _queue(a: list[int]) -> str:
    if len({x % 2 for x in a}) == 2:
        return "YES"
    return "YES" if all(x <= y for x, y in zip(a, a[1:])) else "NO"


def _p004(qs: list[list[int]]) -> Test:
    return _lines(len(qs), *(f"{len(a)}\n{' '.join(map(str, a))}" for a in qs)), _lines(*map(_queue, qs))


def p004(rng: random.Random) -> Iterator[Test]:
    big = 10**9
    yield _p004([[1], [2], [2, 1], [1, 2], [4, 2], [3, 1], [1, 3], [2, 2], [5, 5, 4], [4, 2, 3],
                 [6, 4, 2, 8], [9, 7, 5, 3, 1], [1, 3, 5, 7], [2, 4, 4, 6], [big, big - 1]])
    def same(n: int, parity: int, ordered: bool) -> list[int]:
        a = [rng.randrange(parity or 2, big + 1, 2) for _ in range(n)]
        return sorted(a) if ordered else a
    yield _p004([same(rng.randint(1, 8), rng.randint(0, 1), rng.random() < 0.5) for _ in range(10_000)])
    yield _p004([[rng.randint(1, 20) for _ in range(rng.randint(1, 20))] for _ in range(10_000)])
    yield _p004([same(rng.randint(1, 200), rng.randint(0, 1), rng.random() < 0.5) for _ in range(1000)])
    n = 200_000
    one_odd = same(n, 0, False)
    one_odd[rng.randrange(n)] -= 1
    yield _p004([one_odd])  # one odd number unlocks every swap
    nearly = same(n, 1, True)
    nearly[-1], nearly[-2] = nearly[-2], nearly[-1]
    yield _p004([nearly if nearly[-1] != nearly[-2] else nearly[::-1]])
    yield _p004([same(n, 0, True)])
    yield _p004([[rng.randint(1, big) for _ in range(n)]])


# ------------------------------------------------------- P005: alternating

def _alternating(a: list[int]) -> int:
    total, best = 0, a[0]
    for prev, x in zip(a, a[1:]):
        if (x > 0) == (prev > 0):
            best = max(best, x)
        else:
            total += best
            best = x
    return total + best


def _p005(qs: list[list[int]]) -> Test:
    return _lines(len(qs), *(f"{len(a)}\n{' '.join(map(str, a))}" for a in qs)), _lines(*map(_alternating, qs))


def _nonzero(rng: random.Random, hi: int) -> int:
    return rng.randint(1, hi) * rng.choice((-1, 1))


def p005(rng: random.Random) -> Iterator[Test]:
    big = 10**9
    yield _p005([[1], [-1], [big], [-big], [1, -1], [-1, 1], [5, 3, -2], [-2, -8, 4, 4],
                 [big, -big, big, -big], [-1, -2, -3]])
    yield _p005([[_nonzero(rng, 10) for _ in range(rng.randint(1, 10))] for _ in range(10_000)])
    yield _p005([[_nonzero(rng, big) for _ in range(rng.randint(1, 40))] for _ in range(5000)])
    yield _p005([[-rng.randint(1, big) for _ in range(rng.randint(1, 30))] for _ in range(5000)])
    n = 200_000
    # the longest alternating run, every element at the top: a sum near 2·10^14
    yield _p005([[big if i % 2 == 0 else -big for i in range(n)]])
    yield _p005([[big - rng.randint(0, 5) for _ in range(n)]])
    yield _p005([[_nonzero(rng, big) for _ in range(n)]])
    yield _p005([[_nonzero(rng, big) for _ in range(1000)] for _ in range(200)])


MAKERS: dict[str, Callable[[random.Random], Iterator[Test]]] = {
    "AOJ-P001": p001,
    "AOJ-P002": p002,
    "AOJ-P003": p003,
    "AOJ-P004": p004,
    "AOJ-P005": p005,
}


def tests(code: str) -> list[tuple[str, str, str]]:
    """The problem's made tests as (name, input, answer); none for a problem without a maker."""
    make = MAKERS.get(code)
    if make is None:
        return []
    return [(name(i), inp, ans) for i, (inp, ans) in enumerate(make(random.Random(code)), 1)]


def name(i: int) -> str:
    """`g1-03`: the third made test, of this version of the makers."""
    return f"g{VERSION}-{i:02d}"
