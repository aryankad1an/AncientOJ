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
    Meter,
    Throttle,
    check_password,
    hash_password,
    knows_device,
    new_token,
    token_hash,
    weakness,
)
from app.models.schemas import HANDLE_RULE, Handle, HandleCheck, PasswordChange, SignIn, SignUp
from app.models.tables import LoginSession, MailLink, User

_WRONG = LIMITS["wrongPasswords"]
# wrong passwords for one account: from one address, or from the browsers that know it
logins = Throttle(limit=_WRONG["each"])
# for one account from everywhere else, so that many addresses are no way round that
hunted = Throttle(limit=_WRONG["everywhere"])
# from one address for any account, which may be a whole campus's
networks = Throttle(limit=_WRONG["address"])
# accounts made from one address, which may be a whole classroom's
joins = Throttle(limit=LIMITS["signUpsAnHour"], window=60 * 60)
# changes of every kind by one member; writing by hand comes nowhere near it
changes = Throttle(limit=LIMITS["changesAMinute"], window=60)
# everything asked for, reading too: by one member, and by everybody signed out at one address
members = Meter(LIMITS["requestsAMinute"]["member"])
visitors = Meter(LIMITS["requestsAMinute"]["address"])

# a reader loading a page of requests is one visit, not twenty writes
SEEN_EVERY = timedelta(minutes=5)


def now() -> datetime:
    return datetime.now(timezone.utc)


def by_handle(db: Session, handle: str) -> User | None:
    if "\x00" in handle:
        return None
    return db.scalar(select(User).where(func.lower(User.handle) == handle.lower()))


def by_login(db: Session, who: str) -> User | None:
    """The account somebody means by its handle or its confirmed email. No handle has an @."""
    if "@" not in who or "\x00" in who:
        return by_handle(db, who)
    return db.scalar(select(User).where(func.lower(User.email) == who.lower()))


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


def count_request(user: User | None, address: str | None, n: int = 1) -> None:
    """Counts what somebody asks for, or refuses it where that has been too much."""
    if user:
        if not members.take(str(user.id), n):
            raise TooMany("you have asked for a lot in the last minute; wait a minute, then try again")
    elif address and not visitors.take(address, n):
        raise TooMany("a lot has been read from your network in the last minute; sign in, or wait a minute")


def sign_up(db: Session, form: SignUp, address: str | None = None) -> User:
    if address and joins.blocked(address):
        raise TooMany("a lot of accounts were just made from your network; try again in an hour")
    require_strong(form.password, [form.handle, form.first_name, form.last_name])
    user = User(
        handle=form.handle,
        password_hash=hash_password(form.password),
        first_name=form.first_name,
        last_name=form.last_name,
        new_email=form.email or None,
    )
    db.add(user)
    save_unique(db)
    if address:
        joins.fail(address)
    db.refresh(user)
    return user


GUESSING = "too many wrong passwords; try again in a few minutes"


def _at_home(user: User) -> str:
    """What guesses made where the account is known are counted under."""
    return f"@{user.id}"


def sign_in(db: Session, form: SignIn, address: str | None = None, device: str | None = None) -> User:
    """`device` is what the browser was given the last time it signed in. One that knows the account
    is counted by itself: whoever else is guessing cannot lock its owner out."""
    # guesses count under what was typed: a handle and an email locked out together would say whose
    # the email is
    login = form.handle.lower()
    user = by_login(db, login)
    if user and knows_device(user.password_hash, device):
        counts = [(logins, _at_home(user), GUESSING)]
    else:
        counts = [(logins, f"{login} {address or ''}", GUESSING), (hunted, login, GUESSING)]
        if address:
            counts.append((networks, address,
                           "a lot of wrong passwords came from your network; try again in a few minutes"))
    # each guess is counted before it is looked at, so that many at once are no way round it
    taken = []
    for throttle, key, said in counts:
        if not throttle.take(key):
            for other, its in taken:
                other.undo(its)
            raise TooMany(said)
        taken.append((throttle, key))
    try:
        right = check_password(user.password_hash if user else None, form.password)
    except Exception:
        for throttle, key in taken:
            throttle.undo(key)
        raise
    if not right or user is None:
        raise NotSignedIn("wrong handle, email or password")
    logins.clear(taken[0][1])
    for throttle, key in taken[1:]:
        throttle.undo(key)
    if user.banned_at:
        # said only to whoever has the password
        raise Forbidden("this account is banned")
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
        .where(LoginSession.token_hash == token_hash(token), LoginSession.expires_at > now(),
               User.banned_at.is_(None))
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


def prove(user: User, password: str) -> None:
    """Asks somebody signed in for their password, as signing in would."""
    key = _at_home(user)
    if not logins.take(key):
        raise TooMany(GUESSING)
    if not check_password(user.password_hash, password):
        # not 401: whoever asked is still signed in
        raise Forbidden("that is not your current password")
    logins.clear(key)


def forgive(user: User) -> None:
    """Forgets the wrong passwords of the browsers that know an account."""
    logins.clear(_at_home(user))


def change_password(db: Session, user: User, form: PasswordChange) -> str:
    """Asks for the old one. Every other session ends; this one goes on, under the token returned."""
    prove(user, form.current)
    if form.new == form.current:
        raise Unprocessable("new: that is the password you have")
    require_strong(form.new, [user.handle, user.first_name, user.last_name])
    set_password(db, user, form.new)
    return open_session(db, user)


def set_password(db: Session, user: User, password: str) -> None:
    """Replaces the password and signs the account out everywhere. Links mailed before are over too."""
    user.password_hash = hash_password(password)
    db.execute(delete(MailLink).where(MailLink.user_id == user.id))
    db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
    db.commit()
