"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUnfolded } from "./PostRow";
import {
  BarButton,
  BarLink,
  Block,
  ChatLine,
  ChatLog,
  Composer,
  countText,
  Disclosure,
  Feed,
  FeedEmpty,
  FeedMore,
  FeedRow,
  FeedRowExpandable,
  Field,
  FilterBar,
  Loading,
  PostBody,
  RichLine,
  RichText,
  SectionBar,
  Segmented,
  UserLink,
  When,
  spot,
} from "./ui";
import { api, type Alert, type AlertPage, type Chat, type ChatPage, type Message } from "@/lib/api";
import { LIMITS } from "@/lib/limits";
import { entryHref, type Comment, type Post } from "@/lib/content";
import { refreshUnread, useUnread } from "@/lib/inbox";
import { lineOf, parseMarkdown } from "@/lib/markdown";
import { useMe, useSend } from "@/lib/session";

/** How often an open conversation looks for new lines. */
export const THREAD_POLL = 20_000;

export const chatHref = (handle: string) => `/inbox/messages/${encodeURIComponent(handle)}`;

/** What the inbox holds; what waits for approval is an operator's alone. */
const PARTS = ["alerts", "messages", "approvals"] as const;
const PART_HREF = { alerts: "/inbox", messages: "/inbox/messages", approvals: "/inbox/approvals" } as const;

/**
 * The inbox's bar, the blog's in shape: its parts as one choice, each with
 * what is unread in it. It lives in the inbox's layout, so it stays put between
 * them and its fill slides across, as the blog's sort does.
 */
export function InboxBar() {
  const me = useMe();
  const unread = useUnread();
  const path = usePathname();
  const on = PARTS.findLast((p) => path.startsWith(PART_HREF[p]))!;
  if (me === null) return null;
  return (
    <FilterBar>
      <Field label="Show">
        <Segmented
          options={me?.operator ? PARTS : PARTS.slice(0, 2)}
          spots={{ messages: "inbox-messages", approvals: "inbox-approvals" }}
          value={on}
          href={(p) => PART_HREF[p]}
          label={(p) => (unread[p] > 0 ? `${p} · ${countText(unread[p])}` : p)}
        />
      </Field>
    </FilterBar>
  );
}

const SAID: Record<Alert["kind"], string> = {
  mention: "mentioned you in",
  comment: "commented on",
  reply: "replied to you under",
};

/** What an alert is about, whole: the entry a mention is in, or the comment. */
type Said = { post: Post } | { comment: Comment };

const find = (thread: Comment[], id: string): Comment | null => {
  for (const c of thread) {
    const found = c.id === id ? c : find(c.replies, id);
    if (found) return found;
  }
  return null;
};

/**
 * Fetches what an alert is about the first time it is wanted. `null` when it
 * could not be: gone since, or nothing answered.
 */
function useSaid(a: Alert, wanted: boolean) {
  const [got, setGot] = useState<Said | null | undefined>(undefined);
  const { post: code, comment: id } = a;

  useEffect(() => {
    if (!wanted || got !== undefined) return;
    let left = false;
    const settle = (s: Said | null) => !left && setGot(s);
    const asked: Promise<Said | null> = id
      ? api.thread(code).then((t) => {
          const c = find(t, id);
          return c && !c.deleted ? { comment: c } : null;
        })
      : api.post(code).then((post) => ({ post }));
    asked.then(settle, () => settle(null));
    return () => {
      left = true;
    };
  }, [wanted, got, code, id]);

  return { said: got, retry: () => setGot(undefined) };
}

/** An alert, opened: the entry, as the blog opens it, or the comment and the way to its entry. */
function Opened({ alert: a, said, retry }: { alert: Alert; said: Said | null | undefined; retry: () => void }) {
  const text = said ? ("post" in said ? said.post.body : said.comment.body) : "";
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  if (said === undefined) return <Loading label="Opening" />;
  if (said === null)
    return (
      <FeedEmpty action={<BarButton onClick={retry}>try again</BarButton>}>
        It could not be fetched. It may have been deleted.
      </FeedEmpty>
    );
  if ("post" in said) return <PostBody post={said.post} blocks={blocks} />;
  return (
    <div className="post">
      <RichText blocks={blocks} known={said.comment.mentions} />
      <div className="post__acts">
        <BarLink href={entryHref(a.post)}>open the entry</BarLink>
      </div>
    </div>
  );
}

