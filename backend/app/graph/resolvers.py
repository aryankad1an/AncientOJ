"""GraphQL's roots share the API's session, validation models and service layer."""
import base64
import binascii
import json
import re
from dataclasses import dataclass
from pathlib import Path
from uuid import UUID
from urllib.parse import urlencode

from fastapi import Response
from graphql import GraphQLError, build_schema, get_named_type
from graphql.execution.collect_fields import collect_sub_fields
from pydantic import BaseModel, TypeAdapter, ValidationError
from sqlalchemy.orm import Session

from app.api import auth, comments, deps, inbox, posts, problems, profiles, templates
from app.core.errors import Refusal, TooLarge, Unavailable, Unprocessable, first_wrong
from app.models import schemas as s
from app.models.tables import User
from app.services import blog, health, labs, publishing, seeded
from app.services import comments as threads
from app.services import inbox as people
from app.services import problems as archive


@dataclass
class Context:
    db: Session
    reader: User | None
    response: Response
    token: str | None
    address: str | None
    device: str | None

    @property
    def member(self) -> User:
        return deps.signed_in(self.reader)


def positive(value: str) -> int:
    if not re.fullmatch(r"[0-9]{1,19}", value) or not 0 < int(value) < 2**63:
        raise Unprocessable("expected a positive identifier")
    return int(value)


def kept(value: str) -> str:
    """Text that Postgres and Labs can take; an emoji cut in half is not."""
    try:
        return s.storable(value)
    except ValueError as e:
        raise Unprocessable(str(e)) from None


def kept_arguments(value):
    """Validate text in lists and input objects as well as scalar arguments."""
    pending = [value]
    while pending:
        item = pending.pop()
        if isinstance(item, str):
            kept(item)
        elif isinstance(item, dict):
            pending.extend(item.keys())
            pending.extend(item.values())
        elif isinstance(item, list):
            pending.extend(item)


def cursor(before):
    return positive(before) if before is not None else None


def problemset(c, q=None, org=None, author=None, show="approved", sort="code", dir=None, page=1, per=20):
    if q is not None and len(q) > 120:
        raise Unprocessable("search is too long")
    if org is not None and not 1 <= len(org) <= 64:
        raise Unprocessable("invalid organisation")
    if author is not None and not re.fullmatch(r"[A-Za-z0-9_.-]{1,24}", author):
        raise Unprocessable("invalid author")
    if show not in ("approved", "waiting") or sort not in ("code", "title", "author", "solved", "ac", "added"):
        raise Unprocessable("invalid show or sort")
    if dir is not None and dir not in ("asc", "desc"):
        raise Unprocessable("invalid direction")
    if not page or not 1 <= page <= 1_000_000 or not per or not 1 <= per <= 100:
        raise Unprocessable("invalid sort or page size")
    return archive.page_of(
        c.db, c.reader, q=q or None, org=org, author=author, show=show or "approved",
        sort=sort or "code", direction=dir, page=page, per=per,
    )


def comment_page(c, code, parent, after, per):
    page_size(1, per)
    return threads.page_of(c.db, c.reader, code, cursor(parent), cursor(after), per)


def page_size(page, per):
    if not 1 <= page <= 1_000_000 or not 1 <= per <= 100:
        raise Unprocessable("invalid page or page size")


def authored_page(c, author, page=1, per=20):
    page_size(page, per)
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,24}", author):
        raise Unprocessable("invalid author")
    return archive.listing(c.db, c.reader, author, page=page, per=per)


def approval_page(c, page=1, per=20):
    page_size(page, per)
    return archive.approvals(c.db, c.member, page=page, per=per)


def problem_facets(c, kind, q):
    if kind not in ("author", "org") or len(q) > 64:
        raise Unprocessable("invalid facet search")
    rows = archive.facets(c.db, c.reader, kind, q)
    return [{"name": row.handle if kind == "author" else row.name, "count": row.count} for row in rows]


def problem_states(c, codes):
    if len(codes) > 100 or any(not 1 <= len(code) <= 64 for code in codes):
        raise Unprocessable("expected at most 100 problem codes")
    return archive.states(c.db, c.member, codes)


def listing(c, author=None, featured=None, sort="newest", page=1, per=20, preview=False):
    if author is not None and not re.fullmatch(r"[A-Za-z0-9_.-]{1,24}", author):
        raise Unprocessable("invalid author")
    if not page or not 1 <= page <= 1_000_000 or not per or not 1 <= per <= 100 or not sort:
        raise Unprocessable("invalid sort or page size")
    return blog.page_of_posts(c.db, c.reader, author=author, featured=featured, sort=sort, page=page, per=per, preview=bool(preview))


