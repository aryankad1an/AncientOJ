"""What goes over the wire. Python names here, camelCase there."""

import re
from datetime import date, datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    PlainSerializer,
    SerializerFunctionWrapHandler,
    StringConstraints,
    model_serializer,
)
from pydantic.alias_generators import to_camel

from app.core.limits import LIMITS


def storable(s: str) -> str:
    """Refuses what Postgres cannot keep: NUL, and half of a surrogate pair."""
    if "\x00" in s:
        raise ValueError("contains a character that cannot be stored")
    try:
        s.encode()
    except UnicodeEncodeError:
        raise ValueError("contains a character that cannot be stored") from None
    return s


HANDLE = re.compile(r"[A-Za-z0-9_](?:[A-Za-z0-9_.-]{0,22}[A-Za-z0-9_])")
HANDLE_RULE = "2 to 24 letters, digits, dots, dashes or underscores, not ending in a dot or dash"


def _handle(s: str) -> str:
    if not HANDLE.fullmatch(s):
        raise ValueError(HANDLE_RULE)
    return s


def _password(s: str) -> str:
    if not 8 <= len(s) <= 128:
        raise ValueError("8 to 128 characters")
    return s


def _one_line(s: str) -> str:
    s = " ".join(s.split())
    if not s:
        raise ValueError("cannot be empty")
    return s


def text(min: int, max: int):
    return Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=min, max_length=max),
        AfterValidator(storable),
    ]


# the one test of an address is mail to it; this keeps out what could never be one
EMAIL = re.compile(r"[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")


def _email(s: str) -> str:
    if s and not EMAIL.fullmatch(s):
        raise ValueError("that is not an email address")
    return s


# empty for none
Email = Annotated[text(0, 254), AfterValidator(_email)]
Handle = Annotated[text(1, 24), AfterValidator(_handle)]
Title = Annotated[text(1, LIMITS["entry"]["title"]), AfterValidator(_one_line)]
Password = Annotated[str, AfterValidator(storable), AfterValidator(_password)]
Vote = Literal[-1, 0, 1]

Iso = Annotated[
    datetime,
    PlainSerializer(
        lambda d: d.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), return_type=str
    ),
]


