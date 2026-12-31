# PRD — Blog and profiles (Phase 1)

## Why
The site reads well but nothing written on it is kept: entries, comments, votes
and profile edits live in one browser, and everyone is the same hard-coded
account. Phase 1 makes the blog and profiles real. Everything else stays
under construction, and says so.

## Who
- **Visitor** — reads everything, writes nothing.
- **Member** — signed in; writes, comments, votes, edits their own things.
- **Operator** — runs the site from the command line: claims a sample account,
  resets a password for somebody with no confirmed email, features an entry.

## Requirements

### Accounts
- A1. Sign up with a handle nobody has yet, a name and a password; sign in with the
  handle, or the confirmed email, and the password. An email is optional, and used once a
  link mailed to it is opened.
- A2. Stay signed in across visits until signing out or 30 days pass.
- A3. Handles are unique whatever their case, and those of sample people count as had.
- A4. Repeated wrong passwords for one account are slowed down.
- A5. A forgotten password is replaced through a link mailed to the confirmed email.
  Asking for one never says whether an account or an email exists. With no confirmed
  email, an operator resets it.
- A6. While a handle is typed, the form says whether it can be had, before anything is sent.
- A7. A password has to be hard to guess, by a widely used estimate, not by rules
  about digits and symbols. One that is too easy is refused, and the form says why
  and what would help, before it is sent.
- A8. A member changes their own password from their profile, giving the one they
  have. Every other browser signed in as them is signed out.
- A9. Anything saved, published or deleted is confirmed by a short note in the
  corner that goes by itself.
- A10. Signing in, checking a handle, and showing a profile and when its owner was
  last seen stay quick with a million accounts.
- A11. A member adds, changes or takes off their email from their profile, giving their
  password. Nobody else is shown it.

### Blog
- B1. Anyone can list entries, filter by author, sort newest / oldest / top, and page.
- B2. Members publish entries in Markdown. Drafts stay in the browser until published.
- B3. Authors edit and delete their own entries; an edited entry says so.
- B4. Home shows featured entries. Only an operator features one, from the site
  or by hand, and may pin one: pinned entries head the home page, the latest pin
  first. Taking an entry off the home page unpins it. Who is an operator is not
  shown to anybody else.
- B5. Members comment and reply, and edit or delete their own comments. Deleting a
  comment that was answered leaves a placeholder so the replies keep their place.
- B6. One vote per member per entry or comment: up, down, or taken back. Nobody
  votes on their own writing.
- B7. An operator deletes any entry or comment. Changing one stays its author's alone.
- B8. A link to a site that is not in `frontend/data/sites.json` first says which site
  it leads to and shows the whole address, wherever a member wrote it.

### Profiles
- P1. Every account has a public page: identity, when they joined and were last
  seen, what they wrote, and the problems they set. A problem that waits for
  approval is listed for its setters and operators alone, and says that it waits.
- P2. Members change their handle, name, bio and picture (image, up to 512 kB).
  A new handle carries all their writing with it. An explicit or graphic picture is refused.
- P3. An operator bans somebody from their profile, and lifts it there. A banned
  account is signed out, cannot sign in, and is marked on its profile. The operator can
  also delete everything of theirs that others see: entries, comments, messages,
  votes, picture, bio and the problems they made. Submissions stay. No operator can
  be banned.

### Under construction
- W1. Every page of Problemset, Labs, Edu and Orgs says it is under construction and shows nothing else.
- W2. The navigation lists them like any other section, with no tag.
- W3. Profiles show the person and their entries; organisations, problems and submissions are left out.
- W4. TBD in other phases: building Problemset, Labs, Edu and Orgs.

### Starting content
- S1. The 38 people, 30 entries and their 220 comments carry over, vote counts included.

## Out of scope
Judge, contests, notifications by email, entry pictures, reports by members. Votes are not confirmed by a note: the
count changing is the confirmation.

## Done when
A new person can sign up, publish, be answered by someone else in another
browser, and rename themselves, and all of it is there after a restart.