def handles(c, handle):
    if len(handle) > 64:
        raise Unprocessable("handle is too long")
    return auth.handle_check(handle, c.db, c.reader)


def users(c, q="", limit=people.SUGGESTED):
    if q is None or not re.fullmatch(r"[A-Za-z0-9_.-]{0,24}", q):
        raise Unprocessable("invalid handle prefix")
    if limit is None or not 1 <= limit <= 20:
        raise Unprocessable("expected between 1 and 20 users")
    return people.suggest(c.db, c.reader, q, limit=limit)


def history(c, handle, page=1):
    if not page or page < 1:
        raise Unprocessable("expected a positive page number")
    return problems.history(handle, c.db, c.reader, page)


def case(c, id, n):
    if n < 1:
        raise Unprocessable("expected a positive case number")
    sid = positive(id)
    data = problems.case(sid, n, c.db, c.reader)
    base = f"/api/submissions/{sid}/cases/{n}"
    return {**wire(data), "downloads": {part: f"{base}/{part}" for part in data.downloads}}


def avatar(c, data):
    me = c.member
    try:
        image = base64.b64decode(data, validate=True)
    except (ValueError, binascii.Error):
        raise Unprocessable("expected a base64 image") from None
    return profiles.set_avatar(c.db, me, image)


def segment(value):
    # These identifiers are also passed into the privileged publishing service.
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", value):
        raise Unprocessable("invalid project or file identifier")
    return value


def project(c, method, id=None, suffix="", body=None, *, query=""):
    path = "projects" + (f"/{segment(id)}" if id is not None else "") + suffix
    content = kept(json.dumps(body, ensure_ascii=False, separators=(",", ":"))).encode() if body is not None else b""
    status, data, _ = labs.forward(method, path, query, content, "application/json", c.member.id)
    if status == 204:
        return True
    try:
        result = json.loads(data)
    except ValueError:
        raise Unavailable(labs.DOWN) from None
    if not 200 <= status < 300:
        message = result.get("detail") if isinstance(result, dict) else None
        error = Refusal(message if isinstance(message, str) else labs.DOWN)
        error.status = status
        raise error
    return result


def project_page(c, page, per, q, status, sort):
    # The project shelf is private, even when the filters are invalid.
    deps.signed_in(c.reader)
    page_size(page, per)
    if len(q) > 120 or status not in ("all", "drafts", "published", "withdrawn") or sort not in ("recent", "name"):
        raise Unprocessable("invalid project filters")
    return project(c, "GET", query=urlencode({"page": page, "per": per, "q": q, "status": status, "sort": sort}))


def open_project(c, id, maxBytes=None):
    if maxBytes is not None and not 1 <= maxBytes <= 8 * 1024 * 1024:
        raise Unprocessable("invalid document size")
    if seeded.CODE.fullmatch(id):
        result = seeded.project(c.db, c.member, id)
        if maxBytes is not None and len(json.dumps(wire(result), ensure_ascii=False).encode()) > maxBytes:
            raise TooLarge("This project has a large document. Open it explicitly to load the full editor.")
        return result
    return project(c, "GET", id, query="" if maxBytes is None else urlencode({"maxBytes": maxBytes}))


def project_build(c, id, *, info):
    if seeded.CODE.fullmatch(id):
        return seeded.build(c.db, c.member, id)
    # Resolve aliases, fragments and @skip/@include before deciding whether Labs needs test files.
    selected = collect_sub_fields(
        info.schema, info.fragments, info.variable_values, get_named_type(info.return_type), info.field_nodes
    )
    tests = any(node.name.value == "tests" for group in selected.values() for node in group)
    return project(c, "GET", id, "/build", query="" if tests else "progress=true")


def linked(page, info, codes, preview=False):
    # Room for the largest page plus the five off-page links.
    if len(codes) > 100 + 5:
        raise GraphQLError("too many linked entries", extensions={"status": 422})
    try:
        kept_arguments(codes)
    except Refusal as e:
        raise GraphQLError(e.detail, extensions={"status": e.status}) from None
    c = info.context
    return wire(blog.linked_posts(c.db, c.reader, codes, [p["code"] for p in page["items"]], preview=bool(preview)))


def is_self(profile, info):
    reader = info.context.reader
    return reader is not None and reader.handle == profile["username"]


