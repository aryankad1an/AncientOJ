"""GraphQL contracts, execution limits and shared session behaviour."""

import json
import logging
from base64 import b64encode
from datetime import date
from uuid import uuid4

import pytest
from graphql import GraphQLInputObjectType, GraphQLList, GraphQLNonNull, get_introspection_query, get_named_type, is_leaf_type
from sqlalchemy import select

from app.graph import resolvers
from app.main import app
from app.models.tables import Problem, User
from app.services import accounts, labs
from app.services.profiles import MAX_AVATAR
from scripts.generate_graphql import OUTPUT, generate

OPERATIONS = [(kind, name) for kind, roots in (("Query", resolvers.QUERIES), ("Mutation", resolvers.MUTATIONS)) for name in roots]
# what a visitor may ask for. An operation missing here is a member's, and so is one yet to be written
PUBLIC = {
    "me", "profile", "handleCheck", "users", "posts", "post", "comments", "problems", "problemset", "problem", "problemPosts",
    "commentDetail", "commentPage", "problemFacets", "authoredProblems",
    "profileSubmissions", "submission", "submissionReport", "submissionSource", "submissionCase", "status",
    "signUp", "signIn", "signOut", "mailLink", "confirmEmail", "askReset", "resetPassword",
}
# words a form takes, where any others would be refused before the reader is looked at
TAKEN = {"username": "ann", "password": "correct horse", "current": "correct horse", "new": "a brand new horse", "email": "ann@x.test",
         "language": "python3", "kind": "solution", "sort": "newest"}


def filled(kind, name):
    """The operation as a client writes it, and a value for everything it takes."""

    def value(name, of):
        if isinstance(of, GraphQLNonNull):
            return value(name, of.of_type)
        if isinstance(of, GraphQLList):
            return [value(name, of.of_type)]
        if isinstance(of, GraphQLInputObjectType):
            return {k: value(k, f.type) for k, f in of.fields.items()}
        if of.name in ("String", "ID"):
            if name == "sort" and operation == "projectPage":
                return "recent"
            if name == "status" and operation == "projectPage":
                return "all"
            return str(uuid4()) if name == "requestId" else TAKEN.get(name, "1")
        return {"Int": 1, "Float": 1.0, "Boolean": True}.get(of.name, {})

    operation = name
    field = resolvers.schema.get_type(kind).fields[name]
    takes = ", ".join(f"${a}: {arg.type}" for a, arg in field.args.items())
    gives = ", ".join(f"{a}: ${a}" for a in field.args)
    query = f"{kind.lower()} {f'({takes})' if takes else ''} {{ {name}{f'({gives})' if gives else ''}"
    query += "}" if is_leaf_type(get_named_type(field.type)) else " { __typename } }"
    return query, {a: value(a, arg.type) for a, arg in field.args.items()}


def with_each_text(value, bad):
    """`value` once for every text in it, with `bad` in that one's place."""
    if isinstance(value, str):
        yield bad
    elif isinstance(value, dict):
        for k, v in value.items():
            yield from ({**value, k: other} for other in with_each_text(v, bad))
    elif isinstance(value, list):
        for i, v in enumerate(value):
            yield from ([*value[:i], other, *value[i + 1:]] for other in with_each_text(v, bad))


@pytest.mark.parametrize(("kind", "name"), [o for o in OPERATIONS if o[1] not in PUBLIC])
def test_everything_not_public_is_refused_signed_out(anon, kind, name):
    query, variables = filled(kind, name)
    body = anon.post("/graphql", json={"query": query, "variables": variables}).json()
    assert [e["extensions"]["status"] for e in body["errors"]] == [401], body


