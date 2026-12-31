# UX — Blog and profiles

Nothing new is drawn where a primitive exists.

## Reuse map
| Element | Rendered by |
|---|---|
| Sign-in and sign-up forms | `Block`, `FormGrid`, `FormRow`, `TextField`, `FormFoot`, `BarButton` |
| "Sign in first" on profile and editor | `FeedEmpty` + `BarLink` |
| Entry list, home feed | `Feed`, `FeedRowExpandable`, `FeedRowPanel`, `Pagination`, `FilterBar` |
| Edit / delete an entry | `BarLink` / `ConfirmButton` in the open entry |
| An operator's "put on home", "pin to home" / "unpin", "take off home" | `BarButton` in the open entry's actions, after the author's own; a `toast` says what was done |
| "pinned" on the home page | the row's byline, in the accent |
| Edit / delete a comment | the comment's action line (`cmt__reply`), `Composer` in place |
| An operator's ban | "admin" key `BarButton`, `Popover` and `MenuPanel` beside "message", answered by `Confirm` |
| **New: `WrittenLink`** | a link a member wrote; one to an unknown site opens a dialog that names it |
| Destructive questions | `ConfirmButton`, answered by `SlideToConfirm` |
| API unreachable | `FeedEmpty` with a retry `BarButton` |
| Loading a thread | `Loading` |
| **New: `UnderConstruction`** | the whole of a section not built yet |
| **New: `Toaster` / `toast`** | the note confirming a save, bottom right |
| Handle and new-password rows | `FormRow` (now with `bad` and `live`), `TextField`, `PasswordField`; progress in the row's hint, the field edged when it would be refused |
| **New: `ErrorBox`** | everything wrong with an account form, in one box above its buttons |
| Change password | `FormGrid` (now with `legend`) twice, `FormRow`, `PasswordField`, `ErrorBox`, `FormFoot`, `BarButton`, in place of the profile card |
| Email, forgotten password, a mailed link's page | the same parts; what is over or done is a `FeedEmpty` with the way on |

## Screens
- **/signin, /signup** — one column of fields; each links to the other; success
  returns to where the reader came from. `PasswordField` joins a
  show / hide `BarButton` to the field, and hides again when the form is sent.
- **/forgot** — asks for a handle or an email, then says what will come, the same for
  anybody. Linked from the foot of the sign-in form.
- **/reset, /confirm** — where a mailed link leads, its token after the `#`. A link that is
  over says so, and leads to a new one. A new password signs this browser in.
- **/blog** — `PageHead` over the grid `swell`, with "write entry" (or "continue draft" and
  "new entry"). Under it a pinned `SubBar`: the author on the
  left, the sort on the right, "reset" once either is changed. Then the entries, in pages.
  Opening an entry loads its thread, and a link to one brings it to just under the bar.
- **/blog/new, /blog/[code]/edit** — the same editor. Editing has no draft: leaving drops it.
- **/profile** — yours, with `edit profile`, `add an email` (or `confirm email`, `change email`), `change password` and `sign out`. Each
  form takes the card's place, and `cancel` brings it back. Signed out: a way in.
- **/profile/[handle]** — anyone's. Under the card, a `Segmented` of submissions, problems
  and blog entries; `?tab=problems` lists what they set as the problemset does, with its marks.

## States and copy
- Voting or writing while signed out: goes to sign-in, and comes back.
- Own writing: vote arrows are disabled, titled "your own".
- Failed save: the message joins the form's error box; typed text is kept.
- Deleted but answered comment: "deleted".
- Edited entry or comment: "edited" after the date.
- Nav: signed out, *Profile* reads *Sign in*.
- A section not built yet: its name and "Under construction",
  over `Backdrop`: concrete slabs that rise out of the page and sink again, clear of the words.
  With reduced motion they stand still.
- Opening an entry: the loading mark in its place; if it fails, "The entry could not be fetched." and *try again*.
- A nav link whose page is slow to come: the rule under it beats.
- Handle, as typed: the rule until there is something to check; "checking…";
  "<handle> is free". Taken or against the rule, the field is edged in the accent
  and the box says why. In profile editing, your own handle is just yours.
- New password: "8 characters or more; a few uncommon words work well"; "checking…";
  "strong enough". Too easy to guess, the field is edged and the box gives the
  estimator's warning and advice. Whether it is the password you have already is
  the API's to say, after sending: the browser does not know it, and what is in the
  current box may be a password manager's. The API's refusal goes in the box,
  under the field it is about.
- Change password: two groups, each named and ruled off. "The password you have"
  holds Current password alone; "Your new password" holds New password and
  Confirm new password. The confirm field says "matches" when it does; once it
  stops being the start of the new one, the box says "does not match the new
  password". The button waits for all three.
- Errors (sign-in, sign-up, edit profile, change password): one box above the
  buttons, shown only while something is wrong. Each field is named once, with
  everything wrong with it under the name; a refusal from the API is a line of its own, and the same
  words are said once. Fields are edged, never captioned with the error.
- A form not yet filled in is not wrong: its button waits and nothing is said.
  The foot carries only a word about sending ("other browsers will be signed out",
  "changes save when you are done").
- Toasts: bottom right, full width on a phone; newest last, three at most; gone after
  4 s, held while the pointer or focus is on them; `dismiss` takes one away. Said
  politely to screen readers. They say: "Account created. Welcome, <handle>",
  "Profile saved" (or "… and picture saved", "… picture removed"), "Password
  changed", "Published B###", "Entry saved", "Entry
  deleted", "Comment posted", "Reply posted", "Comment saved", "Comment deleted", "Put on the home page", "Pinned to
  the home page", "Unpinned", "Taken off the home page".
