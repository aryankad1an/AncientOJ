def test_write_and_read(ann, anon):
    r = ann.post("/posts", json={"title": "  A   title ", "body": "hi @ann and @ghost"})
    assert r.status_code == 201
    post = anon.get(f"/posts/{r.json()['code']}").json()
    assert post["title"] == "A title" and post["author"] == "ann"
    assert post["code"] == "AOJ-B001" and post["edited"] is None
    assert post["mentions"] == ["ann"]


def test_signed_out_readers_cannot_write(anon, entry):
    code = entry["code"]
    body = {"title": "t", "body": "b"}
    assert anon.post("/posts", json=body).status_code == 401
    assert anon.patch(f"/posts/{code}", json=body).status_code == 401
    assert anon.delete(f"/posts/{code}").status_code == 401
    assert anon.put(f"/posts/{code}/vote", json={"value": 1}).status_code == 401
    assert anon.post(f"/posts/{code}/comments", json={"body": "b"}).status_code == 401


def test_only_the_author_edits_and_deletes(ann, bob, entry):
    url = f"/posts/{entry['code']}"
    change = {"title": "New", "body": "Text"}
    assert bob.patch(url, json=change).status_code == 403
    assert bob.delete(url).status_code == 403
    edited = ann.patch(url, json=change).json()
    assert edited["title"] == "New" and edited["edited"]
    assert ann.delete(url).status_code == 204
    assert ann.get(url).status_code == 404


def test_saving_an_entry_unchanged_is_not_an_edit(ann, entry):
    same = {"title": entry["title"], "body": entry["body"]}
    assert ann.patch(f"/posts/{entry['code']}", json=same).json()["edited"] is None


def test_one_vote_each(ann, bob, anon, entry):
    url = f"/posts/{entry['code']}"
    vote = lambda v: bob.put(f"{url}/vote", json={"value": v}).json()
    assert vote(1) == {"up": 1, "down": 0, "vote": 1}
    assert vote(1) == {"up": 1, "down": 0, "vote": 1}
    assert vote(-1) == {"up": 0, "down": 1, "vote": -1}
    assert bob.get(url).json()["vote"] == -1
    assert (anon.get(url).json()["vote"], anon.get(url).json()["down"]) == (0, 1)
    assert vote(0) == {"up": 0, "down": 0, "vote": 0}
    assert ann.put(f"{url}/vote", json={"value": 1}).status_code == 403


def test_listing(ann, bob, join, anon):
    for i in range(5):
        (ann if i % 2 else bob).post("/posts", json={"title": f"e{i}", "body": "b"})
    join("cat").put("/posts/AOJ-B002/vote", json={"value": 1})

    page = anon.get("/posts?per=2").json()
    assert [p["title"] for p in page["items"]] == ["e4", "e3"]
    assert (page["pages"], page["total"]) == (3, 5)
    assert page["authors"] == [{"handle": "ann", "count": 2}, {"handle": "bob", "count": 3}]
    assert anon.get("/posts?sort=oldest").json()["items"][0]["title"] == "e0"
    assert anon.get("/posts?sort=top").json()["items"][0]["title"] == "e1"
    assert anon.get("/posts?featured=true").json()["total"] == 0


def test_graphql_pages_answer_author_and_sort(ann, bob, anon, gql):
    for i in range(5):
        (ann if i % 2 else bob).post("/posts", json={"title": f"e{i}", "body": "b"})
    bob.put("/posts/AOJ-B002/vote", json={"value": 1})

    newest = gql(anon, "posts", page=1, per=20)
    assert [p["title"] for p in newest["items"]] == ["e4", "e3", "e2", "e1", "e0"]
    assert [p["title"] for p in gql(anon, "posts", sort="oldest")["items"]] == ["e0", "e1", "e2", "e3", "e4"]
    assert gql(anon, "posts", sort="top")["items"][0]["title"] == "e1"
    assert [p["title"] for p in gql(anon, "posts", author="ann")["items"]] == ["e3", "e1"]
    assert [p["title"] for p in gql(anon, "posts", author="bob")["items"]] == ["e4", "e2", "e0"]
    assert [p["title"] for p in gql(anon, "posts", author="bob", sort="oldest")["items"]] == ["e0", "e2", "e4"]
    assert gql(anon, "posts", author="nobody")["items"] == []
    assert gql(anon, "blogPage", author="ann", sort="top", page=1, per=10, codes=[])["total"] == 2
    gql(anon, "posts", author="../x", error=422)