def test_public_paged_reads_keep_the_existing_visibility_rules(ann, anon, db, entry, gql):
    comment = gql(ann, "addComment", code=entry["code"], body="Public comment")
    assert gql(anon, "commentDetail", id=comment["id"])["body"] == "Public comment"
    assert gql(anon, "commentPage", code=entry["code"], per=20)["items"][0]["id"] == comment["id"]

    author = db.scalar(select(User).where(User.handle == "ann"))
    for i, org, approved, withdrawn in ((1, "public-org", True, False),
                                        (2, "pending-org", False, False),
                                        (3, "withdrawn-org", True, True)):
        db.add(Problem(code=f"AOJ-P90{i}", title=org, author_id=author.id, org=org,
                       approved=approved, withdrawn=withdrawn, added=date.today(), time_ms=1000,
                       memory_mb=64, checker={"kind": "tokens"}, doc={}))
    db.commit()
    assert gql(anon, "problemFacets", kind="org", q="") == [{"name": "public-org", "count": 1}]
    assert {p["code"] for p in gql(anon, "authoredProblems", author="ann", page=1, per=20)["items"]} == {"AOJ-P901"}
    assert {p["code"] for p in gql(ann, "authoredProblems", author="ann", page=1, per=20)["items"]} == {"AOJ-P901", "AOJ-P902"}


def test_project_shelf_authenticates_before_validating_filters(anon, ann, gql, monkeypatch):
    monkeypatch.setattr(labs, "forward", lambda *a: pytest.fail("Invalid project page reached Labs"))
    valid = {"page": 1, "per": 20, "q": "", "status": "all", "sort": "recent"}
    gql(anon, "projectPage", **valid, error=401)
    invalid = {**valid, "status": "invalid"}
    gql(anon, "projectPage", **invalid, error=401)
    gql(ann, "projectPage", **invalid, error=422)


def test_every_route_that_changes_something_is_refused_signed_out(anon):
    open_to_all = {"/auth/signup", "/auth/login", "/auth/logout", "/graphql",
                   "/auth/link", "/auth/email/confirm", "/auth/forgot", "/auth/reset"}
    asked = {
        (method, path): anon.request(method.upper(), path.replace("{", "").replace("}", "")).status_code
        for path, methods in app.openapi()["paths"].items() for method in methods
        if method != "get" and path not in open_to_all
    }
    assert len(asked) > 10 and set(asked.values()) == {401}, asked


def test_text_that_cannot_be_kept_is_refused_wherever_it_is_put(ann, monkeypatch):
    monkeypatch.setattr(accounts, "count_change", lambda user: None)
    monkeypatch.setattr(labs, "forward", lambda *a: pytest.fail("Labs was sent text it cannot read"))
    half_an_emoji, passed = "a\ud83d", []
    for kind, name in OPERATIONS:
        query, variables = filled(kind, name)
        for bad in with_each_text(variables, half_an_emoji):
            body = ann.post("/graphql", content=json.dumps({"query": query, "variables": bad}),
                            headers={"content-type": "application/json"}).json()
            status = body["errors"][0]["extensions"]["status"] if "errors" in body else 200
            if not 400 <= status < 500:
                passed.append((name, bad, status))
    assert passed == []


@pytest.mark.parametrize("bad", ["a\ud83d", "a\x00"], ids=["surrogate", "nul"])
def test_invalid_text_in_code_lists_is_refused_before_querying(ann, monkeypatch, bad):
    monkeypatch.setattr(resolvers.archive, "states", lambda *a: pytest.fail("Invalid problem code reached the database"))
    monkeypatch.setattr(resolvers.blog, "linked_posts", lambda *a, **kw: pytest.fail("Invalid linked code reached the database"))
    for query in (
        "query ($codes: [String!]!) { problemStates(codes: $codes) { code } }",
        "query ($codes: [String!]!) { posts { linked(codes: $codes) { code } } }",
    ):
        result = ann.post("/graphql", content=json.dumps({"query": query, "variables": {"codes": ["b001", bad]}}),
                          headers={"content-type": "application/json"}).json()
        assert [e["extensions"]["status"] for e in result["errors"]] == [422], result


