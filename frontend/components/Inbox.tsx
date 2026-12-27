"use client";

import { useEffect, useMemo, useState } from "react";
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
  Spot,
  UserLink,
  When,
  spot,
} from "./ui";
import { api, type Alert, type AlertPage, type Chat, type ChatPage } from "@/lib/api";
import { entryHref, type Comment, type Post } from "@/lib/content";
import { refreshUnread, useUnread } from "@/lib/inbox";
import { lineOf, parseMarkdown } from "@/lib/markdown";
import { useMe, useSend } from "@/lib/session";

/** How often an open conversation looks for new lines. */
export const THREAD_POLL = 20_000;

export const chatHref = (handle: string) => `/inbox/messages/${encodeURIComponent(handle)}`;

const HALVES = ["alerts", "messages"] as const;
const HALF_HREF = { alerts: "/inbox", messages: "/inbox/messages" } as const;

/**
 * The inbox's bar, the blog's in shape: its two halves as one choice, each with
 * what is unread in it. It lives in the inbox's layout, so it stays put between
 * the halves and its fill slides across, as the blog's sort does.
 */
export function InboxBar() {
  const me = useMe();
  const unread = useUnread();
  const on = usePathname().startsWith("/inbox/messages") ? "messages" : "alerts";
  if (me === null) return null;
  return (
    <FilterBar>
      <Field label="Show">
        <Spot name="inbox-halves">
          <Segmented
            options={HALVES}
            value={on}
            href={(h) => HALF_HREF[h]}
            label={(h) => (unread[h] > 0 ? `${h} · ${countText(unread[h])}` : h)}
          />
        </Spot>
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

/** Your conversations, the latest first; the ones with unread lines say how many. */
export function ChatsView({ chats }: { chats: Chat[] }) {
  useEffect(() => {
    refreshUnread();
  }, []);

  return (
    <>
      <Feed>
        {chats.map((c) => (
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
        {chats.length === 0 && (
          <FeedEmpty>No messages yet. Write to somebody from their profile.</FeedEmpty>
        )}
      </Feed>
    </>
  );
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
  const writing = useSend();
  const going = useSend();

  // the server read it on the way here; the badge is told
  useEffect(() => {
    refreshUnread();
  }, []);

  // new lines from the other side, added after whatever is already here
  useEffect(() => {
    const look = async () => {
      if (document.hidden) return;
      try {
        const latest = await api.chat(handle);
        setLines((was) => {
          const last = Number(was[was.length - 1]?.id ?? 0);
          const fresh = latest.items.filter((m) => Number(m.id) > last);
          return fresh.length ? [...was, ...fresh] : was;
        });
        refreshUnread();
      } catch {
        /* the next look will do */
      }
    };
    const timer = setInterval(look, THREAD_POLL);
    return () => clearInterval(timer);
  }, [handle]);

  const older = () =>
    going.send(async () => {
      const page = await api.chat(handle, lines[0].id);
      setLines((was) => [...page.items, ...was]);
      setMore(page.more);
    });

  const say = (text: string) =>
    writing.send(async () => {
      const m = await api.send(handle, text);
      setLines((was) => [...was, m]);
      setDraft("");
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
          placeholder={`Write to ${nameOf(page.peer)}…`}
          value={draft}
          onChange={setDraft}
          onSubmit={say}
          submitLabel="send"
          busy={writing.busy}
          error={writing.error}
        />
      </Block>
    </>
  );
}
