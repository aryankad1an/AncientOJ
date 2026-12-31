"""A problem that came with the site, for the tests: what `seed/` and `app/setters/` would hold of it,
and the maker `testgen` would have. The site itself comes with none."""

from pathlib import Path

from app.services import setters

FOLDER = Path(__file__).parent
CODE = "AOJ-P002"


def _moves(a: int, b: int, c: int) -> int:
    s = a + b + c
    return -1 if s % 3 else sum(x - s // 3 for x in (a, b, c) if x > s // 3)


def make(_):
    for test in setters.tests(CODE):
        given = test.input()
        yield given, "".join(f"{_moves(*map(int, row.split()))}\n" for row in given.splitlines()[1:])