def test_a_failure_of_the_server_s_own_is_told_to_nobody_but_its_log(ann, gql, monkeypatch, caplog):
    def broken(c):
        raise RuntimeError("password=hunter2")

    monkeypatch.setitem(resolvers.QUERIES, "unread", broken)
    with caplog.at_level(logging.ERROR):
        assert gql(ann, "unread", error=500) == "the request could not be completed"
    assert "hunter2" in caplog.text


def test_client_documents_are_current():
    assert OUTPUT.read_text() == generate()


def test_session_and_public_fields(gql, anon):
    assert gql(anon, "me") is None
    gql(anon, "draft", error=401)
    login = {"handle": "alice", "password": "correct horse"}
    account = gql(anon, "signUp", input={**login, "firstName": "Alice"})
    assert account == gql(anon, "me") == anon.get("/auth/me").json()
    assert gql(anon, "handleCheck", handle="alice")["available"]
    form = dict(username="alice", firstName="A", lastName="", bio="hi")
    assert gql(anon, "saveProfile", input=form)["bio"] == "hi"
    assert "operator" not in gql(anon, "profile", handle="alice")
    png = b"\x89PNG\r\n\x1a\nfake"
    link = gql(anon, "setAvatar", data=b64encode(png).decode())["avatar"]
    assert anon.get(link.removeprefix("/api")).content == png
    # one that is refused leaves the picture there is
    gql(anon, "setAvatar", data="not base64!", error=422)
    gql(anon, "setAvatar", data=b64encode(png + bytes(MAX_AVATAR)).decode(), error=413)
    assert gql(anon, "me")["avatar"] == link
    assert gql(anon, "dropAvatar")["avatar"] is None
    assert gql(anon, "signOut") and gql(anon, "me") is None
    assert gql(anon, "signIn", input=login)["username"] == "alice"
    assert gql(anon, "changePassword", input={"current": login["password"], "new": "a new password"})
    assert gql(anon, "me")["username"] == "alice"


def test_blog_and_inbox(gql, ann, bob):
    words = {"title": "Graph", "body": "Hello world"}
    assert gql(ann, "saveDraft", input=words) == gql(ann, "draft")
    assert gql(ann, "dropDraft")
    code = gql(ann, "publishPost", input=words)["code"]
    assert gql(ann, "posts", author="ann")["items"] == [gql(ann, "post", code=code)]
    gql(ann, "editPost", code=code, input={**words, "title": "New"})
    gql(bob, "deletePost", code=code, error=403)
    assert gql(bob, "votePost", code=code, value=1)["up"] == 1
    comment = gql(bob, "addComment", code=code, body="Hi")
    reply = gql(ann, "addComment", code=code, body="Hi!", parent=comment["id"])
    assert gql(ann, "comments", code=code)[0]["replies"] == [reply]
    assert gql(bob, "voteComment", id=reply["id"], value=1)["up"] == 1
    assert gql(ann, "editComment", id=reply["id"], body="Hello")["body"] == "Hello"
    alert = gql(ann, "alerts")["items"][0]
    assert gql(ann, "readAlerts", upTo=alert["id"])
    assert gql(ann, "users", q="bo")[0]["handle"] == "bob"
    msg = gql(bob, "sendMessage", handle="ann", body="hi")
    assert gql(ann, "chats")[0]["unread"] == 1
    assert gql(ann, "openChat", handle="bob")["items"][0]["id"] == msg["id"]
    assert gql(ann, "unread")["messages"] == 0
    assert gql(ann, "deleteComment", id=reply["id"])
    assert gql(ann, "deletePost", code=code)
    gql(bob, "post", code=code, error=404)


