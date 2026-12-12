# HLD — Mentions and the inbox

The same three parts as the blog: Next.js forwards `/api/*` to FastAPI, and
FastAPI stores everything in Postgres. Nothing new runs.

## Parts
- **Alerts** are written in the same transaction as the entry or comment that
  causes them, by the blog service. There is no queue: one insert per person
  named, capped by what fits in a 4000-character body.
- **Messages** are one row per line. Each side of a conversation keeps a summary
  row (its last line and its unread count), so the list of conversations and
  the badge never scan messages.
- **Unread counts** are capped at 100 when counted, so the badge's query is
  bounded however much is waiting.
- **Freshness** comes from polling. The masthead asks for unread counts on
  each page, when the tab comes back, and every minute. An open conversation
  asks for new lines every 20 seconds, and only while it is visible. Sockets
  can replace this later without changing the API's shape.
- **Mention suggestions** are a handle-prefix lookup on the existing unique
  handle index. The C collation the database uses makes this a range scan.

## Decisions
- Polling over WebSockets: one process, no new infrastructure. The load is one
  cheap indexed read per signed-in tab per minute.
- Alerts reference their entry or comment by key with cascading deletes, so
  N4 needs no extra code paths beyond the explicit `forget`.
- Paging is keyset (`before=<id>`) everywhere, never offset.
