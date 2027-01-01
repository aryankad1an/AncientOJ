"""The bounded browser-facing reads: enough synthetic records to cross a page."""
import time
from datetime import date, datetime, timezone
from uuid import uuid4

import pytest
from sqlalchemy import insert, select

from app.core.errors import NotFound
from app.models.schemas import CaseOut, RunOut
from app.models.tables import Comment, Problem, Submission, User
from app.services import blog
from app.services.runs import Run, Runs


def test_comment_pages_keep_deleted_ancestors_and_hide_unloaded_replies(ann, anon, entry, db, gql):
    who = db.scalar(select(User).where(User.handle == "ann"))
    post = blog.find_post(db, entry["code"])
    roots = [Comment(post_id=post.id, author_id=who.id, body=f"root {i}") for i in range(45)]
    db.add_all(roots)
    db.flush()
    root = roots[-1]
    root.deleted_at = datetime.now(timezone.utc)
    db.add_all([Comment(post_id=post.id, parent_id=root.id, author_id=who.id, body=f"reply {i}")
                for i in range(45)])
    db.commit()
    first = gql(anon, "commentPage", code=entry["code"], per=20)
    assert len(first["items"]) == 20
    assert first["total"] == 89
    assert first["items"][0]["id"] == str(root.id)
    assert first["items"][0]["deleted"]
    assert first["items"][0]["replyCount"] == 45
    replies = gql(anon, "commentPage", code=entry["code"], parent=str(root.id), per=20)
    assert len(replies["items"]) == 20 and replies["items"][0]["body"] == "reply 0"
    more = gql(anon, "commentPage", code=entry["code"], parent=str(root.id), after=replies["next"], per=20)
    assert more["items"][0]["body"] == "reply 20"
    second = gql(anon, "commentPage", code=entry["code"], after=first["next"], per=20)
    assert not {c["id"] for c in first["items"]} & {c["id"] for c in second["items"]}
    assert gql(anon, "commentDetail", id=str(root.id), error=404)
    gql(anon, "commentPage", code=entry["code"], per=101, error=422)


def test_large_catalog_and_history_are_scoped(ann, anon, db, gql):
    who = db.scalar(select(User).where(User.handle == "ann"))
    who.operator = True
    authors = [User(handle=f"author{i:03}", first_name="Dummy") for i in range(70)]
    db.add_all(authors)
    db.flush()
    rows = [Problem(code=f"AOJ-P{9000 + i}", title=f"Dummy {i}", author_id=who.id if i < 100 else authors[i % 70].id,
                    org=f"org{i % 70:03}", added=date.today(), time_ms=1000, memory_mb=64,
                    checker={"kind": "tokens"}, doc={}, approved=i < 150)
            for i in range(190)]
    db.add_all(rows)
    db.flush()
    db.execute(insert(Submission), [
        {"user_id": who.id, "problem_id": p.id, "request_id": uuid4(),
         "at": datetime.now(timezone.utc), "language": "cpp20", "source": "// dummy", "verdict": "WA",
         "report": {"cases": [], "ms": 0, "memoryKb": 0}}
        for p in rows[:100]
    ])
    db.commit()
    authored = gql(ann, "authoredProblems", author="ann", page=3, per=20)
    assert (authored["total"], authored["pages"], len(authored["items"])) == (100, 5, 20)
    # A selected facet beyond the initial 50 must stay available.
    catalog = gql(ann, "problemset", org="org069", per=20)
    assert len(catalog["orgs"]) == 50
    assert any(o["name"] == "org069" for o in catalog["orgs"])
    found = gql(ann, "problemFacets", kind="org", q="org069")
    assert [o["name"] for o in found] == ["org069"]
    states = gql(ann, "problemStates", codes=[rows[0].code, rows[1].code])
    assert len(states) == 2 and all(not p["solved"] for p in states)
    assert gql(ann, "homeSummary") == {"authored": True, "pending": False, "unsolved": rows[0].code, "draft": False}
    assert len(gql(ann, "approvalPage", page=1, per=20)["items"]) == 20
    gql(anon, "approvalPage", page=1, per=20, error=401)


def test_run_previews_keep_full_owner_only_downloads():
    runs = Runs()
    run = Run(member=1)
    long = "😀" * 15000
    run.result = RunOut(id=run.id, verdict="AC", cases=[
        CaseOut(id=str(i), verdict="AC", ms=1, memory_kb=1, input=long, expected=long, output=long)
        for i in range(30)])
    run.ended = time.monotonic()
    runs._runs[run.id] = run
    preview = runs.read(1, run.id)
    assert len(preview.cases) == 30
    for case in preview.cases:
        assert len(case.output.encode()) <= 1024
        assert case.output_bytes == len(long.encode())
        assert case.downloads["output"].startswith(f"/api/runs/{run.id}/")
    assert runs.file(1, run.id, 1, "output") == long
    with pytest.raises(NotFound):
        runs.file(2, run.id, 1, "output")
