# HLD — Blog and profiles

    Browser ──> Next.js :3000 ──/api/*──> FastAPI :8000 ──> PostgreSQL (db)
                pages, Markdown           accounts, blog,
                rendering                 profiles

## Parts
- **Next.js** is the only origin the browser knows. It forwards `/api/*` to
  FastAPI, so cookies are first-party and there is no CORS. Blog and profile
  pages are rendered per request from the API, passing the reader's cookie on.
- **FastAPI**, one service, Python 3.12: routes → services → models.
- **PostgreSQL** holds everything, pictures included. It is compose's `db`
  service, the one database, made in the C collation.

## Decisions
| Topic | Decision | Reason |
|---|---|---|
| Persistence | SQLAlchemy 2, Alembic | relational data; explicit migrations |
| Sign-in | Argon2 passwords; random session token in an HTTP-only cookie, stored hashed | revocable, no outside service to sign in |
| Forgotten password | a single-use link, mailed through Resend's HTTP API to an optional, confirmed email | an account needs no email; mail from a server of one's own is seldom delivered |
| Explicit pictures | OpenAI's moderation API, asked before a picture is kept | free; nothing refused is ever stored or shown |
| Text | Markdown is stored; the frontend parses it | one parser; entries can be edited |
| Identity | internal id; the handle is an attribute | renames orphan nothing |
| Votes | one row per voter, plus imported starting counts | one vote each; sample counts survive |
| Deletion | soft, for entries and comments | threads keep their shape |
| Password strength | zxcvbn (Dropbox's estimator): Python on the API, zxcvbn-ts in the browser | counts guesses rather than imposing symbol rules; the two give the same score |
| API address | its own server-side setting, not `NEXT_PUBLIC_API_URL` | that one also routes the judge, which does not exist |

## Non-functional
- **Security**: cookie is HTTP-only and SameSite=Lax; unsafe requests from a
  foreign origin are refused; text renders as React nodes, never raw HTML;
  pictures are checked by content, not by name; sign-in failures are throttled.
- **Failure**: with the API down, blog and profile pages say so and the rest works.
- **Limits**: entry 100 kB, comment 10 kB, picture 512 kB.
- **Scale**: every per-user lookup goes through an index (handle on `lower(handle)`,
  sessions by token hash and by expiry); no request reads every user or every
  session. Work that has to count every entry is kept for a minute.
