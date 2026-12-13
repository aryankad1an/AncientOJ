"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRefresh } from "@/lib/refresh";
import {
  BarButton,
  BarLink,
  ConfirmButton,
  Disclosure,
  PinMark,
  FeedEmpty,
  FeedRowExpandable,
  FeedRowPanel,
  Loading,
  PostBody,
  UserLink,
  Votes,
  When,
  toast,
  useVote,
} from "./ui";
import { api, postPath } from "@/lib/api";
import { entryNo, entrySlug, type Post, type PostHead } from "@/lib/content";
import { excerpt, parseMarkdown } from "@/lib/markdown";
import { useHold } from "@/lib/hold";
import { useMe, useSend } from "@/lib/session";

/** The anchor an entry's row carries, so `?read=` can bring it into view. */
export const entryAnchor = (slug: string) => `entry-${slug}`;

/** How long an opening row waits for its entry before it opens on the spinner instead. */
const PATIENCE = 200;

type Got = { as: string | null; post: Post | null };

/**
 * The whole of an entry the list may only have the head of. Asked for the first
 * time it is wanted, and again if the list says it has been edited since. Its
 * comments are not: they are fetched by themselves, once they are opened.
 */
function useWhole(post: Post | PostHead, wanted: boolean) {
  const [got, setGot] = useState<Got | null>(null);
  const mine = got && got.as === post.edited ? got : null;
  const whole = "body" in post ? post : (mine?.post ?? null);
  const ask = wanted && !whole && !mine;
  const { code, edited } = post;

  useEffect(() => {
    if (!ask) return;
    let left = false;
    const settle = (found: Post | null) => !left && setGot({ as: edited, post: found });
    api.post(code).then(settle, () => settle(null));
    return () => {
      left = true;
    };
  }, [ask, code, edited]);

  return {
    whole,
    failed: !whole && mine !== null,
    retry: () => setGot(null),
  };
}

/**
 * Whether an open row has unfolded yet. It waits for what it opens onto to be
 * there and laid out: content landing part-way through moves the rest of the
 * way in one frame.
 */
function useUnfolded(open: boolean, ready: boolean) {
  const [done, setDone] = useState(open && ready);

  useEffect(() => {
    if (!open || done) return;
    if (ready) {
      const frame = requestAnimationFrame(() => setDone(true));
      return () => cancelAnimationFrame(frame);
    }
    const timer = setTimeout(() => setDone(true), PATIENCE);
    return () => clearTimeout(timer);
  }, [open, ready, done]);

  return open && done;
}

/**
 * A blog entry in a list. Collapsible shows the excerpt and opens in place.
 * A list that keeps open entries in the address passes `open` and `onToggle`;
 * anywhere else the row remembers for itself.
 */
export function PostRow({
  post,
  collapsible = true,
  open: opened,
  onToggle,
  pins = false,
  relist,
}: {
  post: Post | PostHead;
  collapsible?: boolean;
  open?: boolean;
  onToggle?: () => void;
  /** says so when it is pinned, and goes to the top when pinned: the home page, where pins lead */
  pins?: boolean;
  /** fetches the list it is in again, when the list keeps its own; otherwise the page is */
  relist?: Relist;
}) {
  const [mine, setMine] = useState(false);
  const open = opened ?? mine;
  const toggle = onToggle ?? (() => setMine((o) => !o));
  const { tally, cast } = useVote(post, postPath(post.code));
  const me = useMe();
  const own = me?.username === post.author;
  // where an operator last put it, until the list catches up
  const [placed, setPlaced] = useState<Placement | null>(null);
  const place = placed ?? post;
  const shown = !collapsible || open;
  // once opened it stays, so a draft under it survives the fold
  const [seen, setSeen] = useState(shown);
  if (shown && !seen) setSeen(true);

  const { whole, failed, retry } = useWhole(post, seen);
  const unfolded = useUnfolded(open, seen && (whole !== null || failed));
  const text = whole?.body;
  const blocks = useMemo(() => (text === undefined ? [] : parseMarkdown(text)), [text]);
  // deleted: gone at once, not when the list fetched again without it arrives
  const [gone, setGone] = useState(false);
  if (gone) return null;

  const cells = {
    className: "row--post",
    // the id, and the vote straight under it where a reader's eye starts the row
    lead: (
      <>
        <span>{entryNo(post.code)}</span>
        <Votes tally={tally} onVote={cast} own={own} stacked />
      </>
    ),
    title: post.title,
  };

  const byline = (
    <>
      {/* who and when; the comment count heads the thread itself */}
      <UserLink handle={post.author} /> — <When iso={post.date} />
      {post.edited && " · edited"}
      {pins && place.pinned && <PinMark />}
    </>
  );

  const body = whole ? (
    <PostBody
      post={whole}
      blocks={blocks}
      actions={
        (own || me?.operator) && (
          <>
            {own && <OwnActions code={post.code} onDeleted={() => setGone(true)} relist={relist} />}
            {me?.operator && (
              <PlaceActions
                code={post.code}
                place={place}
                listed={`${post.featured}:${post.pinned}`}
                rises={pins}
                relist={relist}
                onPlaced={setPlaced}
              />
            )}
          </>
        )
      }
    />
  ) : failed ? (
    <FeedEmpty action={<BarButton onClick={retry}>try again</BarButton>}>
      The entry could not be fetched.
    </FeedEmpty>
  ) : (
    <Loading label="Opening" />
  );

  if (!collapsible) {
    return (
      <FeedRowPanel {...cells} sub={byline}>
        {body}
      </FeedRowPanel>
    );
  }

  return (
    <FeedRowExpandable
      {...cells}
      id={entryAnchor(entrySlug(post.code))}
      open={open}
      onToggle={toggle}
      sub={
        <>
          {byline} — {open ? "click to close" : "click to read"}
        </>
      }
      body={
        <Disclosure open={!unfolded}>
          <span>{"excerpt" in post ? post.excerpt : excerpt(blocks)}</span>
        </Disclosure>
      }
    >
      <Disclosure open={unfolded}>{seen && body}</Disclosure>
    </FeedRowExpandable>
  );
}