def test_template_ownership(gql, ann, bob):
    row = gql(ann, "addTemplate", input={"name": "one", "language": "python3", "source": "print(1)"})
    assert gql(ann, "templates") == [row]
    assert gql(bob, "templates") == []
    script = gql(ann, "addTemplate", input={"kind": "generator", "name": "one", "language": "python3", "source": "print(1)"})
    assert (gql(ann, "templates"), gql(ann, "templates", labs=True)) == ([row], [script])
    assert gql(ann, "removeTemplate", id=row["id"])


def test_selection_limits_and_validation(ann, gql):
    def ask(query, **kw):
        return ann.post("/graphql", json={"query": query}, **kw)

    result = ask("{ viewer: me { username } }")
    assert result.json() == {"data": {"viewer": {"username": "ann"}}}
    assert "no-store" in result.headers["cache-control"]
    # what else there is to ask for is not listed
    listed = ask(get_introspection_query())
    assert listed.status_code == 400 and "data" not in listed.json()
    assert ask("{ me { password } }").status_code == 400
    assert ask('{ profile(handle: "ann") { operator } }').status_code == 400
    assert ask("mutation { signOut }", headers={"origin": "https://other.invalid"}).status_code == 403
    assert ask("mutation { signOut ...A } fragment A on Mutation { again: signOut }").status_code == 400
    assert ask("{ " + " ".join(f"a{i}: me {{ username }}" for i in range(9)) + " }").status_code == 400
    assert ask("{ ...A } fragment A on Query { ...A }").status_code == 400
    assert gql(ann, "me")["username"] == "ann"
    gql(ann, "posts", per=101, error=422)
    gql(ann, "votePost", code="b1", value=9, error=422)
    message = gql(ann, "signIn", input={"handle": "ann", "password": ["secret"]}, error=422)
    assert "secret" not in message


def test_transport_validation_and_body_limits(ann):
    bad = ann.post("/graphql", content="{}", headers={"content-type": "text/plain"})
    assert bad.status_code == 415 and bad.json()["errors"]
    invalid = ann.post("/graphql", json={"query": ""})
    assert invalid.status_code == 422 and invalid.json()["errors"]
    large = "x" * (2 * 1024 * 1024)
    response = ann.post("/graphql", json={"query": "{ me { username } }", "variables": {"pad": large}})
    assert response.status_code == 413 and response.json()["errors"]
    body = {"query": "query A { me { username } } query B { me { operator } }"}
    assert ann.post("/graphql", json=body).status_code == 400
    second = ann.post("/graphql", json={**body, "operationName": "B"})
    assert second.json() == {"data": {"me": {"operator": False}}}


def test_operator_placement(gql, ann, entry):
    gql(ann, "placePost", code=entry["code"], input={"home": True}, error=403)


def test_viewer_and_profile_ownership(gql, anon, ann, bob):
    assert gql(anon, "viewer") is None
    assert gql(ann, "viewer") == {"username": "ann"}
    assert gql(ann, "profile", handle="ANN")["isSelf"]
    for guest in (anon, bob):
        profile = gql(guest, "profile", handle="ann")
        assert not profile["isSelf"] and "operator" not in profile


def test_blog_links_are_batched_ordered_and_limited(gql, ann, bob):
    codes = [gql(ann, "publishPost", input={"title": f"Entry {i}", "body": "Hello"})["code"]
             for i in range(8)]
    gql(ann, "deletePost", code=codes[2])
    gql(bob, "votePost", code=codes[1], value=1)
    result = gql(bob, "blogPage", page=1, per=1,
                 codes=["b8", "b2", "b002", codes[0], "b3", "b999", "b4", "b5", "b6", "b7"])
    assert [item["code"] for item in result["items"]] == [codes[7]]
    assert [item["code"] for item in result["linked"]] == [codes[i] for i in (1, 0, 3, 4, 5)]
    assert result["linked"][0]["vote"] == 1
    assert gql(ann, "blogPage", page=1, per=10, codes=[])["linked"] == []
    gql(ann, "blogPage", page=1, per=10, codes=["b1"] * 106, error=422)
