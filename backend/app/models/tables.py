"""What is stored."""

from datetime import date, datetime
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Date,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    LargeBinary,
    SmallInteger,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base

Moment = DateTime(timezone=True)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    handle: Mapped[str] = mapped_column(String(24))
    # confirmed: to sign in with, and for a forgotten password. Others know the account by its handle
    email: Mapped[str | None] = mapped_column(String(254))
    # given, and not confirmed yet
    new_email: Mapped[str | None] = mapped_column(String(254))
    is_tester: Mapped[bool] = mapped_column(server_default=text("false"))
    # none on a sample person nobody has claimed: they cannot sign in
    password_hash: Mapped[str | None] = mapped_column(Text)
    first_name: Mapped[str] = mapped_column(String(40))
    last_name: Mapped[str] = mapped_column(String(40), server_default="")
    bio: Mapped[str] = mapped_column(Text, server_default="")
    avatar: Mapped[bytes | None] = mapped_column(LargeBinary, deferred=True)
    avatar_type: Mapped[str | None] = mapped_column(String(20))
    # part of the picture's address, so a new picture is a new address
    avatar_version: Mapped[int] = mapped_column(server_default="0")
    # the handle in `seed/people.json`, which a rename leaves alone
    archive_handle: Mapped[str | None] = mapped_column(String(24), unique=True)
    joined_at: Mapped[datetime] = mapped_column(Moment, server_default=func.now())
    last_seen_at: Mapped[datetime] = mapped_column(Moment, server_default=func.now())
    # runs the site from the site: puts entries on the home page and pins them
    operator: Mapped[bool] = mapped_column(server_default=text("false"))
    # kept out of the account by an operator, since then
    banned_at: Mapped[datetime | None] = mapped_column(Moment)

    __table_args__ = (
        # in the C collation compose makes the database with, this also answers
        # who a half-typed `@ar` could be, in order
        Index("uq_users_handle", text("lower(handle)"), unique=True),
        Index("uq_users_email", text("lower(email)"), unique=True),
    )


class LoginSession(Base):
    __tablename__ = "sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(Moment, server_default=func.now())
    # the expired are cleared at every sign-in, which reads this
    expires_at: Mapped[datetime] = mapped_column(Moment, index=True)


class MailLink(Base):
    """A link that was mailed to somebody, good for one use."""

    __tablename__ = "mail_links"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # `confirm` an email, or `reset` a password
    kind: Mapped[str] = mapped_column(String(8))
    email: Mapped[str] = mapped_column(String(254))
    expires_at: Mapped[datetime] = mapped_column(Moment, index=True)


# an entry with a link to some problem's page in it
LINKS_A_PROBLEM = "body LIKE '%/problemset/%'"


class Post(Base):
    """A blog entry. Its id is the number in its code, `AOJ-B029`."""

    __tablename__ = "posts"

    id: Mapped[int] = mapped_column(primary_key=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text)
    featured: Mapped[bool] = mapped_column(server_default=text("false"))
    # pinned to the top of the home page, newest pin first; only a featured entry is
    pinned_at: Mapped[datetime | None] = mapped_column(Moment)
    # what an imported entry arrived with; votes cast here are counted on top
    up_base: Mapped[int] = mapped_column(server_default="0")
    down_base: Mapped[int] = mapped_column(server_default="0")
    created_at: Mapped[datetime] = mapped_column(Moment, server_default=func.now(), index=True)
    edited_at: Mapped[datetime | None] = mapped_column(Moment)
    deleted_at: Mapped[datetime | None] = mapped_column(Moment)

    __table_args__ = (
        # the home page, in the order it is read: pins, then newest; nothing else in it
        Index(
            "ix_posts_home",
            text("pinned_at DESC NULLS LAST"),
            text("created_at DESC"),
            postgresql_where=text("featured AND deleted_at IS NULL"),
        ),
        # the few entries a problem's page looks for itself in
        Index("ix_posts_problems", "id", postgresql_where=text(f"{LINKS_A_PROBLEM} AND deleted_at IS NULL")),
        CheckConstraint("pinned_at IS NULL OR featured", name="ck_posts_pinned_featured"),
    )

    @property
    def code(self) -> str:
        return f"AOJ-B{self.id:03d}"


class PostDraft(Base):
    """The entry somebody is writing and has not published yet: one each, kept as they type."""

    __tablename__ = "post_drafts"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text)
    saved_at: Mapped[datetime] = mapped_column(Moment, server_default=func.now())


class Comment(Base):
    __tablename__ = "comments"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id"), index=True)
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("comments.id"), index=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    body: Mapped[str] = mapped_column(Text)
    up_base: Mapped[int] = mapped_column(server_default="0")
    down_base: Mapped[int] = mapped_column(server_default="0")
    created_at: Mapped[datetime] = mapped_column(Moment, server_default=func.now())
    edited_at: Mapped[datetime | None] = mapped_column(Moment)
    deleted_at: Mapped[datetime | None] = mapped_column(Moment)