QUERIES = {
    "me": lambda c: auth.me(c.reader),
    "profile": lambda c, handle: profiles.read(handle, c.db),
    "handleCheck": handles,
    "mailLink": lambda c, token: auth.look_at_link(s.LinkIn(token=token), c.db),
    "users": users,
    "posts": listing,
    "post": lambda c, code, preview=False: blog.read_post(c.db, c.reader, code, preview=bool(preview)),
    "draft": lambda c: posts.my_draft(c.db, c.member),
    "commentDetail": lambda c, id: threads.detail(c.db, c.reader, positive(id)),
    "commentPage": lambda c, code, parent=None, after=None, per=20: comment_page(c, code, parent, after, per),
    "comments": lambda c, code: posts.thread(code, c.db, c.reader),
    "alerts": lambda c, before=None: inbox.alerts(c.db, c.member, cursor(before)),
    "unread": lambda c: inbox.unread(c.db, c.member),
    "chats": lambda c, before=None: inbox.chats(c.db, c.member, cursor(before)),
    "problems": lambda c, author=None: problems.listing(c.db, c.reader, author),
    "problemset": problemset,
    "problemFacets": problem_facets,
    "problem": lambda c, code, waiting=False: problems.read(code, c.db, c.reader, "waiting" if waiting else None),
    "authoredProblems": authored_page,
    "approvalPage": approval_page,
    "approvals": lambda c: problems.approvals(c.db, c.member, c.response),
    "homeSummary": lambda c: {**archive.home_summary(c.db, c.member), "draft": blog.has_draft(c.db, c.member)},
    "problemStates": problem_states,
    "myProblems": lambda c: problems.states(c.db, c.member, c.response),
    "problemPosts": lambda c, code: problems.discussed(code, c.db, c.reader),
    "problemProject": lambda c, code: archive.project_of(c.db, c.member, code),
    "templates": lambda c, labs=False: templates.listing(c.db, c.member, bool(labs)),
    "profileSubmissions": history,
    "mySubmissions": lambda c, code, before=None: problems.mine(code, c.db, c.member, c.response, cursor(before)),
    "submission": lambda c, id: problems.detail(positive(id), c.db, c.reader),
    "submissionByRequest": lambda c, requestId: problems.confirmation(
        TypeAdapter(UUID).validate_python(requestId), c.db, c.member, c.response
    ),
    "submissionReport": lambda c, id: problems.report(positive(id), c.db, c.reader),
    "submissionSource": lambda c, id: problems.source(positive(id), c.db, c.reader),
    "submissionCase": case,
    "runResult": lambda c, id: problems.ran(id, c.member, c.response),
    "projects": lambda c: project(c, "GET"),
    "project": open_project,
    "projectPage": project_page,
    "projectBuild": project_build,
    "projectStanding": lambda c, id: (
        seeded.standing(c.db, c.member, id) if seeded.CODE.fullmatch(id)
        else project(c, "GET", id, "/standing")
    ),
    "projectReadiness": lambda c, id: (
        seeded.readiness(c.db, c.member, id) if seeded.CODE.fullmatch(id) else project(c, "GET", id, "/readiness")
    ),
    "status": lambda c: health.read(),
}

