# PRD — Mentions and the inbox

## Why
People on the site cannot reach each other. Naming somebody in an entry does
nothing, a reply to your comment goes unseen unless you go back and look, and
there is no way to write to one person.

## Who
- **Member**: signed in. Mentions people, gets alerts, sends and reads messages.
- **Operator**: also gets the problems that wait for approval.
- **Visitor**: sees `@handle` as a link to that profile, and nothing else here.

## Requirements

### Mentions
- M1. Typing `@` and a letter in any writing box (entry, comment, message)
  offers members whose handle starts that way, with their names. Choosing one
  puts in `@handle `. Keys: arrows, Enter or Tab to choose, Esc to close.
- M2. Naming somebody with `@handle` in an entry or comment alerts them once.
  Editing the text alerts only people newly named in it. You are never alerted
  about yourself.

### Alerts
- N1. You get an alert when somebody mentions you, comments on your entry, or
  replies to your comment. If one comment does more than one of these, you get
  one alert, for the closest reason: a reply before a comment before a mention.
- N2. Alerts show newest first: who did it, what they did, the entry's title
  and an excerpt. Each links to the person and to the entry.
- N3. Opening the alerts marks what you see as read. They stay marked as new
  until you leave the page.
- N4. Deleting the entry or comment an alert points to removes the alert.

### Messages
- D1. Any member can write to any other member from their profile. You cannot
  write to yourself.
- D2. Conversations are listed with the latest first, showing the last line and
  how many new lines each has. Opening a conversation reads it.
- D3. A conversation shows its lines oldest first, with older pages above it.
  New lines from the other person appear while it is open.
- D4. Messages are private to the two people in them. Sending more than 30 in a
  minute is refused, with a reason.

### Approvals
- A1. An operator's inbox lists the problems, and the newer versions of them,
  that wait for approval, the longest waiting first. Nobody else has the list.
- A2. Each opens in place onto its page, and is approved from its row. It then
  leaves the list. One published again since is refused, and the list is
  fetched afresh.

### Around the site
- U1. When you are signed in, an Inbox link sits before Profile, with the
  number of unread alerts and messages, and for an operator of what waits for
  approval. Past 99 it reads "99+".
- U2. The inbox switches between alerts, messages and approvals the way the blog switches
  sort order: one segmented choice.

## Done when
M1–U2 each have tests, and in a browser one account mentions, comments on and
messages another, which sees each alert, the badge and the conversation.
