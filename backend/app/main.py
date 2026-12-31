"""AncientOJ GraphQL, file downloads and compatibility routes."""

import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api import auth, comments, inbox, labs, posts, problems, profiles, templates
from app.api.deps import SAFE, counted
from app.core.config import settings
from app.core.errors import Refusal, first_wrong
from app.graph import endpoint
from app.services import judging
from app.services.turns import turns


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    stop = threading.Event()
    judging.start(stop)
    yield
    stop.set()
    turns.wake()


app = FastAPI(title="AncientOJ API", version="0.1.0", lifespan=lifespan,
              docs_url=None, redoc_url=None, openapi_url=None)

# the longest entry, with every character escaped, and room to spare
MAX_BODY = endpoint.MAX_BODY
# a Labs project holds its tests, up to 8 MB, and a picture comes as base64
MAX_LABS_BODY = 12 * 1024 * 1024


def failure(request: Request, status: int, message: str) -> JSONResponse:
    if request.url.path == "/graphql":
        return JSONResponse(endpoint.error_body(status, message), status, headers={"Cache-Control": "no-store"})
    return JSONResponse({"detail": message}, status)


@app.middleware("http")
async def acceptable(request: Request, call_next):
    """Refuses a write that says it came from another site, cookie or not, and any body too long."""
    origin = request.headers.get("origin")
    if request.method not in SAFE and origin and origin not in settings.origins:
        return failure(request, 403, "that request came from another site")
    # one sent in pieces does not say how long it will be, and would be read to the end
    if "transfer-encoding" in request.headers:
        return failure(request, 411, "say how long that is")
    length = request.headers.get("content-length", "0")
    graph = request.url.path == "/graphql"
    if graph and request.method == "POST":
        content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
        if content_type != "application/json":
            return failure(request, 415, "expected application/json")
    most = MAX_LABS_BODY if request.url.path.startswith("/labs/") or graph else MAX_BODY
    if not length.isdecimal() or int(length) > most:
        return failure(request, 413, "that is too long")
    return await call_next(request)


@app.exception_handler(Refusal)
def refused(request: Request, e: Refusal) -> JSONResponse:
    return failure(request, e.status, e.detail)


@app.exception_handler(RequestValidationError)
def invalid(request: Request, e: RequestValidationError) -> JSONResponse:
    """The first thing wrong, as a sentence a form can show."""
    first = e.errors()[0]
    where = str(first["loc"][-1])
    return failure(request, 422, f"{where}: {first_wrong(first)}")


for module in (auth, posts, comments, profiles, inbox, problems, templates, labs, endpoint):
    app.include_router(module.router, dependencies=[Depends(counted)])


@app.get("/health")
async def health() -> dict[str, str]:
    # takes no thread, so a site that is only busy does not look like one that is down
    return {"status": "ok"}
