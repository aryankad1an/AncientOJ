"""What is let in, and how it is tidied on the way."""

import pytest
from pydantic import TypeAdapter, ValidationError

from app.models.schemas import Handle, Password, PostIn, SignUp, Title, VoteIn


def ok(kind, value):
    return TypeAdapter(kind).validate_python(value)


def refused(kind, value):
    with pytest.raises(ValidationError):
        ok(kind, value)


@pytest.mark.parametrize("h", ["ab", "a_b", "A.b-c", "_x_", "0" * 24, "x--y"])
def test_handles(h):
    assert ok(Handle, f"  {h} ") == h


@pytest.mark.parametrize(
    "h",
    ["", "a", "0" * 25, ".ab", "ab.", "-ab", "ab-", "a b", "a/b", "a@b", "é1", "a\nb", "٣٣", "..", "ab\x00"],
)
def test_bad_handles(h):
    refused(Handle, h)


def test_passwords_are_kept_exactly():
    assert ok(Password, "  spaced out  ") == "  spaced out  "
    assert ok(Password, "é" * 8)
    for p in ("1234567", "x" * 129, "12345678\x00", "12345678\ud800"):
        refused(Password, p)


@pytest.mark.parametrize(
    "given, kept",
    [("a", "a"), ("  a\n b\t\tc ", "a b c"), ("x" * 120, "x" * 120), ("a b", "a b")],
)
def test_titles_are_one_line(given, kept):
    assert ok(Title, given) == kept


@pytest.mark.parametrize("t", ["", "  \n ", "x" * 121, "a\x00", "\ud800"])
def test_bad_titles(t):
    refused(Title, t)


def test_a_body_keeps_its_lines():
    assert PostIn(title="t", body="\n\na\n\n  b\n").body == "a\n\n  b"
    assert len(PostIn(title="t", body="x" * 100_000).body) == 100_000
    for body in (" \n ", "x" * 100_001):
        with pytest.raises(ValidationError):
            PostIn(title="t", body=body)


def test_a_vote_is_a_whole_number():
    assert [VoteIn(value=v).value for v in (-1, 0, 1)] == [-1, 0, 1]
    for v in (2, -2, "1", None, 0.5):
        with pytest.raises(ValidationError):
            VoteIn(value=v)


def test_names_are_camel_case_outside():
    form = SignUp.model_validate(
        {"handle": "ann", "firstName": " Ann ", "password": "12345678"}
    )
    assert (form.first_name, form.last_name) == ("Ann", "")