class PostVote(Base):
    __tablename__ = "post_votes"
    __table_args__ = (CheckConstraint("value in (-1, 1)", name="ck_post_votes_value"),)

    target_id: Mapped[int] = mapped_column(
        ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    value: Mapped[int] = mapped_column(SmallInteger)


class CommentVote(Base):
    __tablename__ = "comment_votes"
    __table_args__ = (CheckConstraint("value in (-1, 1)", name="ck_comment_votes_value"),)

    target_id: Mapped[int] = mapped_column(
        ForeignKey("comments.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    value: Mapped[int] = mapped_column(SmallInteger)


class Alert(Base):
    """Something that happened to somebody: a mention, a comment on their entry, a reply to them."""

    __tablename__ = "alerts"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(10))
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"), index=True)
    comment_id: Mapped[int | None] = mapped_column(
        ForeignKey("comments.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(Moment, server_default=func.now())
    read_at: Mapped[datetime | None] = mapped_column(Moment)

    __table_args__ = (
        CheckConstraint("kind in ('mention', 'comment', 'reply')", name="ck_alerts_kind"),
        # somebody's inbox, newest first
        Index("ix_alerts_user", "user_id", text("id DESC")),
        # what the unread count reads, and nothing it has read
        Index("ix_alerts_unread", "user_id", postgresql_where=text("read_at IS NULL")),
    )


class Message(Base):
    """One line of a conversation between two people."""

    __tablename__ = "messages"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    sender_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    recipient_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(Moment, server_default=func.now())

    __table_args__ = (
        # a conversation, whichever of the two wrote, newest first
        Index(
            "ix_messages_pair",
            text("least(sender_id, recipient_id)"),
            text("greatest(sender_id, recipient_id)"),
            text("id DESC"),
        ),
    )


class Chat(Base):
    """One side of a conversation: who with, the latest line, how many are unread.
    Kept as messages are sent, so a list of conversations is one indexed read."""

    __tablename__ = "chats"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    peer_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    last_id: Mapped[int] = mapped_column(ForeignKey("messages.id", ondelete="CASCADE"))
    unread: Mapped[int] = mapped_column(server_default="0")

    __table_args__ = (Index("ix_chats_user_last", "user_id", text("last_id DESC")),)


class Problem(Base):
    """A problem of the problemset. Its statement is one document, as it is shown."""

    __tablename__ = "problems"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(16), unique=True)
    title: Mapped[str] = mapped_column(String(120))
    # nothing reads or sets it while rating is off: the ratings given before are kept here
    difficulty: Mapped[str] = mapped_column(String(16), default="unrated")
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default="{}")
    # an account, always: one that sets a problem cannot be deleted from under it
    author_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), index=True
    )
    org: Mapped[str | None] = mapped_column(String(64))
    added: Mapped[date] = mapped_column(Date)
    solved: Mapped[int] = mapped_column(server_default="0")
    acceptance: Mapped[int] = mapped_column(SmallInteger, server_default="0")
    time_ms: Mapped[int]
    memory_mb: Mapped[int]
    # how an answer is compared: {"kind": "tokens"}, {"kind": "float", "eps": …}
    checker: Mapped[dict] = mapped_column(JSONB)
    # origin, statement, input, output, notes
    doc: Mapped[dict] = mapped_column(JSONB)
    # "seed", loaded from seed/; "labs", published from the project it names; or
    # "adopted", loaded from seed/ once and its project's since
    source: Mapped[str] = mapped_column(String(8), server_default="seed")
    project_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    edition: Mapped[int] = mapped_column(server_default="1")
    # only an approved problem is in the problemset. Until an operator approves it, a
    # Labs problem is there for its setters and the operators alone
    approved: Mapped[bool] = mapped_column(server_default=text("true"))
    # unpublished: out of the problemset and not judged, its page and submissions kept
    withdrawn: Mapped[bool] = mapped_column(server_default=text("false"))
    # what the judge is sent when it is not `checker` itself: a setter's own
    # checker, or a comparison the page names more plainly
    judged_by: Mapped[dict | None] = mapped_column(JSONB)


