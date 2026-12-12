PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32

EDIT = {"username": "ann", "firstName": "Ann", "lastName": "Lee", "bio": "hi"}


def test_profiles_are_public_and_private_things_are_not(ann, anon):
    p = anon.get("/profiles/ANN").json()
    assert p["username"] == "ann" and not {"email", "passwordHash"} & set(p)
    assert anon.get("/profiles/nobody").status_code == 404
    assert anon.get("/profiles/nul%00").status_code == 404


def test_edit(ann, bob, anon):
    assert ann.patch("/profile", json=EDIT).json()["bio"] == "hi"
    assert ann.patch("/profile", json={**EDIT, "username": "BOB"}).status_code == 409
    assert anon.patch("/profile", json=EDIT).status_code == 401


def test_writing_follows_a_rename(ann, anon, entry):
    ann.patch("/profile", json={**EDIT, "username": "anna"})
    assert ann.get("/auth/me").json()["username"] == "anna"
    assert anon.get(f"/posts/{entry['code']}").json()["author"] == "anna"
    assert anon.get("/profiles/ann").status_code == 404


def test_avatar(ann, anon):
    first = ann.put("/profile/avatar", content=PNG).json()["avatar"]
    r = anon.get(first.removeprefix("/api"))
    assert r.content == PNG and r.headers["content-type"] == "image/png"
    assert "immutable" in r.headers["cache-control"]
    second = ann.put("/profile/avatar", content=PNG).json()["avatar"]
    assert first != second and anon.get(first.removeprefix("/api")).status_code == 404
    assert ann.delete("/profile/avatar").json()["avatar"] is None
    assert anon.get(second.removeprefix("/api")).status_code == 404


def test_avatars_that_are_refused(ann, anon):
    put = lambda c, data: c.put("/profile/avatar", content=data).status_code
    assert put(ann, b"<svg xmlns='http://www.w3.org/2000/svg'/>") == 415
    assert put(ann, PNG + b"0" * 512 * 1024) == 413
    assert put(anon, PNG) == 401
