"""What an operator does by hand.

    python -m app.cli password HANDLE        reset a password
    python -m app.cli feature CODE [--off]   put an entry on the home page, or take it off
    python -m app.cli pin CODE [--off]       pin an entry to the top of the home page, or unpin it
    python -m app.cli operator HANDLE [--off]
                                             let somebody feature and pin from the site, or stop them
    python -m app.cli testers [COUNT] [--off | --preview]
                                             make tester_001 … (300 unless told), accounts to
                                             mention while trying things out; --off removes them
    python -m app.cli problems [-q]          load the problemset from seed/, again if it is there
    python -m app.cli adopt CODE             make a problem from seed/ its author's own project in Labs
    python -m app.cli tests CODE DIR         add DIR's name.in and name.ans pairs to a problem's tests
    python -m app.cli rejudge [ID ...]       judge submissions again on their problems' tests as they
                                             are now; with no IDs, those judged before their cases
                                             kept which test they were
"""

import argparse
import sys
from pathlib import Path
from getpass import getpass

from pydantic import TypeAdapter, ValidationError

from app.core.db import SessionLocal
from app.core.errors import Refusal
from app.core.security import weakness
from app.models.schemas import Password
from app.services import accounts, blog, judging, problems, profiles, seeded, submissions, testers


def ask_password(about: list[str]) -> str:
    while True:
        try:
            first = TypeAdapter(Password).validate_python(getpass("Password: "))
        except ValidationError as e:
            print("  " + e.errors()[0]["msg"].removeprefix("Value error, "))
            continue
        if why := weakness(first, about):
            print("  " + why)
            continue
        if first == getpass("Again: "):
            return first
        print("  those differ")


def main() -> int:
    parser = argparse.ArgumentParser(prog="app.cli")
    sub = parser.add_subparsers(dest="what", required=True)
    sub.add_parser("password").add_argument("handle")
    for name in ("feature", "pin"):
        place = sub.add_parser(name)
        place.add_argument("code")
        place.add_argument("--off", action="store_true")
    operator = sub.add_parser("operator")
    operator.add_argument("handle")
    operator.add_argument("--off", action="store_true")
    made = sub.add_parser("testers")
    made.add_argument("count", nargs="?", type=int, default=300)
    cleanup = made.add_mutually_exclusive_group()
    cleanup.add_argument("--off", action="store_true")
    cleanup.add_argument("--preview", action="store_true", help="list accounts eligible for cleanup")
    sub.add_parser("problems").add_argument("-q", "--quiet", action="store_true")
    sub.add_parser("adopt").add_argument("code")
    tests = sub.add_parser("tests")
    tests.add_argument("code")
    tests.add_argument("dir", type=Path)
    sub.add_parser("rejudge").add_argument("ids", nargs="*", type=int)
    args = parser.parse_args()

    with SessionLocal() as db:
        try:
            if args.what == "feature":
                post = blog.find_post(db, args.code)
                # taken off, it is unpinned too; put on, a pin stays
                blog.place_post(db, post, not args.off, not args.off and post.pinned_at is not None)
                print(f"{args.code} {'taken off' if args.off else 'put on'} the home page")
            elif args.what == "pin":
                post = blog.find_post(db, args.code)
                # unpinned, it stays on the home page
                blog.place_post(db, post, post.featured if args.off else True, not args.off)
                print(f"{args.code} {'unpinned' if args.off else 'pinned to the home page'}")
            elif args.what == "problems":
                loaded = problems.load_seed(db)
                if not args.quiet:
                    print(f"{loaded} problems loaded")
            elif args.what == "adopt":
                pid = seeded.adopt(db, args.code)
                print(f"{problems.code_of(args.code)} is project {pid} in Labs, and its author can edit it")
            elif args.what == "rejudge":
                ids = args.ids or submissions.unkept(db)
                for sid in ids:
                    was, now = judging.rejudge(db, sid)
                    print(f"{sid}: {was} → {now}" if was != now else f"{sid}: {now}")
                print(f"{len(ids)} submissions judged again")
            elif args.what == "tests":
                added = problems.add_tests(db, args.code, args.dir)
                print(f"{added} tests added to {problems.code_of(args.code)}")
            elif args.what == "testers":
                if args.preview:
                    print("\n".join(testers.preview(db)))
                elif args.off:
                    print(f"{testers.remove(db)} testers removed")
                elif not 1 <= args.count <= testers.MOST:
                    print(f"make between 1 and {testers.MOST}", file=sys.stderr)
                    return 1
                else:
                    made = testers.make(db, args.count)
                    last = testers.handle(args.count)
                    print(f"{made} testers made through {last}")
            elif args.what == "operator":
                user = profiles.get(db, args.handle)
                user.operator = not args.off
                db.commit()
                print(f"{user.handle} {'is no longer' if args.off else 'is now'} an operator")
            else:
                user = profiles.get(db, args.handle)
                # a tester, made to be mentioned, is never one to sign in as
                if not user.password_hash:
                    print(f"{user.handle} has no password and is not meant to have one", file=sys.stderr)
                    return 1
                accounts.set_password(
                    db, user, ask_password([user.handle, user.first_name, user.last_name])
                )
                print(f"{user.handle} can sign in")
        except Refusal as e:
            print(e.detail, file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
