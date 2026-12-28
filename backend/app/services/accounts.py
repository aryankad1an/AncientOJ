"""Who somebody is: signing up, in and out."""

from datetime import datetime, timedelta, timezone

from pydantic import TypeAdapter, ValidationError
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import Conflict, Forbidden, NotSignedIn, TooMany, Unprocessable
from app.core.limits import LIMITS
from app.core.security import (
    Throttle,
    check_password,
    hash_password,
    new_token,
    token_hash,
    weakness,
)
from app.models.schemas import HANDLE_RULE, Handle, HandleCheck, PasswordChange, SignIn, SignUp
from app.models.tables import LoginSession, User

logins = Throttle()
# accounts made from one address, which may be a whole classroom's
joins = Throttle(limit=LIMITS["signUpsAnHour"], window=60 * 60)
# changes of every kind by one member; writing by hand comes nowhere near it
changes = Throttle(limit=LIMITS["changesAMinute"], window=60)

# a reader loading a page of requests is one visit, not twenty writes
SEEN_EVERY = timedelta(minutes=5)


def now() -> datetime:
    return datetime.now(timezone.utc)


def by_handle(db: Session, handle: str) -> User | None:
    if "\x00" in handle:
        return None
    return db.scalar(select(User).where(func.lower(User.handle) == handle.lower()))


TAKEN = "that handle is taken"


def handle_check(db: Session, handle: str, me: User | None) -> HandleCheck:
    """Whether a handle could be had: by anyone, or kept by the one who has it.
    One look up the unique index, however many accounts there are."""
    try:
        handle = TypeAdapter(Handle).validate_python(handle)
    except ValidationError:
        return HandleCheck(handle=handle, available=False, reason=HANDLE_RULE)
    owner = by_handle(db, handle)
    free = owner is None or (me is not None and owner.id == me.id)
    return HandleCheck(handle=handle, available=free, reason=None if free else TAKEN)


def require_strong(password: str, about: list[str]) -> None:
    why = weakness(password, about)
    if why:
        raise Unprocessable(f"password: {why}")


def save_unique(db: Session) -> None:
    """Commits, saying so if somebody else already has the handle."""
    try:
        db.commit()
    except IntegrityError as e:
        db.rollback()
        if "uq_users_handle" in str(e.orig):
            raise Conflict(TAKEN) from None
        raise


def count_change(user: User) -> None:
    """Counts one more change by a member, or refuses it where there have been too many."""
    key = str(user.id)
    if changes.blocked(key):
        raise TooMany("that is a lot of changes at once; wait a minute")
    changes.fail(key)


def sign_up(db: Session, form: SignUp, address: str | None = None) -> User:
    if address and joins.blocked(address):
        raise TooMany("a lot of accounts were just made from your network; try again in an hour")
    require_strong(form.password, [form.handle, form.first_name, form.last_name])
    user = User(
        handle=form.handle,
        password_hash=hash_password(form.password),
        first_name=form.first_name,
        last_name=form.last_name,
    )
    db.add(user)
    save_unique(db)
    if address:
        joins.fail(address)
    db.refresh(user)
    return user


def sign_in(db: Session, form: SignIn) -> User:
    handle = form.handle.lower()
    if logins.blocked(handle):
        raise TooMany("too many wrong passwords; try again in a few minutes")
    user = by_handle(db, handle)
    if not check_password(user.password_hash if user else None, form.password) or user is None:
        logins.fail(handle)
        raise NotSignedIn("wrong handle or password")
    logins.clear(handle)
    return user


SWEEP = 100


def open_session(db: Session, user: User) -> str:
    """A new token for the cookie. Only its hash is kept."""
    # a few of the expired at a time: never more than a sign-in can wait for, and
    # still more than the one session each sign-in adds
    gone = select(LoginSession.token_hash).where(LoginSession.expires_at < now()).limit(SWEEP)
    db.execute(delete(LoginSession).where(LoginSession.token_hash.in_(gone)))
    token = new_token()
    db.add(
        LoginSession(
            token_hash=token_hash(token),
            user_id=user.id,
            expires_at=now() + timedelta(days=settings.session_days),
        )
    )
    db.commit()
    return token


def close_session(db: Session, token: str) -> None:
    db.execute(delete(LoginSession).where(LoginSession.token_hash == token_hash(token)))
    db.commit()


def user_for(db: Session, token: str) -> User | None:
    user = db.scalar(
        select(User)
        .join(LoginSession, LoginSession.user_id == User.id)
        .where(LoginSession.token_hash == token_hash(token), LoginSession.expires_at > now())
    )
    if user and now() - user.last_seen_at > SEEN_EVERY:
        # one statement, and a no-op for whichever of two requests at once comes second
        db.execute(
            update(User)
            .where(User.id == user.id, User.last_seen_at < now() - SEEN_EVERY)
            .values(last_seen_at=func.now())
            .execution_options(synchronize_session=False)
        )
        db.commit()
    return user


def change_password(db: Session, user: User, form: PasswordChange) -> str:
    """Asks for the old one, as signing in would. Every other session ends; this
    one goes on, under the token returned."""
    key = user.handle.lower()
    if logins.blocked(key):
        raise TooMany("too many wrong passwords; try again in a few minutes")
    if not check_password(user.password_hash, form.current):
        logins.fail(key)
        # not 401: whoever asked is still signed in
        raise Forbidden("that is not your current password")
    logins.clear(key)
    if form.new == form.current:
        raise Unprocessable("new: that is the password you have")
    require_strong(form.new, [user.handle, user.first_name, user.last_name])
    set_password(db, user, form.new)
    return open_session(db, user)


def set_password(db: Session, user: User, password: str) -> None:
    """Replaces the password and signs the account out everywhere."""
    user.password_hash = hash_password(password)
    db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
    db.commit()
