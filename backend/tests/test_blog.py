import pytest


def test_write_and_read(ann, anon):
    r = ann.post("/posts", json={"title": "  A   title ", "body": "hi @ann and @ghost"})
    assert r.status_code == 201
    post = anon.get(f"/posts/{r.json()['code']}").json()
    assert post["title"] == "A title" and post["author"] == "ann"
    assert post["code"] == "AOJ-B001" and post["edited"] is None
    assert post["mentions"] == ["ann"]


@pytest.mark.parametrize("code", ["AOJ-B999", "nonsense", "B99999999999", "AOJ-B-1"])
def test_no_such_entry(anon, code):
    assert anon.get(f"/posts/{code}").status_code == 404


def test_signed_out_readers_cannot_write(anon, entry):
    code = entry["code"]
    body = {"title": "t", "body": "b"}
    assert anon.post("/posts", json=body).status_code == 401
    assert anon.patch(f"/posts/{code}", json=body).status_code == 401
    assert anon.delete(f"/posts/{code}").status_code == 401
    assert anon.put(f"/posts/{code}/vote", json={"value": 1}).status_code == 401
    assert anon.post(f"/posts/{code}/comments", json={"body": "b"}).status_code == 401


@pytest.mark.parametrize(
    "body", [{"title": " ", "body": "b"}, {"title": "t", "body": ""}, {"title": "x" * 121, "body": "b"}]
)
def test_bad_entries(ann, body):
    assert ann.post("/posts", json=body).status_code == 422


def test_only_the_author_edits_and_deletes(ann, bob, entry):
    url = f"/posts/{entry['code']}"
    change = {"title": "New", "body": "Text"}
    assert bob.patch(url, json=change).status_code == 403
    assert bob.delete(url).status_code == 403
    edited = ann.patch(url, json=change).json()
    assert edited["title"] == "New" and edited["edited"]
    assert ann.delete(url).status_code == 204
    assert ann.get(url).status_code == 404
    assert ann.get("/posts").json()["total"] == 0
    assert ann.get(f"{url}/comments").status_code == 404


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
    assert bob.put(f"{url}/vote", json={"value": 2}).status_code == 422


def test_listing(ann, bob, join, anon):
    for i in range(5):
        (ann if i % 2 else bob).post("/posts", json={"title": f"e{i}", "body": "b"})
    join("cat").put("/posts/AOJ-B002/vote", json={"value": 1})

    page = anon.get("/posts?per=2").json()
    assert [p["title"] for p in page["items"]] == ["e4", "e3"]
    assert (page["pages"], page["total"]) == (3, 5)
    assert page["authors"] == [{"handle": "ann", "count": 2}, {"handle": "bob", "count": 3}]
    # past the end is the last page
    assert [p["title"] for p in anon.get("/posts?per=2&page=9").json()["items"]] == ["e0"]
    assert anon.get("/posts?sort=oldest").json()["items"][0]["title"] == "e0"
    assert anon.get("/posts?sort=top").json()["items"][0]["title"] == "e1"
    assert anon.get("/posts?author=ANN").json()["total"] == 2
    assert anon.get("/posts?featured=true").json()["total"] == 0
    assert anon.get("/posts?sort=sideways").status_code == 422


def test_threads(ann, bob, anon, entry):
    url = f"/posts/{entry['code']}/comments"
    first = bob.post(url, json={"body": "one"}).json()
    reply = ann.post(url, json={"body": "two", "parent": first["id"]}).json()
    bob.post(url, json={"body": "three"})
    thread = anon.get(url).json()
    assert [c["body"] for c in thread] == ["three", "one"]
    assert [c["body"] for c in thread[1]["replies"]] == ["two"]
    assert anon.get(f"/posts/{entry['code']}").json()["comments"] == 3

    # a deleted comment stays as a gap while something answers it
    assert ann.delete(f"/comments/{first['id']}").status_code == 403
    assert bob.delete(f"/comments/{first['id']}").status_code == 204
    gap = anon.get(url).json()[1]
    assert (gap["deleted"], gap["author"], gap["body"]) == (True, None, "")
    assert ann.post(url, json={"body": "x", "parent": first["id"]}).status_code == 404
    assert ann.put(f"/comments/{first['id']}/vote", json={"value": 1}).status_code == 404
    # and goes once nothing does
    ann.delete(f"/comments/{reply['id']}")
    assert [c["body"] for c in anon.get(url).json()] == ["three"]
    assert anon.get(f"/posts/{entry['code']}").json()["comments"] == 1


def test_comments_are_edited_and_voted_on(ann, bob, entry):
    url = f"/posts/{entry['code']}/comments"
    c = bob.post(url, json={"body": "one"}).json()
    assert ann.patch(f"/comments/{c['id']}", json={"body": "mine"}).status_code == 403
    assert bob.patch(f"/comments/{c['id']}", json={"body": "better"}).json()["edited"]
    assert bob.put(f"/comments/{c['id']}/vote", json={"value": 1}).status_code == 403
    assert ann.put(f"/comments/{c['id']}/vote", json={"value": -1}).json()["down"] == 1
    assert ann.get(url).json()[0]["vote"] == -1


def test_a_reply_stays_under_its_own_entry(ann, entry):
    other = ann.post("/posts", json={"title": "Other", "body": "b"}).json()
    c = ann.post(f"/posts/{other['code']}/comments", json={"body": "x"}).json()
    url = f"/posts/{entry['code']}/comments"
    assert ann.post(url, json={"body": "y", "parent": c["id"]}).status_code == 400
    assert ann.post(url, json={"body": "y", "parent": "zzz"}).status_code == 404


def test_a_deleted_entry_takes_its_comments_with_it(ann, bob, entry):
    c = bob.post(f"/posts/{entry['code']}/comments", json={"body": "x"}).json()
    ann.delete(f"/posts/{entry['code']}")
    assert bob.patch(f"/comments/{c['id']}", json={"body": "y"}).status_code == 404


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
