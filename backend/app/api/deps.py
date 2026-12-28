"""What routes ask for: the database, the reader, the member."""

from typing import Annotated

from fastapi import Cookie, Depends, Request, Response
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.core.errors import NotSignedIn
from app.models.tables import User
from app.services import accounts

COOKIE = "aoj_session"
# the methods that change nothing
SAFE = {"GET", "HEAD", "OPTIONS"}

Db = Annotated[Session, Depends(get_db)]
Token = Annotated[str | None, Cookie(alias=COOKIE)]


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
    return request.headers.get("x-forwarded-for", "").split(",")[-1].strip() or None


Address = Annotated[str | None, Depends(address)]


def give_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        COOKIE,
        token,
        max_age=settings.session_days * 24 * 3600,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/",
    )


def take_cookie(response: Response) -> None:
    response.delete_cookie(
        COOKIE, httponly=True, samesite="lax", secure=settings.cookie_secure, path="/"
    )
