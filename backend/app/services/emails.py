"""An account's email, which is there for a forgotten password and nothing else: confirming one, and
the links that are mailed to it."""

import logging
from datetime import timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import SessionLocal
from app.core.errors import Conflict, NotFound, TooMany
from app.core.limits import LIMITS
from app.core.security import Throttle, new_token, token_hash
from app.models.schemas import EmailChange, LinkOut, PasswordReset
from app.models.tables import MailLink, User
from app.services import accounts, mail

log = logging.getLogger(__name__)
_MAIL = LIMITS["mail"]
HOUR = 60 * 60
# links to one address to confirm it, and links to one account for a new password
letters = Throttle(limit=_MAIL["toOneAnHour"], window=HOUR)
# asked for from one network, which may be a whole campus's
askers = Throttle(limit=_MAIL["fromOneNetworkAnHour"], window=HOUR)
# the site can send only so many a day: some are left for forgotten passwords
confirmations = Throttle(limit=_MAIL["confirmationsADay"], window=24 * HOUR)

CONFIRM, RESET = "confirm", "reset"
LASTS = {CONFIRM: timedelta(days=1), RESET: timedelta(minutes=30)}
OVER = "this link has run out, or was used already"


def _link(db: Session, user: User, kind: str, email: str) -> str:
    """The address of a page that a new token opens. Only the token's hash is kept."""
    db.execute(delete(MailLink).where(MailLink.expires_at < accounts.now()))
    token = new_token()
    db.add(MailLink(token_hash=token_hash(token), user_id=user.id, kind=kind, email=email,
                    expires_at=accounts.now() + LASTS[kind]))
    db.commit()
    # after a #, which a browser sends to no server, so that no log has it
    return f"{settings.site}/{kind}#{token}"


def _take_all(counts: list[tuple[Throttle, str, str]]) -> None:
    """Counts one in each, or in none where one of them has had too many."""
    taken = []
    for throttle, key, said in counts:
        if not throttle.take(key):
            for other, its in taken:
                other.undo(its)
            raise TooMany(said)
        taken.append((throttle, key))


NETWORK = "a lot of mail was just asked for from your network; try again in an hour"


def send_confirmation(db: Session, user: User, address: str | None) -> None:
    """Mails a link to the address that waits to be confirmed."""
    email = user.new_email
    if not email:
        raise Conflict("there is no email to confirm")
    counts = [(letters, f"{CONFIRM} {email.lower()}", "links were just sent to that address; try again in an hour")]
    if address:
        counts.append((askers, address, NETWORK))
    counts.append((confirmations, "", "the site has sent all the mail it can today; try again tomorrow"))
    _take_all(counts)
    mail.outbox.submit(
        mail.send, email, "Confirm your email for AncientOJ",
        f"{user.handle} on AncientOJ gave this address, for a link if the password is ever forgotten. "
        "To confirm it, open this within a day:",
        _link(db, user, CONFIRM, email),
        "If that was not you, do nothing. The address is not used until it is confirmed.",
    )


def _forget_links(db: Session, user: User) -> None:
    db.execute(delete(MailLink).where(MailLink.user_id == user.id))


def change(db: Session, user: User, form: EmailChange, address: str | None) -> User:
    """Asks for the password: whoever has the email can choose a new one. The email there is stays in
    use until another is confirmed; an empty one takes it off."""
    accounts.prove(user, form.password)
    _forget_links(db, user)
    if not form.email:
        user.email = user.new_email = None
    elif user.email and form.email.lower() == user.email.lower():
        user.new_email = None
    else:
        user.new_email = form.email
        # commits the change with the link, or neither
        send_confirmation(db, user, address)
    db.commit()
    return user


def _find(db: Session, token: str) -> tuple[MailLink, User]:
    found = db.execute(
        select(MailLink, User).join(User, User.id == MailLink.user_id)
        .where(MailLink.token_hash == token_hash(token), MailLink.expires_at > accounts.now())
        # of two uses at once, the second finds it gone
        .with_for_update(of=MailLink)
    ).first()
    if found is None:
        raise NotFound(OVER)
    return found[0], found[1]


def look(db: Session, token: str) -> LinkOut:
    """What a link is for, before it is used."""
    link, user = _find(db, token)
    return LinkOut(kind=link.kind, handle=user.handle, email=link.email)


def _of_kind(db: Session, token: str, kind: str) -> tuple[MailLink, User]:
    link, user = _find(db, token)
    if link.kind != kind:
        raise NotFound(OVER)
    return link, user


def confirm(db: Session, token: str) -> None:
    """Whoever has the link reads the mail, whether or not they are signed in here."""
    link, user = _of_kind(db, token, CONFIRM)
    email = link.email
    _forget_links(db, user)
    user.email, user.new_email = email, None
    try:
        db.commit()
    except IntegrityError as e:
        db.rollback()
        if "uq_users_email" in str(e.orig):
            # said only here, to the one who reads that mail
            raise Conflict("another account has that email already") from None
        raise


def ask_reset(who: str, address: str | None) -> None:
    """Mails a link for a new password. The answer is the same, and as quick, whoever there is."""
    if address and not askers.take(address):
        raise TooMany(NETWORK)
    mail.outbox.submit(_mail_reset, who)


def _mail_reset(who: str) -> None:
    try:
        with SessionLocal() as db:
            user = (db.scalar(select(User).where(func.lower(User.email) == who.lower())) if "@" in who
                    else accounts.by_handle(db, who))
            if not user or user.banned_at or not user.email or not user.password_hash or not letters.take(f"{RESET} {user.id}"):
                return
            mail.send(
                user.email, "Choose a new password for AncientOJ",
                f"A new password was asked for, for {user.handle} on AncientOJ. "
                "To choose one, open this within 30 minutes:",
                _link(db, user, RESET, user.email),
                "If that was not you, do nothing. Your password stays as it is.",
            )
    except Exception as e:
        # nobody waits for this, so nobody else would say
        log.error("a link for a new password was not sent: %s", type(e).__name__)


def reset(db: Session, form: PasswordReset) -> User:
    """A new password, given a link instead of the old one. The account is signed out everywhere, and
    its links are over."""
    _, user = _of_kind(db, form.token, RESET)
    accounts.require_strong(form.new, [user.handle, user.first_name, user.last_name])
    accounts.set_password(db, user, form.new)
    accounts.forgive(user)
    return user