/**
 * One alert: who did what, under which entry, in their words. It opens in
 * place, as an entry in the blog does. New ones are marked.
 */
function AlertRow({ alert: a, fresh }: { alert: Alert; fresh: boolean }) {
  const [open, setOpen] = useState(false);
  // once opened it stays, so what was fetched, or written under it, survives the fold
  const [seen, setSeen] = useState(false);
  if (open && !seen) setSeen(true);
  const { said, retry } = useSaid(a, seen);
  const unfolded = useUnfolded(open, seen && said !== undefined);

  return (
    <FeedRowExpandable
      className="row--said"
      marked={fresh}
      open={open}
      onToggle={() => setOpen((o) => !o)}
      lead={a.kind}
      title={
        <>
          <span className="said__who">
            <UserLink handle={a.actor.handle} /> {SAID[a.kind]}
          </span>{" "}
          <Link className="said__where" href={entryHref(a.post)}>
            {a.title}
          </Link>
        </>
      }
      sub={<span {...spot(!open && "alert")}>{open ? "click to close" : "click to read"}</span>}
      body={
        <Disclosure open={!unfolded}>
          <span className="said__quote">
            <RichLine spans={lineOf(parseMarkdown(a.excerpt))} />
          </span>
        </Disclosure>
      }
      right={<When iso={a.date} />}
    >
      <Disclosure open={unfolded}>{seen && <Opened alert={a} said={said} retry={retry} />}</Disclosure>
    </FeedRowExpandable>
  );
}

/**
 * What happened to you, newest first. Opening it reads what it shows; those
 * stay marked new while the page is open, so it is clear which they were.
 */
export function AlertsView({ page }: { page: AlertPage }) {
  const [items, setItems] = useState(page.items);
  const [more, setMore] = useState(page.more);
  const { busy, error, send } = useSend();
  const newest = page.items[0];

  useEffect(() => {
    if (!newest || newest.read) return;
    api.readAlerts(newest.id).then(refreshUnread, () => {});
  }, [newest]);

  const older = () =>
    send(async () => {
      const next = await api.alerts(items[items.length - 1].id);
      setItems((was) => [...was, ...next.items]);
      setMore(next.more);
    });

  return (
    <>
      <Feed>
        {items.map((a) => (
          <AlertRow key={a.id} alert={a} fresh={!a.read} />
        ))}
        {items.length === 0 && (
          <FeedEmpty>
            Nothing yet. When somebody mentions you, comments on your entry or replies to you, it
            shows here.
          </FeedEmpty>
        )}
      </Feed>
      <FeedMore more={more} busy={busy} error={error} onMore={older} />
    </>
  );
}

/** Whose name a conversation goes by: their full name, or their handle. */
const nameOf = (w: Chat["peer"]) => `${w.firstName} ${w.lastName}`.trim() || w.handle;

const CHATS_PER_PAGE = 50;

function mergeChats(current: Chat[], incoming: Chat[]) {
  const rows = new Map(current.map((chat) => [chat.peer.handle, chat]));
  for (const chat of incoming) {
    const previous = rows.get(chat.peer.handle);
    if (!previous || compareIds(previous.last.id, chat.last.id) <= 0) rows.set(chat.peer.handle, chat);
  }
  return [...rows.values()].sort((a, b) => compareIds(b.last.id, a.last.id));
}

/** Your conversations, the latest first; the ones with unread lines say how many. */
export function ChatsView({ chats }: { chats: Chat[] }) {
  const [loaded, setLoaded] = useState<Chat[]>([]);
  const [cursor, setCursor] = useState(chats.length === CHATS_PER_PAGE ? chats.at(-1)?.last.id : undefined);
  const going = useSend();
  const rows = mergeChats(chats, loaded);
  const load = () => going.send(async () => {
    const next = await api.chats(cursor);
    // An unseen peer can move above the cursor while we're paging. Read back
    // from the top until we meet the part we already have.
    const newest = rows[0].last.id;
    let before: string | undefined;
    const added = [...next];
    do {
      const head = await api.chats(before);
      added.push(...head);
      const last = head.at(-1)?.last.id;
      if (head.length < CHATS_PER_PAGE || !last || compareIds(last, newest) <= 0 || last === before) break;
      before = last;
    } while (true);
    setLoaded(mergeChats(rows, added));
    setCursor(next.length === CHATS_PER_PAGE ? next.at(-1)?.last.id : undefined);
  });

  useEffect(() => {
    refreshUnread();
  }, []);

  return (
    <>
      <Feed>
        {rows.map((c) => (
          <FeedRow
            key={c.peer.handle}
            marked={c.unread > 0}
            lead={c.unread > 0 ? `${countText(c.unread)} new` : "—"}
            title={
              <Link href={chatHref(c.peer.handle)}>
                {nameOf(c.peer)} <span className="mono dim">@{c.peer.handle}</span>
              </Link>
            }
            body={`${c.last.mine ? "you: " : ""}${c.last.body.split(/\s+/).join(" ").slice(0, 160)}`}
            right={<When iso={c.last.date} />}
          />
        ))}
        {rows.length === 0 && (
          <FeedEmpty>No messages yet. Write to somebody from their profile.</FeedEmpty>
        )}
      </Feed>
      <FeedMore more={!!cursor} busy={going.busy} error={going.error} onMore={load} />
    </>
  );
}

