"""What routes ask for: the database, the reader, the member."""

from typing import Annotated

from fastapi import Cookie, Depends, Response
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.core.errors import NotSignedIn
from app.models.tables import User
from app.services import accounts

COOKIE = "aoj_session"

Db = Annotated[Session, Depends(get_db)]
Token = Annotated[str | None, Cookie(alias=COOKIE)]


def reader(db: Db, token: Token = None) -> User | None:
    """Whoever is asking, if they are signed in."""
    return accounts.user_for(db, token) if token else None


Reader = Annotated[User | None, Depends(reader)]


def member(user: Reader) -> User:
    if user is None:
        raise NotSignedIn("sign in first")
    return user


Member = Annotated[User, Depends(member)]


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