class ProblemCoauthor(Base):
    """Somebody credited beside a problem's author, in the order they are named."""

    __tablename__ = "problem_coauthors"

    problem_id: Mapped[int] = mapped_column(
        ForeignKey("problems.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), primary_key=True, index=True
    )
    position: Mapped[int]


class SubmissionOutput(Base):
    """What a submission printed on one of its cases, where that is longer than its report shows."""

    __tablename__ = "submission_outputs"

    submission_id: Mapped[int] = mapped_column(ForeignKey("submissions.id", ondelete="CASCADE"), primary_key=True)
    # the case's place in the report, from 1
    n: Mapped[int] = mapped_column(primary_key=True)
    text: Mapped[str] = mapped_column(Text)


class ProblemTest(Base):
    """One test of a problem: an input and its answer. A sample is also printed."""

    __tablename__ = "problem_tests"

    id: Mapped[int] = mapped_column(primary_key=True)
    problem_id: Mapped[int] = mapped_column(ForeignKey("problems.id", ondelete="CASCADE"))
    # the order tests are judged in, from 1
    position: Mapped[int]
    generated: Mapped[bool] = mapped_column(server_default=text("false"))
    sample: Mapped[bool] = mapped_column(server_default=text("false"))
    name: Mapped[str] = mapped_column(String(64))
    input: Mapped[str] = mapped_column(Text)
    answer: Mapped[str] = mapped_column(Text)
    note: Mapped[str | None] = mapped_column(Text)

    __table_args__ = (
        Index("uq_problem_tests_position", "problem_id", "position", unique=True),
    )


class ProblemFile(Base):
    """A picture a problem's statement places, served beside the problem."""

    __tablename__ = "problem_files"

    problem_id: Mapped[int] = mapped_column(
        ForeignKey("problems.id", ondelete="CASCADE"), primary_key=True
    )
    name: Mapped[str] = mapped_column(Text, primary_key=True)
    type: Mapped[str] = mapped_column(String(40))
    data: Mapped[bytes] = mapped_column(LargeBinary)


class ProblemVersion(Base):
    """What a problem in the problemset becomes once an operator approves it: its setter
    published it again, and until then everybody else has the version approved before."""

    __tablename__ = "problem_versions"

    problem_id: Mapped[int] = mapped_column(ForeignKey("problems.id", ondelete="CASCADE"), primary_key=True)
    # above the problem's own, and above that of the version it took the place of
    edition: Mapped[int]
    title: Mapped[str] = mapped_column(String(120))
    time_ms: Mapped[int]
    memory_mb: Mapped[int]
    checker: Mapped[dict] = mapped_column(JSONB)
    judged_by: Mapped[dict | None] = mapped_column(JSONB)
    doc: Mapped[dict] = mapped_column(JSONB)
    # accounts, in the order they are named
    coauthors: Mapped[list[int]] = mapped_column(ARRAY(BigInteger), server_default="{}")
    made_at: Mapped[datetime] = mapped_column(Moment, server_default=func.now())


class VersionTest(Base):
    """A test of a version that waits, as `ProblemTest` keeps it once it is approved."""

    __tablename__ = "version_tests"

    problem_id: Mapped[int] = mapped_column(
        ForeignKey("problem_versions.problem_id", ondelete="CASCADE"), primary_key=True
    )
    position: Mapped[int] = mapped_column(primary_key=True)
    sample: Mapped[bool] = mapped_column(server_default=text("false"))
    name: Mapped[str] = mapped_column(String(64))
    input: Mapped[str] = mapped_column(Text)
    answer: Mapped[str] = mapped_column(Text)
    note: Mapped[str | None] = mapped_column(Text)


class VersionFile(Base):
    """A picture the statement of a version that waits places."""

    __tablename__ = "version_files"

    problem_id: Mapped[int] = mapped_column(
        ForeignKey("problem_versions.problem_id", ondelete="CASCADE"), primary_key=True
    )
    name: Mapped[str] = mapped_column(Text, primary_key=True)
    type: Mapped[str] = mapped_column(String(40))
    data: Mapped[bytes] = mapped_column(LargeBinary)


class CodeTemplate(Base):
    """Code somebody keeps to start from, in one language: a solution, or a program of a Labs project. A few each."""

    __tablename__ = "code_templates"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    # solution, or as Labs calls them: generator, validator, checker
    kind: Mapped[str] = mapped_column(String(16), server_default="solution")
    language: Mapped[str] = mapped_column(String(16))
    name: Mapped[str] = mapped_column(String(60))
    # what it is for, where that was said
    about: Mapped[str] = mapped_column(String(140), server_default="")
    source: Mapped[str] = mapped_column(Text)
    made_at: Mapped[datetime] = mapped_column(Moment, server_default=func.now())

    __table_args__ = (
        # one name once per kind and language, however it is capitalised
        Index(
            "uq_code_templates_name", "user_id", "kind", "language", text("lower(name)"), unique=True
        ),
    )


class Submission(Base):
    __tablename__ = "submissions"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    problem_id: Mapped[int] = mapped_column(ForeignKey("problems.id", ondelete="RESTRICT"))
    request_id: Mapped[UUID]
    at: Mapped[datetime] = mapped_column(Moment)
    language: Mapped[str] = mapped_column(String(16))
    source: Mapped[str] = mapped_column(Text)
    verdict: Mapped[str] = mapped_column(String(16))
    report: Mapped[dict] = mapped_column(JSONB)
    judge_job: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True), deferred=True)

    __table_args__ = (
        Index("uq_submission_request", "user_id", "request_id", unique=True),
        Index("ix_submission_profile", "user_id", "at", "id"),
        Index("ix_submission_problem", "user_id", "problem_id", "at", "id"),
        Index("ix_submission_waiting", "at", "id", postgresql_where=text("verdict = 'RUN'")),
    )