class Wire(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


# ------------------------------------------------------------------ accounts


class SignUp(Wire):
    handle: Handle
    first_name: text(1, 40)
    last_name: text(0, 40) = ""
    password: Password
    email: Email = ""


class SignIn(Wire):
    # not `Handle` and `Password`: wrong ones should read as wrong, not as badly formed
    # or a confirmed email
    handle: text(1, 254)
    password: Annotated[str, StringConstraints(max_length=1024), AfterValidator(storable)]


class PasswordChange(Wire):
    # as at sign-in: a wrong one should read as wrong, not as badly formed
    current: Annotated[str, StringConstraints(max_length=1024), AfterValidator(storable)]
    new: Password


class EmailChange(Wire):
    email: Email
    password: Annotated[str, StringConstraints(max_length=1024), AfterValidator(storable)]


Token = Annotated[str, StringConstraints(max_length=128), AfterValidator(storable)]


class LinkIn(Wire):
    token: Token


class LinkOut(Wire):
    """What a link that was mailed is for, and whose account it is about."""

    kind: Literal["confirm", "reset"]
    handle: str
    email: str


class ResetAsk(Wire):
    # a handle, or an email
    who: text(1, 254)


class PasswordReset(LinkIn):
    new: Password


class HandleCheck(Wire):
    handle: str
    available: bool
    # why not, when it is not
    reason: str | None = None


class ProfileEdit(Wire):
    username: Handle
    first_name: text(1, 40)
    last_name: text(0, 40)
    bio: text(0, LIMITS["bio"])


class ProfileOut(Wire):
    username: str
    first_name: str
    last_name: str
    joined: Iso
    last_visit: Iso
    avatar: str | None
    bio: str
    archive: str | None
    banned: bool


class MeOut(ProfileOut):
    """Your own profile, with what only you learn about it."""

    # who runs the site is not on show
    operator: bool
    # confirmed; and given, but not confirmed yet
    email: str | None
    new_email: str | None


# ---------------------------------------------------------------------- blog


class PostIn(Wire):
    title: Title
    body: text(1, LIMITS["entry"]["body"])


def raw(max: int):
    """Text kept exactly as typed: a draft is half-written, and its spaces are part of it."""
    return Annotated[str, StringConstraints(max_length=max), AfterValidator(storable)]


class DraftIn(Wire):
    title: raw(LIMITS["entry"]["title"]) = ""
    body: raw(LIMITS["entry"]["body"]) = ""


class DraftOut(DraftIn):
    # when it was last kept; none when there is no draft
    saved: Iso | None = None


class BanIn(Wire):
    """An operator's: `erase` takes down what the account wrote, too."""

    erase: bool = False


class PlacementIn(Wire):
    """Where an operator puts an entry. Pinning one puts it on the home page too."""

    home: bool
    pinned: bool = False


class CommentEdit(Wire):
    body: text(1, LIMITS["comment"])


class CommentIn(CommentEdit):
    parent: str | None = None


class VoteIn(Wire):
    value: Vote


class Tally(Wire):
    up: int
    down: int
    vote: Vote


class PostOut(Tally):
    code: str
    title: str
    author: str
    date: Iso
    edited: Iso | None
    featured: bool
    pinned: bool
    body: str
    mentions: list[str]
    comments: int


class PostPreviewOut(PostOut):
    """The feed has the complete body only when it fits its preview limit."""
    truncated: bool


class CommentOut(Tally):
    id: str
    parent: str | None
    author: str | None
    date: Iso
    edited: Iso | None
    deleted: bool
    body: str
    mentions: list[str]
    replies: list["CommentOut"]


class AuthorCount(Wire):
    handle: str
    count: int


class PostPage(Wire):
    items: list[PostOut]
    page: int
    pages: int
    total: int
    authors: list[AuthorCount]


class PostPreviewPage(PostPage):
    items: list[PostPreviewOut]


# --------------------------------------------------------------------- inbox


class Who(Wire):
    """Somebody, as a line in a list shows them."""

    handle: str
    first_name: str
    last_name: str
    avatar: str | None


AlertKind = Literal["mention", "comment", "reply"]


class AlertOut(Wire):
    id: str
    kind: AlertKind
    actor: Who
    # the entry it happened under, and the comment, if it was one
    post: str
    title: str
    comment: str | None
    excerpt: str
    date: Iso
    read: bool


class AlertPage(Wire):
    items: list[AlertOut]
    # whether there is more past the last one, asked for with `before`
    more: bool


class Unread(Wire):
    alerts: int
    messages: int
    # problems waiting for an operator; none for anybody else
    approvals: int


class ReadUpTo(Wire):
    up_to: Annotated[str, StringConstraints(pattern=r"^[0-9]{1,18}$")]


class MessageIn(Wire):
    body: text(1, LIMITS["message"])


class MessageOut(Wire):
    id: str
    mine: bool
    body: str
    date: Iso


class ChatOut(Wire):
    peer: Who
    last: MessageOut
    unread: int


class ChatPage(Wire):
    peer: Who
    items: list[MessageOut]
    more: bool


# ------------------------------------------------------------------ problems


class OrgCount(Wire):
    name: str
    count: int


class ProblemOut(Wire):
    code: str
    title: str
    tags: list[str]
    author: str
    coauthors: list[str]
    org: str | None
    added: date
    solved: int
    acceptance: int
    # false until an operator has looked over what is shown here
    approved: bool = True
    # a newer version waits for an operator: said only to those who may see it
    waiting: bool = False
    # unpublished: reachable by its link, out of the list, not judged
    withdrawn: bool = False


class ProblemPage(Wire):
    items: list[ProblemOut]
    page: int
    pages: int
    total: int
    authors: list[AuthorCount]
    orgs: list[OrgCount]
    waiting: bool


class ApprovalOut(Wire):
    """What an operator has still to look over: a problem, or a newer version of one."""

    code: str
    title: str
    author: str
    # what an approval names, so it is of what was read and nothing later
    edition: int
    newer: bool
    # the day it was first published, or this version of it was
    date: date


class ApprovalIn(Wire):
    edition: int
    approved: bool


class ProblemState(Wire):
    """What a member has made of a problem: solved, or tried and not solved yet."""

    code: str
    solved: bool


class PostLink(Wire):
    code: str
    title: str
    author: str
    date: Iso


class StatusOut(Wire):
    """Whether the judge and Labs answer. That this is answered at all says the API and its database do."""

    judge: bool
    labs: bool


class LimitsOut(Wire):
    time_ms: int
    memory_mb: int


class SampleOut(Wire):
    id: str
    input: str
    output: str
    note: str | None = None


class FullProblemOut(ProblemOut):
    """The page: the row, the statement as blocks, the limits and the samples."""

    edition: int
    origin: list
    limits: LimitsOut
    checker: dict
    statement: list
    input: list
    output: list
    samples: list[SampleOut]
    notes: list | None = None
    # whether the judge can judge it: not withdrawn, not a version that waits, and compared in a way the judge has
    judgeable: bool = True


Source = Annotated[str, AfterValidator(storable)]


class SolutionIn(Wire):
    problem: text(1, 16)
    language: text(1, 16)
    source: Source


class CaseIn(Wire):
    id: text(1, 64)
    input: Source
    expected: Source


class SubmitIn(SolutionIn):
    request_id: UUID | None = None


class RunIn(SolutionIn):
    cases: list[CaseIn]


def _not_blank(s: str) -> str:
    if not s.strip():
        raise ValueError("cannot be empty")
    return s


class TemplateIn(Wire):
    kind: Literal["solution", "generator", "validator", "checker"] = "solution"
    language: text(1, 16)
    name: Annotated[text(1, LIMITS["template"]["name"]), AfterValidator(_one_line)]
    about: Annotated[text(0, LIMITS["template"]["about"]), AfterValidator(lambda s: " ".join(s.split()))] = ""
    # kept as written: its indentation is the point of it
    source: Annotated[raw(LIMITS["template"]["source"]), AfterValidator(_not_blank)]


class TemplateOut(TemplateIn):
    id: str
    made: Iso


class Sparse(Wire):
    """What it does not carry is absent, not null: a hidden test has no input to show."""

    @model_serializer(mode="wrap")
    def _sparse(self, nxt: SerializerFunctionWrapHandler):
        return {k: v for k, v in nxt(self).items() if v is not None}


class CaseOut(Sparse):
    id: str
    verdict: str
    ms: int
    memory_kb: int
    # in a submission's report: a printed sample rather than one of the tests
    sample: bool | None = None
    output: str | None = None
    # how much was printed, where `output` may be only the start of it
    output_bytes: int | None = None
    expected: str | None = None
    expected_bytes: int | None = None
    input: str | None = None
    input_bytes: int | None = None
    downloads: dict[str, str] | None = None
    message: str | None = None


class Progress(Wire):
    """How far the judge is with something it is at work on."""
    tests: int
    # of the tests it is done with, in order; none while it compiles
    verdicts: list[str]


class RunOut(Sparse):
    id: str
    # QU until it is done
    verdict: str
    cases: list[CaseOut]
    message: str | None = None
    # while it waits: how many asked for before it have not started
    ahead: int | None = None
    # once the judge has it, until it is done
    progress: Progress | None = None


class SubmissionSummary(Wire):
    title: str
    at: Iso
    id: str
    problem: str
    language: str
    verdict: str
    # while the judge is at work on it
    progress: Progress | None = None


class SubmissionPage(Wire):
    items: list[SubmissionSummary]
    next: str | None


class SubmissionPages(Wire):
    """A profile's submissions, a numbered page of them, the latest first."""
    items: list[SubmissionSummary]
    page: int
    pages: int
    total: int


class CaseData(Sparse):
    """One case of a submission, read when it is opened: the start of each part, and how long it is."""

    input: str | None = None
    input_bytes: int | None = None
    expected: str | None = None
    expected_bytes: int | None = None
    output: str | None = None
    output_bytes: int | None = None
    message: str | None = None
    # what can be downloaded whole: the test while the problem still has it as it was judged, and
    # what the code printed
    downloads: list[Literal["input", "answer", "output"]]
    # the problem's test has changed since, so only what the code printed is left to show
    changed: bool = False


class SubmissionReport(Wire):
    # null when every test passed
    failed_on: int | None
    ms: int
    memory_kb: int
    cases: list[CaseOut]
    # what the compiler said, on CE
    message: str | None = None


class SubmissionOut(SubmissionSummary, SubmissionReport):
    source: str