def test_a_reply_stays_under_its_own_entry(ann, entry):
    other = ann.post("/posts", json={"title": "Other", "body": "b"}).json()
    c = ann.post(f"/posts/{other['code']}/comments", json={"body": "x"}).json()
    url = f"/posts/{entry['code']}/comments"
    assert ann.post(url, json={"body": "y", "parent": c["id"]}).status_code == 400


def test_the_author_list_offers_the_most_prolific_and_whoever_is_chosen(db, anon, monkeypatch):
    from app.models.tables import Post, User
    from app.services import blog

    monkeypatch.setattr(blog, "AUTHORS", 2)
    people = [User(handle=f"p{i}", first_name="P") for i in range(4)]
    db.add_all(people)
    db.flush()
    # p0 wrote 1, p1 wrote 2, and so on
    db.add_all(Post(author_id=u.id, title="t", body="b") for i, u in enumerate(people) for _ in range(i + 1))
    db.commit()
    listed = lambda q="": anon.get(f"/posts{q}").json()["authors"]
    assert listed() == [{"handle": "p2", "count": 3}, {"handle": "p3", "count": 4}]
    assert listed("?author=P0") == [
        {"handle": "p0", "count": 1}, {"handle": "p2", "count": 3}, {"handle": "p3", "count": 4}
    ]


def test_the_author_list_keeps_up_with_writing_and_renaming(ann, bob, anon):
    listed = lambda: anon.get("/posts").json()["authors"]
    ann.post("/posts", json={"title": "t", "body": "b"})
    assert listed() == [{"handle": "ann", "count": 1}]
    code = bob.post("/posts", json={"title": "t", "body": "b"}).json()["code"]
    assert listed() == [{"handle": "ann", "count": 1}, {"handle": "bob", "count": 1}]
    bob.delete(f"/posts/{code}")
    assert listed() == [{"handle": "ann", "count": 1}]
    ann.patch("/profile", json={"username": "anna", "firstName": "Ann", "lastName": "", "bio": ""})
    assert listed() == [{"handle": "anna", "count": 1}]


def test_a_draft_is_kept_as_typed_for_its_writer_only(ann, bob, anon):
    assert anon.get("/posts/draft").status_code == 401
    assert ann.get("/posts/draft").json() == {"title": "", "body": "", "saved": None}
    typed = {"title": "Half a ", "body": "first line\n\n  "}
    kept = ann.put("/posts/draft", json=typed).json()
    assert kept["saved"] and {k: kept[k] for k in typed} == typed
    assert ann.get("/posts/draft").json() == kept
    assert bob.get("/posts/draft").json()["saved"] is None


def test_emptying_a_draft_drops_it(ann):
    ann.put("/posts/draft", json={"title": "t", "body": "b"})
    assert ann.put("/posts/draft", json={"title": " ", "body": "\n"}).json()["saved"] is None
    ann.put("/posts/draft", json={"title": "t", "body": "b"})
    assert ann.delete("/posts/draft").status_code == 204
    assert ann.get("/posts/draft").json()["saved"] is None


def test_publishing_clears_the_draft(ann):
    ann.put("/posts/draft", json={"title": "Soon", "body": "out"})
    ann.post("/posts", json={"title": "Soon", "body": "out"})
    assert ann.get("/posts/draft").json()["saved"] is None


def test_preview_is_capped_without_changing_the_saved_entry(ann, anon, gql):
    # Count Unicode characters, not UTF-8 bytes, and never alter the original Markdown.
    exact = "é" * 10000
    long = exact + "the final words"
    first = ann.post("/posts", json={"title": "Exactly the limit", "body": exact}).json()
    second = ann.post("/posts", json={"title": "Long entry", "body": long}).json()
    page = gql(anon, "posts", preview=True)
    by_code = {item["code"]: item for item in page["items"]}
    assert by_code[first["code"]]["body"] == exact
    assert by_code[first["code"]]["truncated"] is False
    assert by_code[second["code"]]["body"] == exact + "..."
    assert by_code[second["code"]]["truncated"] is True
    assert gql(anon, "post", code=second["code"], preview=True)["body"] == exact + "..."
    assert gql(anon, "post", code=second["code"])["body"] == long
    assert anon.get(f"/posts/{second['code']}").json()["body"] == long
    blog = gql(anon, "blogPage", page=1, per=1, codes=[first["code"]])
    assert blog["items"][0]["body"] == exact + "..."
    assert blog["linked"][0]["body"] == exact
