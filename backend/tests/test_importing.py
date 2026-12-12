from app.services import importing


def test_import_once(db, anon, join):
    assert "38 people, 30 entries and 220 comments" in importing.run(db)
    assert importing.run(db) == "content already there"

    page = anon.get("/posts?per=100").json()
    assert page["total"] == 30 and page["items"][0]["code"] == "AOJ-B030"
    assert sum(p["comments"] for p in page["items"]) == 220
    assert anon.get("/profiles/aryan").json()["archive"] == "aryan"

    # the next entry takes the next code
    new = join("newcomer").post("/posts", json={"title": "t", "body": "b"}).json()
    assert new["code"] == "AOJ-B031"


def test_everything_imported_is_the_backends_own():
    for source in (importing.PEOPLE, importing.POSTS, importing.PROFILE):
        assert source.is_relative_to(importing.BACKEND) and source.exists()