// IDs are decimal database integers and can exceed Number.MAX_SAFE_INTEGER.
const compareIds = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a === b ? 0 : 1);

function mergeMessages(current: Message[], incoming: Message[]) {
  const all = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) all.set(message.id, message);
  if (all.size === current.length) return current;
  return [...all.values()].sort((a, b) => compareIds(a.id, b.id));
}

/**
 * A conversation: its lines oldest first, older pages above, and a box to
 * write in below. It looks for new lines while it is open.
 */
export function ThreadView({ page }: { page: ChatPage }) {
  const handle = page.peer.handle;
  const [lines, setLines] = useState(page.items);
  const [more, setMore] = useState(page.more);
  const [draft, setDraft] = useState("");
  const draftVersion = useRef(0);
  const writing = useSend();
  const going = useSend();

  // the server read it on the way here; the badge is told
  useEffect(() => {
    refreshUnread();
  }, []);

  // Only a continuous page advances the poll cursor. A send can acknowledge a later
  // message while an earlier one is still missing from the browser.
  useEffect(() => {
    let through = page.items.at(-1)?.id;
    let live = true;
    let polling = false;
    const look = async () => {
      if (document.hidden || polling) return;
      polling = true;
      try {
        let batch = await api.chat(handle);
        const incoming = [...batch.items];
        while (live && batch.more && batch.items.length) {
          const before = batch.items[0].id;
          if (through && compareIds(before, through) <= 0) break;
          batch = await api.chat(handle, before);
          if (batch.items.length && compareIds(batch.items[0].id, before) >= 0) return;
          incoming.push(...batch.items);
        }
        if (!live) return;
        through = incoming.reduce((last, m) => !last || compareIds(m.id, last) > 0 ? m.id : last, through);
        setLines((was) => mergeMessages(was, incoming));
        refreshUnread();
      } catch {
        /* the next look will do */
      } finally {
        polling = false;
      }
    };
    const timer = setInterval(look, THREAD_POLL);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [handle, page.items]);

  const older = () =>
    going.send(async () => {
      const page = await api.chat(handle, lines[0].id);
      setLines((was) => mergeMessages(was, page.items));
      setMore(page.more);
    });

  const say = (text: string) =>
    writing.send(async () => {
      const sent = draftVersion.current;
      const m = await api.send(handle, text);
      setLines((was) => mergeMessages(was, [m]));
      if (sent === draftVersion.current) setDraft("");
    });

  return (
    <>
      <SectionBar
        label={nameOf(page.peer)}
        meta={<UserLink handle={handle} at />}
      />
      <Block>
        <FeedMore more={more} busy={going.busy} error={going.error} onMore={older} />
        {lines.length === 0 ? (
          <FeedEmpty>Nothing said yet. Say hello.</FeedEmpty>
        ) : (
          <ChatLog count={lines.length}>
            {lines.map((m) => (
              <ChatLine key={m.id} mine={m.mine} date={m.date}>
                <RichText blocks={parseMarkdown(m.body)} />
              </ChatLine>
            ))}
          </ChatLog>
        )}
        <Composer
          label={`Message to ${handle}`}
          noun="message"
          most={LIMITS.message}
          placeholder={`Write to ${nameOf(page.peer)}…`}
          value={draft}
          onChange={(text) => { draftVersion.current++; setDraft(text); }}
          onSubmit={say}
          submitLabel="send"
          busy={writing.busy}
          error={writing.error}
        />
      </Block>
    </>
  );
}
