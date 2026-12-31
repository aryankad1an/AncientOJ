"""What routes ask for: the database, the reader, the member."""

from ipaddress import IPv6Address, ip_address, ip_network
from typing import Annotated

from fastapi import Cookie, Depends, Request, Response
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.core.errors import NotSignedIn
from app.core.security import device_mark
from app.models.tables import User
from app.services import accounts

COOKIE = "aoj_session"
# what a browser that has signed in is known by the next time (accounts.sign_in)
DEVICE = "aoj_device"
DEVICE_DAYS = 365
# the methods that change nothing
SAFE = {"GET", "HEAD", "OPTIONS"}

Db = Annotated[Session, Depends(get_db)]
Token = Annotated[str | None, Cookie(alias=COOKIE)]
Device = Annotated[str | None, Cookie(alias=DEVICE)]


def reader(db: Db, token: Token = None) -> User | None:
    """Whoever is asking, if they are signed in."""
    return accounts.user_for(db, token) if token else None


Reader = Annotated[User | None, Depends(reader)]


def signed_in(user: User | None) -> User:
    if user is None:
        raise NotSignedIn("sign in first")
    return user


def member(request: Request, user: Reader) -> User:
    signed_in(user)
    if request.method not in SAFE:
        accounts.count_change(user)
    return user


Member = Annotated[User, Depends(member)]


def address(request: Request) -> str | None:
    """Where a request came from, as the server in front of the site says. None where nothing is
    in front of it: every request then seems to come from the web app itself."""
    said = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
    try:
        found = ip_address(said)
    except ValueError:
        return said[:64] or None
    if isinstance(found, IPv6Address):
        # one line has at least this whole block of them to itself
        return str(found.ipv4_mapped or ip_network((found, 64), strict=False))
    return str(found)


Address = Annotated[str | None, Depends(address)]


def counted(request: Request, user: Reader, address: Address) -> None:
    """Counts a request. GraphQL counts its own, and signing in or up has limits of its own."""
    if request.url.path not in ("/graphql", "/auth/login", "/auth/signup"):
        accounts.count_request(user, address)


def give_cookie(response: Response, token: str, user: User) -> None:
    for name, value, days in (
        (COOKIE, token, settings.session_days),
        (DEVICE, device_mark(user.password_hash), DEVICE_DAYS),
    ):
        response.set_cookie(
            name,
            value,
            max_age=days * 24 * 3600,
            httponly=True,
            samesite="lax",
            secure=settings.cookie_secure,
            path="/",
        )


def take_cookie(response: Response) -> None:
    response.delete_cookie(
        COOKIE, httponly=True, samesite="lax", secure=settings.cookie_secure, path="/"
    )
