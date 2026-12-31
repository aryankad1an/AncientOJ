# LLD — Blog and profiles

## Tables
| Table | Columns |
|---|---|
| `users` | id, handle (unique on lower), email? (confirmed; unique on lower), new_email? (waits to be confirmed), password_hash?, first_name, last_name, bio, avatar bytes?, avatar_type?, avatar_version, archive_handle?, joined_at, last_seen_at, operator |
| `sessions` | token_hash PK, user_id (indexed), created_at, expires_at (indexed) |
| `mail_links` | token_hash PK, user_id (indexed), kind ∈ {confirm, reset}, email it went to, expires_at (indexed) |
| `posts` | id = the number in `AOJ-B###`, author_id, title, body, featured, pinned_at? (only if featured; checked), up_base, down_base, created_at, edited_at?, deleted_at? |
| `comments` | id, post_id, parent_id?, author_id, body, up_base, down_base, created_at, edited_at?, deleted_at? |
| `post_votes` / `comment_votes` | (target_id, user_id) PK, value ∈ {-1, 1} |

`archive_handle` is the register handle a sample person started with, so the
in-progress parts of a profile survive a rename. Times are `timestamptz`,
written out as `2026-09-26T07:44:00Z`.

## Endpoints
JSON, camelCase. Errors are `{"detail": "<sentence>"}`.

| Call | Body | Answer |
|---|---|---|
| `POST /auth/signup` | handle, firstName, lastName, password, email? | 201 Profile + cookie; 409 taken |
| `POST /auth/login` | handle, password | Profile + cookie; 401; 429 |
| `POST /auth/logout` | — | 204 |
| `GET /auth/handles` | `?handle` | `{handle, available, reason?}`; your own handle counts as available to you |
| `PUT /auth/password` | current, new | 204 + a new cookie; 403 wrong current; 422 weak or unchanged; 429 |
| `PUT /auth/email` | email (empty takes it off), password | Profile, and a link mailed; 403 wrong password; 429 |
| `POST /auth/email/link` | — | 204, and the link mailed again; 409 nothing to confirm; 429 |
| `POST /auth/email/confirm` | token | 204; 404 over; 409 another account confirmed it first |
| `POST /auth/link` | token | `{kind, handle, email}`: what a link is for; 404 over |
| `POST /auth/forgot` | who: a handle or an email | 204 whoever there is; 429 |
| `POST /auth/reset` | token, new | Profile + cookie; 404 over; 422 weak |
| `GET /auth/me` | — | Profile + operator, email and newEmail, or null; sign-up, login and your own profile edits answer with the same |
| `GET /posts` | `?author&sort&page&per&featured` | `{items: Post[], page, pages, total, authors: {handle,count}[]}`; `authors` is the 50 who wrote most, plus the one filtered by; with `featured=true` the pinned lead, latest pin first, whatever the sort |
| `POST /posts` | title, body | 201 Post |
| `GET/PATCH/DELETE /posts/{code}` | title, body | Post / Post / 204 |
| `PUT /posts/{code}/placement` | home, pinned | Post; operators only (403); pinning puts it on the home page, taking it off unpins it, a pin already there keeps its place |
| `PUT /posts/{code}/vote` | value −1, 0, 1 | `{up, down, vote}`; 403 own |
| `GET /posts/{code}/comments` | — | Comment[] (nested) |
| `POST /posts/{code}/comments` | body, parent? | 201 Comment |
| `PATCH/DELETE /comments/{id}` | body | Comment / 204 |
| `PUT /comments/{id}/vote` | value | `{up, down, vote}` |
| `GET /profiles/{handle}` | — | Profile |
| `PUT /profiles/{handle}/ban` | erase | Profile; operators only (403); 409 an operator. Signs them out and keeps them out; with `erase`, takes down what others could see of theirs, submissions aside. Works again on somebody banned |
| `DELETE /profiles/{handle}/ban` | — | Profile; operators only (403) |
| `PATCH /profile` | username, firstName, lastName, bio | Profile; 409 |
| `PUT/DELETE /profile/avatar` | raw image bytes | Profile; 413; 415; 422 explicit; 429; 503 when it cannot be checked |
| `GET /avatars/{id}/{version}` | — | the bytes, cached for good |

