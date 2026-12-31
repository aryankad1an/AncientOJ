"""What entries and comments share: who a text names, the votes on it, and whose it is."""

from collections.abc import Iterable

from sqlalchemy import Select, Text, and_, any_, case, delete, func, literal, null, select
from sqlalchemy.dialects.postgresql import ARRAY, insert
from sqlalchemy.orm import Session

from app.core.errors import Forbidden
from app.models.schemas import Tally, Vote
from app.models.tables import Comment, Post, User
from app.services import inbox

MENTION = inbox.MENTION


def handles(body: str) -> list[str]:
    """Every handle a text names, once each and lower-cased, whether or not it belongs to anybody."""
    return list(dict.fromkeys(h.lower() for h in MENTION.findall(body)))


def mentioned(db: Session, bodies: Iterable[str]) -> list[list[str]]:
    """For each text, the handles it mentions that belong to somebody."""
    named = [sorted(set(MENTION.findall(b))) for b in bodies]
    wanted = {h.lower() for hs in named for h in hs}
    if not wanted:
        return named
    # one array, not a parameter each: Postgres takes 65,535, and a few long entries could hold more
    handle = func.lower(User.handle)
    held = set(db.scalars(select(handle).where(handle == any_(literal(list(wanted), ARRAY(Text))))))
    return [[h for h in hs if h.lower() in held] for hs in named]


def counted(target, votes, viewer: User | None):
    """The up, down and own-vote columns, and a function joining what they need."""
    totals = (
        select(
            votes.target_id,
            func.sum(case((votes.value == 1, 1), else_=0)).label("up"),
            func.sum(case((votes.value == -1, 1), else_=0)).label("down"),
        )
        .group_by(votes.target_id)
        .subquery()
    )
    up = (target.up_base + func.coalesce(totals.c.up, 0)).label("up")
    down = (target.down_base + func.coalesce(totals.c.down, 0)).label("down")
    vote = func.coalesce(votes.value, 0) if viewer else null()

    def join(q: Select) -> Select:
        q = q.outerjoin(totals, totals.c.target_id == target.id)
        if viewer:
            mine = and_(votes.target_id == target.id, votes.user_id == viewer.id)
            q = q.outerjoin(votes, mine)
        return q

    return up, down, vote.label("vote"), join


def tally(db: Session, target, votes, id: int, viewer: User | None) -> Tally:
    up, down, vote, join = counted(target, votes, viewer)
    row = db.execute(join(select(up, down, vote).select_from(target)).where(target.id == id)).one()
    return Tally(up=row.up, down=row.down, vote=row.vote or 0)


def cast(db: Session, target, votes, item: Post | Comment, viewer: User, value: Vote) -> Tally:
    if item.author_id == viewer.id:
        raise Forbidden("you cannot vote on your own writing")
    if value == 0:
        db.execute(
            delete(votes).where(votes.target_id == item.id, votes.user_id == viewer.id)
        )
    else:
        db.execute(
            insert(votes)
            .values(target_id=item.id, user_id=viewer.id, value=value)
            .on_conflict_do_update(index_elements=["target_id", "user_id"], set_={"value": value})
        )
    db.commit()
    return tally(db, target, votes, item.id, viewer)


def alert_mentions(
    db: Session, viewer: User, post_id: int, comment_id: int | None, body: str, was: str = ""
) -> None:
    """Alerts for whoever a text now names that it did not before; an edit does not alert twice."""
    before = set(handles(was))
    named = inbox.ids_of(db, [h for h in handles(body) if h not in before])
    inbox.alert(db, viewer, post_id, comment_id, dict.fromkeys(named, "mention"))


def own(item: Post | Comment, viewer: User) -> None:
    """Changing a text is its writer's alone."""
    if item.author_id != viewer.id:
        raise Forbidden("that is somebody else's writing")


def removable(item: Post | Comment, viewer: User) -> None:
    """Deleting one is an operator's too."""
    if not viewer.operator:
        own(item, viewer)
