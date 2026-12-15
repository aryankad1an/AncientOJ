"""The API: accounts, the blog, and profiles."""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api import auth, comments, inbox, labs, posts, problems, profiles, templates
from app.core.config import settings
from app.core.errors import Refusal

app = FastAPI(title="AncientOJ API", version="0.1.0")

SAFE = {"GET", "HEAD", "OPTIONS"}

# the longest entry, with every character escaped, and room to spare
MAX_BODY = 2 * 1024 * 1024
# a Labs project holds its tests, up to 8 MB, and a picture comes as base64
MAX_LABS_BODY = 12 * 1024 * 1024


@app.middleware("http")
async def acceptable(request: Request, call_next):
    """Refuses a write that says it came from another site, cookie or not, and any body too long."""
    origin = request.headers.get("origin")
    if request.method not in SAFE and origin and origin not in settings.origins:
        return JSONResponse({"detail": "that request came from another site"}, 403)
    # one sent in pieces does not say how long it will be, and would be read to the end
    if "transfer-encoding" in request.headers:
        return JSONResponse({"detail": "say how long that is"}, 411)
    length = request.headers.get("content-length", "0")
    most = MAX_LABS_BODY if request.url.path.startswith("/labs/") else MAX_BODY
    if not length.isdecimal() or int(length) > most:
        return JSONResponse({"detail": "that is too long"}, 413)
    return await call_next(request)


@app.exception_handler(Refusal)
def refused(_: Request, e: Refusal) -> JSONResponse:
    return JSONResponse({"detail": e.detail}, e.status)


@app.exception_handler(RequestValidationError)
def invalid(_: Request, e: RequestValidationError) -> JSONResponse:
    """The first thing wrong, as a sentence a form can show."""
    first = e.errors()[0]
    where = str(first["loc"][-1])
    what = first["msg"].removeprefix("Value error, ")
    return JSONResponse({"detail": f"{where}: {what}"}, 422)


for module in (auth, posts, comments, profiles, inbox, problems, templates, labs):
    app.include_router(module.router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
