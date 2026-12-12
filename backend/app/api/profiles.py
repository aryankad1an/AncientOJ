from typing import Annotated

from fastapi import APIRouter, Depends, Path, Request, Response

from app.api.deps import Db, Member
from app.core.errors import TooLarge
from app.models.schemas import MeOut, ProfileEdit, ProfileOut
from app.services import profiles

router = APIRouter(tags=["profiles"])


async def picture(request: Request) -> bytes:
    """The request's body, given up on as soon as it is too long to keep."""
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > profiles.MAX_AVATAR:
            raise TooLarge(f"a picture can be {profiles.MAX_AVATAR // 1024} kB at most")
    return bytes(data)


@router.get("/profiles/{handle}")
def read(handle: str, db: Db) -> ProfileOut:
    return profiles.out(profiles.get(db, handle))


@router.patch("/profile")
def edit(form: ProfileEdit, db: Db, me: Member) -> MeOut:
    return profiles.mine(profiles.edit(db, me, form))


@router.put("/profile/avatar")
def set_avatar(db: Db, me: Member, data: Annotated[bytes, Depends(picture)]) -> MeOut:
    return profiles.mine(profiles.set_avatar(db, me, data))


@router.delete("/profile/avatar")
def drop_avatar(db: Db, me: Member) -> MeOut:
    return profiles.mine(profiles.drop_avatar(db, me))


@router.get("/avatars/{id}/{version}")
def avatar(
    id: Annotated[int, Path(ge=1, lt=2**63)], version: Annotated[int, Path(ge=0)], db: Db
) -> Response:
    data, kind = profiles.avatar(db, id, version)
    return Response(
        data,
        media_type=kind,
        headers={
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
        },
    )
