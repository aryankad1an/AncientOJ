"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Block,
  ChatLine,
  ChatLog,
  Composer,
  countText,
  Feed,
  FeedEmpty,
  FeedMore,
  FeedRow,
  Field,
  FilterBar,
  RichLine,
  RichText,
  SectionBar,
  Segmented,
  UserLink,
  When,
} from "./ui";
import { api, type Alert, type AlertPage, type Chat, type ChatPage } from "@/lib/api";
import { entryHref } from "@/lib/content";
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
        <Segmented
          options={HALVES}
          value={on}
          href={(h) => HALF_HREF[h]}
          label={(h) => (unread[h] > 0 ? `${h} · ${countText(unread[h])}` : h)}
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

/** One alert: who did what, under which entry, in their words. New ones are marked. */
function AlertRow({ alert: a, fresh }: { alert: Alert; fresh: boolean }) {
  return (
    <FeedRow
      className="row--said"
      marked={fresh}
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
      body={<RichLine spans={lineOf(parseMarkdown(a.excerpt))} />}
      right={<When iso={a.date} />}
    />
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
