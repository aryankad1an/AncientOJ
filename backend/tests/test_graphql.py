"""GraphQL contracts, execution limits and shared session behaviour."""

from base64 import b64encode

from graphql import get_introspection_query

from scripts.generate_graphql import OUTPUT, generate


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
    assert "errors" not in ask(get_introspection_query()).json()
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
