from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.api.deps import Address, Db, Device, Member, Reader, Token, give_cookie, take_cookie
from app.models.schemas import HandleCheck, MeOut, PasswordChange, SignIn, SignUp
from app.services import accounts, profiles

router = APIRouter(prefix="/auth", tags=["accounts"])


@router.post("/signup", status_code=201)
def sign_up(form: SignUp, db: Db, response: Response, address: Address) -> MeOut:
    user = accounts.sign_up(db, form, address)
    give_cookie(response, accounts.open_session(db, user), user)
    return profiles.mine(user)


@router.post("/login")
def log_in(form: SignIn, db: Db, response: Response, address: Address, device: Device = None) -> MeOut:
    user = accounts.sign_in(db, form, address, device)
    give_cookie(response, accounts.open_session(db, user), user)
    return profiles.mine(user)


@router.post("/logout", status_code=204)
def log_out(db: Db, response: Response, token: Token = None) -> None:
    if token:
        accounts.close_session(db, token)
    take_cookie(response)


@router.get("/handles")
def handle_check(handle: Annotated[str, Query(max_length=64)], db: Db, me: Reader) -> HandleCheck:
    return accounts.handle_check(db, handle, me)


@router.put("/password", status_code=204)
def change_password(form: PasswordChange, db: Db, me: Member, response: Response) -> None:
    give_cookie(response, accounts.change_password(db, me, form), me)


@router.get("/me")
def me(user: Reader) -> MeOut | None:
    return profiles.mine(user) if user else None
