"""Labs over the API: a member's calls go on to the labs service, which keeps
projects; publishing is the API's own, since it writes the problem."""

from fastapi import APIRouter, Request, Response
from starlette.concurrency import run_in_threadpool

from app.api.deps import Member
from app.services import labs

router = APIRouter(tags=["labs"])


@router.api_route("/labs/{path:path}", methods=["GET", "POST", "PATCH", "PUT", "DELETE"])
async def gateway(path: str, request: Request, me: Member) -> Response:
    body = await request.body()
    # labs is asked as the judge is, without holding up every other request
    status, content, headers = await run_in_threadpool(
        labs.forward, request.method, path, request.url.query, body, request.headers.get("content-type"), me.id
    )
    return Response(content, status, headers=headers)
