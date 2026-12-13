PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32

EDIT = {"username": "ann", "firstName": "Ann", "lastName": "Lee", "bio": "hi"}


def test_profiles_are_public_and_private_things_are_not(ann, anon):
    # what a profile holds is test_threads' test_nothing_private_in_a_profile
    assert anon.get("/profiles/ANN").json()["username"] == "ann"
    assert anon.get("/profiles/nobody").status_code == 404


def test_edit(ann, bob, anon):
    assert ann.patch("/profile", json=EDIT).json()["bio"] == "hi"
    assert ann.patch("/profile", json={**EDIT, "username": "BOB"}).status_code == 409
    assert anon.patch("/profile", json=EDIT).status_code == 401


def test_a_picture_is_kept_for_good_at_its_address(ann, anon):
    # a new picture is a new address (test_a_new_picture_is_a_new_address), so one never changes
    at = ann.put("/profile/avatar", content=PNG).json()["avatar"]
    assert "immutable" in anon.get(at.removeprefix("/api")).headers["cache-control"]


def test_a_picture_needs_somebody(anon):
    assert anon.put("/profile/avatar", content=PNG).status_code == 401
    assert anon.delete("/profile/avatar").status_code == 401
