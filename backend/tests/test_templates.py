from fastapi.testclient import TestClient

from app.main import app
from app.services.templates import MOST


def keep(client, name, language="cpp20", source="int main() {}\n"):
    return client.post("/templates", json={"language": language, "name": name, "source": source})


def test_a_template_is_kept_in_the_account_for_its_next_sign_in_and_nobody_else(ann, join):
    made = keep(ann, "Graph", source="  // indented\n").json()
    assert (made["name"], made["source"]) == ("Graph", "  // indented\n")

    later = TestClient(app)
    later.post("/auth/login", json={"handle": "ann", "password": "correct horse"})
    assert [(t["id"], t["language"], t["name"]) for t in later.get("/templates").json()] == [
        (made["id"], "cpp20", "Graph")
    ]

    bob = join("bob")
    assert bob.get("/templates").json() == []
    # not somebody else's to delete, nor to learn of
    assert bob.delete(f"/templates/{made['id']}").status_code == 404
    assert ann.delete(f"/templates/{made['id']}").status_code == 204
    assert ann.get("/templates").json() == []


def test_a_member_keeps_at_most_ten_and_deleting_one_makes_room(ann):
    ids = [keep(ann, f"t{i}", language=("rust" if i % 2 else "python3")).json()["id"]
           for i in range(MOST)]
    full = keep(ann, "one more")
    assert full.status_code == 409
    assert "delete one" in full.json()["detail"]
    ann.delete(f"/templates/{ids[0]}")
    assert keep(ann, "one more").status_code == 201
    assert len(ann.get("/templates").json()) == MOST


def test_a_name_is_used_once_per_language_whatever_its_case(ann):
    keep(ann, "Graph")
    taken = keep(ann, "graph")
    assert (taken.status_code, taken.json()["detail"]) == (409, "that name is already in use")
    assert keep(ann, "graph", language="java17").status_code == 201


def test_what_cannot_be_kept_is_refused(ann, anon):
    assert keep(anon, "Graph").status_code == 401
    assert keep(ann, "Graph", language="pascal").status_code == 422
    assert keep(ann, "Graph", source=" \n\t").status_code == 422
    assert keep(ann, "Graph", source="x" * 64_001).status_code == 422
    assert ann.get("/templates").json() == []
