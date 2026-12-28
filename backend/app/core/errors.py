"""Refusals a service can raise; `main` turns each into `{"detail": …}` with its status."""


def first_wrong(error: dict) -> str:
    """What is wrong with one field, in words a form can show."""
    if error["type"] == "string_too_long":
        return f"at most {error['ctx']['max_length']:,} characters"
    return error["msg"].removeprefix("Value error, ")


class Refusal(Exception):
    status = 400

    def __init__(self, detail: str):
        super().__init__(detail)
        self.detail = detail


class NotSignedIn(Refusal):
    status = 401


class Forbidden(Refusal):
    status = 403


class NotFound(Refusal):
    status = 404


class Conflict(Refusal):
    status = 409


class TooLarge(Refusal):
    status = 413


class WrongType(Refusal):
    status = 415


class Unprocessable(Refusal):
    status = 422


class TooMany(Refusal):
    status = 429


class Unavailable(Refusal):
    status = 503
