from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.api.deps import Address, Db, Device, Member, Reader, Token, give_cookie, take_cookie
from app.core.errors import TooMany
from app.models.schemas import (
    EmailChange, HandleCheck, LinkIn, LinkOut, MeOut, PasswordChange, PasswordReset, ResetAsk, SignIn, SignUp,
)
from app.services import accounts, emails, profiles

router = APIRouter(prefix="/auth", tags=["accounts"])


@router.post("/signup", status_code=201)
def sign_up(form: SignUp, db: Db, response: Response, address: Address) -> MeOut:
    user = accounts.sign_up(db, form, address)
    if user.new_email:
        try:
            emails.send_confirmation(db, user, address)
        except TooMany:
            # the account is made all the same, and its profile can ask for the link again
            pass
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


@router.put("/email")
def change_email(form: EmailChange, db: Db, me: Member, address: Address) -> MeOut:
    return profiles.mine(emails.change(db, me, form, address))


@router.post("/email/link", status_code=204)
def send_confirmation(db: Db, me: Member, address: Address) -> None:
    emails.send_confirmation(db, me, address)


@router.post("/email/confirm", status_code=204)
def confirm_email(form: LinkIn, db: Db) -> None:
    emails.confirm(db, form.token)


@router.post("/link")
def look_at_link(form: LinkIn, db: Db) -> LinkOut:
    """What a mailed link is for. Asked with POST, so that no log of addresses has its token."""
    return emails.look(db, form.token)


@router.post("/forgot", status_code=204)
def forgot(form: ResetAsk, address: Address) -> None:
    emails.ask_reset(form.who, address)


@router.post("/reset")
def reset_password(form: PasswordReset, db: Db, response: Response) -> MeOut:
    user = emails.reset(db, form)
    give_cookie(response, accounts.open_session(db, user), user)
    return profiles.mine(user)


@router.get("/me")
def me(user: Reader) -> MeOut | None:
    return profiles.mine(user) if user else None
