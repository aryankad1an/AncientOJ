"""What a profile shows, and changing your own."""

from sqlalchemy.orm import Session, undefer

from app.core.errors import NotFound, TooLarge, WrongType
from app.core.limits import LIMITS
from app.models.schemas import MeOut, ProfileEdit, ProfileOut
from app.models.tables import User
from app.services import accounts

MAX_AVATAR = LIMITS["avatarBytes"]


def out(user: User) -> ProfileOut:
    return ProfileOut(
        username=user.handle,
        first_name=user.first_name,
        last_name=user.last_name,
        joined=user.joined_at,
        last_visit=user.last_seen_at,
        avatar=f"/api/avatars/{user.id}/{user.avatar_version}" if user.avatar_type else None,
        bio=user.bio,
        archive=user.archive_handle,
        banned=user.banned_at is not None,
    )


def mine(user: User) -> MeOut:
    """A profile as it goes to the person it is, who alone learns their email, and if they are an operator."""
    return MeOut(**out(user).model_dump(), operator=user.operator, email=user.email, new_email=user.new_email)


def get(db: Session, handle: str) -> User:
    user = accounts.by_handle(db, handle)
    if user is None:
        raise NotFound("nobody has that handle")
    return user


def edit(db: Session, user: User, form: ProfileEdit) -> User:
    user.handle = form.username
    user.first_name = form.first_name
    user.last_name = form.last_name
    user.bio = form.bio
    accounts.save_unique(db)
    return user


def image_type(data: bytes) -> str | None:
    """What a picture is, from its own first bytes. No SVG: it can carry script."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def set_avatar(db: Session, user: User, data: bytes) -> User:
    if len(data) > MAX_AVATAR:
        raise TooLarge(f"a picture can be {MAX_AVATAR // 1024} kB at most")
    kind = image_type(data)
    if kind is None:
        raise WrongType("a picture has to be a PNG, JPEG, GIF or WebP")
    user.avatar, user.avatar_type = data, kind
    user.avatar_version += 1
    db.commit()
    return user


def drop_avatar(db: Session, user: User) -> User:
    user.avatar, user.avatar_type = None, None
    db.commit()
    return user


def avatar(db: Session, user_id: int, version: int) -> tuple[bytes, str]:
    user = db.get(User, user_id, options=[undefer(User.avatar)])
    if user is None or user.avatar is None or user.avatar_version != version:
        raise NotFound("no such picture")
    return user.avatar, user.avatar_type or "application/octet-stream"
