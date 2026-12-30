# LLD — Mentions and the inbox

## Tables (migration 0004)
- `alerts(id, user_id, kind ∈ mention|comment|reply, actor_id, post_id,
  comment_id?, created_at, read_at?)`, all foreign keys cascading.
  Indexes: `(user_id, id DESC)`; a partial index on `user_id` where unread.
- `messages(id, sender_id, recipient_id, body, created_at)`, with an index on
  `(least(sender, recipient), greatest(sender, recipient), id DESC)`.
- `chats(user_id, peer_id, last_id, unread)`, primary key `(user_id, peer_id)`,
  with an index on `(user_id, last_id DESC)`.

## Endpoints
| Method and path | Does |
| --- | --- |
| `GET /users?q=` | Up to 8 `Who` whose handle starts with `q`, not you |
| `GET /inbox?before=` | `AlertPage`, 30 at a time |
| `GET /inbox/unread` | `{alerts, messages, approvals}`, each capped at 100 |
| `GET /problems/approvals` | What waits for an operator, as `Approval[]`; 403 for anybody else |
| `POST /inbox/read {upTo}` | Marks alerts up to that id read (204) |
| `GET /messages?before=` | Your conversations, as `Chat[]` |
| `GET /messages/{handle}?before=` | `ChatPage`, 50 lines; the first page reads it |
| `POST /messages/{handle} {body}` | Sends a message (201); 30 a minute, 1,000 a day |

## Services
- `blog.write_post`, `edit_post`, `write_comment`, `edit_comment` call
  `_mentions(..., was=old body)`, so only newly named handles are alerted.
- `write_comment` builds `{user: kind}` closest first: the answered author gets
  `reply`, then `setdefault` the entry's author `comment`, then mentions.
  Then it calls `inbox.alert`, which skips the actor.
- `delete_post` and `delete_comment` call `inbox.forget`.
- `inbox.send` inserts the message, then upserts both `chats` rows; the
  recipient's `unread` goes up by one.

## Frontend
- `lib/mentions.ts`: `mentionAt(src, caret)`, `whoCouldBe(prefix)` (cached).
- `components/ui/MentionMenu.tsx`: `useMentions(put)` → `{look, key, close, menu}`;
  wired into `MarkdownEditor`.
- `lib/inbox.ts`: an external store of unread counts, with `refreshUnread`,
  `clearUnread` and `badge`.
- `components/Inbox.tsx`: `AlertsView`, `ChatsView`, `ThreadView`.
- `components/Approvals.tsx`: `ApprovalsView`, and `Approval`, the button the problem page has too.
- Routes: `/inbox`, `/inbox/approvals`, `/inbox/messages`, `/inbox/messages/[handle]`; `app/inbox/layout.tsx`
  holds `InboxBar`, which takes its half from the pathname.
- `Segmented` gains `href` (link mode: the fill moves on click, before the page
  comes) and `label`.
- New primitives: `Count`/`countText`, `FeedMore`, `ChatLog`/`ChatLine`, and `FeedRow`'s `marked`.
