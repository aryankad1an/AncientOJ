"""Labs over the API: a member's calls go on to the labs service, which keeps
projects; publishing is the API's own, since it writes the problem."""

from typing import Annotated

from fastapi import APIRouter, Body, Request, Response
from starlette.concurrency import run_in_threadpool

from app.api.deps import Db, Member
from app.models.schemas import FullProblemOut
from app.services import labs, publishing, seeded

router = APIRouter(tags=["labs"])


# declared before the gateway, which would otherwise take them to labs
@router.post("/labs/projects/{project_id}/publish")
def publish(project_id: str, doc: Annotated[dict, Body(embed=True)], revision: Annotated[int, Body()], db: Db, me: Member) -> FullProblemOut:
    """The project as a problem: in the problemset once an operator approves it, as what it was until then."""
    return publishing.publish(db, me, project_id, doc, revision)


@router.delete("/labs/projects/{project_id}/publish", status_code=204)
def unpublish(project_id: str, db: Db, me: Member) -> None:
    publishing.unpublish(db, me, project_id)


@router.api_route("/labs/{path:path}", methods=["GET", "POST", "PATCH", "PUT", "DELETE"])
async def gateway(path: str, request: Request, db: Db, me: Member) -> Response:
    if request.method == "GET" and (of := seeded.FILE.fullmatch(path)):
        name, text = await run_in_threadpool(seeded.test_file, db, me, *of.groups())
        return Response(text, media_type="text/plain; charset=utf-8", headers={
            "Cache-Control": "private, no-store",
            "Content-Disposition": f'attachment; filename="{name}"',
            "X-Content-Type-Options": "nosniff",
        })
    body = await request.body()
    # labs is asked as the judge is, without holding up every other request
    status, content, headers = await run_in_threadpool(
        labs.forward, request.method, path, request.url.query, body, request.headers.get("content-type"), me.id
    )
    return Response(content, status, headers=headers)