MUTATIONS = {
    "signUp": lambda c, input: auth.sign_up(s.SignUp(**input), c.db, c.response, c.address),
    "signIn": lambda c, input: auth.log_in(s.SignIn(**input), c.db, c.response, c.address, c.device),
    "signOut": lambda c: auth.log_out(c.db, c.response, c.token),
    "changePassword": lambda c, input: auth.change_password(s.PasswordChange(**input), c.db, c.member, c.response),
    "changeEmail": lambda c, input: auth.change_email(s.EmailChange(**input), c.db, c.member, c.address),
    "sendConfirmation": lambda c: auth.send_confirmation(c.db, c.member, c.address),
    "confirmEmail": lambda c, token: auth.confirm_email(s.LinkIn(token=token), c.db),
    "askReset": lambda c, who: auth.forgot(s.ResetAsk(who=who), c.address),
    "resetPassword": lambda c, input: auth.reset_password(s.PasswordReset(**input), c.db, c.response),
    "saveProfile": lambda c, input: profiles.edit(s.ProfileEdit(**input), c.db, c.member),
    "setAvatar": avatar,
    "dropAvatar": lambda c: profiles.drop_avatar(c.db, c.member),
    "banUser": lambda c, handle, erase: profiles.ban(handle, s.BanIn(erase=erase), c.db, c.member),
    "liftBan": lambda c, handle: profiles.lift_ban(handle, c.db, c.member),
    "publishPost": lambda c, input: posts.write_post(s.PostIn(**input), c.db, c.member),
    "editPost": lambda c, code, input: posts.edit_post(code, s.PostIn(**input), c.db, c.member),
    "deletePost": lambda c, code: posts.delete_post(code, c.db, c.member),
    "placePost": lambda c, code, input: posts.place(code, s.PlacementIn(**input), c.db, c.member),
    "votePost": lambda c, code, value: posts.vote(code, s.VoteIn(value=value), c.db, c.member),
    "saveDraft": lambda c, input: posts.keep_draft(s.DraftIn(**input), c.db, c.member),
    "dropDraft": lambda c: posts.discard_draft(c.db, c.member),
    "addComment": lambda c, code, body, parent=None: posts.write_comment(
        code, s.CommentIn(body=body, parent=parent), c.db, c.member
    ),
    "editComment": lambda c, id, body: comments.edit(positive(id), s.CommentEdit(body=body), c.db, c.member),
    "deleteComment": lambda c, id: comments.delete(positive(id), c.db, c.member),
    "voteComment": lambda c, id, value: comments.vote(positive(id), s.VoteIn(value=value), c.db, c.member),
    "readAlerts": lambda c, upTo: inbox.read(s.ReadUpTo(upTo=upTo), c.db, c.member),
    "openChat": lambda c, handle, before=None: inbox.thread(handle, c.db, c.member, cursor(before)),
    "sendMessage": lambda c, handle, body: inbox.send(handle, s.MessageIn(body=body), c.db, c.member),
    "approveProblem": lambda c, code, approved, edition: problems.approve(code, s.ApprovalIn(approved=approved, edition=edition), c.db, c.member),
    "addTemplate": lambda c, input: templates.add(s.TemplateIn(**input), c.db, c.member),
    "removeTemplate": lambda c, id: templates.remove(positive(id), c.db, c.member),
    "run": lambda c, input: problems.run(s.RunIn(**input), c.db, c.member, c.response),
    "submit": lambda c, input: problems.submit(s.SubmitIn(**input), c.db, c.member),
    "createProject": lambda c, name, kind="problem": project(c, "POST", body={"name": name, "kind": kind}),
    "patchProject": lambda c, id, revision, patch: project(c, "PATCH", id, body={**patch, "revision": revision}),
    "duplicateProject": lambda c, id: project(c, "POST", id, "/duplicate"),
    "removeProject": lambda c, id: project(c, "DELETE", id),
    "uploadProjectFile": lambda c, id, input: project(c, "POST", id, "/files", input),
    "dropProjectFile": lambda c, id, file: project(c, "DELETE", id, "/files/" + segment(file))["revision"],
    "buildProject": lambda c, id, tests=None: project(c, "POST", id, "/build", {"tests": tests} if tests else {}),
    "publishProject": lambda c, id, revision, doc: publishing.publish(c.db, c.member, segment(id), doc, revision),
    "unpublishProject": lambda c, id: publishing.unpublish(c.db, c.member, segment(id)),
}


def wire(value):
    if isinstance(value, BaseModel):
        return value.model_dump(mode="json", by_alias=True)
    if isinstance(value, list):
        return [wire(v) for v in value]
    if isinstance(value, dict):
        return {k: wire(v) for k, v in value.items()}
    return value


def resolve(_, info, **kwargs):
    roots = QUERIES if info.parent_type.name == "Query" else MUTATIONS
    try:
        kept_arguments(kwargs)
        resolver = roots[info.field_name]
        if resolver is project_build:
            kwargs["info"] = info
        result = resolver(info.context, **kwargs)
    except Refusal as e:
        raise GraphQLError(e.detail, extensions={"status": e.status}) from None
    except ValidationError as e:
        first = e.errors(include_input=False)[0]
        field = first["loc"][-1] if first["loc"] else info.field_name
        raise GraphQLError(f"{field}: {first_wrong(first)}", extensions={"status": 422}) from None
    # Commands like signOut and removeTemplate return no entity.
    return True if result is None and str(info.return_type) == "Boolean!" else wire(result)


schema = build_schema(Path(__file__).with_name("schema.graphql").read_text())
schema.get_type("PostPage").fields["linked"].resolve = linked
schema.get_type("Profile").fields["isSelf"].resolve = is_self
for root, bindings in ((schema.query_type, QUERIES), (schema.mutation_type, MUTATIONS)):
    if root.fields.keys() != bindings.keys():
        raise RuntimeError(f"Missing or extra {root.name} resolvers: {root.fields.keys() ^ bindings.keys()}")
    for field in root.fields.values():
        field.resolve = resolve
