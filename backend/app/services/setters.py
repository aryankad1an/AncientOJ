"""What the setter of a problem that comes with the site wrote for it, kept in
`app/setters/CODE/`: the solution, and the hidden tests in order. `NN.in` is one
typed out; `NN.py` is a test script as Labs has them, run with NN as its seed.
The tests are made from these files, so what is shown of them is where they came from."""

import io
import random
from contextlib import redirect_stdout
from dataclasses import dataclass
from functools import cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "setters"


class Rng(random.Random):
    """`rnd`, as Labs hands it to a script in Python (`labs/src/programs.rs`)."""

    def perm(self, n: int) -> list[int]:
        p = list(range(1, n + 1))
        self.shuffle(p)
        return p

    def word(self, n: int, alphabet: str) -> str:
        return "".join(self.choice(alphabet) for _ in range(n))


@dataclass(frozen=True)
class Written:
    """A test as its setter wrote it: `code` and `seed` for a script, neither for one typed out."""

    text: str
    code: str = ""
    seed: str = ""

    def input(self) -> str:
        if not self.code:
            return self.text
        scope: dict = {}
        exec(self.code, scope)  # noqa: S102 - a file of this repository, never a member's
        out = io.StringIO()
        with redirect_stdout(out):
            scope["generate"](Rng(int(self.seed)))
        return out.getvalue()


@cache
def solution(code: str) -> str:
    """The solution in C++, or nothing where none was written."""
    path = ROOT / code / "solution.cpp"
    return path.read_text() if path.is_file() else ""


@cache
def tests(code: str) -> tuple[Written, ...]:
    files = sorted(p for p in (ROOT / code).glob("[0-9][0-9].*") if p.suffix in (".in", ".py"))
    return tuple(
        Written("", p.read_text().rstrip("\n"), str(int(p.stem))) if p.suffix == ".py" else Written(p.read_text())
        for p in files
    )