- **Post** — code, title, author, date, edited, featured, pinned, body, mentions, up, down, vote, comments (count)
- **Comment** — id, author?, date, edited, deleted, body, mentions, up, down, vote, replies
- **Profile** — username, firstName, lastName, joined, lastVisit, avatar (address or null), bio, archive, banned
- `mentions` — the `@handles` in the body that belong to somebody.

Not signed in on a write: 401. Somebody else's writing: 403, but an operator may delete it. Deleted: 404.

## Rules
- Counts = base + votes. A vote of 0 removes the row.
- A deleted comment is left out unless something living hangs under it; then it
  is sent with no author, body or votes. A reply to a deleted comment is refused.
- Login always runs one Argon2 check, account or none, so timing says nothing.
  Ten failures on one login inside 15 minutes answer 429. A login is a handle or a confirmed
  email, and each is counted by itself: locked out together, they would say whose the email is.
- `last_seen_at` is written at most once every five minutes, by one conditional
  `UPDATE … WHERE last_seen_at < now() - 5 min`, so two requests at once write once.
- Passwords: zxcvbn score ≥ 3 of 4, with the handle and names as known words; only
  the first 72 characters are scored. Sign-up, password change and the CLI all
  check. A refusal reads `password: too easy to guess. <warning> <suggestions>`.
- Changing a password counts wrong guesses at the current one with those of the
  browsers the account knows ([limits](../graphql.md#how-much-is-kept)), ends every
  session of the account, and opens a new one for the browser that asked.
- A mailed link works once: 30 minutes for a new password, a day to confirm an email.
  Its token is kept hashed, and stands after the `#` of its address, which no server
  or log is sent. A new password, or any change of the email, ends the links before it.
  The page behind a confirming link asks for a press, since what scans mail opens links.
- Who a forgotten password belongs to is looked up after the answer has gone, so neither
  its words nor its timing says. One with no confirmed email or no password is mailed nothing.
- That another account has an email is said only to whoever opened the link mailed to it.
- `services/mail.py` sends through Resend. With no `RESEND_API_KEY`, a link goes to the
  API's log, except on a live site, where the log says only that no mail can be sent.
- `services/pictures.py` has OpenAI's moderation look over every PNG, JPEG, GIF and WebP before
  it is kept: profile pictures, and what goes into a Labs project's Files. It is sent the picture
  alone. One that shows sex, gore or self-harm is refused (422), and while OpenAI cannot be
  asked no picture is taken (503). With no `OPENAI_API_KEY` they go unchecked, except on a live
  site, which takes none. An SVG is not checked: an operator sees it before the problemset does.
- Each sign-in deletes at most 100 expired sessions, by the `expires_at` index.
- The 50 most prolific authors are counted at most once a minute per process, and
  again at once after this process publishes or deletes an entry. Their handles are
  read fresh.
- At a million accounts and 300 000 entries (measured): a handle check, a profile,
  a signed-in request and a sign-in each take under 5 ms; the blog list 2–15 ms,
  about 140 ms when the author count is refreshed.
- An unsafe request whose `Origin` is not in `SITE_ORIGINS` is refused 403.

## Frontend
- `API_ORIGIN` (server only, default `http://127.0.0.1:8000`) drives the rewrite
  and the server-side reads.
- One module holds every call; another the session (`GET /auth/me` once, shared).
- Handle check: the API's rule is tested first, and nothing failing it is sent;
  then 300 ms after typing stops, one request, shared by fields asking at once.
  Answers are kept by lowercased handle for 60 s, 500 at most. What sign-up or a
  profile save learns about a handle replaces an older answer, and an answer that
  arrives after it is ignored.
- Strength: zxcvbn-ts (the same estimator, same score), loaded when a password of
  8 characters is first typed, never with the page.
- Toasts: `toast(text)` from anywhere; one `Toaster` in the layout.
- Markdown → blocks happens at render. `RichText` takes the known mentions.
- A page sends the browser a closed entry's head and excerpt only. Opening one fetches
  `GET /posts/{code}`; its thread is fetched with it. What `?read=` names arrives whole.
- No `loading.tsx`: React holds a fallback for 300 ms, longer than a page takes to come.
- Sample content is the API's, from `backend/seed`. The frontend has none.
- `?read=` is written without a server round trip, so a row opens at once;
  author, sort and page are read by the server.

The home page reads `ix_posts_home`: (pinned_at desc nulls last, created_at desc), only featured and not deleted.