type Placement = Pick<Post, "featured" | "pinned">;

/** Fetches a list again; given an entry just pinned, puts it at the top first. */
export type Relist = (pinned?: Post) => Promise<void>;

/** What an operator can do with an entry: put it on the home page, pin it there, or neither. */
function PlaceActions({
  code,
  place,
  listed,
  rises = false,
  relist,
  onPlaced,
}: {
  code: string;
  place: Placement;
  /** where the list it is in has it: when that catches up, the list may have moved it */
  listed: string;
  /** pinned, it heads the list it is in, and the reader is taken up to it there */
  rises?: boolean;
  relist?: Relist;
  onPlaced: (p: Placement) => void;
}) {
  const refresh = useRefresh();
  const { busy, error, send } = useSend();
  // unpinned, it goes back down the list, and the page follows it, so the entry
  // and the button just pressed stay under the pointer
  const { ref, hold, release } = useHold<HTMLSpanElement>(listed);
  // pinned, the page is fetched again at once, and shown from the top, where it now is
  const rising = useRef(false);
  useLayoutEffect(() => {
    if (!rising.current) return;
    rising.current = false;
    window.scrollTo(0, 0);
  }, [listed]);
  const go = (home: boolean, pinned: boolean, said: string) =>
    send(async () => {
      try {
        const placed = await api.placePost(code, { home, pinned });
        const lifted = rises && placed.pinned && !place.pinned;
        if (lifted) rising.current = true;
        else hold();
        onPlaced({ featured: placed.featured, pinned: placed.pinned });
        toast(said);
        // the list is fetched again, in its new order: by itself where it can be
        if (relist) await relist(lifted ? placed : undefined);
        else refresh();
      } catch (e) {
        release();
        rising.current = false;
        throw e;
      }
    });

  return (
    <>
      <span ref={ref} hidden />
      {place.featured ? (
        <>
          <BarButton
            disabled={busy}
            onClick={() =>
              place.pinned
                ? go(true, false, "Unpinned")
                : go(true, true, "Pinned to the home page")
            }
          >
            {place.pinned ? "unpin" : "pin to home"}
          </BarButton>
          <BarButton disabled={busy} onClick={() => go(false, false, "Taken off the home page")}>
            take off home
          </BarButton>
        </>
      ) : (
        <BarButton disabled={busy} onClick={() => go(true, false, "Put on the home page")}>
          put on home
        </BarButton>
      )}
      {error && <span className="mono dim plain">{error}</span>}
    </>
  );
}

/** What its author can do with an entry. */
function OwnActions({
  code,
  onDeleted,
  relist,
}: {
  code: string;
  onDeleted: () => void;
  relist?: Relist;
}) {
  const refresh = useRefresh();
  const { busy, error, send } = useSend();

  return (
    <>
      <BarLink href={`/blog/${entrySlug(code)}/edit`}>edit</BarLink>
      <ConfirmButton
        disabled={busy}
        question="Delete this entry?"
        detail="Its comments go with it. This cannot be undone."
        confirm="delete"
        onConfirm={() =>
          send(async () => {
            await api.deletePost(code);
            onDeleted();
            toast("Entry deleted");
            // whichever list this is in is fetched again without it
            if (relist) await relist();
            else refresh();
          })
        }
      >
        delete
      </ConfirmButton>
      {error && <span className="mono dim plain">{error}</span>}
    </>
  );
}
