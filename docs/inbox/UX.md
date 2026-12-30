# UX — Mentions and the inbox

## Reuse map
| Element | Renders with |
| --- | --- |
| Mention suggestions | `useMentions` / mention menu, in `components/ui`, styled and moving as the editor's completion list (`ed__ac`, rise) |
| Inbox switch, alerts, messages, or for an operator approvals | `FilterBar` › `Field "Show"` › `Segmented` in its link mode, as on the blog. It lives in the inbox layout, so it stays mounted and its fill wipes across (ink) |
| Alert and conversation rows | `Feed` › `FeedRow`; unread ones are `marked`, with an accent edge drawn down the side (draw) |
| A problem that waits | `FeedRowExpandable` with its code, `ReviewMark` and `Approval` (a `ConfirmButton`), opening onto its `ProblemStatement` |
| Empty lists | `FeedEmpty` |
| Older pages | `FeedMore` |
| Conversation heading | `SectionBar` with the name and `UserLink` |
| A conversation | `ChatLog` › `ChatLine` (each line rises in; your own carries the drawn accent edge) |
| Writing a message | `Composer` (the live Markdown editor), submit "send" |
| Message button on a profile | `BarLink` "message" in the profile card's action |
| Times | `When` |
| Signed out | `SignInFirst` |
| Unread count beside "Inbox" | `Count` (steps up when it changes, tick) |

## Navigation
Home, Problemset, Blog, Edu, Profile, Inbox, Labs, Help. Inbox shows only when
signed in. Orgs is out of the nav for now, though its page remains.

## Copy
- Alerts: "@bob **mentioned you in** / **commented on** / **replied to you under** *Title*".
- Empty: "Nothing yet. When somebody mentions you, comments on your entry or
  replies to you, it shows here." / "No messages yet. Write to somebody from
  their profile." / "Nothing said yet. Say hello."
- Switch labels: "alerts · 3", "messages · 99+".

## States
Your own lines sit on the right with an accent rule; theirs sit on the left.
Message bodies are Markdown. A refused send keeps the draft and shows the
reason under the box.
